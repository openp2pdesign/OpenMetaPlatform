// Item operations (platform 0.4): change ONE item of one of the product's
// item arrays (defineProduct's `items`, lib/items.js), or some of the
// project's own fields, with a per-field check, in one atomic update of the
// project document.
//
//   await addItem(userId, projectId, kind, item, { parentId, at })
//   await updateItem(userId, projectId, kind, itemId, { title: { from, to } })
//   await removeItem(userId, projectId, kind, itemId, { with: [{ kind, itemId }] })
//   await moveItem(userId, projectId, kind, itemId, { parentId, at, fields })
//   await updateProjectFields(userId, projectId, { notes: { from, to } })
//
// Each one: checks the user (an editor of the project, then the product's
// canEditItem), writes only that item with one MongoDB update, runs the
// product's itemChanged hook (its copy collections; it may return the fields
// it derived and wrote itself: withDerived), then records ONE version
// built from the operation (server/lib/versions.js) and the edit statistics
// (saveProjectChange). It returns, rather than throws, what a user must be
// told about:
//   { status: 'ok', ... }
//   { status: 'not-found' }         the item (or its parent, or the project) is gone
//   { status: 'conflict', applied: [fields], conflicts: { field: { from, to, current, by, at } } }
// and throws Meteor.Error for what is a bug or an attack (not-authorized,
// invalid-kind, invalid-field, validation errors).
//
// The per-field check: each changed field carries the value the user started
// from (`from`) and the new one (`to`). A field is written only if its value
// in the database is still `from` (the condition is in the update's selector,
// so the check and the write are one atomic operation). Fields of other
// items, and other fields of the same item, never conflict: the fields whose
// value is still `from` are written, the others come back as conflicts with
// their current value and who wrote it. A field already equal to `to` is
// neither written nor a conflict. Empty values: null, undefined and '' are the
// same (collection2 drops empty strings). Objects are compared leaf by leaf,
// whatever the order of their keys.
//
// updateItem's fields may also be paths into an object field of the item
// ('time.start', 'subject.description': up to three names), so that two
// parts of one object are two fields that never conflict with each other.
// Versions record a path with '/' ('time/start'). The product's
// prepareChanges hook sees the changes first (it may refuse a field, or add
// the fields that follow from the changed ones).
//
// collection2 4.2.2 validates $set through array filters
// (`processes.$[p].activities.$[i].title`), and that is how updateItem
// writes; it refuses a $push through array filters, so addItem pushes into a
// nested array with the positional `$` (one level of nesting at most); a
// move, which takes an item out of one array and puts it into another, is
// one aggregation-pipeline update on the raw collection, its values validated
// here (see docs/platform/REALTIME.md, "Spike").
import { check, Match } from 'meteor/check';
import { Random } from 'meteor/random';
import { EJSON } from 'meteor/ejson';
import { Projects } from '../../lib/collections/projects.js';
import { ProjectVersions } from '../../lib/collections/project_versions.js';
import { requireProjectEditor } from './permissions.js';
import { autoValueContext, updateProjectAsync } from './auto_value_context.js';
import { saveProjectChange } from './save_project_change.js';
// The product's declarations are read when an operation runs, not when this
// file loads: the product's server.js imports the platform's API, which
// imports this file (a cycle in which the API would copy undefined
// functions)
const product = () => require('../product.js');
const productItems = () => require('../../lib/product.js').productItems;
const canEditItem = (...args) => product().canEditItem(...args);
const prepareItem = (...args) => product().prepareItem(...args);
const prepareChanges = (...args) => product().prepareChanges(...args);
const itemChanged = (...args) => product().itemChanged(...args);

// The project's own fields that updateProjectFields can change (the same as
// editProjectField's)
const editableProjectFields = () => ['title', 'description', 'release', 'license'].concat(product().editableProjectFields);

// How many times a write is tried again when the item changed between the
// check and the write (a field changed back to `from`, or to `to`)
const ATTEMPTS = 5;

const kindDefinition = function(kind) {
    check(kind, String);
    const items = productItems();
    const definition = items[kind];
    if (!definition || !Object.prototype.hasOwnProperty.call(items, kind)) {
        throw new Meteor.Error('invalid-kind', 'There is no item kind ' + kind + '.');
    }
    return definition;
};

const isPlainObject = value => value !== null && typeof value === 'object' && !Array.isArray(value) && !(value instanceof Date);
const isEmpty = value => value === null || value === undefined || value === '';

// The same value? (empty values are the same; objects whatever the order of
// their keys)
export const sameValue = function(a, b) {
    if (isEmpty(a) || isEmpty(b)) return isEmpty(a) && isEmpty(b);
    return EJSON.equals(a, b, { keyOrderSensitive: false });
};

// The selector conditions that `prefix` still has the value `value`
const conditions = function(prefix, value, out = {}) {
    if (isEmpty(value)) {
        out[prefix] = { $in: [null, ''] };
    } else if (isPlainObject(value) && Object.keys(value).length) {
        Object.keys(value).forEach(key => conditions(prefix + '.' + key, value[key], out));
    } else {
        out[prefix] = value;
    }
    return out;
};

// The value at a dotted path ('time.start')
const getPath = (doc, path) => path.split('.').reduce((value, key) => (value === null || value === undefined) ? undefined : value[key], doc);

// A field of an item: a top-level field, or a path into one (at most three
// names: 'time.start', 'subject.description'), names only (no '$', no
// array index)
const FIELD_PATH = /^[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_][A-Za-z0-9_]*){0,2}$/;

// changes: { field: { from, to } }, every field one of `allowed` (with
// paths: a path into one of them; no field and a path inside it together)
const checkChanges = function(changes, allowed, paths = false) {
    check(changes, Match.Where(c => isPlainObject(c) && Object.keys(c).length > 0));
    const keys = Object.keys(changes);
    keys.forEach(function(field) {
        const head = field.split('.')[0];
        if (!FIELD_PATH.test(field) || !allowed.includes(head) || (!paths && field !== head)) {
            throw new Meteor.Error('invalid-field', 'The field ' + field + ' cannot be changed here.');
        }
        if (keys.some(other => other !== field && other.startsWith(field + '.'))) {
            throw new Meteor.Error('invalid-field', 'The field ' + field + ' and a field inside it cannot be changed together.');
        }
        const change = changes[field];
        if (!isPlainObject(change) || !('to' in change)) {
            throw new Meteor.Error('invalid-field', 'A change of ' + field + ' is { from, to }.');
        }
    });
};

// The selector of a project that has the item with these conditions on its
// fields ({ field: condition }, relative to the item)
const itemSelector = function(definition, itemId, itemConditions = {}) {
    const match = Object.assign({ [definition.id]: itemId }, itemConditions);
    if (definition.chain.length === 1) {
        return { [definition.path]: { $elemMatch: match } };
    }
    return { [definition.chain[0]]: { $elemMatch: { [definition.chain[1]]: { $elemMatch: match } } } };
};

// The array filters and the path prefix that reach the item with updates
const itemPath = function(definition, itemId) {
    if (definition.chain.length === 1) {
        return {
            prefix: definition.path + '.$[i].',
            arrayFilters: [{ ['i.' + definition.id]: itemId }]
        };
    }
    return {
        prefix: definition.chain[0] + '.$[p].' + definition.chain[1] + '.$[i].',
        arrayFilters: [{ ['p.' + definition.chain[1] + '.' + definition.id]: itemId }, { ['i.' + definition.id]: itemId }]
    };
};

// The item as it is now: { item, parentId, index } or null
export const findItem = async function(projectId, kind, itemId) {
    const definition = kindDefinition(kind);
    const project = await Projects.findOneAsync({ '_id': projectId }, { fields: { [definition.chain[0]]: 1 } });
    if (!project) return null;
    return locate(project, definition, itemId);
};

// The item in a project document: { item, parentId, index } or null
const locate = function(project, definition, itemId) {
    const top = project[definition.chain[0]] || [];
    if (definition.chain.length === 1) {
        const index = top.findIndex(item => item && item[definition.id] === itemId);
        return index < 0 ? null : { item: top[index], parentId: null, index: index };
    }
    for (const parent of top) {
        const list = (parent && parent[definition.chain[1]]) || [];
        const index = list.findIndex(item => item && item[definition.id] === itemId);
        if (index >= 0) return { item: list[index], parentId: parent[definition.parentId], index: index };
    }
    return null;
};

// Who wrote the field's current value (from the versions), for a conflict.
// A save at the same moment may not have recorded its version yet: wait for
// it a little (up to about half a second).
const lastWriter = async function(projectId, kind, itemId, field, current) {
    for (let attempt = 0; attempt < 6; attempt++) {
        const version = await ProjectVersions.findOneAsync({
            projectId: projectId,
            kind: kind,
            itemId: itemId,
            ['fields.' + versionKey(field)]: { $exists: true }
        }, { sort: { number: -1 }, fields: { updatedAtBy: 1, updatedAt: 1, fields: 1 } });
        if (version && sameValue(version.fields[versionKey(field)].to, current)) {
            return { by: version.updatedAtBy, at: version.updatedAt };
        }
        await new Promise(resolve => setTimeout(resolve, 100));
    }
    return { by: null, at: null };
};

// The project's lastUpdated fields, for the writes that bypass collection2
const lastUpdatedFields = async function(userId) {
    return {
        lastUpdatedAt: new Date(),
        lastUpdatedBy: (await autoValueContext(userId)).extendAutoValueContext.username,
        lastUpdatedByID: userId
    };
};

const validationError = function(error) {
    if (error instanceof Meteor.Error) return error;
    return new Meteor.Error('invalid', error.reason || error.message);
};

const requireItemEditor = async function(userId, projectId, kind, op, itemId) {
    await requireProjectEditor(userId, projectId);
    if (!await canEditItem(userId, projectId, kind, op, itemId)) {
        throw new Meteor.Error('not-authorized', 'You cannot change this item.');
    }
};

// The per-field compare-and-set loop shared by updateItem and
// updateProjectFields. read(): the current values ({ field: value }) or null
// (gone); write(pending): the number of documents updated (0: a `from` no
// longer holds, or the item is gone).
const compareAndSet = async function(changes, read, write) {
    let pending = Object.keys(changes).filter(field => !sameValue(changes[field].from, changes[field].to));
    const conflicts = {};
    let applied = [];
    for (let attempt = 0; attempt < ATTEMPTS && pending.length; attempt++) {
        if (await write(pending)) {
            applied = pending;
            pending = [];
            break;
        }
        const current = await read();
        if (!current) return { notFound: true };
        pending = pending.filter(function(field) {
            const value = getPath(current, field);
            if (sameValue(value, changes[field].from)) return true;
            if (!sameValue(value, changes[field].to)) {
                conflicts[field] = { from: changes[field].from, to: changes[field].to, current: value === undefined ? null : value };
            }
            return false;
        });
    }
    if (pending.length) {
        throw new Meteor.Error('busy', 'The item is being changed by others: try again.');
    }
    return { applied: applied, conflicts: conflicts };
};

// The $set / $unset of some fields (prefix: where they are)
const fieldsModifier = function(prefix, changes, fields) {
    const modifier = {};
    fields.forEach(function(field) {
        const to = changes[field].to;
        if (isEmpty(to)) {
            modifier.$unset = modifier.$unset || {};
            modifier.$unset[prefix + field] = '';
        } else {
            modifier.$set = modifier.$set || {};
            modifier.$set[prefix + field] = to;
        }
    });
    return modifier;
};

// The changes as a version records them (an empty value is null: '' is not
// stored). A path is recorded with '/' for '.' ('time/start'): MongoDB and
// minimongo can't query or store a key with a dot.
export const versionKey = field => field.replace(/\./g, '/');
const pick = (changes, fields, keyOf = versionKey) => Object.fromEntries(fields.map(f => [keyOf(f), { from: isEmpty(changes[f].from) ? null : changes[f].from, to: isEmpty(changes[f].to) ? null : changes[f].to }]));

// The fields the product's itemChanged hook derived and wrote itself (it
// returns { fields: { field: { from, to } } }, e.g. OMD's contradiction level
// settled from the elements stored), added to the operation's version: a
// field the operation already records keeps its `from` and takes the new
// `to`.
const withDerived = function(fields, returned) {
    if (!returned || !isPlainObject(returned.fields)) return fields;
    Object.keys(returned.fields).forEach(function(field) {
        const change = returned.fields[field];
        if (!isPlainObject(change) || !('to' in change) || !FIELD_PATH.test(field)) return;
        const key = versionKey(field);
        const from = fields[key] ? fields[key].from : (isEmpty(change.from) ? null : change.from);
        fields[key] = { from: from, to: isEmpty(change.to) ? null : change.to };
    });
    return fields;
};

const result = async function(projectId, kind, itemId, outcome, extra) {
    const conflicts = outcome.conflicts || {};
    for (const field of Object.keys(conflicts)) {
        Object.assign(conflicts[field], await lastWriter(projectId, kind, itemId, field, conflicts[field].current));
    }
    return Object.assign({
        status: Object.keys(conflicts).length ? 'conflict' : 'ok',
        applied: outcome.applied || [],
        conflicts: conflicts
    }, extra);
};

// ---------------------------------------------------------------- updateItem
export const updateItem = async function(userId, projectId, kind, itemId, changes) {
    const definition = kindDefinition(kind);
    check(projectId, String);
    check(itemId, String);
    checkChanges(changes, definition.fields.filter(field => field !== definition.id), true);
    await requireItemEditor(userId, projectId, kind, 'update', itemId);
    const before = await findItem(projectId, kind, itemId);
    if (!before) return { status: 'not-found' };
    // The product may refuse a field, or add the fields that follow
    changes = await prepareChanges(kind, itemId, changes, { projectId: projectId, userId: userId, item: before.item });
    const { prefix, arrayFilters } = itemPath(definition, itemId);
    const outcome = await compareAndSet(changes, async function() {
        const found = await findItem(projectId, kind, itemId);
        return found && found.item;
    }, async function(fields) {
        const itemConditions = {};
        fields.forEach(field => conditions(field, changes[field].from, itemConditions));
        try {
            return await updateProjectAsync(userId, Object.assign({ '_id': projectId }, itemSelector(definition, itemId, itemConditions)),
                fieldsModifier(prefix, changes, fields), { arrayFilters: arrayFilters });
        } catch (error) {
            throw validationError(error);
        }
    });
    if (outcome.notFound) return { status: 'not-found' };
    let version = null;
    if (outcome.applied.length) {
        const found = await findItem(projectId, kind, itemId);
        const fields = withDerived(pick(changes, outcome.applied), await itemChanged({
            op: 'update', kind: kind, projectId: projectId, itemId: itemId,
            parentId: found ? found.parentId : null, item: found ? found.item : null,
            fields: pick(changes, outcome.applied, field => field), userId: userId, writeOptions: await autoValueContext(userId)
        }));
        version = await saveProjectChange({
            projectId: projectId, userId: userId,
            entry: { op: 'update', kind: kind, itemId: itemId, parentId: found ? found.parentId : null, fields: fields }
        });
    }
    return result(projectId, kind, itemId, outcome, { version: version && version.number });
};

// ---------------------------------------------------------------- addItem
export const addItem = async function(userId, projectId, kind, item, options = {}) {
    const definition = kindDefinition(kind);
    check(projectId, String);
    check(item, Match.Where(isPlainObject));
    check(options, Match.ObjectIncluding({ parentId: Match.Optional(String), at: Match.Optional(Match.Integer) }));
    if (definition.parent && !options.parentId) {
        throw new Meteor.Error('invalid-parent', 'A ' + kind + ' item needs its parent (' + definition.parent + ').');
    }
    if (!definition.parent && options.parentId) {
        throw new Meteor.Error('invalid-parent', 'A ' + kind + ' item has no parent.');
    }
    await requireItemEditor(userId, projectId, kind, 'add', null);
    const parentSelector = definition.parent ? { [definition.chain[0] + '.' + definition.parentId]: options.parentId } : {};
    item = Object.assign({}, item, { [definition.id]: Random.id() });
    // Its number: the counter, incremented atomically (two adds at the same
    // moment get two numbers)
    if (definition.counter) {
        const counted = await Projects.rawCollection().findOneAndUpdate(Object.assign({ '_id': projectId }, parentSelector), {
            $inc: { [definition.counter]: 1 }
        }, { returnDocument: 'after', projection: { [definition.counter]: 1 } });
        const doc = counted && counted.lastErrorObject ? counted.value : counted;
        if (!doc) return { status: 'not-found' };
        item[definition.numberField] = doc[definition.counter];
    }
    item = await prepareItem(kind, item, { projectId: projectId, parentId: options.parentId || null, userId: userId });
    const target = definition.parent ? definition.chain[0] + '.$.' + definition.path : definition.path;
    const value = options.at === undefined ? item : { $each: [item], $position: Math.max(0, options.at) };
    let updated;
    try {
        updated = await updateProjectAsync(userId, Object.assign({ '_id': projectId }, parentSelector), { $push: { [target]: value } });
    } catch (error) {
        throw validationError(error);
    }
    if (!updated) return { status: 'not-found' };
    const itemId = item[definition.id];
    await itemChanged({
        op: 'add', kind: kind, projectId: projectId, itemId: itemId, parentId: options.parentId || null,
        item: item, userId: userId, writeOptions: await autoValueContext(userId)
    });
    const version = await saveProjectChange({
        projectId: projectId, userId: userId,
        entry: { op: 'add', kind: kind, itemId: itemId, parentId: options.parentId || null, item: item }
    });
    return { status: 'ok', itemId: itemId, number: definition.numberField ? item[definition.numberField] : undefined, version: version.number };
};

// ---------------------------------------------------------------- removeItem
// options.with (server only, for a product's own method): the items that go
// with this one ([{ kind, itemId }], e.g. OMD's flows and contradictions of a
// deleted activity), a cascade: removed in the same update, each with the
// product's canEditItem and itemChanged, and recorded in the same ONE
// version (its `cascade`: the dependent items removed, as they were). A
// dependent already gone is left out of it. Without `with`, one item and one
// version, as before.
export const removeItem = async function(userId, projectId, kind, itemId, options = {}) {
    const definition = kindDefinition(kind);
    check(projectId, String);
    check(itemId, String);
    check(options, Match.ObjectIncluding({ with: Match.Optional([Match.ObjectIncluding({ kind: String, itemId: String })]) }));
    await requireItemEditor(userId, projectId, kind, 'remove', itemId);
    // The dependents: each once, never the item itself
    const seen = new Set([kind + '\u0000' + itemId]);
    const dependents = [];
    for (const dependent of options.with || []) {
        const key = dependent.kind + '\u0000' + dependent.itemId;
        if (seen.has(key)) continue;
        seen.add(key);
        const dependentDefinition = kindDefinition(dependent.kind);
        // Two kinds in one top-level array (a process and its activities)
        // can't be pulled in one update
        if (dependent.kind !== kind && dependentDefinition.chain[0] === definition.chain[0]) {
            throw new Meteor.Error('invalid-kind', 'A ' + dependent.kind + ' item cannot be removed with a ' + kind + ' item.');
        }
        if (!await canEditItem(userId, projectId, dependent.kind, 'remove', dependent.itemId)) {
            throw new Meteor.Error('not-authorized', 'You cannot change this item.');
        }
        dependents.push({ kind: dependent.kind, itemId: dependent.itemId, definition: dependentDefinition });
    }
    for (const other of dependents) {
        if (other.kind !== kind && dependents.some(d => d.kind !== other.kind && d.definition.chain[0] === other.definition.chain[0])) {
            throw new Meteor.Error('invalid-kind', 'A ' + other.kind + ' item cannot be removed with the others.');
        }
    }
    // One $pull per array: the item, and the dependents of each kind. A $pull
    // needs no validation, and collection2 would run the items' autoValues on
    // its condition (a schema whose id is an autoValue, such as OMD's
    // processes, would then pull nothing): it is written on the raw
    // collection, with the lastUpdated fields set here. The document as it
    // was before the update says what was removed.
    const all = [{ kind: kind, itemId: itemId, definition: definition }].concat(dependents);
    const pull = {};
    const projection = {};
    all.forEach(function({ itemId: id, definition: d }) {
        const target = d.parent ? d.chain[0] + '.$[].' + d.path : d.path;
        pull[target] = pull[target] || { [d.id]: { $in: [] } };
        pull[target][d.id].$in.push(id);
        projection[d.chain[0]] = 1;
    });
    const written = await Projects.rawCollection().findOneAndUpdate({
        '_id': projectId,
        [definition.chain.join('.') + '.' + definition.id]: itemId
    }, {
        $pull: pull,
        $set: await lastUpdatedFields(userId)
    }, { returnDocument: 'before', projection: projection });
    const before = written && written.lastErrorObject ? written.value : written;
    if (!before) return { status: 'not-found' };
    const found = locate(before, definition, itemId);
    if (!found) return { status: 'not-found' };
    const removed = [];
    for (const dependent of dependents) {
        const was = locate(before, dependent.definition, dependent.itemId);
        if (was) removed.push({ kind: dependent.kind, itemId: dependent.itemId, parentId: was.parentId, item: was.item });
    }
    const writeOptions = await autoValueContext(userId);
    await itemChanged({
        op: 'remove', kind: kind, projectId: projectId, itemId: itemId, parentId: found.parentId,
        item: found.item, userId: userId, writeOptions: writeOptions
    });
    for (const r of removed) {
        await itemChanged({
            op: 'remove', kind: r.kind, projectId: projectId, itemId: r.itemId, parentId: r.parentId,
            item: r.item, userId: userId, writeOptions: writeOptions
        });
    }
    const entry = { op: 'remove', kind: kind, itemId: itemId, parentId: found.parentId, item: found.item };
    if (removed.length) entry.cascade = removed;
    const version = await saveProjectChange({ projectId: projectId, userId: userId, entry: entry });
    return { status: 'ok', version: version.number, removed: removed.map(r => ({ kind: r.kind, itemId: r.itemId })) };
};

// ---------------------------------------------------------------- moveItem
// Moves an item to another place in its array, or (nested items) into another
// parent, at `at` (default: the end), changing `fields` with it (the same
// per-field check; e.g. OMD's processId and processTitle). One update: the
// item never exists twice, nor nowhere.
export const moveItem = async function(userId, projectId, kind, itemId, options = {}) {
    const definition = kindDefinition(kind);
    check(projectId, String);
    check(itemId, String);
    check(options, Match.ObjectIncluding({ parentId: Match.Optional(String), at: Match.Optional(Match.Integer), fields: Match.Optional(Object) }));
    const changes = options.fields || {};
    if (Object.keys(changes).length) {
        checkChanges(changes, definition.fields.filter(field => field !== definition.id));
    }
    if (!definition.parent && options.parentId) {
        throw new Meteor.Error('invalid-parent', 'A ' + kind + ' item has no parent.');
    }
    await requireItemEditor(userId, projectId, kind, 'move', itemId);
    const changed = Object.keys(changes).filter(field => !sameValue(changes[field].from, changes[field].to));
    // The new values, validated against the item's schema
    const set = {};
    changed.forEach(function(field) {
        if (isEmpty(changes[field].to)) {
            throw new Meteor.Error('invalid-field', 'A move cannot empty ' + field + '.');
        }
        set[field] = changes[field].to;
    });
    if (changed.length) {
        try {
            definition.schema.validate({ $set: set }, { modifier: true });
        } catch (error) {
            throw validationError(error);
        }
    }
    const found = await findItem(projectId, kind, itemId);
    if (!found) return { status: 'not-found' };
    const parentId = definition.parent ? (options.parentId || found.parentId) : null;
    const username = (await autoValueContext(userId)).extendAutoValueContext.username;
    const id = definition.id;
    const literal = value => ({ $literal: value });
    // The list without the item, with the item at `at`
    const insert = function(rest, item) {
        if (options.at === undefined) return { $concatArrays: [rest, [item]] };
        if (options.at <= 0) return { $concatArrays: [[item], rest] };
        return { $concatArrays: [{ $slice: [rest, options.at] }, [item], { $slice: [rest, options.at, 1000000] }] };
    };
    const setFields = Object.fromEntries(Object.keys(set).map(k => [k, literal(set[k])]));
    const without = input => ({ $filter: { input: { $ifNull: [input, []] }, as: 'x', cond: { $ne: ['$$x.' + id, literal(itemId)] } } });
    let pipeline;
    if (!definition.parent) {
        const path = '$' + definition.path;
        pipeline = [{ $set: { [definition.path]: { $let: {
            vars: { item: { $mergeObjects: [{ $arrayElemAt: [{ $filter: { input: path, as: 'x', cond: { $eq: ['$$x.' + id, literal(itemId)] } } }, 0] }, setFields] } },
            in: insert(without(path), '$$item')
        } } } }];
    } else {
        const [top, sub] = definition.chain;
        const all = { $reduce: { input: '$' + top, initialValue: [], in: { $concatArrays: ['$$value', { $ifNull: ['$$this.' + sub, []] }] } } };
        pipeline = [{ $set: { [top]: { $let: {
            vars: { item: { $mergeObjects: [{ $arrayElemAt: [{ $filter: { input: all, as: 'x', cond: { $eq: ['$$x.' + id, literal(itemId)] } } }, 0] }, setFields] } },
            in: { $map: { input: '$' + top, as: 'p', in: { $cond: [
                { $eq: ['$$p.' + definition.parentId, literal(parentId)] },
                { $mergeObjects: ['$$p', { [sub]: insert(without('$$p.' + sub), '$$item') }] },
                { $cond: [
                    { $in: [literal(itemId), { $ifNull: ['$$p.' + sub + '.' + id, []] }] },
                    { $mergeObjects: ['$$p', { [sub]: without('$$p.' + sub) }] },
                    '$$p'
                ] }
            ] } } }
        } } } }];
    }
    pipeline.push({ $set: { lastUpdatedAt: '$$NOW', lastUpdatedBy: literal(username), lastUpdatedByID: literal(userId) } });
    const itemConditions = {};
    changed.forEach(field => conditions(field, changes[field].from, itemConditions));
    const selector = Object.assign({ '_id': projectId }, itemSelector(definition, itemId, itemConditions));
    if (definition.parent) {
        selector[definition.chain[0] + '.' + definition.parentId] = parentId;
    }
    const written = await Projects.rawCollection().updateOne(selector, pipeline);
    if (!written.matchedCount) {
        const now = await findItem(projectId, kind, itemId);
        if (!now) return { status: 'not-found' };
        if (definition.parent) {
            const parentThere = await Projects.findOneAsync({ '_id': projectId, [definition.chain[0] + '.' + definition.parentId]: parentId }, { fields: { _id: 1 } });
            if (!parentThere) return { status: 'not-found' };
        }
        const conflicts = {};
        changed.forEach(function(field) {
            if (!sameValue(now.item[field], changes[field].from)) {
                conflicts[field] = { from: changes[field].from, to: changes[field].to, current: now.item[field] === undefined ? null : now.item[field] };
            }
        });
        return result(projectId, kind, itemId, { applied: [], conflicts: conflicts }, { moved: false });
    }
    const after = await findItem(projectId, kind, itemId);
    const move = { from: { parentId: found.parentId, index: found.index }, to: { parentId: after ? after.parentId : parentId, index: after ? after.index : null } };
    const fields = withDerived(pick(changes, changed), await itemChanged({
        op: 'move', kind: kind, projectId: projectId, itemId: itemId, parentId: move.to.parentId,
        item: after ? after.item : null, fields: pick(changes, changed), from: move.from, to: move.to,
        userId: userId, writeOptions: await autoValueContext(userId)
    }));
    const version = await saveProjectChange({
        projectId: projectId, userId: userId,
        entry: { op: 'move', kind: kind, itemId: itemId, parentId: move.to.parentId, from: move.from, to: move.to, fields: fields }
    });
    return { status: 'ok', moved: true, applied: changed, conflicts: {}, version: version.number };
};

// ---------------------------------------------------------------- updateProjectFields
// The project's own fields (title, description, release, license and the
// product's editableProjectFields), with the same per-field check.
// options.fields (server only, for a product's own method): the fields this
// call may change instead, e.g. the template's notes (tplEditNotes).
export const updateProjectFields = async function(userId, projectId, changes, options = {}) {
    check(projectId, String);
    checkChanges(changes, options.fields || editableProjectFields());
    await requireProjectEditor(userId, projectId);
    const outcome = await compareAndSet(changes, async function() {
        return Projects.findOneAsync({ '_id': projectId }, { fields: Object.fromEntries(Object.keys(changes).map(f => [f, 1])) });
    }, async function(fields) {
        const selector = { '_id': projectId };
        fields.forEach(field => conditions(field, changes[field].from, selector));
        try {
            return await updateProjectAsync(userId, selector, fieldsModifier('', changes, fields));
        } catch (error) {
            throw validationError(error);
        }
    });
    if (outcome.notFound) return { status: 'not-found' };
    let version = null;
    if (outcome.applied.length) {
        version = await saveProjectChange({
            projectId: projectId, userId: userId,
            entry: { op: 'update', kind: 'project', itemId: null, fields: pick(changes, outcome.applied) }
        });
    }
    return result(projectId, 'project', null, outcome, { version: version && version.number });
};

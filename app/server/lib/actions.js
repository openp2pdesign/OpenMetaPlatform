// The list of a project's actions: who or what did what, on what, and when
// (docs/platform/ACTIONS.md describes the format). It is built again each time
// from what the platform already keeps, and never stored:
// - the versions (projectVersions): created, edited, moved, deleted;
// - the invitation records (server/lib/project_invitations.js): invited, removed;
// - the discussions' messages (server/lib/action_messages.js): commented.
//
// Every action is made by action(), below, key by key: a text, a title, a value
// of a field, an e-mail or an address never gets in. Fields are named, never
// shown.
import { Projects } from '../../lib/collections/projects.js';
import { ProjectVersions } from '../../lib/collections/project_versions.js';
import { InvitedUsersToProjects } from '../../lib/collections/invited_users_to_projects.js';
import { ProjectInvitations } from './project_invitations.js';
import { readMessages } from './action_messages.js';
import { personCodes } from './action_codes.js';
import { COALESCE_MS } from './versions.js';
import { productItems } from '../../lib/product.js';
import { productActions, editableProjectFields } from '../product.js';

const PLATFORM = { kind: 'system', id: 'platform' };
const person = id => ({ kind: 'person', id: id || null });
const system = by => ({ kind: 'system', id: by });

const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const isEmpty = value => value === null || value === undefined || value === '' || (Array.isArray(value) && !value.length);
const getPath = (doc, path) => path.split('.').reduce((value, key) => isEmpty(value) ? undefined : value[key], doc);

// One action, without its project and date (see build)
const action = function(id, actor, verb, object, more = {}) {
    const made = {
        id: id,
        actor: actor,
        verb: verb,
        object: object,
        about: more.about || null,
        replyTo: more.replyTo || null,
        mentions: more.mentions || [],
        causedBy: more.causedBy || null
    };
    if (verb === 'edited') {
        made.fields = more.fields || [];
        made.saves = more.saves || 1;
    }
    return made;
};

// ------------------------------------------------- versions stored as a diff
// (editProject's changes, and every version from before platform 0.4: the
// deep-diff of the whole project, a JSON string). It names the items of an
// array by their place, not their id, so only this is read:
// - the project's own fields that changed;
// - the items added or deleted: the ids that are only on the new side, or only
//   on the old side. (When an item is deleted from the middle of an array the
//   ones after it move up, and the diff shows all of them as changed: their
//   ids are on both sides.)
// - any other change inside an array of items: the array's name, as a field of
//   the project.

// Not the project's content: ids and dates, who edited it, the history, the
// links to the discussions, the items' counters
const counters = Object.keys(productItems).map(kind => productItems[kind].counter).filter(Boolean);
const isIgnored = field => /^(lastUpdated|versions|created(By|At))/.test(field) ||
    ['_id', 'users', 'discussions'].includes(field) || counters.includes(field);

// The changes of a diff, [{ path, before, after }], or null if unreadable
const readDiff = function(text) {
    let entries;
    try {
        entries = JSON.parse(text);
    } catch (error) {
        return null;
    }
    if (!Array.isArray(entries)) return null;
    const changes = [];
    for (const entry of entries) {
        if (!isObject(entry) || !Array.isArray(entry.path) || !entry.path.length) return null;
        // 'A': one element of an array was added or removed
        const change = entry.kind === 'A' ? entry.item || {} : entry;
        const path = (entry.kind === 'A' ? entry.path.concat(entry.index) : entry.path).map(String);
        changes.push({ path: path, before: change.lhs, after: change.rhs });
    }
    return changes;
};

// The kind of item whose id is at this path (['flows', '2', 'id']), or null
const kindOfIdPath = path => Object.keys(productItems).find(function(kind) {
    const { chain, id } = productItems[kind];
    return path.length === chain.length * 2 + 1 && path[path.length - 1] === id &&
        chain.every((name, i) => path[i * 2] === name && /^\d+$/.test(path[i * 2 + 1]));
}) || null;

// Calls found(kind, id) for every item in a value that is at this path
const findItems = function(path, value, found) {
    if (typeof value === 'string') {
        const kind = kindOfIdPath(path);
        if (kind) found(kind, value);
    } else if (value !== null && typeof value === 'object') {
        Object.keys(value).forEach(key => findItems(path.concat(key), value[key], found));
    }
};

// The items on one side of a diff ('before' or 'after'): Map id -> kind
const itemsOfSide = function(changes, side) {
    const items = new Map();
    changes.forEach(change => findItems(change.path, change[side], (kind, id) => items.set(id, kind)));
    return items;
};

// -------------------------------------------------------- one version's actions
const versionId = version => typeof version.id === 'string' && /^[A-Za-z0-9]+$/.test(version.id) ? version.id : 'v' + version.number;

const object = (kind, id) => ({ kind: productActions.nameOf(kind), id: id });

const actionsOfDiff = function(version, project) {
    const id = versionId(version);
    const actor = person(version.updatedAtByID);
    const changes = readDiff(version.diff);
    if (version.number === 1) {
        // The creation, and what the platform wrote in the new project
        const actions = [action(id, actor, 'created', project)];
        const fields = Array.from(new Set((changes || []).filter(c => !isEmpty(c.after)).map(c => c.path[0]))).filter(f => !isIgnored(f));
        if (fields.length) actions.push(action(id + ':start', PLATFORM, 'edited', project, { fields: fields, causedBy: id }));
        return actions;
    }
    // Unreadable: something changed, nobody knows what
    if (!changes) return [action(id, actor, 'edited', project)];
    const content = changes.filter(change => !isIgnored(change.path[0]));
    const before = itemsOfSide(content, 'before');
    const after = itemsOfSide(content, 'after');
    const actions = [];
    const explained = new Set();
    after.forEach(function(kind, itemId) {
        if (before.has(itemId)) return;
        explained.add(productItems[kind].chain[0]);
        actions.push(action(id + ':created:' + itemId, actor, 'created', object(kind, itemId)));
    });
    before.forEach(function(kind, itemId) {
        if (after.has(itemId)) return;
        explained.add(productItems[kind].chain[0]);
        actions.push(action(id + ':deleted:' + itemId, actor, 'deleted', object(kind, itemId)));
    });
    const fields = Array.from(new Set(content.map(change => change.path[0]))).filter(field => !explained.has(field));
    if (fields.length) actions.unshift(action(id, actor, 'edited', project, { fields: fields }));
    return actions;
};

const actionsOfVersion = function(version, project) {
    if (!version.op) return actionsOfDiff(version, project);
    const id = versionId(version);
    const { kind, op } = version;
    const actor = person(version.updatedAtByID);
    const target = kind === 'project' ? project : object(kind, version.itemId);
    // What the system did because of it, one action for each part of the system
    const automatic = function(fieldsBy, saves) {
        return Array.from(fieldsBy).map(([by, fields]) => action(id + ':' + by, system(by), 'edited', target, { fields: fields, saves: saves, causedBy: id }));
    };
    const group = function(entries) {
        const groups = new Map();
        entries.forEach(({ field, by }) => groups.set(by, (groups.get(by) || []).concat(field)));
        return groups;
    };
    if (op === 'add') {
        const filled = productActions.automaticFields(kind, 'add').filter(({ field }) => !isEmpty(getPath(version.item, field)));
        return [action(id, actor, 'created', target)].concat(automatic(group(filled), 1));
    }
    if (op === 'move') return [action(id, actor, 'moved', target)];
    if (op === 'remove') {
        return [action(id, actor, 'deleted', target)].concat((version.cascade || []).map(dependent =>
            action(id + ':deleted:' + dependent.itemId, PLATFORM, 'deleted', object(dependent.kind, dependent.itemId), { causedBy: id })));
    }
    // An update. (A version writes a path with "/": server/lib/items.js)
    const saves = version.edits || 1;
    const fields = Object.keys(version.fields || {}).map(key => key.replace(/\//g, '.'))
        .map(field => ({ field: field, by: productActions.automaticBy(kind, 'update', field) }));
    const byPerson = fields.filter(entry => !entry.by);
    // Only automatic fields: nothing here made the system fill them in, so the
    // person wrote them
    if (!byPerson.length) return [action(id, actor, 'edited', target, { fields: fields.map(entry => entry.field), saves: saves })];
    return [action(id, actor, 'edited', target, { fields: byPerson.map(entry => entry.field), saves: saves })]
        .concat(automatic(group(fields.filter(entry => entry.by)), saves));
};

// ------------------------------------------------------------------ the whole
// The kind of every item the project has or ever had: Map id -> kind
const kindsOfItems = function(project, versions) {
    const kinds = new Map();
    const add = (kind, id) => id && Object.prototype.hasOwnProperty.call(productItems, kind) && kinds.set(id, kind);
    versions.forEach(function(version) {
        if (version.op) {
            add(version.kind, version.itemId);
            (version.cascade || []).forEach(dependent => add(dependent.kind, dependent.itemId));
        } else {
            (readDiff(version.diff) || []).forEach(change => [change.before, change.after].forEach(value => findItems(change.path, value, add)));
        }
    });
    Object.keys(project).forEach(field => findItems([field], project[field], add));
    return kinds;
};

// Adds a person to a Map of id -> the username recorded with what they did
const addPerson = function(recorded, id, username) {
    if (typeof id === 'string' && id && !recorded.get(id)) recorded.set(id, typeof username === 'string' && username ? username : null);
};

// The project's people as recorded in it: its owner, the invited ones, and
// whoever changed it, invited or was invited (the authors of its messages are
// added by build)
const peopleOf = async function(project, versions, invitations) {
    const recorded = new Map();
    const add = (id, username) => addPerson(recorded, id, username);
    add(project.createdByID, project.createdBy);
    versions.forEach(version => add(version.updatedAtByID, version.updatedAtBy));
    invitations.forEach(function(record) {
        add(record.byUserId);
        add(record.userId);
    });
    const invited = await InvitedUsersToProjects.findOneAsync({ projectId: project._id });
    ((invited && invited.users) || []).forEach(user => add(user.userId, user.username));
    return recorded;
};

// The accounts that exist: Map id -> username
const accountsOf = async function(ids) {
    const users = await Meteor.users.find({ _id: { $in: ids } }, { fields: { username: 1 } }).fetchAsync();
    return new Map(users.map(user => [user._id, user.username || null]));
};

// The actions of a project, oldest first, with real ids; and its people
const build = async function(projectId, now) {
    const projectDoc = await Projects.findOneAsync({ _id: projectId });
    if (!projectDoc) throw new Meteor.Error('not-found', 'There is no such project.');
    const project = { kind: 'project', id: projectId };
    const versions = await ProjectVersions.find({ projectId: projectId }, { sort: { number: 1 } }).fetchAsync();
    const invitations = await ProjectInvitations.find({ projectId: projectId }).fetchAsync();
    const recorded = await peopleOf(projectDoc, versions, invitations);

    // What happened: { date, rank, number, actions }. The actions of one
    // event stay together, the cause first
    const events = [];
    const event = function(date, rank, number, actions) {
        // (A date that can't be read: before 0.4 nothing guaranteed it)
        if (actions.length && date instanceof Date && !isNaN(date)) events.push({ date: date, rank: rank, number: number, actions: actions });
    };
    // A version changed in the last minute can still merge with the next save
    versions.filter(version => now - version.updatedAt > COALESCE_MS)
        .forEach(version => event(version.updatedAt, 0, version.number, actionsOfVersion(version, project)));
    invitations.forEach(record => event(record.date, 1, record.position, [action(record._id, person(record.byUserId), record.action, person(record.userId))]));

    // The names to look for in the messages: the account's, or for a deleted
    // account the one recorded, unless someone else has it now
    const messages = await readMessages(projectId, async function(authors) {
        authors.forEach(({ id, username }) => addPerson(recorded, id, username));
        const accounts = await accountsOf(Array.from(recorded.keys()));
        const taken = new Set(accounts.values());
        return new Map(Array.from(recorded).map(([id, username]) => [id, accounts.get(id) || (taken.has(username) ? null : username)]));
    });
    const kinds = kindsOfItems(projectDoc, versions);
    const about = function(attachedTo) {
        if (attachedTo === 'project') return project;
        if (kinds.has(attachedTo)) return object(kinds.get(attachedTo), attachedTo);
        const fields = ['title', 'description', 'release', 'license'].concat(editableProjectFields);
        return fields.includes(attachedTo) ? { kind: 'field', id: attachedTo } : null;
    };
    messages.forEach((message, index) => event(message.date, 2, index, [
        action(message.id, person(message.authorId), 'commented', { kind: 'discussion', id: message.discussionId }, {
            about: about(message.attachedTo),
            replyTo: message.replyTo,
            mentions: message.mentions
        })
    ]));

    events.sort((a, b) => a.date - b.date || a.rank - b.rank || a.number - b.number);
    const actions = [];
    events.forEach(({ date, actions: made }) => made.forEach(function({ id, ...rest }) {
        actions.push({ id: id, date: date.toISOString(), project: projectId, ...rest });
    }));

    // Everyone in the list, in the order they appear, then the other people
    const ids = new Set();
    actions.forEach(function(made) {
        [made.actor, made.object].filter(who => who.kind === 'person' && who.id).forEach(who => ids.add(who.id));
        made.mentions.forEach(id => ids.add(id));
    });
    recorded.forEach((username, id) => ids.add(id));
    const all = await accountsOf(Array.from(ids));
    return { actions: actions, people: Array.from(ids).map(id => ({ id: id, username: all.get(id) || null })) };
};

const header = (projectId, now, pseudonyms) => ({
    format: 'openmeta-actions',
    formatVersion: '0.1',
    source: 'OpenMetaPlatform',
    project: projectId,
    generatedAt: now.toISOString(),
    pseudonyms: pseudonyms
});

// The list with codes, and who they are, for the server only (the networks,
// server/network_methods.js): { list, people: Map of code -> id, codeOf(id) }.
// people and codeOf must never leave the server.
export const projectActionsWithCodes = async function(projectId) {
    const now = new Date();
    const built = await build(projectId, now);
    const code = await personCodes(projectId);
    const coded = who => who.kind === 'person' ? person(code(who.id)) : who;
    return {
        list: Object.assign(header(projectId, now, true), {
            actions: built.actions.map(made => Object.assign({}, made, {
                actor: coded(made.actor),
                object: coded(made.object),
                mentions: made.mentions.map(code)
            }))
        }),
        people: new Map(built.people.map(({ id }) => [code(id), id])),
        codeOf: code
    };
};

// The export (the exportProjectActions method, server/action_methods.js),
// plain JSON. people: 'codes' (each person a code, no username anywhere) or
// 'full' (the real ids, and the list of the people's usernames). The caller
// checks the permission.
export const projectActions = async function(projectId, people = 'codes') {
    if (people !== 'full') return (await projectActionsWithCodes(projectId)).list;
    const now = new Date();
    const built = await build(projectId, now);
    return Object.assign(header(projectId, now, false), { people: built.people, actions: built.actions });
};

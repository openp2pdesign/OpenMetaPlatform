// defineProduct's optional `actions` (server.js): what the list of a
// project's actions (server/lib/actions.js, docs/platform/ACTIONS.md) must
// know about the product.
//   actions: {
//       kinds: { activities: 'activity', flows: 'flow' },
//       automatic: [
//           { kind: 'contradictions', fields: ['level'], by: 'platform', on: ['add', 'update'] },
//           { kind: 'activities', fields: ['location.latitude'], by: 'google-geocoding', on: ['update'] }
//       ]
//   }
// - kinds: what one item of a kind is called in the list (default: the kind);
// - automatic: the fields of an item that the server fills in by itself, not
//   the person: `by` which part of the system (the action's actor), `on` when
//   (when the item is added, or when it is updated). A field is a field of
//   the item, or a path into one; it includes everything inside it.
const KIND = /^[A-Za-z][A-Za-z0-9_]*$/;
const NAME = /^[a-z][a-z0-9_-]*$/;
const FIELD = /^[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_][A-Za-z0-9_]*){0,2}$/;
const OPERATIONS = ['add', 'update'];
// The kinds the platform itself uses in the list
const RESERVED = ['project', 'person', 'system', 'discussion', 'field'];

const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const fail = function(where, message) {
    throw new Error('defineProduct (' + where + '): ' + message);
};
const checkKeys = function(where, object, allowed) {
    Object.keys(object).forEach(function(key) {
        if (!allowed.includes(key)) fail(where, 'unknown key "' + key + '" (allowed: ' + allowed.join(', ') + ')');
    });
};

// The shape (defineProduct)
export const checkActions = function(actions) {
    if (!isObject(actions)) fail('actions', 'must be an object { kinds, automatic }');
    checkKeys('actions', actions, ['kinds', 'automatic']);
    if (actions.kinds !== undefined) {
        if (!isObject(actions.kinds)) fail('actions.kinds', 'must be an object { kind: name }');
        Object.keys(actions.kinds).forEach(function(kind) {
            const name = actions.kinds[kind];
            if (typeof name !== 'string' || !NAME.test(name)) fail('actions.kinds', kind + ' must be a name (small letters, digits, _ -)');
            if (RESERVED.includes(name)) fail('actions.kinds', '"' + name + '" is the platform\'s');
        });
    }
    if (actions.automatic !== undefined) {
        if (!Array.isArray(actions.automatic)) fail('actions.automatic', 'must be an array of { kind, fields, by, on }');
        actions.automatic.forEach(function(entry, index) {
            const where = 'actions.automatic[' + index + ']';
            if (!isObject(entry)) fail(where, 'must be an object { kind, fields, by, on }');
            checkKeys(where, entry, ['kind', 'fields', 'by', 'on']);
            if (typeof entry.kind !== 'string' || !KIND.test(entry.kind)) fail(where, 'kind must be an item kind');
            if (!Array.isArray(entry.fields) || !entry.fields.length || !entry.fields.every(f => typeof f === 'string' && FIELD.test(f))) {
                fail(where, 'fields must be an array of field names (or paths, "location.latitude")');
            }
            if (typeof entry.by !== 'string' || !NAME.test(entry.by)) fail(where, 'by must be a name (small letters, digits, _ -)');
            if (!Array.isArray(entry.on) || !entry.on.length || !entry.on.every(op => OPERATIONS.includes(op))) {
                fail(where, 'on must be an array with "add", "update" or both');
            }
        });
    }
};

// The declaration against the product's items ({ kind: { fields } }; without
// `fields`, as in scripts/check-product.js, only the kinds are checked).
// Returns { nameOf(kind), automaticBy(kind, op, field) -> by or null,
// automaticFields(kind, op) }
export const resolveActions = function(actions, items) {
    const kinds = (actions && actions.kinds) || {};
    const automatic = (actions && actions.automatic) || [];
    const requireKind = function(where, kind) {
        if (!Object.prototype.hasOwnProperty.call(items || {}, kind)) fail(where, 'there is no item kind "' + kind + '" in both.js\'s items');
    };
    Object.keys(kinds).forEach(kind => requireKind('actions.kinds', kind));
    automatic.forEach(function(entry, index) {
        const where = 'actions.automatic[' + index + ']';
        requireKind(where, entry.kind);
        const fields = items[entry.kind].fields;
        entry.fields.forEach(function(field) {
            if (fields && !fields.includes(field.split('.')[0])) fail(where, 'the items of ' + entry.kind + ' have no field "' + field + '"');
        });
    });
    const nameOf = function(kind) {
        if (Object.prototype.hasOwnProperty.call(kinds, kind)) return kinds[kind];
        // An undeclared kind that has one of the platform's names
        return RESERVED.includes(kind) ? 'item-' + kind : kind;
    };
    const names = Object.keys(items || {}).map(nameOf);
    names.forEach(function(name, index) {
        if (names.indexOf(name) !== index) fail('actions.kinds', 'two item kinds are called "' + name + '"');
    });
    return {
        nameOf: nameOf,
        automaticBy: function(kind, op, field) {
            const entry = automatic.find(e => e.kind === kind && e.on.includes(op) && e.fields.some(f => field === f || field.startsWith(f + '.')));
            return entry ? entry.by : null;
        },
        // The declared automatic fields of a kind for an operation: [{ field, by }]
        automaticFields: (kind, op) => automatic.filter(e => e.kind === kind && e.on.includes(op))
            .reduce((all, e) => all.concat(e.fields.map(field => ({ field: field, by: e.by }))), [])
    };
};

// defineProduct({...}): how a product declares what it gives the platform.
// Each of the product's entry files ends with
//     export default defineProduct({ ... });
// with the keys of its side (below). The declaration is checked when it is
// made, at startup: an unknown key (a typo), a key in the wrong file or a value
// of the wrong type throws, instead of a default silently taking over. The
// platform's loaders (lib/product.js, server/product.js, client/product.js)
// then check that each file declared only its own keys.
import { tokenVariables } from './tokens.js';
import { markProblem } from './brand_mark.js';
import { checkActions } from './product_actions.js';

const DEFINITION = Symbol('product definition');

const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const isString = value => typeof value === 'string';
const isStringOrNull = value => value === null || isString(value);
const isFunction = value => typeof value === 'function';
const isArrayOf = test => value => Array.isArray(value) && value.every(test);

// Settings: the platform's own fields are TOS and privacy (lib/settings.js)
const SETTINGS_KEY = /^[A-Za-z][A-Za-z0-9_]*$/;
const SETTINGS_TYPES = ['text', 'textarea'];

// Throws an Error that names the product file and the key
const fail = function(where, message) {
    throw new Error('defineProduct (' + where + '): ' + message);
};

const checkKeys = function(where, object, allowed, required) {
    Object.keys(object).forEach(function(key) {
        if (!allowed.includes(key)) {
            fail(where, 'unknown key "' + key + '" (allowed: ' + allowed.join(', ') + ')');
        }
    });
    (required || []).forEach(function(key) {
        if (!(key in object)) {
            fail(where, 'missing "' + key + '"');
        }
    });
};

const checkBrand = function(brand) {
    if (!isObject(brand)) fail('brand', 'must be an object');
    checkKeys('brand', brand, ['name', 'title', 'description', 'mark', 'logo', 'headTags'], ['name', 'title', 'description']);
    ['name', 'title', 'description'].forEach(function(key) {
        if (!isString(brand[key])) fail('brand', key + ' must be a string');
    });
    // The mark, shown before the name and the title (lib/brand_mark.js)
    if (brand.mark !== undefined) {
        const problem = markProblem(brand.mark);
        if (problem) fail('brand', 'mark ' + problem);
    }
    if (brand.logo !== undefined) {
        if (!isObject(brand.logo)) fail('brand', 'logo must be an object { small, large }');
        checkKeys('brand.logo', brand.logo, ['small', 'large']);
        Object.keys(brand.logo).forEach(function(key) {
            if (!isString(brand.logo[key])) fail('brand', 'logo.' + key + ' must be a URL');
        });
    }
    if (brand.headTags !== undefined && !isArrayOf(isString)(brand.headTags)) {
        fail('brand', 'headTags must be an array of strings (HTML)');
    }
};

const checkSettingsFields = function(fields) {
    if (!Array.isArray(fields)) fail('settingsFields', 'must be an array');
    const seen = [];
    fields.forEach(function(field, index) {
        const where = 'settingsFields[' + index + ']';
        if (!isObject(field)) fail(where, 'must be an object');
        checkKeys(where, field, ['key', 'label', 'type', 'secret', 'link'], ['key', 'label', 'type', 'secret']);
        if (!isString(field.key) || !SETTINGS_KEY.test(field.key)) fail(where, 'key must be a word (letters, digits, _)');
        if (['TOS', 'privacy', '_id'].includes(field.key)) fail(where, 'key "' + field.key + '" is the platform\'s');
        if (seen.includes(field.key)) fail(where, 'key "' + field.key + '" is declared twice');
        seen.push(field.key);
        if (!isString(field.label)) fail(where, 'label must be an i18n key');
        if (!SETTINGS_TYPES.includes(field.type)) fail(where, 'type must be one of ' + SETTINGS_TYPES.join(', '));
        if (typeof field.secret !== 'boolean') fail(where, 'secret must be true or false');
        if (field.link !== undefined) {
            if (!isObject(field.link)) fail(where, 'link must be an object { url, label, icon }');
            checkKeys(where + '.link', field.link, ['url', 'label', 'icon'], ['url', 'label']);
            ['url', 'label'].concat(field.link.icon === undefined ? [] : ['icon']).forEach(function(key) {
                if (!isString(field.link[key])) fail(where, 'link.' + key + ' must be a string');
            });
        }
    });
};

// The forms of the product's items in the shell's Details tab, by item kind:
//   itemForms: { notes: { fields: [{ name: 'title', label: 'tpl_note_title' },
//                                  { name: 'text', label: 'tpl_note_text', long: true }] } }
// label: an i18n key; long: a text of several lines. client/product.js checks
// the kinds and the field names against both.js's items
const checkItemForms = function(forms) {
    if (!isObject(forms)) fail('projectPage', 'itemForms must be an object { kind: { fields } }');
    Object.keys(forms).forEach(function(kind) {
        const where = 'projectPage.itemForms.' + kind;
        if (!isObject(forms[kind])) fail(where, 'must be an object { fields }');
        checkKeys(where, forms[kind], ['fields'], ['fields']);
        if (!Array.isArray(forms[kind].fields) || !forms[kind].fields.length) fail(where, 'fields must be an array of { name, label }');
        forms[kind].fields.forEach(function(field, index) {
            const at = where + '.fields[' + index + ']';
            if (!isObject(field)) fail(at, 'must be an object { name, label }');
            checkKeys(at, field, ['name', 'label', 'long'], ['name', 'label']);
            if (!isString(field.name)) fail(at, 'name must be a field of the item');
            if (!isString(field.label)) fail(at, 'label must be a string (an i18n key)');
            if (field.long !== undefined && typeof field.long !== 'boolean') fail(at, 'long must be true or false');
        });
    });
};

const TAB_KEYS = ['id', 'title', 'icon', 'template', 'order'];
// i18n keys, for the shell: label, the view's name in the sidebar (default: the title); short, a shorter one under its
// icon in the tablet's rail, 72px wide (default: the label); help, what the Details tab says in that view
const TAB_OPTIONAL = ['label', 'short', 'help'];
// slug: the view's name in the address, ?view=<slug> (default: the id without `view-`, lib/project_views.js)
const TAB_SLUG = /^[a-z0-9][a-z0-9-]*$/;
const checkProjectPage = function(page) {
    if (!isObject(page)) fail('projectPage', 'must be an object');
    checkKeys('projectPage', page, ['tabs', 'visualization', 'info', 'events', 'subscriptions', 'itemForms']);
    if (page.tabs !== undefined) {
        if (!Array.isArray(page.tabs)) fail('projectPage', 'tabs must be an array');
        page.tabs.forEach(function(tab, index) {
            const where = 'projectPage.tabs[' + index + ']';
            if (!isObject(tab)) fail(where, 'must be an object');
            checkKeys(where, tab, TAB_KEYS.concat(TAB_OPTIONAL, 'slug'), TAB_KEYS);
            TAB_OPTIONAL.forEach(function(key) {
                if (tab[key] !== undefined && !isString(tab[key])) fail(where, key + ' must be a string (an i18n key)');
            });
            ['id', 'title', 'icon', 'template'].forEach(function(key) {
                if (!isString(tab[key])) fail(where, key + ' must be a string' + (key === 'title' ? ' (an i18n key)' : ''));
            });
            if (typeof tab.order !== 'number') fail(where, 'order must be a number');
            if (tab.slug !== undefined && (!isString(tab.slug) || !TAB_SLUG.test(tab.slug))) fail(where, 'slug must be lowercase letters, digits and -');
        });
    }
    ['visualization', 'info'].forEach(function(key) {
        if (page[key] !== undefined && !isStringOrNull(page[key])) fail('projectPage', key + ' must be a template name or null');
    });
    if (page.events !== undefined && !isObject(page.events)) fail('projectPage', 'events must be an event map (an object)');
    if (page.subscriptions !== undefined && !isArrayOf(isString)(page.subscriptions)) {
        fail('projectPage', 'subscriptions must be an array of publication names');
    }
    if (page.itemForms !== undefined) checkItemForms(page.itemForms);
};

const checkPages = function(pages) {
    if (!isObject(pages)) fail('pages', 'must be an object');
    checkKeys('pages', pages, ['home', 'help']);
    Object.keys(pages).forEach(function(key) {
        if (!isStringOrNull(pages[key])) fail('pages', key + ' must be a template name or null');
    });
};

// The product's item arrays (platform 0.4): the arrays of the project
// document whose items the platform's item operations change one at a time
// (addItem, updateItem, removeItem, moveItem: server/lib/items.js).
//   items: {
//       processes:  { path: 'processes', label: 'title' },
//       activities: { path: 'activities', parent: 'processes',
//                     counter: 'activitiesCount', numberField: 'number', label: 'title' },
//       flows:      { path: 'flows' }
//   }
// - path: the array's field: a field of projectFields (an Array of objects),
//   or, with parent, a field of the parent's items;
// - parent (optional): another declared kind, itself not nested (one level of
//   nesting at most);
// - id (optional, default 'id'): the items' id field;
// - counter and numberField (optional, together): a Number field of
//   projectFields, incremented atomically by each addItem, whose new value is
//   written in the new item's numberField;
// - label (optional): the field that names an item (the chat, the version
//   list);
// - name (optional): what one item is called, for people (the chat dock's
//   title, "Activity: <label>"); default: the kind.
// Here: the shape, and the top-level fields against projectFields; at startup
// lib/product.js also checks the nested ones against the project schema.
const ITEM_KEY = /^[A-Za-z][A-Za-z0-9_]*$/;
export const checkItems = function(items, projectFields) {
    if (!isObject(items)) fail('items', 'must be an object { kind: { path, ... } }');
    const fields = projectFields || {};
    Object.keys(items).forEach(function(kind) {
        const where = 'items.' + kind;
        const item = items[kind];
        if (!ITEM_KEY.test(kind) || kind === 'project') fail(where, 'the kind must be a word (letters, digits, _), not "project"');
        if (!isObject(item)) fail(where, 'must be an object { path, ... }');
        checkKeys(where, item, ['path', 'parent', 'id', 'counter', 'numberField', 'label', 'name'], ['path']);
        if (item.name !== undefined && (!isString(item.name) || !item.name.trim())) fail(where, 'name must be a non-empty string');
        ['path', 'parent', 'id', 'counter', 'numberField', 'label'].forEach(function(key) {
            if (item[key] !== undefined && (!isString(item[key]) || !ITEM_KEY.test(item[key]))) {
                fail(where, key + ' must be a field name (letters, digits, _; no dots)');
            }
        });
        if (item.parent !== undefined) {
            const parent = items[item.parent];
            if (!parent) fail(where, 'parent "' + item.parent + '" is not a declared item kind');
            if (parent.parent !== undefined) fail(where, 'parent "' + item.parent + '" is itself nested: one level of nesting at most');
        } else {
            const field = fields[item.path];
            if (!field || field.type !== Array) fail(where, 'path "' + item.path + '" must be an Array field of projectFields');
        }
        if ((item.counter === undefined) !== (item.numberField === undefined)) {
            fail(where, 'counter and numberField go together');
        }
        if (item.counter !== undefined) {
            const counter = fields[item.counter];
            if (!counter || counter.type !== Number) fail(where, 'counter "' + item.counter + '" must be a Number field of projectFields');
        }
    });
};

// Server hooks of the item operations (server/lib/items.js), each optional:
// canEditItem(userId, projectId, kind, op, itemId) -> boolean (after the
// platform's editor check), prepareItem(kind, item, context) -> item (before
// an add is written), prepareChanges(kind, itemId, changes, context) ->
// changes (before an update is written), itemChanged(change) (after each item write, in the same
// operation, before the version: to keep the product's copy collections in
// step; it may return { fields } it derived, recorded in the version).
const checkFunction = name => value => isFunction(value) || fail(name, 'must be an async function');

// Every key a product can declare: in which entry file, and its check
export const PRODUCT_KEYS = {
    // both.js
    brand: { side: 'both', check: checkBrand },
    projectFields: { side: 'both', check: value => isObject(value) || fail('projectFields', 'must be an object of SimpleSchema fields') },
    settingsFields: { side: 'both', check: checkSettingsFields },
    // Its design tokens (its tokens.json; lib/tokens.js), optional
    tokens: { side: 'both', check: tokenVariables },
    // Its item arrays (above; checked against projectFields in defineProduct)
    items: { side: 'both', check: value => isObject(value) || fail('items', 'must be an object') },
    // server.js
    initialProject: { side: 'server', check: value => isFunction(value) || fail('initialProject', 'must be a function') },
    editableProjectFields: { side: 'server', check: value => isArrayOf(isString)(value) || fail('editableProjectFields', 'must be an array of field names') },
    removeProjectData: { side: 'server', check: value => isFunction(value) || fail('removeProjectData', 'must be an async function') },
    discussionTarget: { side: 'server', check: value => isFunction(value) || fail('discussionTarget', 'must be an async function') },
    discussionAdded: { side: 'server', check: value => isFunction(value) || fail('discussionAdded', 'must be an async function') },
    canEditItem: { side: 'server', check: checkFunction('canEditItem') },
    prepareItem: { side: 'server', check: checkFunction('prepareItem') },
    prepareChanges: { side: 'server', check: checkFunction('prepareChanges') },
    itemChanged: { side: 'server', check: checkFunction('itemChanged') },
    // What the list of a project's actions must know (lib/product_actions.js), optional
    actions: { side: 'server', check: checkActions },
    // client.js
    projectPage: { side: 'client', check: checkProjectPage },
    pages: { side: 'client', check: checkPages }
};
const FILES = { both: 'both.js', server: 'server.js', client: 'client.js' };

export const defineProduct = function(definition) {
    if (!isObject(definition)) fail('product', 'defineProduct takes an object');
    Object.keys(definition).forEach(function(key) {
        if (!PRODUCT_KEYS[key]) {
            fail(key, 'unknown key "' + key + '" (known: ' + Object.keys(PRODUCT_KEYS).join(', ') + ')');
        }
        PRODUCT_KEYS[key].check(definition[key]);
    });
    if (definition.items !== undefined) {
        checkItems(definition.items, definition.projectFields);
    }
    return Object.freeze(Object.assign({ [DEFINITION]: true }, definition));
};

// For the platform's loaders: the declaration exported by one entry file
// (`side`: both, server or client), checked to be a defineProduct result
// with only that file's keys
export const productDefinition = function(module, side) {
    const file = FILES[side];
    const definition = module && module.default;
    if (!definition || !definition[DEFINITION]) {
        throw new Error('The product\'s ' + file + ' must end with: export default defineProduct({ ... }) (see docs/platform/PRODUCT-CONTRACT.md)');
    }
    Object.keys(definition).forEach(function(key) {
        if (PRODUCT_KEYS[key].side !== side) {
            throw new Error('defineProduct: "' + key + '" belongs in the product\'s ' + FILES[PRODUCT_KEYS[key].side] + ', not in ' + file);
        }
    });
    if (side === 'both' && !definition.brand) {
        throw new Error('defineProduct: the product\'s both.js must declare its brand');
    }
    return definition;
};

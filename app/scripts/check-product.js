// Checks the product in the slot (app/imports/product/) against the product
// contract (docs/platform/PRODUCT-CONTRACT.md) without starting the app: run
// by bin/check-product, with Meteor's Node (`meteor node`), from app/.
//
// It runs the platform's own startup checks on the product's declarations:
// the same code (lib/define_product.js, lib/tokens.js, lib/brand_mark.js)
// that the app runs when it starts. To get the declarations, it loads the
// product's entry files (both.js, server.js, client.js) in Node, with every
// Meteor package, npm package, template (.html) and stylesheet replaced by an
// inert stand-in, and every module imported only for its side effects
// (`import './ui/x.js'`: nothing is taken from it, so it can't change a
// declaration) not evaluated: only the top-level code the declarations depend
// on runs, and nothing connects to a database. (Meteor's module system allows
// things Node's doesn't, such as assigning to an import; templates' code is
// where they are.) What only a running app can check (the client's
// template registry, the methods, the publications) is left to the test
// scripts.
//
// Prints one line per check; exits with 1 if any check failed.
'use strict';
const fs = require('fs');
const path = require('path');
const { pathToFileURL, fileURLToPath } = require('url');
const nodeModule = require('module');

const app = path.resolve(__dirname, '..');
const slot = path.join(app, 'imports', 'product');
const lib = path.join(app, 'lib');
const apiFile = path.join(app, 'imports', 'platform', 'api.js');

let failures = 0;
let warnings = 0;
const ok = message => console.log('  ok    ' + message);
const bad = message => { failures++; console.log('  FAIL  ' + message); };
const warn = message => { warnings++; console.log('  warn  ' + message); };
const note = message => console.log('  note  ' + message);
const plural = (n, word) => n + ' ' + word + (n === 1 ? '' : 's');
// An error of the platform's checks is its message; anything else, its first
// lines (without the ?run= of the loader's URLs)
const describe = function(error) {
    if (!error || !error.stack) return String(error);
    if (/^(defineProduct|The product)/.test(error.message)) return error.message;
    return error.stack.split('\n').slice(0, 3).join(' | ').replace(/\?run=\d+/g, '');
};
const section = title => console.log('\n' + title);

// The product's files, without node_modules, public/ and .git
const productFiles = function(dir = slot, out = []) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (['node_modules', '.git', 'public'].includes(entry.name) && dir === slot) continue;
        if (entry.name === 'node_modules' || entry.name === '.git') continue;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) productFiles(full, out);
        else out.push(full);
    }
    return out;
};
const rel = file => path.relative(slot, file);

// ---------------------------------------------------------------- files
section('Files (contract section 1)');
const placeholders = ['.gitkeep', 'README-SLOT.md'];
if (!fs.existsSync(slot) || fs.readdirSync(slot).every(e => placeholders.includes(e))) {
    bad('the slot app/imports/product is empty: put a product there with bin/use-product');
    process.exit(1);
}
for (const file of ['product.json', 'both.js', 'server.js', 'client.js']) {
    if (fs.existsSync(path.join(slot, file))) ok(file);
    else bad(file + ' is missing');
}
if (failures) process.exit(1);

// ---------------------------------------------------------------- product.json
section('product.json');
const apiSource = fs.readFileSync(apiFile, 'utf8');
const platformVersion = (apiSource.match(/^export const platformVersion = '([^']*)'/m) || [])[1];
let info = {};
try {
    info = JSON.parse(fs.readFileSync(path.join(slot, 'product.json'), 'utf8'));
} catch (error) {
    bad('product.json is not valid JSON: ' + error.message);
    process.exit(1);
}
if (typeof info.name === 'string' && /^[a-z0-9][a-z0-9_-]*$/.test(info.name)) ok('name: ' + info.name);
else bad('name must be lowercase, without spaces (it is ' + JSON.stringify(info.name) + ')');
for (const key of ['title', 'description', 'version']) {
    if (typeof info[key] === 'string' && info[key].trim()) ok(key + ': ' + info[key]);
    else bad(key + ' is missing');
}
if (String(info.platform) === platformVersion) ok('platform: ' + info.platform + ' (this platform is ' + platformVersion + ')');
else bad('platform: the product is written for platform ' + info.platform + ', this is platform ' + platformVersion);
const prefix = info.prefix;
const prefixWrong = require('../lib/product_prefix.js').prefixProblem(prefix);
if (prefixWrong) bad('prefix ' + prefixWrong);
else ok('prefix: ' + prefix);
try {
    ok('theme: ' + require('../lib/theme_name.js').themeName(info) + (info.theme === undefined ? ' (from the prefix)' : ''));
} catch (error) {
    bad(error.message);
}
try {
    ok('layout: ' + require('../lib/layout_name.js').layoutName(info));
} catch (error) {
    bad(error.message);
}
if (info.license) ok('license: ' + info.license + ' (must be compatible with the AGPL-3.0: contract section 9)');
else warn('product.json has no "license" (contract section 9)');
if (info.license && !fs.existsSync(path.join(slot, 'LICENSE'))) warn('no LICENSE file with the licence\'s text');

// ---------------------------------------------------------------- static checks of the code
section('Code');
const files = productFiles();
const htmlTemplates = [];
for (const file of files.filter(f => f.endsWith('.html'))) {
    for (const match of fs.readFileSync(file, 'utf8').matchAll(/<template\s+name="([^"]+)"/g)) {
        htmlTemplates.push({ name: match[1], file: rel(file) });
    }
}
const unprefixed = htmlTemplates.filter(t => !t.name.startsWith(prefix));
if (unprefixed.length) bad('templates without the prefix ' + prefix + ': ' + unprefixed.map(t => t.name + ' (' + t.file + ')').join(', '));
else ok(plural(htmlTemplates.length, 'template') + ', all starting with ' + prefix);
// Product code reaches the platform only through /imports/platform/api.js.
// Not the product's tests/ (unit tests run by Node, and tests/app/: scripts
// run against the app by the platform's tests/, whose code in the browser
// page may require the platform's modules): Meteor ignores tests/ folders
const platformImports = [];
for (const file of files.filter(f => /\.(js|mjs)$/.test(f) && !rel(f).startsWith('tests' + path.sep))) {
    const source = fs.readFileSync(file, 'utf8');
    for (const match of source.matchAll(/(?:from|import|require\()\s*['"](\/[^'"]*)['"]/g)) {
        const target = match[1];
        if (target === '/imports/platform/api.js' || target.startsWith('/imports/product/')) continue;
        platformImports.push(rel(file) + ' imports ' + target);
    }
}
if (platformImports.length) bad('imports platform code other than /imports/platform/api.js: ' + platformImports.join('; '));
else ok('imports the platform only through /imports/platform/api.js');
// Its styles: each rule under its own class (.omd, .omd-...), in its files and
// in its public/. A stylesheet that must reach outside is in product.json's
// globalStyles, with the reason (contract section 4)
const ownName = String(prefix).toLowerCase();
const { outside } = require('./product-css.js');
const allowed = info.globalStyles === undefined ? [] : info.globalStyles;
if (!Array.isArray(allowed) || allowed.some(e => !e || typeof e.file !== 'string' || typeof e.reason !== 'string' || !e.reason.trim())) {
    bad('product.json: globalStyles must be a list of { "file", "reason" }');
} else {
    const publicDir = path.join(slot, 'public');
    const styles = files.concat(fs.existsSync(publicDir) ? productFiles(publicDir) : []).filter(f => f.endsWith('.css'));
    let wrong = 0;
    for (const file of styles) {
        const rules = outside(fs.readFileSync(file, 'utf8'), ownName);
        const entry = allowed.find(e => path.join(slot, e.file) === file);
        if (entry && rules.length) note(rel(file) + ' reaches outside .' + ownName + ', as product.json\'s globalStyles says: ' + entry.reason);
        else if (entry) { wrong++; bad('product.json: globalStyles has ' + entry.file + ', whose rules are all under .' + ownName + ': take it out of the list'); }
        else if (rules.length) { wrong++; bad(rel(file) + ' has rules outside .' + ownName + ' (each selector starts with .' + ownName + ' or .' + ownName + '-...): ' + rules.slice(0, 5).join(' | ') + (rules.length > 5 ? ' | and ' + (rules.length - 5) + ' more' : '')); }
    }
    for (const entry of allowed) {
        if (!styles.includes(path.join(slot, entry.file))) { wrong++; bad('product.json: globalStyles has ' + entry.file + ': there is no such stylesheet'); }
    }
    if (!wrong) ok(plural(styles.length, 'stylesheet') + ', every rule under .' + ownName + (allowed.length ? ' but those of globalStyles' : ''));
    // What it imports from npm (a map's, a notice's styles) is not its own code
    const fromNpm = new Set();
    for (const file of files.filter(f => /\.(js|mjs)$/.test(f) && !rel(f).startsWith('tests' + path.sep))) {
        for (const match of fs.readFileSync(file, 'utf8').matchAll(/import\s*['"]([^'"./][^'"]*\.css)['"]/g)) fromNpm.add(match[1]);
    }
    if (fromNpm.size) note('stylesheets of npm packages, not checked: ' + [...fromNpm].sort().join(', '));
}
// Files that hold secrets
const secretFiles = files.filter(f => /^\.env(\..*)?$/.test(path.basename(f)) && !/\.example$/.test(f));
if (secretFiles.length) bad('secret files in the product: ' + secretFiles.map(rel).join(', ') + ' (never commit .env)');
else ok('no .env file');
// npm dependencies (contract section 10)
const hasPackage = fs.existsSync(path.join(slot, 'package.json'));
const hasLock = fs.existsSync(path.join(slot, 'package-lock.json'));
if (hasPackage !== hasLock) bad('package.json and package-lock.json go together (contract section 10)');
else ok(hasPackage ? 'package.json with its package-lock.json' : 'no npm dependencies of its own');

// ---------------------------------------------------------------- loading the declarations
section('Declarations (the platform\'s startup checks: lib/define_product.js, lib/tokens.js, lib/brand_mark.js; items)');

// An inert stand-in for anything the product imports from Meteor or npm, and
// for Meteor's globals: any property, call or `new` gives another stand-in
const stubs = new Map();
const stub = function(name) {
    if (stubs.has(name)) return stubs.get(name);
    const target = function() {};
    const proxy = new Proxy(target, {
        get(t, key) {
            if (key === 'then') return undefined;   // not a promise: `await stub` gives the stub
            if (key === Symbol.toPrimitive) return () => '[' + name + ']';
            if (key === Symbol.iterator) return function* () {};
            if (typeof key === 'symbol') return undefined;
            return stub(name + '.' + key);
        },
        set() { return true; },
        apply() { return stub(name + '()'); },
        construct() { return stub('new ' + name); }
    });
    stubs.set(name, proxy);
    return proxy;
};
globalThis.__checkProductStub = stub;
const GLOBALS = ['Meteor', 'Template', 'Session', 'Tracker', 'Blaze', 'Spacebars', 'Mongo', 'Package', 'Npm',
    'Accounts', 'Roles', 'check', 'Match', 'ReactiveVar', 'ReactiveDict', 'Random', '$', 'jQuery', 'Router',
    'SimpleSchema', '_', 'HTML', 'Handlebars', 'UI', 'Assets', 'Modal'];
const definedGlobals = [];
const defineGlobal = function(name) {
    if (name in globalThis) return false;
    globalThis[name] = stub(name);
    definedGlobals.push(name);
    return true;
};
GLOBALS.forEach(defineGlobal);

// The names a module imports from `specifier`, read from its source, so that
// the stand-in module can export them
const importedNames = function(source, specifier) {
    const names = new Set();
    const quoted = specifier.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const pattern = new RegExp('(?:import|export)\\s+([^;]*?)\\s+from\\s+[\'"]' + quoted + '[\'"]', 'g');
    for (const match of source.matchAll(pattern)) {
        const braces = match[1].match(/\{([^}]*)\}/);
        if (braces) {
            braces[1].split(',').map(s => s.trim()).filter(Boolean).forEach(function(part) {
                const name = part.split(/\s+as\s+/)[0].trim();
                if (/^[A-Za-z_$][\w$]*$/.test(name) && name !== 'default') names.add(name);
            });
        }
    }
    return [...names];
};

// Whether a module imports `specifier` only for its side effects
const sideEffectOnly = function(source, specifier) {
    const quoted = specifier.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const bare = new RegExp('import\\s*[\'"]' + quoted + '[\'"]').test(source);
    const bound = new RegExp('(?:from|require\\(|import\\()\\s*[\'"]' + quoted + '[\'"]').test(source);
    return bare && !bound;
};

// i18n files the product imports: locale -> flattened keys
const translations = {};
const flatten = function(object, prefixKey, out) {
    for (const [key, value] of Object.entries(object)) {
        const full = prefixKey ? prefixKey + '.' + key : key;
        if (value && typeof value === 'object') flatten(value, full, out);
        else out[full] = value;
    }
    return out;
};
const readI18n = function(file) {
    const locale = path.basename(file).replace(/\.i18n\.json$/, '');
    try {
        translations[locale] = Object.assign(translations[locale] || {}, flatten(JSON.parse(fs.readFileSync(file, 'utf8')), '', {}));
    } catch (error) {
        bad(rel(file) + ' is not valid JSON: ' + error.message);
    }
};

const apiNames = new Set();
for (const match of apiSource.matchAll(/export\s+const\s+(\w+)/g)) apiNames.add(match[1]);
for (const match of apiSource.matchAll(/export\s*\{([^}]*)\}/g)) {
    match[1].split(',').map(s => s.trim().split(/\s+as\s+/).pop()).filter(Boolean).forEach(n => apiNames.add(n));
}
apiNames.delete('defineProduct');
apiNames.delete('platformVersion');

const STUB = 'check-product-stub:';
// The platform's icons: names and drawings, no imports
const icons = path.join(app, 'imports', 'platform', 'icons');
let run = 0;
const inside = (file, dir) => file === dir || file.startsWith(dir + path.sep);
nodeModule.registerHooks({
    resolve(specifier, context, nextResolve) {
        const parent = context.parentURL && context.parentURL.startsWith('file:') ? fileURLToPath(context.parentURL) : null;
        let file = null;
        if (specifier === '/imports/platform/api.js') {
            return { url: STUB + 'api?run=' + run, shortCircuit: true };
        } else if (specifier.startsWith('/imports/product/')) {
            file = path.join(slot, specifier.slice('/imports/product/'.length));
        } else if (specifier.startsWith('./') || specifier.startsWith('../')) {
            if (!parent) return nextResolve(specifier, context);
            file = path.resolve(path.dirname(parent), specifier);
        } else if (specifier.startsWith('file:') || specifier.startsWith('node:')) {
            return nextResolve(specifier, context);
        } else if (specifier.startsWith(STUB)) {
            return { url: specifier, shortCircuit: true };
        } else {
            // A Meteor or npm package: a stand-in exporting what the parent imports
            const source = parent ? fs.readFileSync(parent, 'utf8') : '';
            const names = importedNames(source, specifier);
            return { url: STUB + 'pkg?name=' + encodeURIComponent(specifier) + '&names=' + names.join(','), shortCircuit: true };
        }
        if (!fs.existsSync(file) && fs.existsSync(file + '.js')) file += '.js';
        // A module imported only for its side effects (import './ui/x.js': the
        // templates' code) can't change a declaration: not evaluated
        if (/\.(js|mjs)$/.test(file) && parent && sideEffectOnly(fs.readFileSync(parent, 'utf8'), specifier)) {
            return { url: STUB + 'side?file=' + encodeURIComponent(file), shortCircuit: true };
        }
        if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.js');
        if (!fs.existsSync(file)) throw new Error('cannot find ' + specifier + (parent ? ' (imported by ' + path.relative(app, parent) + ')' : ''));
        return { url: pathToFileURL(file).href + '?run=' + run, shortCircuit: true };
    },
    load(url, context, nextLoad) {
        if (url.startsWith(STUB + 'api')) {
            const source = "import { defineProduct } from '" + pathToFileURL(path.join(lib, 'define_product.js')).href + "?run=" + run + "';\n" +
                'export { defineProduct };\n' +
                'export const platformVersion = ' + JSON.stringify(platformVersion) + ';\n' +
                [...apiNames].map(n => 'export const ' + n + ' = globalThis.__checkProductStub(' + JSON.stringify(n) + ');').join('\n');
            return { format: 'module', source, shortCircuit: true };
        }
        if (url.startsWith(STUB + 'side')) {
            return { format: 'module', source: 'export default undefined;', shortCircuit: true };
        }
        if (url.startsWith(STUB + 'pkg')) {
            const params = new URLSearchParams(url.slice(url.indexOf('?') + 1));
            const name = params.get('name');
            const names = (params.get('names') || '').split(',').filter(Boolean);
            const source = 'const s = globalThis.__checkProductStub(' + JSON.stringify(name) + ');\nexport default s;\n' +
                names.map(n => 'export const ' + n + ' = s.' + n + ';').join('\n');
            return { format: 'module', source, shortCircuit: true };
        }
        if (!url.startsWith('file:')) return nextLoad(url, context);
        const file = fileURLToPath(url.replace(/\?.*$/, ''));
        if (/\.i18n\.json$/.test(file)) {
            readI18n(file);
            return { format: 'module', source: 'export default {};', shortCircuit: true };
        }
        if (file.endsWith('.json')) {
            return { format: 'module', source: 'export default ' + fs.readFileSync(file, 'utf8') + ';', shortCircuit: true };
        }
        if (/\.(js|mjs)$/.test(file) && (inside(file, slot) || inside(file, lib) || inside(file, icons))) {
            let source = fs.readFileSync(file, 'utf8');
            // Meteor lets ES modules call require(): give them a stand-in one
            if (/\brequire\s*\(/.test(source)) source = 'var require = (n) => globalThis.__checkProductStub("require:" + n);\n' + source;
            // Meteor gives undefined for the default import of a module that
            // has no default export; Node refuses it: add an undefined one
            if (!/\bexport\s+default\b|\bas\s+default\b/.test(source)) source += '\nexport default undefined;\n';
            return { format: 'module', source, shortCircuit: true };
        }
        // Templates, stylesheets, images...: nothing to evaluate
        return { format: 'module', source: 'export default {};', shortCircuit: true };
    }
});

const loadDeclarations = async function() {
    const defineProductModule = await import(pathToFileURL(path.join(lib, 'define_product.js')).href + '?run=' + run);
    const tokensModule = await import(pathToFileURL(path.join(lib, 'tokens.js')).href + '?run=' + run);
    const modules = {};
    for (const side of ['both', 'server', 'client']) {
        modules[side] = await import(pathToFileURL(path.join(slot, side + '.js')).href + '?run=' + run);
    }
    return { defineProductModule, tokensModule, modules };
};

(async function() {
    // A top-level use of a global that is not stubbed (say `document`): stub
    // it and load again, fresh (a new ?run= gives new module instances)
    let loaded;
    for (;;) {
        try {
            loaded = await loadDeclarations();
            break;
        } catch (error) {
            const missing = error instanceof ReferenceError && (error.message.match(/^(\w+) is not defined/) || [])[1];
            if (missing && run < 20 && defineGlobal(missing)) {
                run++;
                continue;
            }
            bad('loading the product failed: ' + describe(error));
            finish();
            return;
        }
    }
    if (definedGlobals.length > GLOBALS.length) {
        warn('the product\'s top-level code uses globals that the check replaced with stand-ins: ' + definedGlobals.slice(GLOBALS.length).join(', ') + ' (fine for browser globals such as document, inside client code)');
    }
    const { productDefinition } = loaded.defineProductModule;
    const definitions = {};
    for (const side of ['both', 'server', 'client']) {
        try {
            definitions[side] = productDefinition(loaded.modules[side], side);
            const keys = Object.keys(definitions[side]);
            ok(side + '.js: defineProduct({' + (keys.length ? ' ' + keys.join(', ') + ' ' : '') + '})');
        } catch (error) {
            bad(side + '.js: ' + error.message);
        }
    }
    const both = definitions.both;
    if (both && both.brand) {
        ok('brand: ' + (both.brand.mark ? 'mark ' + JSON.stringify(both.brand.mark) + ', ' : 'no mark, ') + 'name ' + JSON.stringify(both.brand.name) + ', title ' + JSON.stringify(both.brand.title));
        if (both.brand.mark && /[^ -~]/.test(both.brand.mark)) {
            note('the mark ' + JSON.stringify(both.brand.mark) + ' has characters outside ASCII (expected for a symbol such as ÷÷÷): the platform checks its characters, not your fonts. Check in the browser that the product\'s fonts (tokens font.display, the brand\'s, and font.body, or the platform\'s defaults) draw them');
        }
        // The convention (not a rule): one symbol repeated three times, attached
        const symbols = both.brand.mark ? Array.from(both.brand.mark) : [];
        if (both.brand.mark && !(symbols.length === 3 && symbols.every(c => c === symbols[0] && c !== ' '))) {
            note('the mark ' + JSON.stringify(both.brand.mark) + ' is not one symbol repeated three times, attached to the name (the convention: ÷÷÷, +++, ---); allowed, but check that it is what you want');
        }
        if (both.tokens) {
            try {
                loaded.tokensModule.checkTokensMatchBrand(both.tokens, both.brand);
                ok('tokens.json: valid, and matches the brand');
            } catch (error) {
                bad('tokens.json: ' + error.message);
            }
        } else {
            ok('no tokens: the platform\'s defaults (plain Bootstrap, with the platform\'s fonts: IBM Plex Sans, IBM Plex Mono, Dosis for the brand)');
        }
        for (const url of [].concat(both.brand.logo ? Object.values(both.brand.logo) : [])) {
            if (!url.startsWith('/product/')) continue;
            if (fs.existsSync(path.join(slot, 'public', url.slice('/product/'.length)))) ok('logo ' + url + ' is in public/');
            else bad('logo ' + url + ' is not in the product\'s public/');
        }
    }
    // Item arrays (platform 0.4): defineProduct has checked their shape and
    // their top-level fields against projectFields; a nested one is checked
    // against the project schema only when the app starts (lib/items.js)
    if (both && both.items) {
        const kinds = Object.keys(both.items).map(k => k + (both.items[k].parent ? ' (in ' + both.items[k].parent + ')' : ''));
        ok('items: ' + (kinds.length ? kinds.join(', ') : 'none'));
        const nested = Object.keys(both.items).filter(k => both.items[k].parent);
        if (nested.length) note('nested items (' + nested.join(', ') + '): their path in the parent\'s schema is checked when the app starts');
    } else if (both) {
        ok('no items: the item operations change only the project\'s own fields');
    }
    // Server hooks of the item operations
    const hooks = ['canEditItem', 'prepareItem', 'prepareChanges', 'itemChanged'].filter(k => definitions.server && definitions.server[k]);
    if (hooks.length && !(both && both.items)) warn('server.js declares ' + hooks.join(', ') + ' but both.js declares no items');
    // The list of actions: its kinds against the items (the fields' names are
    // checked against the schema when the app starts, server/product.js)
    if (definitions.server && definitions.server.actions) {
        const { resolveActions } = await import(pathToFileURL(path.join(lib, 'product_actions.js')).href);
        try {
            resolveActions(definitions.server.actions, Object.fromEntries(Object.keys((both && both.items) || {}).map(kind => [kind, {}])));
            const { kinds, automatic } = definitions.server.actions;
            ok('actions: ' + (Object.keys(kinds || {}).map(k => k + ' as ' + kinds[k]).join(', ') || 'the kinds as they are') + '; ' +
                ((automatic || []).map(e => e.kind + ' ' + e.fields.join(', ') + ' by ' + e.by).join('; ') || 'no automatic field'));
        } catch (error) {
            bad(error.message);
        }
    }
    // Its texts' keys, in every language file: they share one list with the
    // platform's and with the other products'
    const languages = files.filter(f => f.endsWith('.i18n.json')).map(function(file) {
        try {
            return { file, keys: Object.keys(flatten(JSON.parse(fs.readFileSync(file, 'utf8')), '', {})) };
        } catch (error) {
            bad(rel(file) + ' is not valid JSON: ' + error.message);
            return { file, keys: [] };
        }
    });
    const keysWithoutPrefix = languages.map(l => ({ file: l.file, keys: l.keys.filter(k => k !== '_locale' && !k.startsWith(ownName + '_')) })).filter(l => l.keys.length);
    keysWithoutPrefix.forEach(l => bad(rel(l.file) + ' has text keys that don\'t start with ' + ownName + '_: ' + l.keys.slice(0, 5).join(', ') + (l.keys.length > 5 ? ' and ' + (l.keys.length - 5) + ' more' : '')));
    if (!keysWithoutPrefix.length) ok(plural(languages.length, 'language file') + ', every text key starting with ' + ownName + '_');
    // Texts: tab titles and settings labels are i18n keys with an English text
    // (the client checks it at startup, client/product.js)
    const platformEn = {};
    for (const file of fs.readdirSync(path.join(app, 'i18n', 'en'))) {
        if (file.endsWith('.json')) Object.assign(platformEn, flatten(JSON.parse(fs.readFileSync(path.join(app, 'i18n', 'en', file), 'utf8')), '', {}));
    }
    const english = Object.assign({}, platformEn, translations.en || {});
    const page = (definitions.client && definitions.client.projectPage) || {};
    // Its views, with the platform's: an id and an address each (the client
    // checks it at startup, client/product.js)
    const { overviewView, platformTabs, viewAddress, viewsProblem } = await import(pathToFileURL(path.join(lib, 'project_views.js')).href);
    const sameViews = viewsProblem([
        { from: 'the platform', views: [overviewView].concat(platformTabs) },
        { from: 'the product', views: page.tabs || [] }
    ]);
    if (sameViews) bad('projectPage.tabs: ' + sameViews);
    else ok('views: ' + ((page.tabs || []).map(t => '?view=' + viewAddress(t)).join(', ') || 'none of its own'));
    // An icon may be one of the platform's Tabler icons, if it is there
    const { iconProblem } = await import(pathToFileURL(path.join(icons, 'tabler.js')).href);
    const wrongIcons = (page.tabs || []).map(tab => iconProblem(tab.icon) && tab.id + ': ' + iconProblem(tab.icon)).filter(Boolean);
    if (wrongIcons.length) bad('projectPage.tabs, icon: ' + wrongIcons.join('; '));
    // The forms of its items (projectPage.itemForms): client/product.js also
    // checks their fields, when the app starts
    const forms = page.itemForms || {};
    if (Object.keys(forms).length) {
        const undeclared = Object.keys(forms).filter(kind => !(both && both.items && both.items[kind]));
        if (undeclared.length) bad('projectPage.itemForms has a form for ' + undeclared.join(', ') + ': not in both.js\'s items');
        else ok('item forms: ' + Object.keys(forms).join(', '));
        if (info.layout !== 'shell') bad('projectPage.itemForms need "layout": "shell" in product.json');
    }
    const keys = (page.tabs || []).map(t => t.title)
        .concat((page.tabs || []).flatMap(t => [t.label, t.short, t.help].filter(Boolean)))
        .concat(((both && both.settingsFields) || []).map(f => f.label))
        .concat(Object.values(forms).flatMap(form => form.fields.map(f => f.label)))
        .concat(((both && both.settingsFields) || []).filter(f => f.link).map(f => f.link.label));
    const missing = keys.filter(k => typeof english[k] !== 'string');
    if (missing.length) bad('i18n keys without an English text: ' + missing.join(', ') + ' (the product\'s i18n/en.i18n.json, imported by both.js)');
    else ok(plural(keys.length, 'i18n key') + ' of tabs, settings and forms, each with an English text');
    // Templates named in the declaration exist (Blaze would render nothing)
    const names = new Set(htmlTemplates.map(t => t.name));
    const named = (page.tabs || []).map(t => t.template)
        .concat([page.visualization, page.info])
        .concat(Object.values((definitions.client && definitions.client.pages) || {}))
        .filter(Boolean);
    // Blaze renders nothing for a template that doesn't exist: a prefixed name
    // must be the product's; another may be one of the platform's
    const unknown = named.filter(n => !names.has(n));
    const missingOwn = unknown.filter(n => n.startsWith(prefix));
    const others = unknown.filter(n => !n.startsWith(prefix));
    if (missingOwn.length) bad('templates named in client.js but not defined in the product\'s .html files: ' + missingOwn.join(', ') + ' (Blaze would show nothing)');
    if (others.length) warn('templates named in client.js that are not the product\'s: ' + others.join(', ') + ' (fine only if they are the platform\'s)');
    if (!unknown.length) ok(plural(named.length, 'template') + ' named in client.js, all defined');
    finish();
})();

function finish() {
    console.log('\n' + (failures ? failures + ' check(s) failed' : 'All checks passed') + (warnings ? ', ' + warnings + ' warning(s)' : '') + '.');
    process.exitCode = failures ? 1 : 0;
}

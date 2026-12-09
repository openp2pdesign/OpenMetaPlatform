// Checks docs/products.json, the list of approved products: its shape, each
// entry's fields, and that the platform's README lists the same products,
// with the same marks. Also checks the platform's own identity, platform.json
// at the repo root (name, title, mark: read by the project website), with the
// same mark rules as the products'.
//   node docs/check-products.mjs      (or `meteor node docs/check-products.mjs`)
// Exits with 1 and says why if anything is wrong.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const docs = path.dirname(fileURLToPath(import.meta.url));
// The platform's own check of a brand mark (app/lib/brand_mark.js, which
// imports nothing), loaded from its source: app/ has no "type": "module"
const markSource = fs.readFileSync(path.join(docs, '..', 'app', 'lib', 'brand_mark.js'), 'utf8');
const { markProblem } = await import('data:text/javascript,' + encodeURIComponent(markSource));
const errors = [];
const FIELDS = ['name', 'repo', 'ref', 'contract', 'maintainer', 'status', 'mark'];
const STATUSES = ['maintained', 'unmaintained', 'archived'];

let list;
try {
    list = JSON.parse(fs.readFileSync(path.join(docs, 'products.json'), 'utf8'));
} catch (error) {
    console.error('check-products: products.json is not valid JSON: ' + error.message);
    process.exit(1);
}
if (!Array.isArray(list.products)) errors.push('"products" must be an array');
const products = Array.isArray(list.products) ? list.products : [];
const string = value => typeof value === 'string' && value.trim() !== '';
const seen = { name: new Set(), repo: new Set() };
products.forEach(function(p, i) {
    const where = 'products[' + i + ']' + (p && string(p.name) ? ' (' + p.name + ')' : '');
    if (!p || typeof p !== 'object') return errors.push(where + ': must be an object');
    Object.keys(p).filter(k => !FIELDS.includes(k)).forEach(k => errors.push(where + ': unknown field "' + k + '"'));
    FIELDS.filter(k => !(k in p)).forEach(k => errors.push(where + ': missing "' + k + '"'));
    ['name', 'ref', 'maintainer'].forEach(k => string(p[k]) || errors.push(where + ': ' + k + ' must be a non-empty string'));
    if (!/^https:\/\/\S+$/.test(p.repo || '')) errors.push(where + ': repo must be a public https git URL');
    if (!/^\d+\.\d+$/.test(p.contract || '')) errors.push(where + ': contract must be a platform version, major.minor (e.g. "0.3")');
    if (!STATUSES.includes(p.status)) errors.push(where + ': status must be one of ' + STATUSES.join(', '));
    if (p.mark !== null) {
        const problem = markProblem(p.mark);
        if (problem) errors.push(where + ': mark ' + problem + ' (or null: no mark)');
    }
    ['name', 'repo'].forEach(function(k) {
        if (seen[k].has(p[k])) errors.push(where + ': ' + k + ' is listed twice');
        seen[k].add(p[k]);
    });
});

// The platform's identity (platform.json): name, title and mark, nothing else
const PLATFORM_FIELDS = ['name', 'title', 'mark'];
let platform = null;
try {
    platform = JSON.parse(fs.readFileSync(path.join(docs, '..', 'platform.json'), 'utf8'));
} catch (error) {
    errors.push('platform.json: ' + (error.code === 'ENOENT' ? 'missing' : 'not valid JSON: ' + error.message));
}
if (platform) {
    Object.keys(platform).filter(k => !PLATFORM_FIELDS.includes(k)).forEach(k => errors.push('platform.json: unknown field "' + k + '" (allowed: ' + PLATFORM_FIELDS.join(', ') + ')'));
    ['name', 'title'].forEach(k => string(platform[k]) || errors.push('platform.json: ' + k + ' must be a non-empty string'));
    if (platform.mark !== undefined) {
        const problem = markProblem(platform.mark);
        if (problem) errors.push('platform.json: mark ' + problem + ' (or leave it out: no mark)');
    }
}

// The README's "Products" section names each listed product, and no other
const readme = fs.readFileSync(path.join(docs, '..', 'README.md'), 'utf8');
const section = (readme.match(/^## Products\n([\s\S]*?)(?=^## )/m) || [])[1];
if (!section) {
    errors.push('README.md has no "## Products" section');
} else {
    const listed = [...section.matchAll(/^\| \[([^\]]+)\]/gm)].map(m => m[1]);
    products.forEach(p => listed.includes(p.name) || errors.push('README.md, Products: ' + p.name + ' is missing'));
    // Its Mark column (the second) gives each product's mark, in backticks, or "none"
    for (const m of section.matchAll(/^\| \[([^\]]+)\][^|]*\| ([^|]*) \|/gm)) {
        const p = products.find(x => x.name === m[1]);
        const shown = m[2].trim();
        const want = p && (p.mark === null ? 'none' : '`' + p.mark + '`');
        if (p && shown !== want) errors.push('README.md, Products: ' + p.name + '\'s mark is ' + JSON.stringify(shown) + ', docs/products.json says ' + want);
    }
    listed.forEach(n => products.some(p => p.name === n) || errors.push('README.md, Products: ' + n + ' is not in docs/products.json'));
}

if (errors.length) {
    console.error('check-products: ' + errors.length + ' problem(s):\n  ' + errors.join('\n  '));
    process.exit(1);
}
console.log('check-products: ' + products.length + ' products and platform.json (' + (platform && platform.mark ? platform.mark : '') + (platform ? platform.name : '') + '), all fine.');

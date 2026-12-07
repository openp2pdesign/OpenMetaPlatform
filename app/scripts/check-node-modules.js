// Checks that no npm package in the platform's node_modules/ contains a link
// to a folder that no longer exists. Run first by `meteor npm install`
// (postinstall). The product's node_modules/ needs no check: install-product-deps.js
// recreates it with `npm ci` every time.
//
// Why: `meteor test-packages`, run from a package folder inside the app (e.g.
// app/packages/simple-chat), replaces folders of the app's npm packages
// (seen: node_modules/jquery/dist and src) with links into its temporary test
// app, which it deletes when it ends. The links then point nowhere: the client
// fails with "jQuery not found" and the page stays blank. `npm install` does
// not repair them (it reports "changed 1 package" and keeps the links); only a
// clean install does. Run a package's tests from a separate clone of it.
const fs = require('fs');
const path = require('path');

const app = path.join(__dirname, '..');
const roots = [path.join(app, 'node_modules')];

const packagesIn = function(root) {
    if (!fs.existsSync(root)) return [];
    return fs.readdirSync(root).flatMap(function(name) {
        if (name.startsWith('.')) return [];
        const dir = path.join(root, name);
        if (name.startsWith('@')) {
            return fs.readdirSync(dir).map(sub => path.join(dir, sub));
        }
        return [dir];
    });
};

const broken = [];
roots.forEach(function(root) {
    packagesIn(root).forEach(function(dir) {
        let entries;
        try {
            entries = fs.readdirSync(dir, { withFileTypes: true });
        } catch (error) {
            return; // a link to a package elsewhere (npm link): not ours to check
        }
        entries.forEach(function(entry) {
            const file = path.join(dir, entry.name);
            if (entry.isSymbolicLink() && !fs.existsSync(file)) {
                broken.push(path.relative(app, file) + ' -> ' + fs.readlinkSync(file));
            }
        });
    });
});

if (broken.length) {
    console.error('check-node-modules: npm packages with links to folders that no longer exist:\n  ' + broken.join('\n  ') +
        '\n(left by `meteor test-packages` run inside the app?) Reinstall from scratch: `meteor npm ci` in app/.');
    process.exit(1);
}
console.log('check-node-modules: OK');

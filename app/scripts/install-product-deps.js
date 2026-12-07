// Installs the product's own npm dependencies in the product slot
// (app/imports/product/node_modules/), from the product's package.json and
// package-lock.json (platform 0.3, docs/platform/PRODUCT-CONTRACT.md). Run by
// `meteor npm install` (postinstall), `meteor npm run install-product-deps`,
// bin/use-product and the Dockerfile. Without a product, or a product without a
// package.json, there is nothing to do.
//
// - The product's "dependencies" are its own packages (OMD: d3, leaflet,
//   node-geocoder): `npm ci --omit=peer --omit=dev` in the slot, so exactly the
//   versions of its lockfile (a package.json without a lockfile is refused).
// - The packages it uses from the platform (moment, pnotify...) are
//   "peerDependencies": never installed in the slot, so its code gets the
//   platform's copy (Node and Meteor look in app/node_modules/ next). A second
//   copy of a shared library breaks things (a second jquery has no Bootstrap
//   plugins, a second moment no locale), so a package in the slot's
//   node_modules/ that is also a dependency of the platform is an error, and so
//   is a peer dependency that the platform doesn't have.
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const app = path.join(__dirname, '..');
const slot = path.join(app, 'imports', 'product');
const fail = function(message) {
    console.error('install-product-deps: ' + message);
    process.exit(1);
};

if (!fs.existsSync(path.join(slot, 'package.json'))) {
    console.log('install-product-deps: ' + (fs.existsSync(path.join(slot, 'product.json')) ?
        'the product has no package.json (no npm dependencies of its own)' : 'no product in the slot'));
    // A previous product's packages must not stay
    fs.rmSync(path.join(slot, 'node_modules'), { recursive: true, force: true });
    process.exit(0);
}
if (!fs.existsSync(path.join(slot, 'package-lock.json'))) {
    fail('the product has a package.json but no package-lock.json: run `meteor npm install --package-lock-only` in the product and commit the lockfile');
}

const platformPackage = JSON.parse(fs.readFileSync(path.join(app, 'package.json'), 'utf8'));
const platformDependencies = Object.assign({}, platformPackage.dependencies, platformPackage.devDependencies);
const productPackage = JSON.parse(fs.readFileSync(path.join(slot, 'package.json'), 'utf8'));

// Declared shared libraries: a dependency the platform has, or a peer it hasn't
Object.keys(productPackage.dependencies || {}).forEach(function(name) {
    if (platformDependencies[name]) {
        fail('the product\'s dependency ' + name + ' is also the platform\'s: declare it in "peerDependencies" instead');
    }
});
Object.keys(productPackage.peerDependencies || {}).forEach(function(name) {
    if (!platformDependencies[name]) {
        fail('the product\'s peer dependency ' + name + ' is not a dependency of the platform (app/package.json): make it one of the product\'s "dependencies"');
    }
});

// npm: the one running this script (meteor npm), or else the one on the PATH
const npmCli = process.env.npm_execpath;
const args = ['ci', '--omit=peer', '--omit=dev', '--no-audit', '--no-fund'];
console.log('install-product-deps: npm ' + args.join(' ') + ' in imports/product');
try {
    if (npmCli && /\.js$/.test(npmCli)) {
        execFileSync(process.execPath, [npmCli].concat(args), { cwd: slot, stdio: 'inherit' });
    } else {
        execFileSync('npm', args, { cwd: slot, stdio: 'inherit' });
    }
} catch (error) {
    fail('npm ci failed in imports/product (' + error.message + ')');
}

// What was installed: none of it may be one of the platform's dependencies
// (e.g. pulled in by one of the product's packages)
const modules = path.join(slot, 'node_modules');
const installed = fs.existsSync(modules) ? fs.readdirSync(modules).flatMap(function(name) {
    if (name.startsWith('.')) return [];
    if (name.startsWith('@')) return fs.readdirSync(path.join(modules, name)).map(sub => name + '/' + sub);
    return [name];
}) : [];
const shared = installed.filter(name => platformDependencies[name]);
if (shared.length) {
    fail('the product\'s packages brought a second copy of the platform\'s ' + shared.join(', ') +
        ' into imports/product/node_modules: declare them as "peerDependencies" of the product');
}
console.log('install-product-deps: ' + installed.length + ' packages in imports/product/node_modules');

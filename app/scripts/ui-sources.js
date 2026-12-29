// What the UI CSS build (build-ui-css.js) and its check (check-ui-css.js) share: the class prefix, the reset area and
// the files read for class names. One list for both, so that the check never asks for a class the build didn't see.
// (Nothing from lib/ here: the Dockerfile's `npm ci` runs the build before lib/ is there.)
const fs = require('fs');
const path = require('path');

// The prefix of every Tailwind and daisyUI class, in the platform's templates and in every product's: omp:btn,
// omp:flex. Fixed: Tailwind has one prefix per build, and there is one product in the slot
const UI_PREFIX = 'omp';
// Tailwind's reset applies inside an element with this class only
const UI_AREA = 'omp-ui';

const app = path.join(__dirname, '..');
const slot = path.join(app, 'imports', 'product');
const client = path.join(app, 'client');
const EXTENSIONS = ['html', 'js'];
// The shell (its templates and its CSS, shell.css) is in the UI CSS of a product that asks for it only: "layout" in its
// product.json (lib/layout_name.js checks it). The others' CSS has nothing of it
const shell = path.join(app, 'imports', 'platform', 'shell');
const usesShell = () => {
    const manifest = path.join(slot, 'product.json');
    return fs.existsSync(manifest) && JSON.parse(fs.readFileSync(manifest, 'utf8')).layout === 'shell';
};
// The look of the platform's new pages (its values, parts.css, projects.css, pages.css, and templates): for every product
const look = path.join(app, 'imports', 'platform', 'look');
const LOOK_CSS = ['look.css', 'parts.css', 'projects.css', 'pages.css'].map(name => path.join(look, name));
// Not read, at the slot's root; and the build's own output
const SLOT_EXCLUDED = ['node_modules', 'tests', 'public'];
const CLIENT_EXCLUDED = [path.join(client, 'lib', 'ui')];

const isSource = name => EXTENSIONS.includes(path.extname(name).slice(1));
const entries = dir => (fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }) : []).filter(e => !e.name.startsWith('.'));
const slotEntries = () => entries(slot).filter(e => !SLOT_EXCLUDED.includes(e.name) && (e.isDirectory() || isSource(e.name)));

// As Tailwind's @source lines, for an input file in the folder `from`
function sourceLines(from) {
    const to = file => path.relative(from, file).split(path.sep).join('/');
    const glob = `/**/*.{${EXTENSIONS.join(',')}}`;
    return [
        `@source "${to(slot)}${glob}";`,
        // One per top-level entry of the slot, besides the glob: the root .gitignore ignores what is in the slot, and
        // Tailwind obeys it (unless the slot has its own .git, a cloned product): the glob alone skips the subfolders
        // of a product put there with --copy. A path that starts inside an ignored folder is scanned.
        ...slotEntries().map(e => `@source "${to(path.join(slot, e.name))}${e.isDirectory() ? glob : ''}";`),
        ...SLOT_EXCLUDED.map(name => `@source not "${to(path.join(slot, name))}";`),
        `@source "${to(client)}${glob}";`,
        `@source "${to(look)}${glob}";`,
        ...(usesShell() ? [`@source "${to(shell)}${glob}";`] : []),
        ...CLIENT_EXCLUDED.map(dir => `@source not "${to(dir)}";`)
    ].join('\n') + '\n';
}

// The same files, as paths
function sourceFiles() {
    const walk = dir => entries(dir).flatMap(e => {
        const file = path.join(dir, e.name);
        if (e.name === 'node_modules' || CLIENT_EXCLUDED.includes(file)) return [];
        return e.isDirectory() ? walk(file) : isSource(e.name) ? [file] : [];
    });
    return slotEntries().flatMap(e => (e.isDirectory() ? walk(path.join(slot, e.name)) : [path.join(slot, e.name)])).concat(walk(client), walk(look), usesShell() ? walk(shell) : []);
}

module.exports = { UI_PREFIX, UI_AREA, app, slot, shell, LOOK_CSS, usesShell, sourceLines, sourceFiles };

// Checks the UI CSS (scripts/build-ui-css.js) against the product in the slot. For CI and locally:
//
//   node scripts/check-ui-css.js         (meteor npm run check-ui-css; exit 1 on an error)
//
// Errors:
//   1. client/lib/ui/ui.gen.css is missing or out of date (it differs from a fresh build): run `meteor npm run
//      build-ui-css` (or `meteor run`, which rebuilds it). After a `meteor run` in which classes were removed it is
//      only bigger than needed (the watcher adds, it never removes), and this says so too.
//   2. A class with the prefix omp: (scripts/ui-sources.js; the same for the platform and every product) is used but
//      not in the CSS: either the CSS is out of date, or the class does not exist (a typo: omp:bg-blu-500), which
//      Tailwind ignores without a word, or Tailwind does not scan the file (it obeys .gitignore files). The message
//      says which.
//   3. A class name built from pieces (class="omp:tab-{{name}}", 'omp:btn-' + kind): Tailwind sees only whole names
//      in the files. Write every name whole, or list them all in the product's ui/tailwind.css:
//        @source inline("omp:tab-details omp:tab-history");
//   4. A Tailwind or daisyUI class WITHOUT the prefix in a template's class="..." (flex, p-[13px], text-slate-500), or
//      with another one (tpl:btn, the product's): it does nothing. Write omp:flex.
//   5. A Bootstrap class on an element inside .omp-ui: Tailwind's reset (preflight) is in a layer above Bootstrap
//      there, so a Bootstrap button loses its background, padding and border.
//   (4 and 5: the product's templates; of the platform's, what is inside .omp-ui.)
//   6. A product without a theme, or two themes with the same name (the theme is chosen by its name, data-theme on
//      <html>). The products: the one in the slot (its theme must be in the CSS, once, and so must any theme of its
//      ui/tailwind.css), the product folders next to the platform's (../OpenMetaDesign...), and those given as
//      arguments: node scripts/check-ui-css.js <product folder>... For those not in the slot the theme is made from
//      their product.json and tokens.json, not built into CSS.
//   7. A CSS variable of the UI CSS (Tailwind writes its own as --omp-...) with the name of one of the platform's: one
//      would silently take the other's value. --omp-font-mono is both on purpose: the same token, font.mono.
// Warnings (exit 0): an unprefixed name that is also Bootstrap's (btn, p-4, badge, card...), outside .omp-ui:
//   Bootstrap styles it, not daisyUI; meant, if the template is written with Bootstrap.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { productTheme, fromLib } = require('./ui-theme.js');
const { UI_PREFIX, UI_AREA, app, slot, sourceFiles } = require('./ui-sources.js');

const gen = path.join(app, 'client', 'lib', 'ui', 'ui.gen.css');
const errors = [];
const warnings = [];
const rel = f => path.relative(app, f);

const manifest = path.join(slot, 'product.json');
if (!fs.existsSync(manifest)) { console.log('check-ui-css: no product in the slot: nothing to check'); process.exit(0); }
// The product's prefix: its own CSS classes start with it (tpl-notes), Tailwind's never do (tpl:btn)
const productPrefix = JSON.parse(fs.readFileSync(manifest, 'utf8')).prefix;
const prefixWrong = fromLib('product_prefix.js').prefixProblem(productPrefix);
if (prefixWrong) { console.error('check-ui-css: ERROR: product.json: prefix ' + prefixWrong); process.exit(1); }
const ownPrefix = productPrefix.toLowerCase();

// The files Tailwind scans (scripts/ui-sources.js)
const files = sourceFiles();
const inSlot = f => f.startsWith(slot + path.sep);

// 1. Up to date: a fresh build into a temporary file, compared with the one the app loads
const fresh = path.join(os.tmpdir(), 'omp-ui-css-fresh-' + process.pid + '.css');
const built = spawnSync(process.execPath, [path.join(__dirname, 'build-ui-css.js'), '--out', fresh], { cwd: app, encoding: 'utf8' });
if (built.status !== 0) {
    console.error((built.stdout || '') + (built.stderr || ''));
    console.error('check-ui-css: ERROR: the UI CSS does not build (see above)');
    process.exit(1);
}
const freshCss = fs.readFileSync(fresh, 'utf8');
fs.rmSync(fresh, { force: true });
if (!fs.existsSync(gen)) {
    errors.push(`${rel(gen)} is missing: run \`meteor npm run build-ui-css\` in app/`);
} else if (fs.readFileSync(gen, 'utf8') !== freshCss) {
    const old = fs.readFileSync(gen, 'utf8');
    errors.push(`${rel(gen)} is out of date (${old.length} bytes, a fresh build ${freshCss.length}): run \`meteor npm run build-ui-css\` in app/` +
        (old.length > freshCss.length ? ' (it holds classes no longer used, or of another product)' : ''));
}
const css = fs.existsSync(gen) ? fs.readFileSync(gen, 'utf8') : '';

// Tailwind's selector for a class: every character outside [A-Za-z0-9_-] escaped with a backslash
const selector = cls => '.' + cls.replace(/[^A-Za-z0-9_-]/g, c => '\\' + c);
const inCss = (text, cls) => {
    const s = selector(cls);
    let i = text.indexOf(s);
    while (i !== -1) {
        const next = text[i + s.length];
        if (next === undefined || !/[A-Za-z0-9_\\-]/.test(next)) return true;
        i = text.indexOf(s, i + 1);
    }
    return false;
};

// The safelist: names in @source inline("...") of the product's ui/tailwind.css
const entry = path.join(slot, 'ui', 'tailwind.css');
const safelist = [];
if (fs.existsSync(entry)) {
    for (const m of fs.readFileSync(entry, 'utf8').matchAll(/@source\s+inline\(\s*"([^"]*)"\s*\)/g)) safelist.push(...m[1].split(/\s+/).filter(Boolean));
}

const p = UI_PREFIX + ':';
const used = new Map();        // class -> first place it is used
const pieces = [];
const unprefixed = new Map();  // class -> { where, inside .omp-ui }, from class="..." in templates
for (const f of files) {
    const text = fs.readFileSync(f, 'utf8');
    const lines = text.split('\n');
    lines.forEach((line, n) => {
        const where = `${rel(f)}:${n + 1}`;
        // Prefixed names, anywhere (Tailwind scans the whole text): omp: then the class's own characters
        const re = new RegExp(`(?<![A-Za-z0-9_:-])${p}[A-Za-z0-9_:\\-\\[\\]#%./(),'!*&+>~=@]*`, 'g');
        for (const m of line.matchAll(re)) {
            const cls = m[0].replace(/[',).;"]+$/, '');
            if (cls === p) continue;                          // the prefix alone, in a comment: "(prefix omp:)"
            const after = line.slice(m.index + m[0].length);
            // Pieces: a name that stops at - : / [ ( (class="omp:tab-{{name}}", 'omp:btn-' + kind), or runs into
            // \${...}. A whole name followed by {{ is fine: class="omp:tab {{#if on}}omp:tab-active{{/if}}"
            if (/[-:/[(]$/.test(cls) || /^\$\{/.test(after)) {
                if (!safelist.some(s => s.startsWith(cls))) pieces.push(`${where}: "${cls}..." is built from pieces`);
                continue;
            }
            if (!used.has(cls)) used.set(cls, where);
        }
        // The product's own prefix used as Tailwind's
        if (inSlot(f)) {
            for (const m of line.matchAll(new RegExp(`(?<![A-Za-z0-9_:-])${ownPrefix}:([a-z[-][A-Za-z0-9_:\\-\\[\\]#%./]*)`, 'g'))) {
                errors.push(`${where}: ${m[0]} does nothing: the prefix of Tailwind and daisyUI classes is ${p} in every product. Write ${p}${m[1]}`);
            }
        }
    });
    // Unprefixed names in class="..." of the templates, and whether the element is inside .omp-ui (where Tailwind's
    // reset is above Bootstrap: Bootstrap's components lose their look there). Of the platform's templates only what
    // is inside: the rest is written with Bootstrap.
    // A walk over the tags of the file; Blaze's {{...}} may hold quotes and > (class="{{kindClass "a"}}").
    if (f.endsWith('.html')) {
        const voids = /^(area|base|br|col|embed|hr|img|input|link|meta|source|track|wbr)$/i;
        const stack = [];
        const tagRe = /<!--[\s\S]*?-->|<(\/?)([A-Za-z][\w-]*)((?:\{\{[^}]*\}\}|"(?:\{\{[^}]*\}\}|[^"])*"|'[^']*'|[^>"'])*)>/g;
        for (const m of text.matchAll(tagRe)) {
            if (!m[2]) continue;                                  // a comment
            const [, closing, tag, attrs] = m;
            if (/^template$/i.test(tag)) { stack.length = 0; continue; }
            if (closing) {
                const i = stack.map(e => e.tag).lastIndexOf(tag.toLowerCase());
                if (i >= 0) stack.length = i;
                continue;
            }
            const cm = /\bclass="((?:\{\{[^}]*\}\}|[^"{])*)"/.exec(attrs);
            const classes = cm ? cm[1].replace(/\{\{[^}]*\}\}/g, ' ').split(/\s+/).filter(Boolean) : [];
            const inside = stack.some(e => e.ui) || classes.includes(UI_AREA);
            const where = `${rel(f)}:${text.slice(0, m.index).split('\n').length}`;
            for (const cls of inside || inSlot(f) ? classes : []) {
                if ([p, UI_PREFIX + '-', ownPrefix + ':', ownPrefix + '-'].some(own => cls.startsWith(own)) || /[{}"'\\]/.test(cls)) continue;
                const seen = unprefixed.get(cls);
                if (!seen) unprefixed.set(cls, { where, inside });
                else if (inside && !seen.inside) unprefixed.set(cls, { where, inside });
            }
            if (!voids.test(tag) && !/\/\s*$/.test(attrs)) stack.push({ tag: tag.toLowerCase(), ui: inside });
        }
    }
}

// 2. Every prefixed class in the CSS (a typo is in no fresh build either). For those in no fresh build, a second build
// is given their names (@source inline): a class it makes exists, so Tailwind did not scan the file that uses it
const unknown = [...used.keys()].filter(cls => !inCss(css, cls) && !inCss(freshCss, cls));
let namedCss = '';
if (unknown.length) {
    const work = path.join(app, '.ui-build');              // next to input.css, for its relative paths
    const named = path.join(work, 'check-' + process.pid + '.css');
    const namedOut = path.join(os.tmpdir(), 'omp-ui-css-named-' + process.pid + '.css');
    const names = unknown.filter(c => !/["\\]/.test(c)).join(' ');
    fs.writeFileSync(named, fs.readFileSync(path.join(work, 'input.css'), 'utf8') + `\n@source inline(${JSON.stringify(names)});\n`);
    const cli = require.resolve('@tailwindcss/cli/package.json', { paths: [app] });
    const bin = path.join(path.dirname(cli), JSON.parse(fs.readFileSync(cli, 'utf8')).bin.tailwindcss);
    const r = spawnSync(process.execPath, [bin, '-i', named, '-o', namedOut], { cwd: app, encoding: 'utf8' });
    if (r.status === 0) namedCss = fs.readFileSync(namedOut, 'utf8');
    else warnings.push('could not check whether the missing classes exist: ' + (r.stderr || '').trim().split('\n').pop());
    fs.rmSync(named, { force: true });
    fs.rmSync(namedOut, { force: true });
}
for (const [cls, where] of used) {
    if (inCss(css, cls)) continue;
    if (inCss(freshCss, cls)) errors.push(`${where}: ${cls} is not in ${rel(gen)} (out of date: run \`meteor npm run build-ui-css\`)`);
    else if (inCss(namedCss, cls)) errors.push(`${where}: ${cls} exists, but Tailwind does not scan this file (ignored by a .gitignore? see the @source lines in scripts/build-ui-css.js)`);
    else errors.push(`${where}: ${cls} is not a Tailwind or daisyUI class (a typo? Tailwind ignores it without a word)`);
}
// 3.
errors.push(...pieces.map(s => s + `: write every class name whole, or list all of them in ui/tailwind.css with @source inline("${p}...")`));

// 4. Unprefixed: which of them Tailwind/daisyUI would build without a prefix, and which are Bootstrap's
if (unprefixed.size) {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'omp-ui-css-np-'));
    const list = [...unprefixed.keys()].filter(c => !/["\\]/.test(c));
    fs.writeFileSync(path.join(tmpDir, 'in.css'), `@import "tailwindcss/theme.css";\n@import "tailwindcss/utilities.css" source(none);\n@source inline(${JSON.stringify(list.join(' '))});\n@plugin "daisyui" { themes: false; logs: false; }\n`);
    const cli = require.resolve('@tailwindcss/cli/package.json', { paths: [app] });
    const bin = path.join(path.dirname(cli), JSON.parse(fs.readFileSync(cli, 'utf8')).bin.tailwindcss);
    // Resolve tailwindcss and daisyui from app/node_modules: the input file is in a temporary folder
    const r = spawnSync(process.execPath, [bin, '-i', path.join(tmpDir, 'in.css'), '-o', path.join(tmpDir, 'out.css')],
        { cwd: app, encoding: 'utf8', env: Object.assign({}, process.env, { NODE_PATH: path.join(app, 'node_modules') }) });
    const tw = r.status === 0 ? fs.readFileSync(path.join(tmpDir, 'out.css'), 'utf8') : '';
    if (r.status !== 0) warnings.push('could not check the classes without the prefix: ' + (r.stderr || '').trim().split('\n').pop());
    fs.rmSync(tmpDir, { recursive: true, force: true });
    const bootstrapFile = path.join(app, 'client', 'lib', 'bootstrap', 'bootstrap.css');
    const bootstrap = fs.existsSync(bootstrapFile) ? fs.readFileSync(bootstrapFile, 'utf8') : '';
    // Classes the platform or the product define in their own CSS (the platform's .btn-xs, the product's .tpl-notes)
    const cssFiles = (dir, skip, out = []) => {
        for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
            const f = path.join(dir, e.name);
            if (e.name === 'node_modules' || e.name.startsWith('.') || skip.includes(f)) continue;
            if (e.isDirectory()) cssFiles(f, skip, out); else if (e.name.endsWith('.css')) out.push(f);
        }
        return out;
    };
    // the product's: only the CSS files its JavaScript imports (a file no page loads styles nothing)
    const imported = [];
    for (const f of files.filter(f => inSlot(f) && f.endsWith('.js'))) {
        for (const m of fs.readFileSync(f, 'utf8').matchAll(/^\s*import\s+['"](\.{1,2}\/[^'"]+\.css)['"]/gm)) {
            const css = path.resolve(path.dirname(f), m[1]);
            if (fs.existsSync(css)) imported.push(css);
        }
    }
    const own = cssFiles(path.join(app, 'client'), [path.join(app, 'client', 'lib')]).concat(imported)
        .map(f => fs.readFileSync(f, 'utf8')).join('\n');
    for (const [cls, { where, inside }] of unprefixed) {
        const bs = inCss(bootstrap, cls);
        // Its own class, unless it is Bootstrap's inside .omp-ui (a product's rule on .btn does not bring its look back)
        if (inCss(own, cls) && !(bs && inside)) continue;
        // Bootstrap's utilities (p-4, d-flex, mb-2...) are !important: they still apply inside .omp-ui
        const bsUtility = bs && new RegExp(selector(cls).replace(/[\\.[\]()#%/:]/g, c => '\\' + c) + '(?![\\w-])[^{]*\\{[^}]*!important').test(bootstrap);
        if (bsUtility && inside) warnings.push(`${where}: ${cls} is Bootstrap's utility, inside .${UI_AREA}: it applies (it is !important) with Bootstrap's value, not Tailwind's; write ${p}${cls}`);
        else if (bs && inside) errors.push(`${where}: ${cls} is Bootstrap's, inside .${UI_AREA}: Bootstrap's look is reset there (Tailwind's preflight). Use ${p}... classes inside .${UI_AREA}, or move the element out of it`);
        else if (!inCss(tw, cls)) {
            // Another product's prefix (a template copied from it)
            const other = /^[a-z][a-z0-9]*:(?=.)/.exec(cls);
            if (other) errors.push(`${where}: ${cls} does nothing: no class has the prefix ${other[0]}. Tailwind and daisyUI classes start with ${p}`);
        }
        else if (bs) warnings.push(`${where}: ${cls} is Bootstrap's class (and daisyUI/Tailwind's without the prefix): Bootstrap styles it, not daisyUI (p-4 is 24px there, 16px in Tailwind); for daisyUI write ${p}${cls}`);
        else errors.push(`${where}: ${cls} is a Tailwind/daisyUI class without the prefix: it does nothing. Write ${p}${cls}`);
    }
}

// 7. The variables Tailwind writes with the prefix (--omp-spacing) and the platform's own (tokens.css, the other CSS
// files, setProperty in client/)
const platformFiles = files.filter(f => !inSlot(f)).concat(fs.readdirSync(path.join(app, 'client'), { recursive: true })
    .filter(f => f.endsWith('.css') && !f.startsWith(path.join('lib', 'ui'))).map(f => path.join(app, 'client', f)));
const platformVariables = new Set(platformFiles.flatMap(f => [...fs.readFileSync(f, 'utf8')
    .matchAll(/(?:^|[\s{;])(--omp-[\w-]+)\s*:|setProperty\(\s*['"](--omp-[\w-]+)/g)].map(m => m[1] || m[2])));
for (const name of new Set([...freshCss.matchAll(/(?:^|[\s{;])(--omp-[\w-]+)\s*:/g)].map(m => m[1]))) {
    if (platformVariables.has(name) && name !== '--omp-font-mono') errors.push(`the variable ${name} is written by the UI CSS and by the platform's own CSS or JavaScript: rename the platform's, or don't use the Tailwind class or theme variable that needs it`);
}

// 6. Every product has a theme, and no two themes have the same name
const repo = path.join(app, '..');
const isProduct = dir => fs.existsSync(path.join(dir, 'product.json'));
const given = process.argv.slice(2).map(dir => path.resolve(dir));
for (const dir of given.filter(dir => !isProduct(dir))) errors.push(`${dir} has no product.json: not a product`);
const siblings = fs.readdirSync(path.dirname(repo)).map(name => path.join(path.dirname(repo), name));
const products = new Map();    // product name -> its folder; the slot's copy of a product comes first
for (const dir of [slot, ...given, ...siblings].filter(isProduct)) {
    let name;
    try { name = JSON.parse(fs.readFileSync(path.join(dir, 'product.json'), 'utf8')).name; } catch (e) { /* productTheme says it */ }
    if (!products.has(name || dir)) products.set(name || dir, dir);
}
const themes = new Map();      // theme name -> whose it is
const claim = (theme, owner) => {
    if (themes.has(theme)) errors.push(`the theme name "${theme}" is used twice, by ${themes.get(theme)} and by ${owner}: give one of them another "theme" in product.json`);
    else themes.set(theme, owner);
};
// The themes in the CSS the app loads: [data-theme="omd"] { ... --color-primary: ... }
const inGen = [...css.matchAll(/\[data-theme="?([^"\]]+)"?\]\s*\{[^}]*--color-primary:/g)].map(m => m[1]);
for (const [name, dir] of products) {
    let theme;
    try { theme = productTheme(dir).name; } catch (e) { errors.push(`${name} has no theme: ${e.message}`); continue; }
    claim(theme, name);
    if (dir !== slot) continue;
    const times = inGen.filter(t => t === theme).length;
    if (times !== 1) errors.push(`the theme "${theme}" of ${name} is ${times ? times + ' times' : 'not'} in ${rel(gen)}` +
        (times ? ': its ui/tailwind.css must not define it again' : ': run `meteor npm run build-ui-css` in app/'));
    for (const other of new Set(inGen.filter(t => t !== theme))) {
        claim(other, name + '\'s ui/tailwind.css');
        if (inGen.filter(t => t === other).length > 1) errors.push(`the theme "${other}" is defined more than once in ${rel(gen)}`);
    }
}
console.log('check-ui-css: themes: ' + [...themes].map(([theme, owner]) => `${theme} (${owner})`).join(', '));

for (const w of warnings) console.log('check-ui-css: warning: ' + w);
for (const e of errors) console.error('check-ui-css: ERROR: ' + e);
console.log(`check-ui-css: prefix ${p}, ${files.length} files, ${used.size} prefixed classes, ${errors.length} errors, ${warnings.length} warnings`);
process.exit(errors.length ? 1 : 0);

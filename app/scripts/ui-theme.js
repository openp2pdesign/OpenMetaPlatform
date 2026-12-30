// The daisyUI theme of a product, made from its design tokens (tokens.json) at build time: used by build-ui-css.js,
// which writes it into the UI CSS, and check-ui-css.js. The mapping is documented, with the tokens that are missing,
// in docs/platform/UI-THEMES.md: change both together.
//
// Each variable comes from, in this order:
//   1. the product's token, if there is one for it and the product gives it;
//   2. for a "-content" colour (text on a colour): black or white, whichever is more legible, when the colour under it
//      is the product's;
//   3. the platform's default (the build says so): a value of the look (imports/platform/look/look.css), or else
//      Bootstrap 5's.
const fs = require('fs');
const path = require('path');

// token: the token it is read from (lib/tokens.js knows it); missing: the token it would need, which the platform does
// not have (a proposed name, in no tokens.json: lib/tokens.js refuses it); on: the colour a "-content" is written on
const MAPPING = [
    { variable: '--color-base-100', missing: 'surface.base-100', fallback: '#ffffff' },
    { variable: '--color-base-200', missing: 'surface.base-200', fallback: 'var(--omp-shell-surface)' },
    { variable: '--color-base-300', missing: 'surface.base-300', fallback: 'var(--omp-shell-lines)' },
    { variable: '--color-base-content', missing: 'surface.base-content', fallback: 'var(--omp-shell-ink)' },
    { variable: '--color-primary', token: 'color.accent', fallback: 'var(--omp-look-accent)' },
    { variable: '--color-primary-content', token: 'color.on-accent', on: '--color-primary', fallback: '#ffffff' },
    { variable: '--color-secondary', token: 'color.muted', fallback: '#6c757d' },
    { variable: '--color-secondary-content', missing: 'color.on-muted', on: '--color-secondary', fallback: '#ffffff' },
    { variable: '--color-accent', token: 'color.chart-2', fallback: '#198754' },
    { variable: '--color-accent-content', missing: 'color.on-chart-2', on: '--color-accent', fallback: '#000000' },
    { variable: '--color-neutral', missing: 'surface.neutral', fallback: '#212529' },
    { variable: '--color-neutral-content', missing: 'surface.on-neutral', fallback: '#ffffff' },
    { variable: '--color-info', missing: 'status.info', fallback: '#0dcaf0' },
    { variable: '--color-info-content', missing: 'status.on-info', fallback: '#000000' },
    { variable: '--color-success', missing: 'status.success', fallback: '#198754' },
    { variable: '--color-success-content', missing: 'status.on-success', fallback: '#000000' },
    { variable: '--color-warning', missing: 'status.warning', fallback: '#ffc107' },
    { variable: '--color-warning-content', missing: 'status.on-warning', fallback: '#000000' },
    { variable: '--color-error', missing: 'status.error', fallback: '#dc3545' },
    // (white on this red is 4.53:1: a lighter red would be too light)
    { variable: '--color-error-content', missing: 'status.on-error', fallback: '#ffffff' },
    { variable: '--radius-box', missing: 'radius.box', fallback: 'var(--omp-look-radius-box)' },
    { variable: '--radius-field', missing: 'radius.field', fallback: 'var(--omp-look-radius)' },
    { variable: '--radius-selector', missing: 'radius.selector', fallback: 'var(--omp-look-radius)' },
    { variable: '--size-selector', missing: 'size.selector', fallback: '0.25rem' },
    { variable: '--size-field', missing: 'size.field', fallback: '0.25rem' },
    { variable: '--border', missing: 'border.width', fallback: '1px' },
    { variable: '--depth', missing: 'effect.depth', fallback: '0' },
    { variable: '--noise', missing: 'effect.noise', fallback: '0' },
    // Tailwind's, not daisyUI's (daisyUI has no font variable): omp:font-sans, omp:font-mono and the text
    // inside .omp-ui
    { variable: '--font-sans', tailwind: true, token: 'font.body',
        fallback: '"IBM Plex Sans", system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif' },
    { variable: '--font-mono', tailwind: true, token: 'font.mono',
        fallback: '"IBM Plex Mono", SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace' }
];

// Black or white, whichever has the higher WCAG contrast on the colour (#rgb, #rgba, #rrggbb or #rrggbbaa, as
// lib/tokens.js gives them; a transparent one is seen over the white page)
function contentFor(color) {
    let hex = color.slice(1);
    if (hex.length < 6) hex = hex.replace(/./g, '$&$&');
    const [r, g, b, a = 255] = hex.match(/../g).map(x => parseInt(x, 16));
    const [R, G, B] = [r, g, b].map(x => {
        const c = (x * a / 255 + 255 - a) / 255;
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    const l = 0.2126 * R + 0.7152 * G + 0.0722 * B;
    return 1.05 / (l + 0.05) >= (l + 0.05) / 0.05 ? '#ffffff' : '#000000';
}

// A module of lib/ (an ES module, loaded by Meteor in the app), without Node's warning that app/package.json does not
// say so ("type": "module" there would change how Meteor and the scripts read every file)
function fromLib(name) {
    const emitWarning = process.emitWarning;
    process.emitWarning = function(warning, options, ...rest) {
        const code = options && options.code || rest[0];
        if (code !== 'MODULE_TYPELESS_PACKAGE_JSON') emitWarning.call(process, warning, options, ...rest);
    };
    try { return require('../lib/' + name); } finally { process.emitWarning = emitWarning; }
}

const readJson = function(file) {
    try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { throw new Error(path.basename(file) + ' is not valid JSON: ' + e.message); }
};

// The theme of the product in a folder, or (no folder) of the platform alone. Throws, saying why, if its product.json
// or tokens.json is not valid. Returns { name, variables: [{ variable, value, source, ... }] }, source: 'token',
// 'contrast' or 'default'.
function productTheme(dir) {
    let name = 'omp';
    let given = {};
    if (dir) {
        // lib/ is loaded only here: the Dockerfile's `npm ci` runs the build before lib/ (and a product) is there
        name = fromLib('theme_name.js').themeName(readJson(path.join(dir, 'product.json')));
        const file = path.join(dir, 'tokens.json');
        // Checked as at startup: only known tokens, with safe values
        if (fs.existsSync(file)) given = fromLib('tokens.js').tokenVariables(readJson(file));
    }
    const done = {};
    const variables = MAPPING.map(m => {
        const value = m.token && given['--omp-' + m.token.replace('.', '-')];
        const under = m.on && done[m.on];
        const result = value ? { value, source: 'token' }
            : under && under.source === 'token' ? { value: contentFor(under.value), source: 'contrast' }
            : { value: m.fallback, source: 'default' };
        done[m.variable] = Object.assign({}, m, result);
        return done[m.variable];
    });
    return { name, variables };
}

// The theme as Tailwind input. Only [data-theme="<name>"] selects it: no default theme and no theme on .omp-ui
// itself, which would win over the data-theme of the page. color-scheme is inherited by the whole page (data-theme is
// on <html>), Bootstrap's part too: "normal" is what it is without a theme, so the theme only adds variables
function themeCss(theme) {
    const lines = tailwind => theme.variables.filter(v => Boolean(v.tailwind) === tailwind).map(v => `  ${v.variable}: ${v.value};\n`).join('');
    return `@plugin "daisyui/theme" {
  name: "${theme.name}";
  default: false;
  themecontroller: false;
  color-scheme: normal;
${lines(false)}}
@theme {
${lines(true)}}
`;
}

// What the build says: where the variables come from, and which are the platform's defaults
function themeReport(theme) {
    const of = source => theme.variables.filter(v => v.source === source);
    const list = (vs, text) => vs.map(text).join(', ');
    const notGiven = of('default').filter(v => v.token);
    const noToken = of('default').filter(v => v.missing);
    return [
        `theme ${theme.name}: ${of('token').length} of ${theme.variables.length} variables from the product's tokens` +
            (of('token').length ? ': ' + list(of('token'), v => `${v.variable} (${v.token})`) : ''),
        of('contrast').length && `theme ${theme.name}: black or white, by contrast: ` + list(of('contrast'), v => v.variable),
        notGiven.length && `theme ${theme.name}: PLATFORM DEFAULT, the product does not give the token: ` + list(notGiven, v => `${v.variable} (${v.token})`),
        noToken.length && `theme ${theme.name}: PLATFORM DEFAULT, no such token exists yet (docs/platform/UI-THEMES.md): ` + list(noToken, v => v.variable)
    ].filter(Boolean);
}

module.exports = { productTheme, themeCss, themeReport, fromLib };

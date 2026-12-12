// A product's design tokens (its tokens.json, given to defineProduct in
// both.js): checked here at startup, and turned into CSS (server/brand.js puts
// it in the head of every page). The format is the W3C Design Tokens Community
// Group's ($type, $value, groups, $extensions), so that other tools (the
// project website, at build time) read the same file. The platform knows a
// fixed set of tokens (TOKENS below: each is a --omp-* CSS variable, whose
// default is in client/stylesheets/tokens.css); an unknown one is an error, so
// that a typo doesn't silently fall back to the default.
//
// $extensions["org.openmetadesign"] has what the format has no type for: the
// product's display name, mark and logos (equal to its brand's) and its font
// files (@font-face rules). The documentation is docs/platform/PRODUCT-CONTRACT.md.
import { markProblem } from './brand_mark.js';

// Every token the platform knows: its group, name and $type
export const TOKENS = {
    color: ['accent', 'accent-hover', 'on-accent', 'navbar-link', 'navbar-link-hover', 'navbar-link-active',
        'form-button', 'form-button-border', 'form-button-hover', 'muted', 'chart-1', 'chart-2'],
    font: ['body', 'display', 'mono', 'size-base', 'h1-weight', 'heading-weight']
};
const TYPES = { 'size-base': 'dimension', body: 'fontFamily', display: 'fontFamily', mono: 'fontFamily',
    'h1-weight': 'fontWeight', 'heading-weight': 'fontWeight' };
const typeOf = (group, name) => group === 'color' ? 'color' : TYPES[name];
export const EXTENSION = 'org.openmetadesign';

const GENERIC_FAMILIES = ['serif', 'sans-serif', 'monospace', 'cursive', 'fantasy', 'system-ui', 'ui-serif',
    'ui-sans-serif', 'ui-monospace', 'ui-rounded', 'math', 'emoji'];
// Strict patterns: the values end up in a <style>, so nothing else gets in
const HEX = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;
const FAMILY = /^[A-Za-z0-9][A-Za-z0-9 _-]*$/;
const PRODUCT_URL = /^\/product\/[A-Za-z0-9_./-]+$/;
const FONT_FILE = /^\/product\/[A-Za-z0-9_./-]+\.(woff2|woff|ttf|otf)$/;
const UNICODE_RANGE = /^U\+[0-9A-Fa-f?]{1,6}(-[0-9A-Fa-f]{1,6})?(, *U\+[0-9A-Fa-f?]{1,6}(-[0-9A-Fa-f]{1,6})?)*$/;
const FORMATS = { woff2: 'woff2', woff: 'woff', ttf: 'truetype', otf: 'opentype' };

const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const fail = function(where, message) {
    throw new Error('defineProduct (tokens' + (where ? '.' + where : '') + '): ' + message);
};
const onlyKeys = function(where, object, allowed) {
    Object.keys(object).forEach(function(key) {
        if (!allowed.includes(key)) fail(where, 'unknown key "' + key + '" (allowed: ' + allowed.join(', ') + ')');
    });
};
const hex2 = component => Math.round(component * 255).toString(16).padStart(2, '0');

// A color $value: a hex string ("#f57f2a", the format's earlier drafts), or
// the 2025 format's object { colorSpace: "srgb", components: [r, g, b] (0-1),
// alpha, hex }. Returns the CSS colour.
const colorCss = function(where, value) {
    if (typeof value === 'string') {
        if (!HEX.test(value)) fail(where, 'a color $value must be a hex colour (#rrggbb) or a { colorSpace, components } object');
        return value.toLowerCase();
    }
    if (!isObject(value)) fail(where, 'a color $value must be a hex colour or a { colorSpace, components } object');
    onlyKeys(where + '.$value', value, ['colorSpace', 'components', 'alpha', 'hex']);
    if (value.colorSpace !== 'srgb') fail(where, 'colorSpace must be "srgb"');
    const c = value.components;
    if (!Array.isArray(c) || c.length !== 3 || !c.every(x => typeof x === 'number' && x >= 0 && x <= 1)) {
        fail(where, 'components must be three numbers from 0 to 1');
    }
    if (value.alpha !== undefined && !(typeof value.alpha === 'number' && value.alpha >= 0 && value.alpha <= 1)) {
        fail(where, 'alpha must be a number from 0 to 1');
    }
    const fromComponents = '#' + c.map(hex2).join('');
    if (value.hex !== undefined) {
        if (typeof value.hex !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(value.hex)) fail(where, 'hex must be #rrggbb');
        if (value.hex.toLowerCase() !== fromComponents) fail(where, 'hex ' + value.hex + ' is not the components (' + fromComponents + ')');
    }
    const alpha = value.alpha === undefined || value.alpha === 1 ? '' : hex2(value.alpha);
    return fromComponents + alpha;
};

// A dimension $value: { value, unit } (px or rem)
const dimensionCss = function(where, value) {
    if (!isObject(value)) fail(where, 'a dimension $value must be { value, unit }');
    onlyKeys(where + '.$value', value, ['value', 'unit']);
    if (typeof value.value !== 'number' || !(value.value > 0)) fail(where, 'value must be a positive number');
    if (!['px', 'rem'].includes(value.unit)) fail(where, 'unit must be px or rem');
    return value.value + value.unit;
};

// A fontFamily $value: a family name or an array of them
const fontFamilyCss = function(where, value) {
    const families = typeof value === 'string' ? [value] : value;
    if (!Array.isArray(families) || !families.length || !families.every(f => typeof f === 'string' && FAMILY.test(f))) {
        fail(where, 'a fontFamily $value must be a font name or an array of them (letters, digits, spaces, - and _)');
    }
    return families.map(f => GENERIC_FAMILIES.includes(f) ? f : '"' + f + '"').join(', ');
};
// A fontWeight $value: a number from 1 to 1000 (the format's names, "bold"...,
// are not taken: a number says which font file is meant)
const fontWeightCss = function(where, value) {
    if (!Number.isInteger(value) || value < 1 || value > 1000) fail(where, 'a fontWeight $value must be a whole number from 1 to 1000');
    return String(value);
};
const VALUE_CSS = { color: colorCss, dimension: dimensionCss, fontFamily: fontFamilyCss, fontWeight: fontWeightCss };

// The heading weights must have a font file: when the product gives the font
// files of its body font (the first family of font.body), each heading weight
// must be one of their weights (normal style), so that the browser never
// synthesises bold or picks another weight
const checkHeadingWeights = function(tokens) {
    const font = tokens.font || {};
    const body = font.body && font.body.$value;
    const family = Array.isArray(body) ? body[0] : body;
    const faces = ((tokens.$extensions && tokens.$extensions[EXTENSION] && tokens.$extensions[EXTENSION].fonts) || [])
        .filter(face => face.family === family && (face.style || 'normal') === 'normal');
    if (!family || !faces.length) return;
    const weights = faces.map(face => face.weight);
    ['h1-weight', 'heading-weight'].forEach(function(name) {
        if (font[name] && !weights.includes(font[name].$value)) {
            fail('font.' + name, font[name].$value + ' has no font file of ' + family + ' (its files: ' + Array.from(new Set(weights)).sort().join(', ') + ')');
        }
    });
};

const checkExtension = function(extension) {
    const where = '$extensions.' + EXTENSION;
    if (!isObject(extension)) fail(where, 'must be an object { name, logo, fonts }');
    onlyKeys(where, extension, ['name', 'mark', 'logo', 'fonts']);
    if (extension.name !== undefined && typeof extension.name !== 'string') fail(where, 'name must be a string');
    if (extension.mark !== undefined) {
        const problem = markProblem(extension.mark);
        if (problem) fail(where, 'mark ' + problem);
    }
    if (extension.logo !== undefined) {
        if (!isObject(extension.logo)) fail(where, 'logo must be an object { small, large }');
        onlyKeys(where + '.logo', extension.logo, ['small', 'large']);
        Object.keys(extension.logo).forEach(function(key) {
            if (!PRODUCT_URL.test(extension.logo[key])) fail(where, 'logo.' + key + ' must be a /product/... URL');
        });
    }
    if (extension.fonts !== undefined) {
        if (!Array.isArray(extension.fonts)) fail(where, 'fonts must be an array');
        extension.fonts.forEach(function(face, index) {
            const at = where + '.fonts[' + index + ']';
            if (!isObject(face)) fail(at, 'must be an object { family, weight, style, src, unicodeRange }');
            onlyKeys(at, face, ['family', 'weight', 'style', 'src', 'unicodeRange']);
            if (typeof face.family !== 'string' || !FAMILY.test(face.family)) fail(at, 'family must be a font name');
            if (!Number.isInteger(face.weight) || face.weight < 1 || face.weight > 1000) fail(at, 'weight must be a number from 1 to 1000');
            if (face.style !== undefined && !['normal', 'italic'].includes(face.style)) fail(at, 'style must be normal or italic');
            if (!FONT_FILE.test(face.src)) fail(at, 'src must be a /product/... URL of a .woff2, .woff, .ttf or .otf file');
            if (face.unicodeRange !== undefined && !UNICODE_RANGE.test(face.unicodeRange)) fail(at, 'unicodeRange must be a CSS unicode-range (U+0000-00FF, U+0131...)');
        });
    }
};

// Checks the tokens (defineProduct's check) and returns their CSS variables:
// { '--omp-color-accent': '#f57f2a', ... }
export const tokenVariables = function(tokens) {
    if (!isObject(tokens)) fail('', 'must be an object (the product\'s tokens.json)');
    onlyKeys('', tokens, Object.keys(TOKENS).concat(['$schema', '$description', '$extensions']));
    const variables = {};
    Object.keys(TOKENS).forEach(function(group) {
        if (tokens[group] === undefined) return;
        if (!isObject(tokens[group])) fail(group, 'must be a group (an object)');
        const groupType = tokens[group].$type;
        Object.keys(tokens[group]).forEach(function(name) {
            if (['$type', '$description'].includes(name)) return;
            const where = group + '.' + name;
            if (!TOKENS[group].includes(name)) fail(group, 'unknown token "' + name + '" (known: ' + TOKENS[group].join(', ') + ')');
            const token = tokens[group][name];
            if (!isObject(token) || !('$value' in token)) fail(where, 'must be a token { $value }');
            onlyKeys(where, token, ['$value', '$type', '$description']);
            const type = token.$type || groupType;
            if (type !== typeOf(group, name)) fail(where, '$type must be "' + typeOf(group, name) + '"');
            variables['--omp-' + group + '-' + name] = VALUE_CSS[type](where, token.$value);
        });
    });
    if (tokens.$extensions !== undefined) {
        if (!isObject(tokens.$extensions)) fail('$extensions', 'must be an object');
        if (tokens.$extensions[EXTENSION] !== undefined) checkExtension(tokens.$extensions[EXTENSION]);
    }
    checkHeadingWeights(tokens);
    return variables;
};

// The platform's part of $extensions: { name, logo, fonts }
export const tokenExtension = tokens => (tokens && tokens.$extensions && tokens.$extensions[EXTENSION]) || {};

// The CSS of the tokens: the @font-face rules, then :root with the variables
export const tokensCss = function(tokens) {
    const variables = tokenVariables(tokens);
    const faces = (tokenExtension(tokens).fonts || []).map(function(face) {
        return '@font-face { font-family: "' + face.family + '"; font-style: ' + (face.style || 'normal') +
            '; font-weight: ' + face.weight + '; src: url(' + face.src + ') format("' +
            FORMATS[face.src.split('.').pop()] + '");' + (face.unicodeRange ? ' unicode-range: ' + face.unicodeRange + ';' : '') + ' }';
    });
    const names = Object.keys(variables);
    return faces.concat(names.length ? [':root { ' + names.map(n => n + ': ' + variables[n] + ';').join(' ') + ' }'] : []).join('\n');
};

// The display name, mark and logos of the tokens must be the brand's: one
// product, one name, wherever it is read. Tokens that give the name must also
// give the mark if the brand has one (and none if it hasn't), so that the
// website shows the name as the app does.
export const checkTokensMatchBrand = function(tokens, brand) {
    const extension = tokenExtension(tokens);
    if (extension.name !== undefined && extension.name !== brand.name) {
        fail('$extensions.' + EXTENSION + '.name', '"' + extension.name + '" is not the brand\'s name "' + brand.name + '"');
    }
    if (extension.name !== undefined || extension.mark !== undefined) {
        const own = extension.mark === undefined ? null : extension.mark;
        const brands = brand.mark === undefined ? null : brand.mark;
        if (own !== brands) {
            fail('$extensions.' + EXTENSION + '.mark', (own === null ? 'missing' : '"' + own + '"') + ', but the brand\'s mark is ' + (brands === null ? 'not set' : '"' + brands + '"'));
        }
    }
    if (extension.logo !== undefined) {
        ['small', 'large'].forEach(function(key) {
            const own = extension.logo[key], brands = brand.logo && brand.logo[key];
            if (own !== brands) fail('$extensions.' + EXTENSION + '.logo.' + key, String(own) + ' is not the brand\'s logo ' + String(brands));
        });
    }
};

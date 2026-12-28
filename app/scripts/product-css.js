// The rules of a product's stylesheet that reach outside its own class, for
// scripts/check-product.js. A product's class is its prefix in lowercase: a
// rule is its own when each of its selectors starts with .omd or .omd-...
// (.omd .btn, .omd.flow i, .omd-note). Of the rest, @media and the like are
// looked into, a @keyframes needs a name starting with omd-, and any other
// at-rule (@font-face, @import...) counts as outside.
'use strict';

// Splits at `separator`, but not inside (), [] or a string
const split = function(text, separator) {
    const parts = [''];
    let depth = 0;
    let quote = null;
    for (let i = 0; i < text.length; i++) {
        const c = text[i];
        if (c === '\\') { parts[parts.length - 1] += c + (text[++i] || ''); continue; }
        if (quote) { if (c === quote) quote = null; } else if (c === '"' || c === "'") quote = c;
        else if (c === '(' || c === '[') depth++;
        else if (c === ')' || c === ']') depth--;
        if (c === separator && !depth && !quote) parts.push('');
        else parts[parts.length - 1] += c;
    }
    return parts.map(part => part.trim()).filter(Boolean);
};

// The top-level rules of a text: { head, body } (body null: an at-rule that
// ends with ;, such as @import)
const rules = function(text) {
    const found = [];
    let head = '';
    let quote = null;
    let paren = 0;
    for (let i = 0; i < text.length; i++) {
        const c = text[i];
        if (c === '\\') { head += c + (text[++i] || ''); continue; }
        if (quote) { if (c === quote) quote = null; } else if (c === '"' || c === "'") quote = c;
        else if (c === '(') paren++;
        else if (c === ')') paren--;
        else if (c === ';' && !paren) { if (head.trim()) found.push({ head: head.trim(), body: null }); head = ''; continue; } else if (c === '{' && !paren) {
            const start = i + 1;
            let depth = 1;
            let inside = null;
            while (depth && ++i < text.length) {
                const d = text[i];
                if (d === '\\') i++;
                else if (inside) { if (d === inside) inside = null; } else if (d === '"' || d === "'") inside = d;
                else if (d === '{') depth++;
                else if (d === '}') depth--;
            }
            found.push({ head: head.trim(), body: text.slice(start, i) });
            head = '';
            continue;
        }
        head += c;
    }
    return found;
};

// The selectors and at-rules of `css` that are not the class's own
const outside = function(css, name) {
    const own = new RegExp('^\\.' + name + '(?![\\w])');
    // .omd + x and .omd ~ x are elements beside the product's, not inside
    const beside = new RegExp('^\\.' + name + '[^\\s>]*\\s*[+~]');
    const look = text => rules(text).flatMap(function(rule) {
        const at = (rule.head.match(/^@([\w-]+)/) || [])[1];
        if (!at) return split(rule.head, ',').filter(selector => !own.test(selector) || beside.test(selector));
        if (rule.body !== null && ['media', 'supports', 'container', 'layer', 'scope', 'starting-style'].includes(at)) return look(rule.body);
        if (/keyframes$/.test(at) && new RegExp('^@[\\w-]+\\s+["\']?' + name + '-').test(rule.head)) return [];
        return [rule.head.replace(/\s+/g, ' ')];
    });
    return look(css.replace(/\/\*[\s\S]*?\*\//g, ''));
};

module.exports = { outside };

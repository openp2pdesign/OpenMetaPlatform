// The brand's mark: an optional short string shown before the product's name
// (OpenMetaDesign: "÷÷÷", so its page title reads "÷÷÷Open Meta Design").
// Checked for the brand (lib/define_product.js) and for the tokens' copy of it
// (lib/tokens.js, read by the project website).
//
// The platform joins the mark and the text with nothing in between: the mark
// is written exactly as given. By convention a mark is one symbol repeated
// three times, attached to the name ("÷÷÷", the template's "□□□", the
// platform's own "■■■" in platform.json). So the mark is written once, the
// same way, wherever it is read (page, navbar, website).

export const MARK_MAX_LENGTH = 8;

// Plain text only: no markup or entity characters, no control characters or
// line breaks; the only space allowed is single spaces (U+0020), not at the
// start (a trailing one separates the mark from the name).
const FORBIDDEN = /[<>&"'`\p{Cc}\p{Cf}\p{Zl}\p{Zp}]|[^\S ]|  /u;

// Returns an error message, or null if the mark is fine
export const markProblem = function(mark) {
    if (typeof mark !== 'string') return 'must be a string';
    const length = Array.from(mark).length;
    if (length === 0) return 'must not be empty (leave it out instead)';
    if (length > MARK_MAX_LENGTH) return 'must be at most ' + MARK_MAX_LENGTH + ' characters (it has ' + length + ')';
    if (FORBIDDEN.test(mark)) return 'must be plain text: no markup (< > & " \' `), control characters, line breaks, tabs or double spaces';
    if (mark.startsWith(' ')) return 'must not start with a space';
    return null;
};

// The mark (if any) followed by the text
export const withMark = (mark, text) => (mark || '') + text;

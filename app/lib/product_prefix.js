// A product's prefix (product.json's "prefix"): its templates' names start
// with it. Checked at startup (lib/product.js), by the UI CSS build
// (scripts/build-ui-css.js) and by bin/check-product
// (scripts/check-product.js); bin/use-product has the same rule.
//
// "Omp" is the platform's: its own CSS classes and variables (omp-..., --omp-...)
// and the prefix of the Tailwind and daisyUI classes in every product (omp:btn).
const PREFIX = /^[A-Z][A-Za-z0-9]*$/;
export const PLATFORM_PREFIX = 'Omp';

// What is wrong with it, or null
export const prefixProblem = function(prefix) {
    if (typeof prefix !== 'string' || !PREFIX.test(prefix)) {
        return 'must be a capitalised word, like Tpl (it is ' + JSON.stringify(prefix) + ')';
    }
    if (prefix.toLowerCase() === PLATFORM_PREFIX.toLowerCase()) {
        return JSON.stringify(prefix) + ' is reserved for the platform: choose another';
    }
    return null;
};

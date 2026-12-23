// The name of the product's UI theme (daisyUI): product.json's "theme", or
// else its "prefix" in lowercase (Omd -> omd). The build
// (scripts/ui-theme.js) gives this name to the theme it makes from the
// product's tokens, and server/brand.js selects it with data-theme on <html>:
// both take it from here, so they can't disagree.
const THEME = /^[a-z][a-z0-9-]*$/;

export const themeName = function(productInfo) {
    const name = productInfo.theme === undefined ? String(productInfo.prefix || '').toLowerCase() : productInfo.theme;
    if (typeof name !== 'string' || !THEME.test(name)) {
        throw new Error('The product ' + productInfo.name + ' has no usable theme name (' + JSON.stringify(name) + '): "theme" in product.json, or else "prefix", must be lowercase letters, digits and -, starting with a letter.');
    }
    return name;
};

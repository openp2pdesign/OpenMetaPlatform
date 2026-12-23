// The layout of the project page: product.json's "layout". "shell" is the new
// one (imports/platform/shell/: views on the left, the product's view in the
// middle, a panel on the right); without it, the page is as it always was
// (client/templates/layouts/, client/templates/projects/viz/). The UI CSS
// build reads the same key (scripts/ui-sources.js).
export const layoutName = function(productInfo) {
    if (productInfo.layout === undefined) return 'default';
    if (productInfo.layout === 'shell') return 'shell';
    throw new Error('The product ' + productInfo.name + ' has an unknown "layout" in product.json (' + JSON.stringify(productInfo.layout) + '): it can be "shell", or left out.');
};

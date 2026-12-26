// Puts the product's brand (imports/product/brand.js) in the head of every
// page, on the server: the title (the mark, if any, then the brand's title), the description and the brand's other
// head tags (favicons...), then its design tokens (tokens.json: @font-face
// rules and --omp-* variables, lib/tokens.js). The head's dynamic part comes
// after the app's stylesheet, so the tokens override the defaults of
// client/stylesheets/tokens.css. client/head.html has the rest of the head.
import { WebApp, WebAppInternals } from 'meteor/webapp';
import { brand, brandDisplay, theme, tokens } from '../lib/product.js';
import { tokensCss } from '../lib/tokens.js';

const escape = function(text) {
    return String(text).replace(/[&<>"']/g, function(c) {
        return {
            '&': '&amp;',
            '<': '&lt;',
            '>': '&gt;',
            '"': '&quot;',
            "'": '&#39;'
        }[c];
    });
};

const brandHead = [
    '<meta name="description" content="' + escape(brand.description) + '">',
    '<title>' + escape(brandDisplay.pageTitle) + '</title>'
].concat(brand.headTags || [], tokens ? ['<style id="omp-tokens">\n' + tokensCss(tokens) + '\n</style>'] : []).join('\n');

WebAppInternals.registerBoilerplateDataCallback('platform-brand', function(request, data) {
    data.dynamicHead = (data.dynamicHead || '') + brandHead + '\n';
});

// <html lang="en" data-theme="omd">. lang: the default language, which
// client/lib/i18n.js changes to the user's. data-theme: selects the product's UI theme (the daisyUI
// variables in client/lib/ui/ui.gen.css, scripts/ui-theme.js)
WebApp.addHtmlAttributeHook(() => ({ lang: 'en', 'data-theme': theme }));

// The product's brand (imports/product/brand.js) in templates: {{brand.name}},
// {{brand.logo.small}}...
import { Template } from 'meteor/templating';
import { brand, brandDisplay } from '../lib/product.js';

// Also {{brand.displayName}} and {{brand.pageTitle}}: the mark (if any)
// followed by the name, or by the title (lib/product.js)
const brandForTemplates = Object.assign({}, brand, brandDisplay);

Template.registerHelper('brand', function() {
    return brandForTemplates;
});

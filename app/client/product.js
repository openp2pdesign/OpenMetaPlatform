// Loads the product's client code (imports/product/client.js), and gives the
// project page (client/templates/projects/viz) what the product draws on it:
// its declaration (client.js's defineProduct). Every part of projectPage is
// optional.
import { Template } from 'meteor/templating';
import { i18n } from 'meteor/universe:i18n';
// Before the product: the templates registered so far
import { templateNames, templatesBeforeProduct } from '/imports/platform/template_names.js';
import * as client from '/imports/product/client.js';
import { productDefinition } from '../lib/define_product.js';
import { overviewView, platformTabs, viewsProblem } from '../lib/project_views.js';
import { iconProblem } from '/imports/platform/icons/tabler.js';
import { product as productInfo, settingsFields, productItems, layout } from '../lib/product.js';

const definition = productDefinition(client, 'client');
const product = definition.projectPage;
const pages = definition.pages;

// The templates the product registered must start with its prefix
// (product.json): they share one namespace with the platform's
const productTemplates = templateNames().filter(function(name) {
    return !templatesBeforeProduct.includes(name);
});
const unprefixed = productTemplates.filter(function(name) {
    return !name.startsWith(productInfo.prefix);
});
if (unprefixed.length) {
    throw new Error('The product ' + productInfo.name + ' has templates without its prefix ' + productInfo.prefix + ' (product.json): ' + unprefixed.join(', '));
}

// Its views are in the project page with the platform's: each has its own id
// and its own address (?view=...)
const sameViews = viewsProblem([
    { from: 'the platform', views: [overviewView].concat(platformTabs) },
    { from: 'the product ' + productInfo.name, views: (product && product.tabs) || [] }
]);
if (sameViews) {
    throw new Error('The views of the project page (projectPage.tabs): ' + sameViews + '.');
}

// A view's icon may be one of the platform's Tabler icons, if it is there
((product && product.tabs) || []).forEach(function(tab) {
    const problem = iconProblem(tab.icon);
    if (problem) throw new Error('The view ' + tab.id + ' of the product ' + productInfo.name + ': ' + problem + '.');
});

// The forms of its items: only the shell shows them, each for a declared kind
// and its fields
const itemForms = (product && product.itemForms) || {};
if (Object.keys(itemForms).length && layout !== 'shell') {
    throw new Error('The product ' + productInfo.name + ' has projectPage.itemForms, which need "layout": "shell" in product.json');
}
const formFields = Object.keys(itemForms).flatMap(function(kind) {
    if (!productItems[kind]) {
        throw new Error('The product ' + productInfo.name + ' has a form (projectPage.itemForms) for ' + kind + ', which is not one of its items (both.js)');
    }
    itemForms[kind].fields.forEach(function(field) {
        if (!productItems[kind].fields.includes(field.name)) {
            throw new Error('The product ' + productInfo.name + ' has a form (projectPage.itemForms.' + kind + ') with the field ' + field.name + ', which its items do not have');
        }
    });
    return itemForms[kind].fields;
});

// The texts of the product's declaration are i18n keys: each must have an
// English text (a plain text, or a typo, would show nothing)
const hasText = function(key) {
    return typeof i18n.getTranslations(key, 'en') === 'string';
};
const keys = ((product && product.tabs) || []).map(function(tab) {
    return tab.title;
}).concat(((product && product.tabs) || []).flatMap(function(tab) {
    return [tab.label, tab.short, tab.help].filter(Boolean);
}), settingsFields.map(function(field) {
    return field.label;
}), settingsFields.filter(function(field) {
    return field.link;
}).map(function(field) {
    return field.link.label;
}), formFields.map(function(field) {
    return field.label;
}));
const missing = keys.filter(function(key) {
    return !hasText(key);
});
if (missing.length) {
    throw new Error('The product ' + productInfo.name + ' uses i18n keys that have no English text: ' + missing.join(', ') + ' (tab titles, settings labels and form labels are i18n keys)');
}

export const projectPage = Object.assign({
    // Tabs shown with the platform's: { id, title (an i18n key), icon,
    // template, order, label, short and help (optional, i18n keys: the
    // shell's), slug (optional: its name in the address) }
    tabs: [],
    // Template names: the main visualization, and a column next to the
    // description (null: none)
    visualization: null,
    info: null,
    // Event map added to the project page (ProjectsViz)
    events: {},
    // Publications the project page subscribes to
    subscriptions: [],
    // The forms of the product's items in the shell's Details tab, by kind
    itemForms: {}
}, product || {});

// The product's own pages, by template name: home (the whole home page) and
// help. Without one, the platform shows a generic page made from the brand.
export const productPages = Object.assign({
    home: null,
    help: null
}, pages || {});
Template.registerHelper('productPages', function() {
    return productPages;
});

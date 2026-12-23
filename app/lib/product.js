// Loads the product (imports/product/) on client and server: its
// collections and schemas, and its declaration (both.js's defineProduct):
// its brand, its fields of the project document and its settings fields.
// Then the project schema, generic fields plus the product's, is attached to
// Projects, and the settings schema to Settings.
import { Projects, ProjectSchema } from './collections/projects.js';
import { Settings, platformSettingsFields, settingsSchema } from './collections/settings.js';
import { platformVersion } from '/imports/platform/api.js';
import { productDefinition } from './define_product.js';
import { checkTokensMatchBrand } from './tokens.js';
import { withMark } from './brand_mark.js';
import { resolveItems } from './items.js';
import { themeName } from './theme_name.js';
import { layoutName } from './layout_name.js';
import { prefixProblem } from './product_prefix.js';
import productInfo from '/imports/product/product.json';
import * as both from '/imports/product/both.js';

// The product's product.json: its name, title, and the platform API version
// it was written for (major.minor), which must be this one
export const product = productInfo;
if (String(productInfo.platform) !== platformVersion) {
    throw new Error('The product ' + productInfo.name + ' is written for platform ' + productInfo.platform + ', this is platform ' + platformVersion + '.');
}

// Its templates' prefix (checked on the client, client/product.js)
const wrongPrefix = prefixProblem(productInfo.prefix);
if (wrongPrefix) {
    throw new Error('The product ' + productInfo.name + ' needs a "prefix" in product.json (its templates\' names start with it): it ' + wrongPrefix + '.');
}

// Its UI theme, made by the build from its tokens (scripts/ui-theme.js) and
// selected by server/brand.js
export const theme = themeName(productInfo);

// Its layout ("layout" in product.json), checked here at startup
export const layout = layoutName(productInfo);

const definition = productDefinition(both, 'both');

// The product's brand, for server/brand.js and client/brand.js
export const brand = definition.brand;

// What the platform shows of it: the mark (if any) before the display name
// (the navbar brand, e.g. the logo's alt text) and before the title (the
// page title, the generic home page's heading)
export const brandDisplay = {
    displayName: withMark(brand.mark, brand.name),
    pageTitle: withMark(brand.mark, brand.title)
};

// Its design tokens (its tokens.json), or null: the platform's defaults
// (client/stylesheets/tokens.css). server/brand.js puts them in the head.
export const tokens = definition.tokens || null;
if (tokens) checkTokensMatchBrand(tokens, brand);

// The settings fields: the product's first (as on the Admin page), then the
// platform's
export const settingsFields = (definition.settingsFields || []).concat(platformSettingsFields);
Settings.attachSchema(settingsSchema(settingsFields));

ProjectSchema.extend(definition.projectFields || {});
Projects.attachSchema(ProjectSchema);

// The product's item kinds (defineProduct's items), resolved against the
// project schema (lib/items.js): checked here, at startup
export const productItems = resolveItems(definition.items, ProjectSchema);

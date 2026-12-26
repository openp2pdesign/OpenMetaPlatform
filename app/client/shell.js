// The shell (imports/platform/shell/), only for a product that asks for it
// ("layout": "shell" in product.json). After client/product.js: the shell
// shows the product's views.
import { layoutName } from '../lib/layout_name.js';
import productInfo from '/imports/product/product.json';

if (layoutName(productInfo) === 'shell') {
    require('/imports/platform/shell/index.js');
}

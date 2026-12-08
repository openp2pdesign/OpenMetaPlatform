// Where the app under test runs, for every script (the platform's and the product's):
// - BASE: its URL (default http://localhost:3000);
// - MONGO_URL: its MongoDB (default: the dev database that `meteor run` starts on the app's port + 1);
// - APP: the platform's app folder (default: this repo's app/);
// - PRODUCT_DIR: the product in its slot (default APP/imports/product).
// Example, a second app on port 3100: BASE=http://localhost:3100 tests/run routes.js out.json
// From the shell: node tests/omp/env.js [base|mongoUrl|app|productDir|testsDir]
const path = require('path');
const base = (process.env.BASE || 'http://localhost:3000').replace(/\/$/, '');
const mongoUrl = process.env.MONGO_URL || 'mongodb://127.0.0.1:' + (Number(new URL(base).port || 80) + 1) + '/meteor';
const testsDir = path.resolve(__dirname, '..');
const app = path.resolve(process.env.APP || path.join(testsDir, '../app'));
const productDir = path.resolve(process.env.PRODUCT_DIR || path.join(app, 'imports/product'));
module.exports = { base, mongoUrl, app, productDir, testsDir };
if (require.main === module) console.log(process.argv[2] ? module.exports[process.argv[2]] : JSON.stringify(module.exports));

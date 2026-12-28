// Unit tests, no app: the rules a product's stylesheets must follow (app/scripts/product-css.js) and the names of the
// project page's views (app/lib/project_views.js), both used by bin/check-product. Run: node --test tests/product-rules.test.js
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { pathToFileURL } = require('url');
const { outside } = require('../app/scripts/product-css.js');

test('rules under the product\'s class are its own', () => {
  assert.deepStrictEqual(outside(`
    /* .modal { } */
    .omd { --omd-flow: #73f17b; }
    .omd .modal, .omd.flow .nav-tabs i, .omd-note:hover, .omd:not(.a, .b) > p { color: red }
    @media (max-width: 700px) { .omd .btn { color: red } @supports (gap: 1px) { .omd .btn { color: red } } }
    @keyframes omd-blinker { 50% { opacity: 0 } }
    .omd .a::after { content: "} .modal {"; } .omd [title="a, .b"] { color: red }`, 'omd'), []);
});
test('any other rule reaches outside', () => {
  const rule = css => outside(css, 'omd');
  assert.deepStrictEqual(rule('.modal { color: red }'), ['.modal']);
  assert.deepStrictEqual(rule('.omd .a, .btn-default { color: red }'), ['.btn-default']);
  assert.deepStrictEqual(rule('.omdx { color: red } .omd_x { color: red }'), ['.omdx', '.omd_x']);
  assert.deepStrictEqual(rule('body .omd { color: red }'), ['body .omd']);
  assert.deepStrictEqual(rule('.omd ~ .navbar, .omd + p { color: red }'), ['.omd ~ .navbar', '.omd + p']);
  assert.deepStrictEqual(rule('@media print { .fa-stack i { color: red } }'), ['.fa-stack i']);
  assert.deepStrictEqual(rule('@keyframes blinker { 50% { opacity: 0 } }'), ['@keyframes blinker']);
  assert.deepStrictEqual(rule('@import url("a.css;b"); :root { --a: 1 }'), ['@import url("a.css;b")', ':root']);
  assert.deepStrictEqual(rule('@font-face { font-family: x }'), ['@font-face']);
});
test('views: each has its own id and address, however many parts give them', async () => {
  const { viewsProblem, viewAddress, overviewView, platformTabs } = await import(pathToFileURL(path.join(__dirname, '../app/lib/project_views.js')));
  const platform = { from: 'the platform', views: [overviewView].concat(platformTabs) };
  assert.strictEqual(viewAddress({ id: 'view-notes' }), 'notes');
  assert.strictEqual(viewAddress({ id: 'omd-view-flows', slug: 'flows' }), 'flows');
  const a = { from: 'A', views: [{ id: 'omd-view-flows', slug: 'flows' }] };
  assert.strictEqual(viewsProblem([platform, a, { from: 'B', views: [{ id: 'view-networks' }] }]), null);
  assert.match(viewsProblem([platform, a, { from: 'B', views: [{ id: 'view-flows' }] }]), /address \?view=flows: "omd-view-flows" of A and "view-flows" of B/);
  assert.match(viewsProblem([platform, a, { from: 'B', views: [{ id: 'x', slug: 'flows' }] }]), /\?view=flows/);
  assert.match(viewsProblem([platform, a, { from: 'B', views: [{ id: 'omd-view-flows', slug: 'other' }] }]), /the id "omd-view-flows": of A and of B/);
  assert.match(viewsProblem([platform, { from: 'A', views: [{ id: 'a-view', slug: 'versions' }] }]), /of the platform and "a-view" of A/);
});

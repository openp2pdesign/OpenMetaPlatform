// The product's public files (branch platform-api): a product's public/ folder is copied to app/public/product/ and
// served at /product/... Checks, for the product in PRODUCT_DIR (env.js: APP/imports/product, APP default ../OpenMetaPlatform/app):
// - every file of PRODUCT_DIR/public answers 200 at /product/<path> with the file's own bytes (Meteor
//   answers unknown paths with the app's HTML page and a 200, so the status alone proves nothing);
// - every /product/ URL in the product's code (templates, JS, CSS, brand) and in the served head is one of them;
// - the URLs inside the product's CSS files that are served (url(...), relative to the CSS file);
// - the pages (home, help, a fresh project page, the admin page) request no /product/ URL that fails, and no image or
//   font of any URL answers with HTML.
// Usage: [BASE=...] [APP=...] [PRODUCT_DIR=...] node assets.js [out.json]   (dev user tester1 / Passw0rd!x)
const { chromium } = require('playwright-core');
const fs = require('fs');
const path = require('path');
const helpers = require('./omp/helpers.js');
const { base, app, productDir, adminUser, password } = helpers;
const publicDir = path.join(productDir, 'public');
const out = process.argv[2];
let failures = 0; const report = { app, files: 0, references: [] };
const check = (what, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) failures++;
  report[what] = (ok ? 'PASS ' : 'FAIL ') + JSON.stringify(got) + (ok ? '' : ' (expected ' + JSON.stringify(want) + ')');
  console.log(what + ': ' + report[what]);
};
// Files the OS leaves in folders (Finder's .DS_Store and ._* files, Windows' Thumbs.db) are git-ignored and not the product's.
const osJunk = name => name === '.DS_Store' || name === 'Thumbs.db' || name.startsWith('._');
const walk = dir => fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }).filter(e => !osJunk(e.name)).flatMap(e =>
  e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]) : [];
const url = rel => base + '/product/' + rel.split(path.sep).map(encodeURIComponent).join('/');
const get = async u => { const r = await fetch(u); return { status: r.status, type: r.headers.get('content-type') || '', body: Buffer.from(await r.arrayBuffer()) }; };

(async () => {
  // 1. Every file
  const files = walk(publicDir).map(f => path.relative(publicDir, f));
  report.files = files.length;
  const bad = [];
  for (const rel of files) {
    const r = await get(url(rel));
    if (r.status !== 200 || !r.body.equals(fs.readFileSync(path.join(publicDir, rel)))) bad.push(rel + ' ' + r.status + ' ' + r.type);
  }
  console.log(files.length + ' files in ' + path.relative(process.cwd(), publicDir));
  check('every public file served at /product/ with its own bytes', bad, []);

  // 2. References in the product's code, and in the served head
  const refs = new Set();
  for (const f of walk(productDir).filter(f => !f.startsWith(publicDir + path.sep) && !f.includes(path.sep + 'node_modules' + path.sep) && /\.(js|html|css|json)$/.test(f))) {
    const text = fs.readFileSync(f, 'utf8');
    for (const m of text.matchAll(/["'(]\/?product\/([^"' )?#]+)/g)) refs.add(m[1]);
  }
  const html = await (await fetch(base + '/')).text();
  const head = html.slice(0, html.indexOf('</head>'));
  for (const m of head.matchAll(/(?:href|src|content)="\/product\/([^"?#]+)"/g)) refs.add(m[1]);
  report.references = [...refs].sort();
  console.log(refs.size + ' /product/ references in the code and the head');
  check('every reference is a public file', [...refs].filter(r => !files.includes(decodeURIComponent(r).split('/').join(path.sep))).sort(), []);
  check('the head has the product\'s tags under /product/', /\/product\//.test(head) || !files.length, true);

  // 3. url(...) inside the served CSS files
  const cssBad = [];
  for (const rel of files.filter(f => f.endsWith('.css') && refs.has(f))) {
    const css = fs.readFileSync(path.join(publicDir, rel), 'utf8');
    for (const m of css.matchAll(/url\(['"]?([^'")]+)['"]?\)/g)) {
      if (/^(data:|https?:)/.test(m[1])) continue;
      const target = new URL(m[1], url(rel)).toString();
      const r = await get(target);
      if (r.status !== 200 || r.type.includes('text/html')) cssBad.push(rel + ' -> ' + m[1] + ' ' + r.status + ' ' + r.type);
    }
  }
  check('urls inside the served CSS', cssBad, []);

  // 4. The pages
  const b = await chromium.launch({ channel: 'chrome' });
  const p = await (await b.newContext({ viewport: { width: 1400, height: 1000 } })).newPage();
  const failed = [];
  p.on('response', r => {
    const u = r.url(), t = r.headers()['content-type'] || '';
    if ((u.includes('/product/') && r.status() >= 400) || (/\.(svg|png|ico|woff2?|ttf|eot)(\?|$)/.test(u) && t.includes('text/html'))) failed.push(r.status() + ' ' + t + ' ' + u.replace(base, ''));
  });
  p.on('requestfailed', r => { if (r.url().startsWith(base)) failed.push('failed ' + r.url().replace(base, '')); });
  await p.goto(base + '/'); await p.waitForTimeout(2000);
  await p.goto(base + '/help'); await p.waitForTimeout(1500);
  await p.goto(base + '/login'); await p.waitForSelector('#at-field-username_and_email');
  await p.fill('#at-field-username_and_email', adminUser); await p.fill('#at-field-password', password);
  await p.click('#at-btn'); await p.waitForURL('**/projects/list'); await p.waitForTimeout(1000);
  const pid = await p.evaluate(() => new Promise(r => Meteor.call('createProject', (e, x) => r(x))));
  await p.goto(base + '/projects/' + pid); await p.waitForTimeout(4000);
  const logo = await p.$eval('nav img', i => [i.getAttribute('src'), i.naturalWidth > 0]).catch(() => null);
  await p.goto(base + '/admin'); await p.waitForTimeout(1500);
  await p.evaluate(id => new Promise(r => Meteor.call('deleteProject', id, r)), pid);
  await b.close();
  check('pages: no failed /product/ request, no image answered with HTML', failed, []);
  check('navbar logo loaded', logo && logo[1], true);
  report.navbarLogo = logo && logo[0];

  if (out) fs.writeFileSync(out, JSON.stringify(report, null, 1));
  console.log(failures ? failures + ' FAILURES' : 'ALL PASS');
})().catch(e => { console.error('FAIL', e); process.exit(1); });

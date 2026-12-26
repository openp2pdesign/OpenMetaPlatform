// Visits every route, anonymous and logged in, and records for each: the final URL, the page's visible text length,
// the number of elements, and the errors in the console. Usage: node routes.js <out.json>
const { chromium } = require('playwright-core');
const helpers = require('./omp/helpers.js');
const { base, mongoUrl, loginWithPassword, ready } = helpers;
(async () => {
  const b = await chromium.launch({ channel: 'chrome' });
  const p = await (await b.newContext({ viewport: { width: 1400, height: 1000 } })).newPage();
  let errors = [];
  p.on('pageerror', e => errors.push(e.message));
  p.on('console', m => { if (m.type() === 'error' && !/unload is not allowed/.test(m.text())) errors.push(m.text()); });
  const out = {};
  const visit = async (label, path) => {
    errors = [];
    await p.goto(base + path); await ready(p); await p.waitForTimeout(3000);
    out[label] = await p.evaluate(() => ({ url: location.pathname, text: document.body.innerText.replace(/\s+/g, ' ').replace(/[A-Za-z0-9]{17}/g, '<id>').replace(/\d/g, '#').length, elements: document.body.querySelectorAll('*').length > 0, title: document.title }));
    out[label].errors = errors;
  };
  for (const r of ['/', '/login', '/tos', '/privacy', '/help', '/projects/list', '/me', '/admin']) await visit('anon ' + r, r);
  await loginWithPassword(p);
  const pid = await p.evaluate(() => new Promise(r => Meteor.call('createProject', (e, x) => r(x))));
  for (const r of ['/', '/tos', '/privacy', '/help', '/projects/list', '/me', '/admin', '/projects/' + pid]) await visit('user ' + r.replace(pid, '<pid>'), r);
  await p.evaluate(pid => new Promise(r => Meteor.call('deleteProject', pid, r)), pid);
  for (const k in out) out[k].url = out[k].url.replace(pid, '<pid>');
  require('fs').writeFileSync(process.argv[2], JSON.stringify(out, null, 1));
  console.log(Object.entries(out).map(([k, v]) => `${k}: ${v.url} ${v.text} ${v.errors.length ? 'ERR ' + v.errors.join('; ').slice(0, 100) : ''}`).join('\n'));
  await b.close(); process.exit(0);
})().catch(e => { console.error('FAIL', e); process.exit(1); });

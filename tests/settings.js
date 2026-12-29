// Settings: who receives which settings field, and updateSettings(values).
// Usage: tests/run settings.js [out.json]   (app on BASE, default :3000, dev DB, admin tester1 / Passw0rd!x)
// The fields: the platform's (TOS, privacy) and the product's settingsFields, which the product lists in its
// tests/app/suite.json, "settings": { "public": { key: 'text' | 'textarea' }, "secret": { ... } } (see README.md).
// - publications: an anonymous and a normal user get only the public fields (from 'settings'; 'adminSettings' gives
//   them nothing); an admin also gets the secret ones (from 'adminSettings'); a secret field that is not stored
//   (a fresh database) is stored for these checks and removed at the end;
// - updateSettings: anonymous and normal users are refused; an admin's unknown keys, wrong types and the old
//   three-string call are rejected and change nothing; declared keys are saved;
// - the Admin page draws one input per declared field and saves them;
// - every value is restored at the end, straight in MongoDB.
// (What a product does with its settings, e.g. OpenMetaDesign's geocoding with the key, is the product's own test.)
// Prints PASS/FAIL per check and "ALL PASS" or the number of failures.
const { chromium } = require('playwright-core');
const fs = require('fs');
const path = require('path');
const helpers = require('./omp/helpers.js');
const { base, mongoUrl, adminUser, productDir, mongodb } = helpers;
const { MongoClient } = mongodb();
const out = process.argv[2];

const PLATFORM = { TOS: 'textarea', privacy: 'textarea' };
// The product's fields, from its tests/app/suite.json (none if it has no such file)
const product = JSON.parse(fs.readFileSync(path.join(productDir, 'product.json'), 'utf8'));
const suiteFile = path.join(productDir, 'tests/app/suite.json');
const suite = fs.existsSync(suiteFile) ? JSON.parse(fs.readFileSync(suiteFile, 'utf8')) : {};
const P = Object.assign({ public: {}, secret: {} }, suite.settings);

let failures = 0; const report = {};
const check = (what, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) failures++;
  report[what] = (ok ? 'PASS ' : 'FAIL ') + JSON.stringify(got) + (ok ? '' : ' (expected ' + JSON.stringify(want) + ')');
  console.log(what + ': ' + report[what]);
};
async function page(b) {
  const p = await (await b.newContext({ viewport: { width: 1400, height: 1000 } })).newPage();
  p.errors = []; p.on('pageerror', e => p.errors.push(e.message)); return p;
}
const register = (b, name) => helpers.register(b, name, page);
const login = (b, user) => helpers.login(b, user, page);
const callIn = (p, name, ...args) => p.evaluate(([n, a]) => new Promise(res => Meteor.apply(n, a, (e, x) =>
  res(e ? { error: String(e.error), reason: e.reason } : { result: x === undefined ? null : x }))), [name, args]);
// The settings fields a separate DDP connection receives from one publication (anonymous, or logged in with the
// page's token), from its raw added/changed messages
const fieldsFrom = (p, anon, pub) => p.evaluate(([anon, pub]) => new Promise(async done => {
  const conn = DDP.connect(location.origin); const fields = new Set();
  conn._stream.on('message', raw => {
    const m = JSON.parse(raw);
    if ((m.msg === 'added' || m.msg === 'changed') && m.collection === 'settings') Object.keys(m.fields || {}).forEach(f => fields.add(f));
  });
  if (!anon) await new Promise(r => conn.apply('login', [{ resume: Accounts._storedLoginToken() }], r));
  await new Promise(r => conn.subscribe(pub, { onReady: r, onStop: r }));
  await new Promise(z => setTimeout(z, 800));
  conn.disconnect(); done([...fields].sort());
}), [anon, pub]);

(async () => {
  const b = await chromium.launch({ channel: 'chrome' });
  const mc = await MongoClient.connect(mongoUrl); const settings = mc.db().collection('settings');
  const original = await settings.findOne();
  // Puts the original values back, whatever happened
  const restore = async () => {
    const { _id, ...rest } = original;
    const unset = {}; Object.keys(await settings.findOne()).filter(k => k !== '_id' && !(k in rest)).forEach(k => { unset[k] = ''; });
    await settings.updateOne({ _id }, Object.assign({ $set: rest }, Object.keys(unset).length ? { $unset: unset } : {}));
    // (compared key by key: a field removed and set again comes back at the end of the document)
    const now = await settings.findOne(); const sorted = d => JSON.stringify(Object.keys(d).sort().map(k => [k, d[k]]));
    return sorted(now) === sorted(original);
  };
  try {
  const t = Date.now().toString(36);
  const user = await register(b, 'setuser' + t);
  const admin = await login(b, adminUser);
  const anon = await page(b); await anon.goto(base + '/'); await helpers.ready(anon); await anon.waitForTimeout(1000);
  const name = product.name; report.product = name;
  const publicKeys = Object.keys(Object.assign({}, PLATFORM, P.public)).sort();
  const secretKeys = Object.keys(P.secret).sort();
  const declared = Object.assign({}, P.public, P.secret, PLATFORM);
  console.log('product', name, '| stored keys:', Object.keys(original).filter(k => k !== '_id').sort().join(', '));
  // A secret field that is not stored can't be received by anyone: store one for the publication checks (a fresh
  // database has none; restore() removes it at the end)
  const missing = secretKeys.filter(k => !(k in original));
  if (missing.length) {
    await settings.updateOne({ _id: original._id }, { $set: Object.fromEntries(missing.map(k => [k, 'settings test secret ' + t])) });
    console.log('stored for the checks (removed at the end):', missing.join(', '));
  }
  const stored = await settings.findOne();

  // Publications
  for (const [label, p, anonymous] of [['anonymous', anon, true], ['user', user, false], ['admin', admin, false]]) {
    const pub = await fieldsFrom(p, anonymous, 'settings');
    const sec = await fieldsFrom(p, anonymous, 'adminSettings');
    check(label + ': settings publication gives the public fields only', pub, publicKeys.filter(k => k in stored));
    check(label + ': adminSettings publication', sec, label === 'admin' ? secretKeys.filter(k => k in stored) : []);
    if (secretKeys.length) check(label + ': receives a secret field', [...pub, ...sec].some(k => secretKeys.includes(k)), label === 'admin');
  }

  // updateSettings
  const values = {}; Object.keys(declared).forEach(k => { values[k] = 'settings test ' + k + ' ' + t; });
  for (const [label, p] of [['anonymous', anon], ['user', user]]) {
    check('updateSettings as ' + label, (await callIn(p, 'updateSettings', { TOS: 'x' })).error, 'not-authorized');
  }
  const before = await settings.findOne();
  check('admin: unknown key rejected', (await callIn(admin, 'updateSettings', { TOS: 'x', bogus: 'y' })).error, 'invalid-field');
  check('admin: wrong type rejected', (await callIn(admin, 'updateSettings', { TOS: 5 })).error, '400');
  check('admin: not an object rejected', (await callIn(admin, 'updateSettings', 'k', 't', 'p')).error, '400');
  check('admin: nested value rejected', (await callIn(admin, 'updateSettings', { TOS: { $gt: '' } })).error, '400');
  check('rejected calls changed nothing', JSON.stringify(await settings.findOne()) === JSON.stringify(before), true);
  check('admin: declared keys saved', await callIn(admin, 'updateSettings', values), { result: null });
  const saved = await settings.findOne();
  // An empty value (or only spaces) removes the field; the others are kept
  const someKey = Object.keys(declared)[0];
  check('admin: empty value accepted', await callIn(admin, 'updateSettings', { [someKey]: '  ' }), { result: null });
  const cleared = await settings.findOne();
  check('empty value removes only that field', [someKey in cleared, Object.keys(values).filter(k => k !== someKey).every(k => cleared[k] === values[k])], [false, true]);
  await callIn(admin, 'updateSettings', { [someKey]: values[someKey] });
  check('stored values', Object.keys(values).sort().map(k => saved[k] === values[k]), Object.keys(values).map(() => true));
  check('stored document is flat, one document', [await settings.countDocuments(), Object.values(saved).every(v => typeof v === 'string')], [1, true]);

  // The Admin page
  await admin.goto(base + '/admin?tab=settings'); await admin.waitForSelector('#save-settings'); await admin.waitForTimeout(2000);
  const inputs = await admin.$$eval('.platform-setting', e => e.map(x => [x.dataset.key, x.tagName.toLowerCase(), x.value]));
  check('admin page: one input per declared field', inputs.map(i => i[0]).sort(), Object.keys(declared).sort());
  check('admin page: input types', inputs.map(i => [i[0], i[1]]).sort(), Object.keys(declared).sort().map(k => [k, declared[k] === 'textarea' ? 'textarea' : 'input']));
  check('admin page: shows the stored values', inputs.every(i => i[2] === values[i[0]]), true);
  const typed = {}; for (const k of Object.keys(declared)) { typed[k] = 'typed ' + k + ' ' + t; await admin.fill('.platform-setting[data-key="' + k + '"]', typed[k]); }
  await admin.click('#save-settings'); await admin.waitForTimeout(2000);
  const afterUi = await settings.findOne();
  check('admin page: save stores every field', Object.keys(typed).every(k => afterUi[k] === typed[k]), true);
  check('admin page: no page errors', admin.errors, []);
  // A logged-out page shows the terms of service (public field)
  await anon.goto(base + '/tos'); await anon.waitForTimeout(2000);
  check('terms of service page shows the public field', (await anon.textContent('body')).includes(typed.TOS), true);


  } finally {
    check('restored', await restore(), true);
    await mc.close(); await b.close();
  }
  if (out) fs.writeFileSync(out, JSON.stringify(report, null, 1));
  console.log(failures ? failures + ' FAILURES' : 'ALL PASS');
})().catch(e => { console.error('FAIL', e); process.exit(1); });

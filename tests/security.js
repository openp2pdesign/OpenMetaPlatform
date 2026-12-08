const { chromium } = require('playwright-core');
const helpers = require('./omp/helpers.js');
const { base, mongoUrl, login, registerId: register, adminUser } = helpers;
// Runs in the page: a separate DDP connection (logged in with this page's token unless anon),
// records raw 'added' messages, calls methods, subscribes.
const probe = ([anon, steps]) => new Promise(async done => {
  const conn = DDP.connect(location.origin); const added = []; const out = {};
  conn._stream.on('message', raw => { const m = JSON.parse(raw); if (m.msg === 'added') added.push({ c: m.collection, id: m.id, f: Object.keys(m.fields || {}) }); });
  const call = (...a) => new Promise(r => conn.apply(a[0], a.slice(1), (e, res) => r(e ? 'ERR ' + (e.error || e.message) : 'OK ' + JSON.stringify(res))));
  const sub = (...a) => new Promise(r => { const h = conn.subscribe(...a, { onReady: () => r({ h, s: 'ready' }), onStop: e => r({ h, s: 'stopped ' + (e ? (e.error || e.message) : '') }) }); });
  if (!anon) out.login = await call('login', { resume: Accounts._storedLoginToken() });
  for (const [k, kind, ...args] of steps) {
    const before = added.length;
    if (kind === 'call') out[k] = await call(...args);
    else { const r = await sub(...args); await new Promise(z => setTimeout(z, 800)); out[k] = r.s + ' | added: ' + JSON.stringify(added.slice(before).map(a => a.c + ':' + a.f.join(','))).slice(0, 400); r.h.stop(); }
  }
  conn.disconnect(); done(out);
});
(async () => {
  const b = await chromium.launch({ channel: 'chrome' });
  const t = Date.now().toString(36);
  const victim = await register(b, 'victim' + t), plain = 'plain' + t; const plainId = await register(b, plain);
  const admin = await login(b, adminUser); const adminId = await admin.evaluate(() => Meteor.userId());
  const user = await login(b, plain);
  const userSteps = [
    ['addAdmin(self)', 'call', 'addAdmin', plainId],
    ['deleteAdmin(tester1)', 'call', 'deleteAdmin', adminId],
    ['deleteUser(victim)', 'call', 'deleteUser', victim],
    ['addAdmin(bad arg)', 'call', 'addAdmin', { $ne: null }],
    ['sub adminUsers', 'sub', 'adminUsers'],
    ['sub tabular_genericPub Users (gone)', 'sub', 'tabular_genericPub', 'Users', [adminId, victim, plainId], { services: 1 }],
    ['sub autocompleteUsers {}', 'sub', 'autocompleteUsers', {}, {}],
    ['sub autocompleteUsers emails sel', 'sub', 'autocompleteUsers', { 'emails.address': { $regex: '.' } }, { fields: { services: 1 } }],
    ['sub autocompleteUsers valid', 'sub', 'autocompleteUsers', { username: { $regex: '^te', $options: 'i' } }, { limit: 500, fields: { services: 1, emails: 1 } }],
  ];
  console.log('NON-ADMIN', JSON.stringify(await user.evaluate(probe, [false, userSteps]), null, 1));
  console.log('ANON', JSON.stringify(await user.evaluate(probe, [true, userSteps.slice(0, 1).concat(userSteps.slice(4, 6))]), null, 1));
  console.log('plain still default:', await admin.evaluate(id => Meteor.roleAssignment.find({ 'user._id': id }).count(), plainId));
  console.log('ADMIN', JSON.stringify(await admin.evaluate(probe, [false, [
    ['sub adminUsers', 'sub', 'adminUsers'],
    ['addAdmin(plain)', 'call', 'addAdmin', plainId],
    ['deleteAdmin(plain)', 'call', 'deleteAdmin', plainId],
    ['deleteUser(victim)', 'call', 'deleteUser', victim],
  ]]), null, 1));
  await b.close();
  console.log(JSON.stringify({ victim, plainId }));
})().catch(e => { console.error('FAIL', e); process.exit(1); });

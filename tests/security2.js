const { chromium } = require('playwright-core');
const helpers = require('./omp/helpers.js');
const { base, mongoUrl, login, registerId: register, adminUser, mongodb } = helpers;
const { MongoClient } = mongodb();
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
  const mc = await MongoClient.connect(mongoUrl); const sd = await mc.db().collection('settings').findOne(); await mc.close();
  // updateSettings takes an object of declared settings fields (since platform-api): the stored ones, unchanged
  const settings = {}; Object.keys(sd).filter(k => k !== '_id').forEach(k => { settings[k] = sd[k]; });
  console.log('settings now', JSON.stringify([sd.GoogleMapsAPIkey, sd.TOS, sd.privacy]));
  const sel = (f, re) => ({ [f]: { $regex: re, $options: 'i' } });
  const userSteps = [
    ['updateUserFirstName(tester1)', 'call', 'updateUserFirstName', adminId, 'Hacked'],
    ['updateUserEmail(tester1)', 'call', 'updateUserEmail', adminId, 'evil@example.com'],
    ['updateUserBio(tester1)', 'call', 'updateUserBio', adminId, 'x'],
    ['updateUserLastName(tester1)', 'call', 'updateUserLastName', adminId, 'x'],
    ['updateSettings', 'call', 'updateSettings', { TOS: 't', privacy: 'p' }],
    ['client update tester1 profile', 'call', '/users/update', { _id: adminId }, { $set: { 'profile.firstName': 'Hacked' } }, {}],
    ['client update self services', 'call', '/users/update', { _id: plainId }, { $set: { 'services.x': 1 } }, {}],
    ['client remove victim', 'call', '/users/remove', { _id: victim }],
    ['updateUserFirstName(self)', 'call', 'updateUserFirstName', plainId, 'Plainy'],
    ['client update self profile', 'call', '/users/update', { _id: plainId }, { $set: { 'profile.bio': 'my bio' } }, {}],
    ['sub usersList', 'sub', 'usersList'],
    ['sub autocompleteProjects {}', 'sub', 'autocompleteProjects', {}, {}],
    ['sub autocompleteProjects valid', 'sub', 'autocompleteProjects', sel('title', 'T'), { limit: 3 }],
    ['sub autocompleteActivities bad field', 'sub', 'autocompleteActivities', sel('projectId', '.'), {}],
    ['sub autocompleteActivities valid', 'sub', 'autocompleteActivities', sel('activityData.title', 'A'), { limit: 3 }],
    ['sub autocompleteUsers {}', 'sub', 'autocompleteUsers', {}, {}],
    ['sub autocompleteUsers valid', 'sub', 'autocompleteUsers', sel('username', '^te'), { limit: 500 }],
  ];
  console.log('NON-ADMIN', JSON.stringify(await user.evaluate(probe, [false, userSteps]), null, 1));
  console.log('ANON', JSON.stringify(await user.evaluate(probe, [true, [userSteps[0], userSteps[4], userSteps[5], userSteps[10]]]), null, 1));
  console.log('ADMIN', JSON.stringify(await admin.evaluate(probe, [false, [
    ['updateUserBio(plain)', 'call', 'updateUserBio', plainId, 'set by admin'],
    ['updateSettings(same values)', 'call', 'updateSettings', settings],
    ['deleteUser(victim)', 'call', 'deleteUser', victim],
  ]]), null, 1));
  await b.close();
  console.log(JSON.stringify({ victim, plainId }));
})().catch(e => { console.error('FAIL', e); process.exit(1); });

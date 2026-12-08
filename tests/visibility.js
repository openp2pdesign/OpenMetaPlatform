// Who can read a project (branch project-visibility): its owner, the users invited to it and admins; anonymous
// visitors and other users see nothing of it, through any publication, method or the chat.
// Usage: node visibility.js [out.json]   (app on BASE, default :3000, dev DB with admin tester1 / Passw0rd!x)
// Registers the owner O, the invited user I, a stranger S and a user D (made admin, then not); O makes a project P
// (with OMD: two activities, a flow, a contradiction) with a discussion and a chat message, invites I. Then, over a raw
// DDP connection per actor (anonymous, S, I, O, admin), subscribes to every publication and checks which of P's
// documents arrive: all of them, with all their fields, for O, I and the admin; none for S and anonymous. Users: each
// one receives only the people who share a project with them and themselves (admin: everyone), without e-mails.
// Then, on connections that stay open: O removes I from the invitations (I loses P and O at once), O invites S (S gets
// them), tester1 makes D an admin (D gets P) and removes the role (D loses it). Methods: autocompleteUsernames, and
// with OMD a discussion or a contradiction of S's own project pointing at P's elements must not reveal them.
// The chat (simple-chat 0.6.3, canRead): only readers of P get its room's messages; anonymous and S can't join it,
// post in it or mark its messages as received or viewed, and nothing they try is recorded; I can join and mark.
// Prints PASS/FAIL per check and "ALL PASS" or the failures.
const { chromium } = require('playwright-core');
const fs = require('fs');
const helpers = require('./omp/helpers.js');
const { base, mongoUrl, login, register, anonymous, adminUser, mongodb } = helpers;
const { MongoClient } = mongodb();
const out = process.argv[2];


// A raw DDP connection in the page (window.__v), logged in with the page's token unless anonymous, which keeps the
// documents it holds: added, changed and removed messages, per collection.
const open = (p, anon) => p.evaluate(anon => new Promise(async done => {
  const conn = DDP.connect(location.origin); const docs = {};
  conn._stream.on('message', raw => {
    const m = JSON.parse(raw); if (!m.collection) return; const c = docs[m.collection] = docs[m.collection] || {};
    if (m.msg === 'added') c[m.id] = Object.assign({}, m.fields);
    else if (m.msg === 'changed') { c[m.id] = Object.assign(c[m.id] || {}, m.fields); (m.cleared || []).forEach(f => delete c[m.id][f]); }
    else if (m.msg === 'removed') delete c[m.id];
  });
  window.__v = { conn, docs, subs: [] };
  if (!anon) await new Promise(r => conn.apply('login', [{ resume: Accounts._storedLoginToken() }], r));
  done(true);
}), anon);
const sub = (p, ...args) => p.evaluate(args => new Promise(r => {
  const h = window.__v.conn.subscribe(...args, { onReady: () => r('ready'), onStop: e => r('stopped ' + (e ? e.error || e.message : '')) });
  window.__v.subs.push(h);
}), args);
const unsubAll = p => p.evaluate(() => { window.__v.subs.forEach(h => h.stop()); window.__v.subs = []; });
const held = p => p.evaluate(() => JSON.parse(JSON.stringify(window.__v.docs)));
const close = p => p.evaluate(() => window.__v.conn.disconnect());
const callIn = (p, name, ...args) => p.evaluate(([n, a]) => new Promise(res => Meteor.apply(n, a, (e, x) =>
  res(e ? { error: e.error, reason: e.reason } : { result: x === undefined ? null : x }))), [name, args]);
const wait = ms => new Promise(r => setTimeout(r, ms));

const activity = (proc, title) => ({
  processId: proc.id, processTitle: proc.title, title, description: 'd ' + title, id: 'newIdToBeReplaced',
  subject: { title: 'subject', description: 's', id: 'newIdToBeReplaced' }, object: { title: 'object', description: 'o', id: 'newIdToBeReplaced' },
  outcome: { title: 'outcome', description: 'u', id: 'newIdToBeReplaced' }, tools: { title: 'tools', description: 't', id: 'newIdToBeReplaced' },
  rules: { title: 'rules', description: 'r', id: 'newIdToBeReplaced' }, roles: { title: 'roles', description: 'ro', id: 'newIdToBeReplaced' },
  community: { title: 'community', description: 'c', id: 'newIdToBeReplaced' },
  time: { start: new Date('2026-01-01T10:00:00Z'), end: new Date('2026-01-02T10:00:00Z') }, participation: 'Shared control',
});

(async () => {
  const b = await chromium.launch({ channel: 'chrome' });
  const db = (await MongoClient.connect(mongoUrl)).db();
  const t = Date.now().toString(36);
  const names = { O: 'viso' + t, I: 'visi' + t, S: 'viss' + t, D: 'visd' + t };
  const O = await register(b, names.O), I = await register(b, names.I), S = await register(b, names.S), D = await register(b, names.D);
  const admin = await login(b, adminUser), anon = await anonymous(b);
  const ids = {};
  for (const [k, p] of Object.entries({ O, I, S, D, admin })) ids[k] = await p.evaluate(() => Meteor.userId());
  const report = { users: names, checks: [], failures: [], info: {} };
  const check = (what, ok, detail) => {
    report.checks.push({ what, ok, detail }); if (!ok) report.failures.push(what + (detail ? ': ' + detail : ''));
    console.log((ok ? 'PASS ' : 'FAIL ') + what + (detail && !ok ? '  (' + detail + ')' : ''));
  };

  // Project P of O's, with a discussion and a chat message; I invited
  const pid = (await callIn(O, 'createProject')).result;
  const title = 'Visible P ' + t;
  await callIn(O, 'editProjectField', pid, 'title', title);
  let pr = await db.collection('projects').findOne({ _id: pid });
  const omd = Array.isArray(pr.processes); report.product = omd ? 'OpenMetaDesign' : 'other';
  let a1, a2;
  if (omd) {
    const p0 = pr.processes[0];
    await callIn(O, 'addActivity', pid, p0.id, activity(p0, 'Secret activity ' + t));
    await callIn(O, 'addActivity', pid, p0.id, activity(p0, 'A2'));
    pr = await db.collection('projects').findOne({ _id: pid }); [a1, a2] = pr.processes[0].activities;
    await callIn(O, 'addFlow', pid, { title: 'F1', description: 'fd', resource: 'r', type: 'financial resources', weight: 2, firstNode: a1.id, secondNode: a2.id });
    await callIn(O, 'addContradiction', pid, { title: 'C1', description: 'cd', firstNode: a1.subject.id, secondNode: a2.object.id });
  }
  const room = pid + '-description';
  const chat = await callIn(O, 'SimpleChat.newMessage', 'secret message ' + t, room, names.O, null, null, null);
  report.info.chatPost = chat.error ? chat : 'OK';
  await callIn(O, 'updateInvitedUsersToProject', pid, [names.I]);
  await wait(500);

  // P's documents in the database, per collection
  const ofP = { projects: { _id: pid } };
  for (const c of ['projectstats', 'discussions', 'invited_users_to_projects']) ofP[c] = { projectId: pid };
  if (omd) for (const c of ['activities', 'activityelements', 'flows', 'contradictions']) ofP[c] = { projectId: pid };
  ofP.simpleChats = { roomId: room, message: { $exists: true } };
  const pDocs = {};
  for (const [c, q] of Object.entries(ofP)) pDocs[c] = await db.collection(c).find(q).toArray();
  report.info.pDocs = Object.fromEntries(Object.entries(pDocs).map(([c, d]) => [c, d.length]));

  const pubs = [['projects'], ['myprojects'], ['discussions'], ['projectstats'], ['invitedUsersToProjects'],
    ['autocompleteProjects', { title: { $regex: '^Visible P ' + t } }, {}]];
  if (omd) pubs.push(['activities'], ['activityelements'], ['flows'], ['contradictions'],
    ['autocompleteActivities', { 'activityData.title': { $regex: '^Secret activity ' + t } }, {}]);
  const chatSub = ['simpleChats', room, 100];

  // What an actor holds of P after subscribing to everything
  async function snapshot(p, anonymousActor) {
    await open(p, anonymousActor);
    const status = {};
    for (const s of pubs.concat([chatSub, ['usersList'], ['autocompleteUsers', { username: { $regex: '^vis.' + t } }, {}]])) status[s[0]] = await sub(p, ...s);
    await wait(800);
    const h = await held(p); await close(p);
    return { status, h };
  }
  const fieldsOf = d => Object.keys(d).filter(k => k !== '_id').sort().join(',');
  const actors = { anonymous: [anon, true, false], S: [S, false, false], I: [I, false, true], O: [O, false, true], admin: [admin, false, true] };
  const seesUsers = { anonymous: [], S: ['S'], I: ['O', 'I'], O: ['O', 'I'], admin: ['O', 'I', 'S', 'D'] };
  for (const [who, [p, isAnon, allowed]] of Object.entries(actors)) {
    const { status, h } = await snapshot(p, isAnon);
    for (const [c, docs] of Object.entries(pDocs)) {
      const got = Object.keys(h[c] || {}).filter(id => docs.some(d => d._id === id));
      if (c === 'simpleChats' && !allowed) {
        check(`${who}: chat messages of P (simpleChats) not received`, got.length === 0, got.length + ' received');
      } else if (allowed) {
        const full = docs.every(d => h[c] && h[c][d._id] && fieldsOf(h[c][d._id]) === fieldsOf(d));
        check(`${who}: all of P's ${c} with all their fields`, got.length === docs.length && full, got.length + '/' + docs.length + (full ? '' : ' (fields differ)'));
      } else {
        check(`${who}: none of P's ${c}`, got.length === 0, got.length + ' received');
      }
    }
    // The autocomplete publications on their own connection (they share the collections of the others)
    await open(p, isAnon);
    await sub(p, 'autocompleteProjects', { title: { $regex: '^Visible P ' + t } }, {});
    if (omd) await sub(p, 'autocompleteActivities', { 'activityData.title': { $regex: '^Secret activity ' + t } }, {});
    await wait(500); const ac = await held(p); await close(p);
    check(`${who}: autocompleteProjects finds P only if allowed`, !!(ac.projects && ac.projects[pid]) === allowed);
    if (omd) check(`${who}: autocompleteActivities finds P's activity only if allowed`, Object.keys(ac.activities || {}).length > 0 === allowed);
    // Users: only those sharing a project, and themselves; never e-mails or services
    const users = h.users || {};
    const visible = Object.keys(names).filter(k => users[ids[k]]);
    check(`${who}: users received ${visible.join(',') || 'none'}`, visible.join(',') === seesUsers[who].join(','), 'expected ' + (seesUsers[who].join(',') || 'none'));
    const self = isAnon ? null : ids[who === 'admin' ? 'admin' : who];
    const leaked = Object.entries(users).filter(([id, u]) => id !== self && (u.emails || u.services));
    check(`${who}: no e-mails or services of other users`, leaked.length === 0, leaked.length + ' users with them');
    report.info[who] = status;
  }

  // Methods
  const prefix = 'vis';
  const mention = async p => ((await callIn(p, 'autocompleteUsernames', prefix)).result || []).map(u => u.username);
  check('anonymous: autocompleteUsernames refused', (await callIn(anon, 'autocompleteUsernames', prefix)).error === 'not-authorized');
  const sMention = await mention(S), iMention = await mention(I);
  check('S: autocompleteUsernames does not give O or I', !sMention.includes(names.O) && !sMention.includes(names.I), sMention.join(','));
  check('I: autocompleteUsernames gives O', iMention.includes(names.O), iMention.join(','));
  check('S: editProjectField on P refused', (await callIn(S, 'editProjectField', pid, 'title', 'x')).error === 'not-authorized');
  if (omd) {
    // S's own project Q, pointing at P's elements
    const qid = (await callIn(S, 'createProject')).result;
    await callIn(S, 'updateDiscussion', qid + '-' + a1.id, { commentId: 'vis' + t, body: 'hi' });
    const qd = await db.collection('discussions').findOne({ projectId: qid });
    check('S: a discussion of S\'s project on P\'s activity does not copy its title', !!qd && !String(qd.attachedToDescription).includes('Secret activity'), qd && qd.attachedToDescription);
    const c = await callIn(S, 'addContradiction', qid, { title: 'X', description: 'x', firstNode: a1.subject.id, secondNode: a2.object.id });
    const qc = await db.collection('contradictions').findOne({ projectId: qid });
    check('S: a contradiction of S\'s project between P\'s elements is refused', !!c.error && !qc, JSON.stringify(c) + (qc ? ' level ' + qc.contradictionData.level : ''));
    report.info.contradiction = c;
    await callIn(S, 'deleteProject', qid);
  }
  // simple-chat's methods on P's room (simple-chat 0.6.3, canRead): anonymous and S can't join, post, or mark P's
  // message as received or viewed, and nothing is recorded; I (invited) can join and mark it
  const msg = await db.collection('simpleChats').findOne({ roomId: room, message: { $exists: true } });
  const chatState = async () => {
    const m = await db.collection('simpleChats').findOne({ _id: msg._id });
    const r = await db.collection('simpleRooms').findOne({ _id: room });
    return { receivedBy: m.receivedBy || [], viewedBy: m.viewedBy || [], joined: (r && r.usernames) || [],
      messages: await db.collection('simpleChats').countDocuments({ roomId: room, message: { $exists: true } }) };
  };
  const before = await chatState();
  for (const [who, p, name] of [['anonymous', anon, 'anon' + t], ['S', S, names.S]]) {
    const calls = {
      join: await callIn(p, 'SimpleChat.join', room, name, null, null),
      post: await callIn(p, 'SimpleChat.newMessage', 'intruder ' + t, room, name, null, null, null),
      received: await callIn(p, 'SimpleChat.messageReceived', msg._id, name),
      viewed: await callIn(p, 'SimpleChat.messageViewed', msg._id, name)
    };
    report.info[who + '_chatMethods'] = calls;
    for (const [k, r] of Object.entries(calls)) check(`${who}: chat ${k} on P's room refused`, !!r.error, JSON.stringify(r));
  }
  const after = await chatState();
  check('chat: nothing recorded by anonymous and S (joins, messages, receipts, views)', JSON.stringify(before) === JSON.stringify(after), JSON.stringify([before, after]));
  const iCalls = { join: await callIn(I, 'SimpleChat.join', room, names.I, null, null), viewed: await callIn(I, 'SimpleChat.messageViewed', msg._id, names.I) };
  report.info.I_chatMethods = iCalls;
  const iState = await chatState();
  check('I: joins P\'s room and marks its message as viewed', !iCalls.join.error && !iCalls.viewed.error && iState.joined.includes(names.I) && iState.viewedBy.includes(names.I), JSON.stringify([iCalls, iState]));

  // Live changes, on connections that stay open
  const live = async p => { await open(p, false); for (const s of pubs.concat([['usersList']])) await sub(p, ...s); await wait(800); };
  const heldP = async p => { const h = await held(p); const r = {}; for (const [c, docs] of Object.entries(pDocs)) { const n = docs.filter(d => h[c] && h[c][d._id]).length; if (n) r[c] = n; } return r; };
  const countP = async p => Object.values(await heldP(p)).reduce((a, b) => a + b, 0);
  const hasUser = async (p, k) => !!((await held(p)).users || {})[ids[k]];
  const pTotal = Object.entries(pDocs).filter(([c]) => c !== 'simpleChats').reduce((n, [, d]) => n + d.length, 0);

  await live(I); await live(S); await live(D);
  check('I (live): holds all of P before', await countP(I) === pTotal, (await countP(I)) + '/' + pTotal);
  await callIn(O, 'updateInvitedUsersToProject', pid, [names.S]);
  await wait(1500);
  check('I (live): removed from the invitations, loses all of P', await countP(I) === 0, JSON.stringify(await heldP(I)) + ' left');
  check('I (live): loses O in users', !(await hasUser(I, 'O')));
  check('S (live): invited, gets all of P', await countP(S) === pTotal, (await countP(S)) + '/' + pTotal);
  check('S (live): gets O in users', await hasUser(S, 'O'));
  await unsubAll(I); await close(I);
  const again = await snapshot(I, false);
  const left = Object.entries(pDocs).filter(([c]) => c !== 'simpleChats').map(([c, docs]) => [c, docs.filter(d => again.h[c] && again.h[c][d._id]).length]).filter(([, n]) => n);
  check('I (new connection): nothing of P after removal (chat apart)', left.length === 0, JSON.stringify(left) + ' received');
  const chatLeft = pDocs.simpleChats.filter(d => again.h.simpleChats && again.h.simpleChats[d._id]).length;
  check('I (new connection): no chat message of P after removal', chatLeft === 0, chatLeft + ' received');
  check('I: editProjectField on P refused after removal', (await callIn(I, 'editProjectField', pid, 'title', 'x')).error === 'not-authorized');

  check('D (live): nothing of P before', await countP(D) === 0);
  await callIn(admin, 'addAdmin', ids.D); await wait(1500);
  check('D (live): made admin, gets all of P', await countP(D) === pTotal, (await countP(D)) + '/' + pTotal);
  await callIn(admin, 'deleteAdmin', ids.D); await wait(1500);
  check('D (live): no longer admin, loses P', await countP(D) === 0, (await countP(D)) + ' left');
  await close(S); await close(D);

  await callIn(O, 'deleteProject', pid);
  if (out) fs.writeFileSync(out, JSON.stringify(report, null, 1));
  console.log(report.failures.length ? 'FAILURES:\n' + report.failures.join('\n') : 'ALL PASS');
  await b.close(); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });

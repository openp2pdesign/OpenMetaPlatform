// Server-side permission checks of the project methods (branch fix/permissions).
// Usage: node permissions.js [out.json]   (app running on BASE, default :3000, dev DB, admin tester1 / Passw0rd!x)
// Registers two users, A (owner) and B, then for each actor (B not invited, B invited, admin, anonymous)
// A creates a fresh project (activities, flow, contradiction, discussion) and the actor calls every
// project method on it. Each call is DENIED (Meteor.Error 'not-authorized') or ALLOWED (anything else,
// e.g. editActivityLocation's geocoding error comes after the check). Compared with what the rules expect.
// Also: unknown username in updateInvitedUsersToProject, unknown project, chat messages, anonymous account methods.
// With another product than OpenMetaDesign (a new project has no `processes`), only the platform's methods and rules
// are checked: the OMD methods, the OMD fixture and the cross-project block are skipped (test the product's own
// methods in its own script, e.g. notes.js for the template product).
const { chromium } = require('playwright-core');
const fs = require('fs');
const helpers = require('./omp/helpers.js');
const { base, mongoUrl, login, register, anonymous, adminUser, mongodb } = helpers;
const { MongoClient } = mongodb();
const out = process.argv[2];

const callIn = (p, name, ...args) => p.evaluate(([n, a]) => new Promise(res => Meteor.apply(n, a, (e, x) =>
  res(e ? { error: e.error, reason: e.reason } : { result: x === undefined ? null : x }))), [name, args]);
const verdict = r => r.error === 'not-authorized' ? 'DENIED' : 'ALLOWED';
const show = r => r.error !== undefined ? 'ERR ' + r.error + (r.reason ? ' (' + String(r.reason).slice(0, 60) + ')' : '') : 'OK';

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
  const project = id => db.collection('projects').findOne({ _id: id });
  const t = Date.now().toString(36);
  const nameA = 'perma' + t, nameB = 'permb' + t;
  const A = await register(b, nameA), B = await register(b, nameB);
  const admin = await login(b, adminUser), anon = await anonymous(b);
  const idB = await B.evaluate(() => Meteor.userId());
  const report = { users: { A: nameA, B: nameB }, actors: {}, extra: {}, failures: [] };
  const expect = (where, what, got, want) => {
    const ok = got === want; if (!ok) report.failures.push(`${where}: ${what} ${got}, expected ${want}`); return ok ? 'PASS' : 'FAIL';
  };

  // A fresh project of A's, with something to edit and delete
  let omd;
  async function fixture() {
    const pid = (await callIn(A, 'createProject')).result;
    let pr = await project(pid);
    if (omd === undefined) { omd = Array.isArray(pr.processes); report.product = omd ? 'OpenMetaDesign' : 'other (platform rules only)'; }
    if (!omd) return { pid };
    const [p0, p1] = pr.processes;
    await callIn(A, 'addActivity', pid, p0.id, activity(p0, 'A1'));
    await callIn(A, 'addActivity', pid, p0.id, activity(p0, 'A2'));
    pr = await project(pid); const [a1, a2] = pr.processes[0].activities;
    await callIn(A, 'addFlow', pid, { title: 'F1', description: 'fd', resource: 'r', type: 'financial resources', weight: 2, firstNode: a1.id, secondNode: a2.id });
    await callIn(A, 'addContradiction', pid, { title: 'C1', description: 'cd', firstNode: a1.subject.id, secondNode: a2.object.id });
    pr = await project(pid);
    return { pid, p0, p1, a1, a2, f1: pr.flows[0], c1: pr.contradictions[0] };
  }
  const comment = (n, by, name) => ({ commentId: 'perm' + n, body: 'hello ' + n, createdBy: name, createdByID: by, createdAt: new Date('2026-01-03T10:00:00Z') });

  // Every project method, edits first, deletions last. expectEdit / expectInvite / expectDelete: 'ALLOWED' or 'DENIED'
  async function actor(label, p, rules, invites) {
    const f = await fixture(); const { pid, p0, p1, a1, a2, f1, c1 } = f;
    const me = await p.evaluate(() => Meteor.userId()); const res = {};
    const versionsBefore = (await project(pid)).versionsCount;
    const run = async (method, want, ...args) => {
      const r = await callIn(p, method, ...args); const v = verdict(r);
      res[method + (res[method] ? ' #2' : '')] = `${v} ${show(r)} -> ${expect(label, method, v, want)}`;
    };
    await run('editProjectField', rules.edit, pid, 'title', 'Edited by ' + label);
    // Platform 0.4: the per-field operations (the project's own fields; the declared items)
    await run('updateProjectFields', rules.edit, pid, { release: { from: '0.1', to: '0.2' } });
    if (omd) {
    await run('updateItem', rules.edit, pid, 'flows', f1.id, { description: { from: f1.description, to: 'fd by ' + label } });
    await run('addItem', rules.edit, pid, 'flows', { title: 'F item by ' + label, description: 'fd', resource: 'r', type: 'financial resources', weight: 1, firstNode: a1.id, secondNode: a2.id });
    await run('moveItem', rules.edit, pid, 'activities', a1.id, { parentId: p0.id, at: 0 });
    await run('removeItem', rules.edit, pid, 'contradictions', 'no-such-contradiction');
    await run('addActivity', rules.edit, pid, p0.id, activity(p0, 'by ' + label));
    await run('editActivity', rules.edit, pid, p0.id, a1.id, { ...a1, title: 'A1 by ' + label });
    await run('editActivityNewProcess', rules.edit, pid, p0.id, p1.id, a2.id, { ...a2, processId: p1.id, processTitle: p1.title });
    await run('editActivityLocation', rules.edit, pid, p0.id, a1.id, { street: 'Via Roma', number: 1, postalcode: '09100', city: 'Cagliari', country: 'Italy', url: '' });
    await run('addFlow', rules.edit, pid, { title: 'F by ' + label, description: 'fd', resource: 'r', type: 'financial resources', weight: 1, firstNode: a1.id, secondNode: a2.id });
    await run('updateFlow', rules.edit, pid, f1.id, { ...f1, title: 'F1 by ' + label });
    await run('addContradiction', rules.edit, pid, { title: 'C by ' + label, description: 'cd', firstNode: a1.subject.id, secondNode: a1.object.id });
    await run('updateContradiction', rules.edit, pid, c1.id, { ...c1, title: 'C1 by ' + label });
    }
    await run('updateDiscussion', rules.edit, pid + '-description', comment(label, me, label));
    await run('updateInvitedUsersToProject', rules.invite, pid, invites);
    if (omd) {
    await run('deleteFlow', rules.edit, f1.id, pid);
    await run('deleteContradiction', rules.edit, c1.id, pid);
    await run('deleteActivityButNotFlowsContradictions', rules.edit, pid, p1.id, a2.id);
    await run('deleteActivity', rules.edit, pid, p0.id, a1.id);
    }
    const after = await project(pid);
    res['(project versions: ' + versionsBefore + ' -> ' + (after ? after.versionsCount : 'deleted') + ')'] = '';
    await run('deleteProject', rules.delete, pid);
    const left = await project(pid);
    if (!left) res['(project deleted)'] = expect(label, 'project gone', 'gone', rules.delete === 'ALLOWED' ? 'gone' : 'there');
    else { res['(project still there)'] = expect(label, 'project gone', 'there', rules.delete === 'ALLOWED' ? 'gone' : 'there'); await callIn(A, 'deleteProject', pid); }
    report.actors[label] = res;
    return f;
  }

  const D = 'DENIED', OK = 'ALLOWED';
  // The owner, as a control
  await actor('A (owner)', A, { edit: OK, invite: OK, delete: OK }, []);
  await actor('B (not invited)', B, { edit: D, invite: D, delete: D }, [nameB]);
  // B invited: A invites B on each fresh project, so the fixture is wrapped
  {
    const origFixture = fixture;
    fixture = async () => { const f = await origFixture(); await callIn(A, 'updateInvitedUsersToProject', f.pid, [nameB]); return f; };
    await actor('B (invited)', B, { edit: OK, invite: D, delete: D }, [nameB]);
    fixture = origFixture;
  }
  await actor('admin', admin, { edit: OK, invite: OK, delete: OK }, [nameB]);
  await actor('anonymous', anon, { edit: D, invite: D, delete: D }, []);

  // Other methods as anonymous: only the account ones are allowed
  const anonOther = {};
  for (const [method, args, want] of [
    ['userExists', [nameA], OK], ['createProject', [], D], ['autocompleteUsernames', ['pe'], D],
    ['addAdmin', [idB], D], ['deleteAdmin', [idB], D], ['deleteUser', ['nobody'], D], ['updateSettings', [{ TOS: 't' }], D],
    ['updateUserFirstName', [idB, 'x'], D], ['updateUserLastName', [idB, 'x'], D], ['updateUserBio', [idB, 'x'], D], ['updateUserEmail', [idB, 'x@example.com'], D],
  ]) {
    const r = await callIn(anon, method, ...args); const v = verdict(r);
    anonOther[method] = `${v} ${show(r)} -> ${expect('anonymous', method, v, want)}`;
  }
  report.extra['anonymous, other methods'] = anonOther;

  // Logged-in user: create a project; user methods on someone else (self-or-admin)
  {
    const r = await callIn(B, 'createProject'); const v = verdict(r);
    report.extra['B createProject'] = `${v} ${show(r)} -> ${expect('B', 'createProject', v, OK)}`;
    if (r.result) await callIn(B, 'deleteProject', r.result);
    const idA = await A.evaluate(() => Meteor.userId());
    for (const m of ['updateUserFirstName', 'updateUserLastName', 'updateUserBio']) {
      const r2 = await callIn(B, m, idA, 'by B'); const v2 = verdict(r2);
      report.extra['B ' + m + '(A)'] = `${v2} ${show(r2)} -> ${expect('B', m + '(A)', v2, D)}`;
    }
  }

  // Cross-project: B edits B's own project, passing ids of documents of A's project.
  // A's documents in the activities, flows and contradictions collections must not change.
  if (omd) {
    const fa = await fixture();
    const pidB = (await callIn(B, 'createProject')).result;
    const pB = (await project(pidB)).processes;
    const snap = async () => JSON.stringify({
      flow: await db.collection('flows').findOne({ _id: fa.f1.id }),
      contradiction: await db.collection('contradictions').findOne({ _id: fa.c1.id }),
      a1: await db.collection('activities').findOne({ _id: fa.a1.id }),
      a2: await db.collection('activities').findOne({ _id: fa.a2.id }),
      elements: await db.collection('activityelements').countDocuments({ projectId: fa.pid }),
    });
    const before = await snap(); const cross = {};
    cross.editActivity = show(await callIn(B, 'editActivity', pidB, pB[0].id, fa.a1.id, { ...fa.a1, title: 'hijacked' }));
    cross.editActivityNewProcess = show(await callIn(B, 'editActivityNewProcess', pidB, pB[0].id, pB[1].id, fa.a2.id, { ...fa.a2, title: 'hijacked' }));
    cross.deleteFlow = show(await callIn(B, 'deleteFlow', fa.f1.id, pidB));
    cross.deleteContradiction = show(await callIn(B, 'deleteContradiction', fa.c1.id, pidB));
    cross.deleteActivityButNotFlowsContradictions = show(await callIn(B, 'deleteActivityButNotFlowsContradictions', pidB, pB[0].id, fa.a2.id));
    cross.deleteActivity = show(await callIn(B, 'deleteActivity', pidB, pB[0].id, fa.a1.id));
    const after = await snap();
    cross['A\'s documents unchanged'] = expect('cross-project', 'A\'s documents', before === after ? 'unchanged' : 'changed', 'unchanged');
    report.extra['B on own project with A\'s ids'] = cross;
    await callIn(B, 'deleteProject', pidB); await callIn(A, 'deleteProject', fa.pid);
  }

  // editProjectField: only the project's texts (fix/permissions-2); comment authors from the server
  {
    const f = await fixture(); const fields = {};
    // community and designers are OMD's fields: another product refuses them
    const productFields = [['community', 'C'], ['designers', 'Ds']];
    for (const [field, value] of [['title', 'T'], ['description', 'D'], ['release', '0.2']].concat(omd ? productFields : []).concat([
      ['license', { title: 'CC0', url: 'https://creativecommons.org/publicdomain/zero/1.0/' }]])) {
      const r = await callIn(A, 'editProjectField', f.pid, field, value);
      const stored = JSON.stringify((await project(f.pid))[field]) === JSON.stringify(value);
      fields[field] = show(r) + (stored ? ' (stored)' : ' (NOT stored)') + ' -> ' + expect('editProjectField', field, r.error === undefined && stored ? 'ok' : 'refused', 'ok');
    }
    const idA = await A.evaluate(() => Meteor.userId());
    for (const [field, value] of [['versions', []], ['users', []], ['createdByID', 'x'], ['processes', []], ['activitiesCount', 99],
      ['flows', []], ['title.x', 'y'], ['versionsCount', 1], ['$set', {}]].concat(omd ? [] : productFields)) {
      const before = JSON.stringify(await project(f.pid));
      const r = await callIn(A, 'editProjectField', f.pid, field, value);
      const same = before === JSON.stringify(await project(f.pid));
      fields[field] = show(r) + (same ? ' (project unchanged)' : ' (PROJECT CHANGED)') + ' -> ' +
        expect('editProjectField', field, r.error === 'invalid-field' && same ? 'refused' : 'accepted', 'refused');
    }
    report.extra['editProjectField fields (owner)'] = fields;

    // updateDiscussion: B (invited) claims to be A; the stored comment must say B
    await callIn(A, 'updateInvitedUsersToProject', f.pid, [nameB]);
    const room = f.pid + '-community';
    const r = await callIn(B, 'updateDiscussion', room, { commentId: 'spoof' + t, body: 'spoofed', createdBy: nameA, createdByID: idA,
      createdAt: new Date('2026-01-03T10:00:00Z'), lastUpdatedBy: nameA, lastUpdatedByID: idA });
    const disc = await db.collection('discussions').findOne({ roomId: room });
    const c = disc && disc.comments.find(x => x.commentId === 'spoof' + t);
    const author = c ? c.createdBy + '/' + (c.createdByID === idB ? 'idB' : c.createdByID === idA ? 'idA' : c.createdByID) : 'no comment';
    report.extra['updateDiscussion author spoof'] = show(r) + ' | stored author ' + author + ' | extra keys ' + JSON.stringify(c ? Object.keys(c) : []) +
      ' -> ' + expect('updateDiscussion', 'stored author', author, nameB + '/idB');
    // createdAt comes from the server too (the call said 2026-01-03)
    const age = c ? Date.now() - new Date(c.createdAt).getTime() : NaN;
    report.extra['updateDiscussion createdAt spoof'] = 'stored ' + (c && new Date(c.createdAt).toISOString()) + ' -> ' +
      expect('updateDiscussion', 'createdAt', age >= 0 && age < 120000 ? 'server time' : 'client time', 'server time');
    const r2 = await callIn(B, 'updateDiscussion', room, { body: 'no id' });
    report.extra['updateDiscussion without commentId'] = show(r2) + ' -> ' + expect('updateDiscussion', 'bad comment', r2.error === undefined ? 'accepted' : 'refused', 'refused');
    await callIn(A, 'deleteProject', f.pid);
  }

  // updateInvitedUsersToProject with an unknown username; unknown project
  {
    const f = await fixture();
    const r = await callIn(A, 'updateInvitedUsersToProject', f.pid, [nameB, 'no-such-user-' + t]);
    report.extra['invite unknown username'] = show(r) + ' -> ' + expect('A', 'invite unknown username', r.error === undefined ? 'OK' : (r.error === 500 ? 'crash 500' : 'Meteor.Error'), 'Meteor.Error');
    const inv = await db.collection('invited_users_to_projects').findOne({ projectId: f.pid });
    report.extra['invite unknown username: invited list unchanged'] = expect('A', 'invited list after unknown username', JSON.stringify(inv.users), '[]');
    const r2 = await callIn(B, 'editProjectField', 'noSuchProject' + t, 'title', 'x');
    report.extra['B edits unknown project'] = show(r2) + ' -> ' + expect('B', 'unknown project', verdict(r2), D);
    const r3 = await callIn(admin, 'editProjectField', 'noSuchProject' + t, 'title', 'x');
    report.extra['admin edits unknown project'] = show(r3) + ' -> ' + expect('admin', 'unknown project', String(r3.error), 'not-found');
    const saved = await Promise.all(['projectVersions', 'editstats'].map(c => db.collection(c).countDocuments({ projectId: 'noSuchProject' + t })));
    report.extra['admin edits unknown project: nothing saved'] = expect('admin', 'versions and edits of an unknown project', saved.join(), '0,0');

    // Chat: SimpleChat.newMessage in the project's description room, as the chat sends it
    const room = f.pid + '-description';
    const chat = async (label, p, username, wantInDiscussion, wantInChats = wantInDiscussion ? 1 : 0) => {
      const text = 'chat by ' + label + ' ' + t;
      const r4 = await callIn(p, 'SimpleChat.newMessage', text, room, username, '', username, null);
      await new Promise(z => setTimeout(z, 1500));
      const inChats = await db.collection('simpleChats').countDocuments({ roomId: room, message: text });
      const disc = await db.collection('discussions').findOne({ roomId: room });
      const inDiscussion = !!(disc && disc.comments.some(c => c.body === text));
      report.extra['chat ' + label] = `${show(r4)} | in simpleChats: ${inChats} | in discussion: ${inDiscussion} -> ` +
        expect('chat', label + ' in discussion', inDiscussion, wantInDiscussion) + ' / ' +
        expect('chat', label + ' in simpleChats', inChats, wantInChats);
    };
    await chat('A (owner)', A, nameA, true);
    await chat('B (not invited)', B, nameB, false);
    await chat('anonymous', anon, 'anon', false);
    await callIn(A, 'updateInvitedUsersToProject', f.pid, [nameB]);
    await chat('B (invited)', B, nameB, true);
    // The username comes from the server: B (invited) claims to be A
    {
      const text = 'spoofed name ' + t;
      const r5 = await callIn(B, 'SimpleChat.newMessage', text, room, nameA, '', 'Fake Name', null);
      await new Promise(z => setTimeout(z, 1500));
      const m = await db.collection('simpleChats').findOne({ roomId: room, message: text });
      const disc = await db.collection('discussions').findOne({ roomId: room });
      const c = disc && disc.comments.find(x => x.body === text);
      report.extra['chat B claims to be A'] = `${show(r5)} | stored username ${m && m.username}, userId ${m && (m.userId === idB ? 'idB' : m.userId)} | discussion author ${c && c.createdBy} -> ` +
        expect('chat', 'stored username', `${m && m.username}/${m && m.userId === idB}/${c && c.createdBy}`, `${nameB}/true/${nameB}`);
      // The display name comes from B's profile (registered with firstName X, lastName X), not 'Fake Name'
      report.extra['chat display name'] = `stored name ${JSON.stringify(m && m.name)} -> ` + expect('chat', 'display name', m && m.name, 'X X');
      const age = m ? Date.now() - new Date(m.date).getTime() : NaN;
      report.extra['chat message date'] = expect('chat', 'message date', age >= 0 && age < 120000 ? 'server time' : 'other', 'server time');
      // Receipts, views, joins: anonymous refused; a logged-in user's real username is used
      const anonCalls = {};
      for (const [method, args] of [['SimpleChat.join', [room, 'anon', '', 'anon']], ['SimpleChat.messageReceived', [m._id, 'anon']], ['SimpleChat.messageViewed', [m._id, 'anon']]]) {
        const r6 = await callIn(anon, method, ...args);
        anonCalls[method] = show(r6) + ' -> ' + expect('chat anonymous', method, verdict(r6), D);
      }
      report.extra['chat anonymous join/received/viewed'] = anonCalls;
      // (messageViewed needs the room's document, made by a join)
      const rj = await callIn(A, 'SimpleChat.join', room, 'fakeJoiner', '', 'fakeJoiner');
      const roomDoc = await db.collection('simpleRooms').findOne({ _id: room });
      report.extra['chat A joins as fakeJoiner'] = show(rj) + ' | room usernames ' + JSON.stringify(roomDoc && roomDoc.usernames) + ' -> ' +
        expect('chat', 'room usernames', JSON.stringify(roomDoc && roomDoc.usernames), JSON.stringify([nameA]));
      const rv = await callIn(A, 'SimpleChat.messageViewed', m._id, 'fakeViewer');
      report.extra['chat A messageViewed'] = show(rv);
      const viewed = (await db.collection('simpleChats').findOne({ _id: m._id })).viewedBy;
      report.extra['chat A views as fakeViewer'] = JSON.stringify(viewed) + ' -> ' + expect('chat', 'viewedBy', JSON.stringify(viewed), JSON.stringify([nameA]));
    }
    await db.collection('simpleChats').deleteMany({ roomId: room }); await db.collection('simpleRooms').deleteMany({ _id: room });
    await callIn(A, 'deleteProject', f.pid);
  }

  console.log(JSON.stringify(report, null, 1));
  console.log(report.failures.length ? `\n${report.failures.length} FAILURES` : '\nALL PASS');
  if (out) fs.writeFileSync(out, JSON.stringify(report, null, 1));
  await b.close(); process.exit(0);
})().catch(e => { console.error('FAIL', e); process.exit(1); });

// The list of a project's actions (exportProjectActions, docs/platform/ACTIONS.md), the invitation records and what
// deleteProject removes. With OpenMetaDesign in the slot, the story of the two example files (tests/fixtures/) is made
// again through the platform's methods and compared with both. What a method can't make here (Google's answer, versions
// from before 0.4) is PREPARED: written straight into the test database.
// Usage: node tests/actions.js   (or tests/run actions.js; app on BASE, its MongoDB on the port + 1 or MONGO_URL; admin
// ADMIN_USER / PASSWORD, signed up here on an empty database). It leaves users behind: a test database only. It waits
// a little more than a minute once: versions of the last 60 seconds are left out of the list.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { base, mongoUrl, app, adminUser, password, mongodb } = require('./omp/helpers.js');
const deepDiff = require(path.join(app, 'node_modules/deep-diff'));
const example = name => JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', name), 'utf8'));
const sleep = ms => new Promise(done => setTimeout(done, ms));

// A minimal DDP client: connect, call methods, subscribe
const ddp = () => new Promise((resolve, reject) => {
  const ws = new WebSocket(base.replace(/^http/, 'ws') + '/websocket');
  const pending = new Map(); const received = new Set(); let next = 1;
  const send = (msg, data) => new Promise(done => { const id = String(next++); pending.set(id, done); ws.send(JSON.stringify({ msg, id, ...data })); });
  ws.onerror = e => reject(new Error('DDP: ' + (e.message || 'connection failed')));
  ws.onmessage = event => {
    const m = JSON.parse(event.data);
    const finish = (id, value) => { if (pending.has(id)) { pending.get(id)(value); pending.delete(id); } };
    if (m.msg === 'ping') ws.send(JSON.stringify({ msg: 'pong', id: m.id }));
    else if (m.msg === 'connected') resolve({
      received,
      call: (method, ...params) => send('method', { method, params }),
      sub: (name, ...params) => send('sub', { name, params }),
      close: () => ws.close()
    });
    else if (m.msg === 'result') finish(m.id, m.error ? { error: m.error.error } : { result: m.result });
    else if (m.msg === 'added') received.add(m.collection);
    else if (m.msg === 'ready') m.subs.forEach(id => finish(id, { ready: true }));
    else if (m.msg === 'nosub') finish(m.id, { error: m.error ? m.error.error : 'stopped' });
  };
  ws.onopen = () => ws.send(JSON.stringify({ msg: 'connect', version: '1', support: ['1', 'pre2', 'pre1'] }));
});
const digest = { digest: crypto.createHash('sha256').update(password).digest('hex'), algorithm: 'sha-256' };

let failures = 0;
const check = (what, ok, details) => {
  if (!ok) failures++;
  console.log((ok ? 'PASS ' : 'FAIL ') + what + (ok || details === undefined ? '' : ': ' + JSON.stringify(details)));
};
const same = (what, got, want) => check(what, JSON.stringify(got) === JSON.stringify(want), { got, want });

(async () => {
  const mc = await mongodb().MongoClient.connect(mongoUrl); const db = mc.db();
  const t = Date.now().toString(36);
  const usernames = new Set(), userIds = new Set(), secrets = new Set();
  // Every text the test writes has this word, so that it can be looked for in the exports
  const TEXT = 'zqtext' + t;
  const signIn = async (username, create) => {
    const c = await ddp();
    if (create) {
      const made = await c.call('ATCreateUserServer', { username, email: username + '@mail' + TEXT + '.org', password: digest, profile: { firstName: TEXT, lastName: TEXT } });
      if (made.error) throw new Error('sign-up of ' + username + ': ' + JSON.stringify(made));
    }
    const login = await c.call('login', { user: { username }, password: digest });
    if (login.error) throw new Error('login as ' + username + ': ' + login.error);
    c.id = login.result.id; c.username = username; usernames.add(username); userIds.add(c.id);
    c.ok = async (...call) => { const r = await c.call(...call); if (r.error) throw new Error(call[0] + ': ' + r.error); return r.result; };
    c.say = (room, text) => c.ok('SimpleChat.newMessage', text + ' ' + TEXT, room, username, null, null, null);
    return c;
  };
  const admin = await signIn(adminUser, !(await db.collection('users').findOne({ username: adminUser })));
  const [anna, ben, benjamin, carla, outsider, gone] = [await signIn('anna' + t, true), await signIn('ben' + t, true), await signIn('ben' + t + 'jamin', true),
    await signIn('carla' + t, true), await signIn('out' + t, true), await signIn('gone' + t, true)];
  const anonymous = await ddp();
  const projectDoc = pid => db.collection('projects').findOne({ _id: pid });
  const records = pid => db.collection('projectInvitations').find({ projectId: pid }).sort({ date: 1, position: 1 }).toArray();
  const discussionOf = room => db.collection('discussions').findOne({ roomId: room });
  const invite = (who, pid, ...people) => who.ok('updateInvitedUsersToProject', pid, people.map(p => p.username));
  const exported = (pid, people, who = anna) => who.ok('exportProjectActions', pid, people ? { people } : undefined);
  const date = d => ({ $date: +new Date(d) });
  const ELEMENTS = ['subject', 'object', 'outcome', 'tools', 'rules', 'roles', 'community'];
  const activity = p => ({ title: TEXT, description: TEXT, time: { start: date('2026-03-01'), end: date('2026-03-02') }, participation: 'Shared control',
    ...Object.fromEntries(ELEMENTS.map(e => [e, { title: e, description: TEXT, id: 'x' }])), processId: p.id, processTitle: p.title });

  const pages = []; // every export, for the last checks: { pid, people, json }
  const keep = (pid, people, json) => { pages.push({ pid, people, json }); return json; };

  // ================================================================ the setup (then one wait)
  // ---- the story (OpenMetaDesign)
  const garden = await anna.ok('createProject');
  const omd = Array.isArray((await projectDoc(garden)).processes);
  await invite(anna, garden, ben);
  await invite(anna, garden, ben, carla);
  const story = {};
  if (omd) {
    const p0 = (await projectDoc(garden)).processes[0];
    story.act1 = (await anna.ok('addActivity', garden, p0.id, activity(p0))).itemId;
    story.act2 = (await ben.ok('addActivity', garden, p0.id, activity(p0))).itemId;
    story.flo1 = (await ben.ok('addFlow', garden, { title: TEXT, description: TEXT, resource: TEXT, type: 'material resources', weight: 1, firstNode: story.act1, secondNode: story.act2 })).itemId;
    let title = TEXT;
    for (const n of [1, 2, 3]) { const to = TEXT + n; await carla.ok('updateItem', garden, 'activities', story.act1, { title: { from: title, to } }); title = to; }
    const room = garden + '-' + story.act1;
    await anna.say(room, 'What do you think, @' + ben.username + '?');
    await ben.say(room, 'Fine');
    await carla.say(room, 'Fine for me too');
    story.dis1 = (await discussionOf(room))._id;
    await ben.ok('deleteActivity', garden, p0.id, story.act2);
  }

  // ---- a second project: mentions, what a discussion is about, automatic fields, moves
  const second = await anna.ok('createProject');
  await invite(anna, second, ben, benjamin, carla, gone);
  await invite(anna, second, carla, ben, gone, benjamin); // the same people
  await invite(anna, second, carla, ben, gone, benjamin); // the same list
  const afterSame = await records(second);
  await invite(anna, second, ben, benjamin, gone, ben);   // one removed, one named twice
  const afterRemoved = await records(second);
  await ben.ok('editProjectField', second, 'description', TEXT + ' new');
  const items = {};
  if (omd) {
    const [q0, q1] = (await projectDoc(second)).processes;
    for (const k of ['a', 'b', 'doomed']) items[k] = (await ben.ok('addActivity', second, q0.id, activity(q0))).itemId;
    const a = (await projectDoc(second)).processes[0].activities.find(x => x.id === items.a);
    items.contradiction = (await ben.ok('addContradiction', second, { title: TEXT, description: TEXT, firstNode: a.subject.id, secondNode: a.subject.id })).itemId;
    await ben.ok('updateItem', second, 'contradictions', items.contradiction, { title: { from: TEXT, to: TEXT + ' 2' }, secondNode: { from: a.subject.id, to: a.object.id } });
    await ben.ok('moveActivity', second, items.b, { from: q0.title, to: q1.title });
    await ben.say(second + '-' + items.doomed, 'about an item deleted later');
    await ben.ok('deleteActivity', second, q0.id, items.doomed);
  } else {
    items.a = (await ben.ok('addItem', second, 'notes', { title: TEXT, text: TEXT })).itemId;
    await ben.ok('removeItem', second, 'notes', items.a);
    await ben.say(second + '-' + items.a, 'about an item deleted before');
  }
  await gone.say(second + '-project', 'I leave');
  await admin.ok('deleteUser', gone.id);
  const mentionTexts = [
    ['@' + benjamin.username + ' and @' + ben.username, [benjamin.id, ben.id]],
    ['(@' + ben.username.toUpperCase() + '). @' + ben.username + ', again', [ben.id]],
    ['@' + outsider.username + ' is not in the project; x@' + ben.username + '.org and @' + ben.username + 'x and @' + ben.username + '-x are nobody', []],
    ['removed since: @' + carla.username + "; account deleted: '@" + gone.username + "'", [carla.id, gone.id]]
  ];
  for (const [text] of mentionTexts) await anna.say(second + '-project', text);
  await anna.say(second + '-description', 'about a field');
  await anna.say(second + '-nothing-' + ben.username, 'about something unknown');
  // Ids of comments chosen by a client: a text, a person's id, the same twice
  for (const commentId of [TEXT, ben.id, 'AAAAAAAAAAAAAAAAA', 'AAAAAAAAAAAAAAAAA']) await ben.ok('updateDiscussion', second + '-release', { commentId, body: TEXT });

  // ---- two saves of the invited users at the same moment
  const race = await anna.ok('createProject');
  await Promise.all([invite(anna, race, ben), invite(admin, race, carla), invite(anna, race, ben, carla), invite(admin, race, benjamin)].map(p => p.catch(e => { throw e; })));

  // ---- PREPARED versions: Google's answer, and diffs as before 0.4
  const old = await anna.ok('createProject');
  const oldDoc = await projectDoc(old);
  let number = 1;
  const prepared = async (minutes, entry) => {
    const id = crypto.randomBytes(9).toString('hex').slice(0, 17);
    await db.collection('projectVersions').insertOne({ projectId: old, number: ++number, id, edits: 1, updatedAt: new Date(Date.UTC(2027, 0, 1, 0, minutes)), updatedAtBy: ben.username, updatedAtByID: ben.id, ...entry });
    return id;
  };
  const versionIds = {};
  const kindA = omd ? 'activities' : 'notes', path0 = omd ? 'flows' : 'tplNotes';
  // (dated in the past below, once they are all in)
  if (omd) {
    const place = { latitude: 41.123456, longitude: 2.654321, address: TEXT, geocodedData: { city: TEXT } };
    const change = object => Object.fromEntries(Object.keys(object).map(k => ['location/' + k, { from: null, to: object[k] }]));
    versionIds.geocoded = await prepared(1, { op: 'update', kind: 'activities', itemId: 'act00000000000001', parentId: 'p', fields: { ...change({ street: TEXT, city: TEXT }), ...change(place) } });
    versionIds.direct = await prepared(2, { op: 'update', kind: 'activities', itemId: 'act00000000000001', parentId: 'p', fields: change({ latitude: 41.123456, longitude: 2.654321 }) });
  }
  const list = (...ids) => ids.map(id => ({ id, title: TEXT + id, description: TEXT + id }));
  const diffOf = (from, to) => ({ diff: JSON.stringify(deepDiff({ ...from, lastUpdatedAt: '1', users: [] }, { ...to, lastUpdatedAt: '2', users: [{ id: ben.id, username: ben.username }], versionsCount: 9 })) });
  versionIds.field = await prepared(3, diffOf({ description: TEXT, title: 'a' }, { description: TEXT + '2', title: 'a' }));
  versionIds.added = await prepared(4, diffOf({ [path0]: list('i1', 'i2') }, { [path0]: list('i1', 'i2', 'i3') }));
  versionIds.deletedFirst = await prepared(5, diffOf({ [path0]: list('i1', 'i2', 'i3') }, { [path0]: list('i2', 'i3') }));
  versionIds.itemEdited = await prepared(6, diffOf({ [path0]: list('i2', 'i3') }, { [path0]: [list('i2')[0], { ...list('i3')[0], title: TEXT }] }));
  versionIds.nothing = await prepared(7, diffOf({ title: 'a' }, { title: 'a' }));
  versionIds.unreadable = await prepared(8, { diff: '{"not the end' });
  if (omd) {
    const nested = (...lists) => ({ processes: lists.map((ids, i) => ({ id: 'p' + i, title: TEXT, activities: list(...ids) })) });
    versionIds.nestedDeleted = await prepared(9, diffOf(nested(['n1', 'n2'], ['n3']), nested(['n2'], ['n3'])));
    versionIds.nestedMoved = await prepared(10, diffOf(nested(['n2'], ['n3']), nested([], ['n3', 'n2'])));
  }
  await db.collection('projects').updateOne({ _id: old }, { $set: { versionsCount: number } });
  // Before now, after the creation
  const start = +new Date(oldDoc.createdAt);
  await db.collection('projectVersions').updateMany({ projectId: old, number: 1 }, { $set: { updatedAt: new Date(start - 3600e3) } });
  for (let n = 2; n <= number; n++) await db.collection('projectVersions').updateOne({ projectId: old, number: n }, { $set: { updatedAt: new Date(start - 3600e3 + n * 1000) } });

  // ================================================================ before the minute has passed
  {
    const early = keep(second, 'full', await exported(second, 'full'));
    check('versions of the last 60 seconds are left out', !early.actions.some(a => ['created', 'edited', 'moved', 'deleted'].includes(a.verb)));
    check('... and the messages and invitations are there', ['commented', 'invited', 'removed'].every(v => early.actions.some(a => a.verb === v)));
    const about = early.actions.find(a => a.verb === 'commented' && a.about && ![second, 'description', 'release'].includes(a.about.id));
    same('... and a message about an item too new for the list still has its kind', about && about.about.kind, omd ? 'activity' : 'notes');
  }
  await sleep(62000);

  // ================================================================ the story
  if (omd) {
    const names = { [garden]: 'garden', [anna.id]: 'anna', [ben.id]: 'ben', [carla.id]: 'carla', ...Object.fromEntries(Object.keys(story).map(k => [story[k], k])) };
    const compare = (json, wanted, naming) => {
      const [startAction] = json.actions.splice(1, 1);
      same(wanted.pseudonyms + ': the extra action for the starting content', [startAction.actor, startAction.verb, startAction.object, startAction.causedBy === json.actions[0].id],
        [{ kind: 'system', id: 'platform' }, 'edited', { kind: 'project', id: garden }, true]);
      console.log('     its fields: ' + startAction.fields.join(', '));
      const known = { ...naming };
      json.actions.forEach((a, i) => { known[a.id] = wanted.actions[i] ? wanted.actions[i].id : 'extra'; });
      // The ids and dates replaced; the reply is not there yet
      const expected = JSON.parse(JSON.stringify(wanted));
      expected.actions[8].replyTo = null;
      const got = JSON.parse(JSON.stringify(json), (key, value) => typeof value === 'string' && known[value] ? known[value] : value);
      got.generatedAt = expected.generatedAt;
      if (got.people) got.people.forEach(p => { p.username = p.username.replace(t, ''); });
      check('dates are UTC, oldest first', json.actions.every((a, i) => /^\d{4}-.*Z$/.test(a.date) && (!i || a.date >= json.actions[i - 1].date)));
      got.actions.forEach((a, i) => { a.date = expected.actions[i] && expected.actions[i].date; });
      same('the story is the example' + (wanted.pseudonyms ? ' with codes' : '') + ' (' + got.actions.length + ' actions)', got, expected);
    };
    compare(JSON.parse(JSON.stringify(keep(garden, 'full', await exported(garden, 'full')))), example('actions-example.json'), names);
    const codes = keep(garden, 'codes', await exported(garden));
    const order = []; codes.actions.forEach(a => [a.actor, a.object].forEach(w => w.kind === 'person' && !order.includes(w.id) && order.push(w.id)));
    compare(JSON.parse(JSON.stringify(codes)), example('actions-example-codes.json'), { ...names, ...Object.fromEntries(order.map((c, i) => [c, 'P' + (i + 1)])) });
  } else console.log('(not OpenMetaDesign: the example\'s story is not made)');

  // ================================================================ invitations
  same('invitations: each person once; the same people, or the same list, again: nothing', afterSame.map(r => [r.action, r.userId, r.byUserId]),
    [ben, benjamin, carla, gone].map(p => ['invited', p.id, anna.id]));
  same('invitations: one removed, one named twice: only the removal', afterRemoved.slice(4).map(r => [r.action, r.userId, r.byUserId]), [['removed', carla.id, anna.id]]);
  same('invitations: a record has only these fields', Object.keys(afterRemoved[0]).sort(), ['_id', 'action', 'byUserId', 'date', 'position', 'projectId', 'userId']);
  {
    const now = new Set((await db.collection('invited_users_to_projects').findOne({ projectId: race })).users.map(u => u.userId));
    const counts = {}; (await records(race)).forEach(r => { counts[r.userId] = (counts[r.userId] || 0) + (r.action === 'invited' ? 1 : -1); });
    check('invitations: four saves at the same moment: the records add up to the list', [ben, benjamin, carla].every(p => (counts[p.id] || 0) === (now.has(p.id) ? 1 : 0)), { counts, now: [...now] });
  }

  // ================================================================ the second project
  const full = keep(second, 'full', await exported(second, 'full'));
  const byText = new Map();
  for (const d of await db.collection('discussions').find({ projectId: second }).toArray()) d.comments.forEach((c, i) => byText.set(c.body, full.actions.find(a => a.id === c.commentId)));
  const messageOf = text => [...byText].filter(([body]) => body.replace(/&#x27;/g, "'").startsWith(text)).map(([, a]) => a)[0];
  for (const [text, ids] of mentionTexts) same('mentions: ' + text.split(t).join(''), (messageOf(text) || {}).mentions, ids);
  same('about: the whole project, a field, something unknown', ['I leave', 'about a field', 'about something unknown'].map(x => messageOf(x).about),
    [{ kind: 'project', id: second }, { kind: 'field', id: 'description' }, null]);
  same('about: an item that was deleted', messageOf('about an item deleted').about, omd ? { kind: 'activity', id: items.doomed } : { kind: 'notes', id: items.a });
  same('a deleted account stays in people, without a username', full.people.find(p => p.id === gone.id), { id: gone.id, username: null });
  {
    const release = await discussionOf(second + '-release');
    same('ids of comments that a client chose: only a new one of the usual form is used', full.actions.filter(a => a.object.id === release._id).map(a => a.id),
      [release._id + ':1', release._id + ':2', 'AAAAAAAAAAAAAAAAA', release._id + ':4']);
  }
  const brief = a => [a.actor.kind === 'person' ? 'person' : a.actor.id, a.verb, a.object.kind, a.fields || null];
  const of = id => full.actions.filter(a => a.object.id === id);
  same('editProjectField: an edit of the project, with the field\'s name', of(second).filter(a => a.verb === 'edited' && a.actor.kind === 'person').map(brief), [['person', 'edited', 'project', ['description']]]);
  if (omd) {
    const c = of(items.contradiction);
    same('a contradiction: its level is the platform\'s, when added and when its elements change', c.map(brief), [
      ['person', 'created', 'contradiction', null], ['platform', 'edited', 'contradiction', ['level']],
      ['person', 'edited', 'contradiction', ['title', 'secondNode']], ['platform', 'edited', 'contradiction', ['level']]]);
    same('... caused by the person\'s actions', [c[1].causedBy, c[3].causedBy], [c[0].id, c[2].id]);
    same('a move', of(items.b).map(brief), [['person', 'created', 'activity', null], ['person', 'moved', 'activity', null]]);
  } else {
    same('a note, added and deleted', of(items.a).map(brief), [['person', 'created', 'notes', null], ['person', 'deleted', 'notes', null]]);
  }

  // ================================================================ PREPARED versions
  {
    const json = keep(old, 'full', await exported(old, 'full'));
    const at = key => json.actions.filter(a => a.id.split(':')[0] === versionIds[key]).map(a => [...brief(a), a.object.id === old ? 'project' : a.object.id]);
    const listKind = omd ? 'flow' : 'notes';
    if (omd) {
      const act = 'act00000000000001';
      same('PREPARED geocoding: the address is the person\'s, the place Google\'s', at('geocoded'), [
        ['person', 'edited', 'activity', ['location.street', 'location.city'], act],
        ['google-geocoding', 'edited', 'activity', ['location.latitude', 'location.longitude', 'location.address', 'location.geocodedData'], act]]);
      same('... caused by the person\'s edit', json.actions.find(a => a.actor.id === 'google-geocoding').causedBy, versionIds.geocoded);
      same('PREPARED coordinates without an address: the person\'s', at('direct'), [['person', 'edited', 'activity', ['location.latitude', 'location.longitude'], act]]);
    }
    same('PREPARED diff: a field', at('field'), [['person', 'edited', 'project', ['description'], 'project']]);
    same('PREPARED diff: an item added', at('added'), [['person', 'created', listKind, null, 'i3']]);
    same('PREPARED diff: the first item deleted, the others moved up', at('deletedFirst'), [['person', 'deleted', listKind, null, 'i1']]);
    same('PREPARED diff: an item edited, known only by its place', at('itemEdited'), [['person', 'edited', 'project', [path0], 'project']]);
    same('PREPARED diff: only ignored fields: no action', at('nothing'), []);
    same('PREPARED diff: unreadable', at('unreadable'), [['person', 'edited', 'project', [], 'project']]);
    if (omd) {
      same('PREPARED diff: a nested item deleted', at('nestedDeleted'), [['person', 'deleted', 'activity', null, 'n1']]);
      same('PREPARED diff: a nested item moved: the array', at('nestedMoved'), [['person', 'edited', 'project', ['processes'], 'project']]);
    }
  }

  // ================================================================ the export's permissions
  const refused = async who => (await who.call('exportProjectActions', second)).error;
  same('the export: an invited person, an outsider and an anonymous user are refused', [await refused(ben), await refused(outsider), await refused(anonymous)], ['not-authorized', 'not-authorized', 'not-authorized']);
  same('... also the full one', (await ben.call('exportProjectActions', second, { people: 'full' })).error, 'not-authorized');
  check('the export: the owner and an admin', !!(await exported(second, 'codes', anna)).actions.length && !!(await exported(second, 'codes', admin)).actions.length);
  same('the export: another option, another project', [(await anna.call('exportProjectActions', second, { people: 'emails' })).error, (await admin.call('exportProjectActions', 'nothing')).error, (await outsider.call('exportProjectActions', { $ne: 1 })).error], [400, 'not-found', 'not-authorized']);

  // ================================================================ the codes
  const coded = keep(second, 'codes', await exported(second));
  const again = await exported(second, 'codes', admin);
  same('two exports of the same project: the same actions, ids and codes', again.actions, coded.actions);
  const codesOf = (withCodes, withIds) => {
    const map = new Map();
    withCodes.actions.forEach((a, i) => {
      const b = withIds.actions[i];
      [[a.actor, b.actor], [a.object, b.object]].forEach(([x, y]) => x.kind === 'person' && map.set(y.id, x.id));
      a.mentions.forEach((m, k) => map.set(b.mentions[k], m));
    });
    return map;
  };
  const codesHere = codesOf(coded, full);
  check('codes: P and 16 characters', [...codesHere.values()].every(c => /^P[0-9a-f]{16}$/.test(c)));
  check('codes: two people of a project never share one', codesHere.size >= 5 && new Set(codesHere.values()).size === codesHere.size, [...codesHere]);
  const codesThere = codesOf(await exported(race), await exported(race, 'full'));
  check('codes: the same person, another project, another code', codesThere.size >= 3 && [...codesThere].every(([id, c]) => c !== codesHere.get(id)));
  {
    // PREPARED: 5000 people invited to one project
    const crowd = Array.from({ length: 5000 }, (_, i) => ({ _id: 'r' + t + i, projectId: old, action: 'invited', userId: 'crowd' + i, byUserId: anna.id, date: new Date(), position: i }));
    await db.collection('projectInvitations').insertMany(crowd);
    const invited = (await exported(old)).actions.filter(a => a.verb === 'invited');
    same('codes: 5000 people (PREPARED), 5000 codes', [invited.length, new Set(invited.map(a => a.object.id)).size], [5000, 5000]);
    await db.collection('projectInvitations').deleteMany({ projectId: old });
  }

  // ================================================================ nothing private
  const secret = await db.collection('serverSecrets').findOne({ _id: 'actionCodes' });
  same('one secret, of 64 characters', [await db.collection('serverSecrets').countDocuments(), secret.secret.length], [1, 64]);
  keep(old, 'codes', await exported(old)); keep(race, 'codes', await exported(race));
  const leaks = (json, words) => { const s = JSON.stringify(json).toLowerCase(); return words.filter(w => s.includes(String(w).toLowerCase())); };
  const codesPages = pages.filter(p => p.people === 'codes');
  same('exports with codes: no user id and no username (' + codesPages.length + ' exports)', codesPages.flatMap(p => leaks(p.json, [...userIds, ...usernames])), []);
  same('exports: no text, title, e-mail, address, coordinate, value or secret (' + pages.length + ' exports)',
    pages.flatMap(p => leaks(p.json, [TEXT, '@', '41.123456', '2.654321', 'Shared control', 'Title...', 'Description...', 'CC-BY', secret.secret])), []);
  const keys = new Set(); pages.forEach(p => p.json.actions.forEach(a => Object.keys(a).forEach(k => keys.add(k))));
  same('exports: only these keys', [...keys].sort(), ['about', 'actor', 'causedBy', 'date', 'fields', 'id', 'mentions', 'object', 'project', 'replyTo', 'saves', 'verb']);
  check('exports: a cause is before its effect, and every action has its own id', pages.every(p => {
    const seen = new Set(); return p.json.actions.every(a => { const ok = !seen.has(a.id) && (a.causedBy === null || seen.has(a.causedBy)); seen.add(a.id); return ok; });
  }));
  {
    const c = await signIn(adminUser);
    for (const name of ['projects', 'myprojects', 'usersList', 'adminUsers', 'settings', 'adminSettings', 'discussions', 'projectstats', 'invitedUsersToProjects']) await c.sub(name);
    await c.sub('projectVersions', second);
    check('the secret and the invitation records are never published, not even to an admin', c.received.has('projects') && !c.received.has('serverSecrets') && !c.received.has('projectInvitations'), [...c.received]);
    const writes = [];
    for (const name of ['serverSecrets', 'projectInvitations']) {
      for (const [op, ...args] of [['insert', { _id: 'x' }], ['update', { _id: 'actionCodes' }, { $set: { secret: 'x' } }], ['remove', { _id: 'actionCodes' }]]) writes.push((await c.call('/' + name + '/' + op, ...args)).error);
    }
    check('... nor written by a client', writes.every(e => e === 403 || e === 404), writes);
    c.close();
  }

  // ================================================================ deleting a project
  {
    const room = second + '-project';
    const other = race + '-project';
    await anna.ok('SimpleChat.join', other, anna.username, null, null);
    await anna.say(other, 'stays');
    const reader = await signIn(ben.username);
    await reader.ok('SimpleChat.join', room, ben.username, null, null);
    await ben.call('SimpleChat.newMessage', TEXT, second, ben.username, null, null, null); // the room without an element: refused, but saved by the chat
    const count = async pid => { const room = { $regex: '^' + pid + '(-|$)' }; return {
      messages: await db.collection('simpleChats').countDocuments({ roomId: room }), rooms: await db.collection('simpleRooms').countDocuments({ _id: room }),
      invitations: await db.collection('projectInvitations').countDocuments({ projectId: pid }), versions: await db.collection('projectVersions').countDocuments({ projectId: pid }),
      discussions: await db.collection('discussions').countDocuments({ projectId: pid }), project: await db.collection('projects').countDocuments({ _id: pid }) }; };
    const before = await count(second), others = [await count(garden), await count(race)];
    check('before: the project has messages, rooms, invitations', before.messages > 5 && before.rooms === 1 && before.invitations === 5, before);
    same('only its owner or an admin deletes it', [(await ben.call('deleteProject', second)).error, (await count(second)).messages], ['not-authorized', before.messages]);
    await anna.ok('deleteProject', second);
    same('deleteProject: nothing is left', Object.values(await count(second)), [0, 0, 0, 0, 0, 0]);
    reader.close(); await sleep(1500);
    same('... nor after a page that had its chat open closes', Object.values(await count(second)), [0, 0, 0, 0, 0, 0]);
    same('... and the other projects are as they were', [await count(garden), await count(race)], others);
    check('... with messages, rooms and invitations of their own', others[1].messages > 0 && others[1].rooms > 0 && others[1].invitations > 0, others);
  }
  for (const pid of [garden, race, old]) await admin.ok('deleteProject', pid);

  console.log(failures ? failures + ' FAILURES' : 'ALL PASS');
  process.exit(failures ? 1 : 0);
})().catch(e => { console.error('FAIL', e); process.exit(1); });

// Discussions (updateDiscussion, branch discussion-fix). A discussion is the room <projectId>-<elementId>; the project's
// id never has a "-" (Meteor ids), the element's id may. Checks, on a fresh project, as the admin:
// - an element id with "-" (item-1, item-2): each room gets its own discussion, attached to the whole id (not "item"),
//   so the room the Discussions tab opens (projectId + "-" + attachedTo) is the discussion's own;
// - an element id without "-" (description): attachedTo, its description and icon as before;
// - the discussion is recorded in the project's discussions[] (and, with OpenMetaDesign, in its activity, flow or
//   contradiction) from its first comment on, and once only, however many comments follow;
// - a room with no element (no "-") is refused with Meteor.Error('invalid-room').
// Usage: node tests/discussions.js   (app running on BASE, default http://localhost:3000, its MongoDB on the port + 1
// or MONGO_URL; admin ADMIN_USER / PASSWORD, default tester1 / Passw0rd!x). Needs Node 22 (WebSocket) and nothing to
// install: raw DDP, and Meteor's own MongoDB driver. Prints PASS/FAIL per check, then "ALL PASS" or the failures.
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');

const base = (process.env.BASE || 'http://localhost:3000').replace(/\/$/, '');
const mongoUrl = process.env.MONGO_URL || 'mongodb://127.0.0.1:' + (Number(new URL(base).port || 80) + 1) + '/meteor';
const adminUser = process.env.ADMIN_USER || 'tester1';
const password = process.env.PASSWORD || 'Passw0rd!x';

// Meteor's MongoDB driver (4.17.2 if there, or else the newest)
const mongodb = () => {
  const dir = path.join(os.homedir(), '.meteor/packages/npm-mongo');
  const versions = fs.readdirSync(dir).filter(v => fs.existsSync(path.join(dir, v, 'npm/node_modules/mongodb'))).sort();
  return require(path.join(dir, versions.includes('4.17.2') ? '4.17.2' : versions[versions.length - 1], 'npm/node_modules/mongodb'));
};

// A minimal DDP client: connect, call methods
const ddp = url => new Promise((resolve, reject) => {
  const ws = new WebSocket(url.replace(/^http/, 'ws') + '/websocket');
  const pending = new Map(); let next = 1;
  ws.onerror = e => reject(new Error('DDP: ' + (e.message || 'connection failed')));
  ws.onmessage = event => {
    const m = JSON.parse(event.data);
    if (m.msg === 'ping') ws.send(JSON.stringify({ msg: 'pong', id: m.id }));
    else if (m.msg === 'connected') resolve({
      call: (method, ...params) => new Promise(done => {
        const id = String(next++); pending.set(id, done);
        ws.send(JSON.stringify({ msg: 'method', method, params, id }));
      }),
      close: () => ws.close()
    });
    else if (m.msg === 'result' && pending.has(m.id)) {
      pending.get(m.id)(m.error ? { error: m.error.error } : { result: m.result }); pending.delete(m.id);
    }
  };
  ws.onopen = () => ws.send(JSON.stringify({ msg: 'connect', version: '1', support: ['1', 'pre2', 'pre1'] }));
});

let failures = 0;
const check = (what, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) failures++;
  console.log((ok ? 'PASS ' : 'FAIL ') + what + ': ' + JSON.stringify(got) + (ok ? '' : ' (expected ' + JSON.stringify(want) + ')'));
};

(async () => {
  const conn = await ddp(base);
  const login = await conn.call('login', { user: { username: adminUser },
    password: { digest: crypto.createHash('sha256').update(password).digest('hex'), algorithm: 'sha-256' } });
  if (login.error) throw new Error('login as ' + adminUser + ': ' + login.error);
  const mc = await mongodb().MongoClient.connect(mongoUrl); const db = mc.db();
  const discussion = (pid, element) => db.collection('discussions').findOne({ roomId: pid + '-' + element });
  const recorded = async pid => ((await db.collection('projects').findOne({ _id: pid })).discussions || []);
  let n = 0;
  const comment = (pid, element) => conn.call('updateDiscussion', pid + '-' + element, { commentId: 'c' + (++n), body: 'comment ' + n });

  const pid = (await conn.call('createProject')).result;
  try {
    // An element id without "-": as before, recorded from the first comment, once
    check('description, first comment', (await comment(pid, 'description')).error, undefined);
    const d = await discussion(pid, 'description');
    check('description: attachedTo, its description and icon', [d.attachedTo, d.attachedToDescription, d.icon, d.numberOfComments],
      ['description', 'Description', 'fa fa-book', 1]);
    check('description: recorded in the project after the first comment', await recorded(pid), [{ attachedTo: 'description', discussion: d._id }]);
    await comment(pid, 'description'); await comment(pid, 'description');
    check('description: three comments in one discussion', [(await discussion(pid, 'description')).numberOfComments,
      await db.collection('discussions').countDocuments({ projectId: pid })], [3, 1]);
    check('description: still recorded once after three comments', await recorded(pid), [{ attachedTo: 'description', discussion: d._id }]);

    // Element ids with "-": a discussion each, attached to the whole id
    await comment(pid, 'item-1'); await comment(pid, 'item-2'); await comment(pid, 'item-1');
    const i1 = await discussion(pid, 'item-1'), i2 = await discussion(pid, 'item-2');
    check('item-1 and item-2: two discussions', [!!i1, !!i2, i1 && i2 && i1._id !== i2._id], [true, true, true]);
    check('item-1: attachedTo the whole id', [i1.attachedTo, i1.attachedToDescription, i1.numberOfComments], ['item-1', 'Item-1', 2]);
    check('item-2: attachedTo the whole id', [i2.attachedTo, i2.attachedToDescription, i2.numberOfComments], ['item-2', 'Item-2', 1]);
    check('the room the Discussions tab opens is the discussion\'s own', [pid + '-' + i1.attachedTo === i1.roomId, pid + '-' + i2.attachedTo === i2.roomId], [true, true]);
    check('item-1 and item-2: recorded once each', (await recorded(pid)).slice(1), [{ attachedTo: 'item-1', discussion: i1._id }, { attachedTo: 'item-2', discussion: i2._id }]);

    // A room without an element
    check('a room with no element is refused', (await conn.call('updateDiscussion', pid, { commentId: 'x', body: 'x' })).error, 'invalid-room');
    check('... and saves nothing', await db.collection('discussions').countDocuments({ projectId: pid }), 3);

    // OpenMetaDesign: the element records its discussion from the first comment
    const project = await db.collection('projects').findOne({ _id: pid });
    if (Array.isArray(project.processes)) {
      const p0 = project.processes[0];
      const el = k => ({ title: k, description: k, id: 'newIdToBeReplaced' });
      await conn.call('addActivity', pid, p0.id, { processId: p0.id, processTitle: p0.title, title: 'A', description: 'd', id: 'newIdToBeReplaced',
        ...Object.fromEntries(['subject', 'object', 'outcome', 'tools', 'rules', 'roles', 'community'].map(k => [k, el(k)])),
        time: { start: new Date('2026-01-01T10:00:00Z'), end: new Date('2026-01-02T10:00:00Z') }, participation: 'Shared control' });
      const a = (await db.collection('projects').findOne({ _id: pid })).processes[0].activities[0];
      await comment(pid, a.id);
      const da = await discussion(pid, a.id), ad = (await db.collection('activities').findOne({ _id: a.id })).activityData;
      check('OMD activity: description and icon', [da.attachedTo, da.attachedToDescription, da.icon], [a.id, 'Activity #' + ad.number + ': A', 'icomoon-activity']);
      check('OMD activity: its discussion recorded after the first comment', (await db.collection('activities').findOne({ _id: a.id })).activityData.discussion, da._id);
      await comment(pid, a.id);
      check('OMD activity: recorded once in the project', (await recorded(pid)).filter(r => r.attachedTo === a.id).length, 1);
    } else console.log('(not OpenMetaDesign: no product element checked)');
  } finally {
    await conn.call('deleteProject', pid);
    await mc.close(); conn.close();
  }
  console.log(failures ? failures + ' FAILURES' : 'ALL PASS');
  process.exit(0);
})().catch(e => { console.error('FAIL', e); process.exit(1); });

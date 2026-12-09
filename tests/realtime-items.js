// Real-time collaboration, the safety net (platform 0.4, docs/platform/REALTIME.md): two logged-in users edit the
// same project at the same moment through the platform's item operations (addItem, updateItem, removeItem, moveItem,
// updateProjectFields) and the per-field check. A check: PASS/FAIL per case, ends with ALL PASS.
// Each case prints what tests/realtime-audit.js measured on platform 0.3 ("before", REALTIME.md section 4) next to
// what it sees now.
// Usage: BASE=http://localhost:3300 tests/run realtime-items.js [out.json]   (a dev database: it signs users up)
// Two browser contexts, A (the project's owner) and B (invited), both on the project page; the calls are made from
// each page (Meteor.apply), with Promise.all for "at the same moment". With a product whose new project has
// `processes` (OpenMetaDesign): every case, on its declared items `activities` and `flows`; with any other product:
// the project's own fields only (updateProjectFields).
// QUICK=1 skips the 61-second wait of the coalescing window.
const { chromium } = require('playwright-core');
const fs = require('fs');
const { base, mongoUrl, register, registerId, adminUser, mongodb } = require('./omp/helpers.js');
const { MongoClient } = mongodb();
const out = process.argv[2];
const ROUNDS = Number(process.env.ROUNDS || 10);

const callIn = (p, name, ...args) => p.evaluate(([n, a]) => new Promise(res => Meteor.apply(n, a, (e, x) =>
  res(e ? { error: e.error, reason: e.reason } : x === undefined ? null : x))), [name, args]);
const activity = (proc, title) => ({
  processId: proc.id, processTitle: proc.title, title, description: 'd ' + title,
  subject: { title: 'subject', description: 's', id: 'x' }, object: { title: 'object', description: 'o', id: 'x' },
  outcome: { title: 'outcome', description: 'u', id: 'x' }, tools: { title: 'tools', description: 't', id: 'x' },
  rules: { title: 'rules', description: 'r', id: 'x' }, roles: { title: 'roles', description: 'ro', id: 'x' },
  community: { title: 'community', description: 'c', id: 'x' },
  time: { start: new Date('2026-01-01T10:00:00Z'), end: new Date('2026-01-02T10:00:00Z') }, participation: 'Shared control',
});
const flow = (title, a, b) => ({ title, description: 'fd', resource: 'r', type: 'financial resources', weight: 2, firstNode: a, secondNode: b });
const wait = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const b = await chromium.launch({ channel: 'chrome' });
  const db = (await MongoClient.connect(mongoUrl)).db();
  const project = id => db.collection('projects').findOne({ _id: id });
  const versionsOf = pid => db.collection('projectVersions').find({ projectId: pid }).sort({ number: 1 }).toArray();
  const editsOf = pid => db.collection('editstats').countDocuments({ projectId: pid });
  const report = { base, cases: {} };
  let failures = 0;
  const check = (name, ok, now, before) => {
    if (!ok) failures++;
    report.cases[name] = { ok: !!ok, now, before };
    console.log((ok ? 'PASS ' : 'FAIL ') + name + (before !== undefined ? '\n     before (0.3): ' + JSON.stringify(before) : '') + '\n     now:          ' + JSON.stringify(now));
  };

  if (!(await db.collection('users').findOne({ username: adminUser }))) await (await register(b, adminUser)).context().close();
  const t = Date.now().toString(36);
  const nameA = 'rca' + t, nameB = 'rcb' + t, nameS = 'rcs' + t;
  const A = await register(b, nameA), B = await register(b, nameB);
  await registerId(b, nameS);
  const pageErrors = [];
  for (const p of [A, B]) p.on('pageerror', e => pageErrors.push(String(e).slice(0, 200)));
  const pid = await callIn(A, 'createProject');
  await callIn(A, 'updateInvitedUsersToProject', pid, [nameB]);
  for (const p of [A, B]) { await p.goto(base + '/projects/' + pid); await p.waitForTimeout(3000); }
  const omd = Array.isArray((await project(pid)).processes);
  report.product = omd ? 'OpenMetaDesign (items activities, flows)' : 'other (project fields only)';
  console.log('product: ' + report.product + ', project ' + pid + ', A ' + nameA + ', B ' + nameB);

  check('versions are not in the project document', !('versions' in (await project(pid))) && (await versionsOf(pid)).length === 1,
    { versionsField: 'versions' in (await project(pid)), versionDocs: (await versionsOf(pid)).length });

  // ---------------- the project's own fields (every product)
  {
    const p0 = await project(pid);
    const [ra, rb] = await Promise.all([
      callIn(A, 'updateProjectFields', pid, { description: { from: p0.description, to: 'description by A' } }),
      callIn(B, 'updateProjectFields', pid, { description: { from: p0.description, to: 'description by B' } })]);
    const stored = (await project(pid)).description;
    const statuses = [ra.status, rb.status].sort();
    const loser = ra.status === 'conflict' ? ra : rb;
    check('project field, same field at once: one saved, the other a conflict with both values and who saved', statuses.join() === 'conflict,ok' &&
      [nameA, nameB].includes(loser.conflicts.description.by) &&
      loser.conflicts.description && loser.conflicts.description.current === stored && /by [AB]$/.test(loser.conflicts.description.to) && loser.conflicts.description.to !== stored,
      { statuses, stored, conflict: loser.conflicts && loser.conflicts.description }, 'last arrival wins (B 10/10), nobody told');
    const p1 = await project(pid);
    const [rt, rd] = await Promise.all([
      callIn(A, 'updateProjectFields', pid, { title: { from: p1.title, to: 'title by A' } }),
      callIn(B, 'updateProjectFields', pid, { description: { from: p1.description, to: 'description 2 by B' } })]);
    const p2 = await project(pid);
    check('project fields, different fields at once: both kept', rt.status === 'ok' && rd.status === 'ok' && p2.title === 'title by A' && p2.description === 'description 2 by B',
      { title: p2.title, description: p2.description });
    const rs = await callIn(B, 'updateProjectFields', pid, { title: { from: 'stale title', to: 'from a stale form' } });
    check('project field from a stale form: a conflict naming who wrote the current value', rs.status === 'conflict' && rs.conflicts.title.current === 'title by A' && rs.conflicts.title.by === nameA,
      rs.conflicts && rs.conflicts.title, 'the stale value overwrote the other');
    const bad = await callIn(A, 'updateProjectFields', pid, { createdByID: { from: null, to: 'x' } });
    check('project fields: a field that is not editable is refused', bad && bad.error === 'invalid-field', bad);
  }

  // ---------------- permissions (every product)
  {
    const S = await (async () => { const { login } = require('./omp/helpers.js'); return login(b, nameS); })();
    await S.goto(base + '/'); await S.waitForTimeout(1500);
    const r = await callIn(S, 'updateProjectFields', pid, { title: { from: 'title by A', to: 'stranger' } });
    const results = { updateProjectFields: r && r.error };
    if (omd) {
      const proc = (await project(pid)).processes[0];
      results.addItem = (await callIn(S, 'addItem', pid, 'activities', activity(proc, 'S'), { parentId: proc.id })).error;
      results.updateItem = (await callIn(S, 'updateItem', pid, 'flows', 'none', { title: { from: 'a', to: 'b' } })).error;
      results.removeItem = (await callIn(S, 'removeItem', pid, 'flows', 'none')).error;
      results.moveItem = (await callIn(S, 'moveItem', pid, 'flows', 'none', {})).error;
      results.invalidKind = (await callIn(A, 'updateItem', pid, 'nokind', 'x', { title: { from: 'a', to: 'b' } })).error;
    }
    const anon = await (await b.newContext()).newPage(); await anon.goto(base + '/'); await anon.waitForTimeout(2000);
    results.anonymous = (await callIn(anon, 'updateProjectFields', pid, { title: { from: 'title by A', to: 'anon' } })).error;
    const expected = Object.keys(results).every(k => results[k] === (k === 'invalidKind' ? 'invalid-kind' : 'not-authorized'));
    check('permissions: a user not invited and an anonymous user are refused, an unknown kind is invalid', expected && (await project(pid)).title === 'title by A', results);
    await S.context().close(); await anon.context().close();
  }

  if (omd) {
    const procs = async () => (await project(pid)).processes;
    const acts = async (i = 0) => (await procs())[i].activities;
    const p0 = (await procs())[0], p1 = (await procs())[1];
    const ids = [];
    for (const name of ['X', 'Y', 'Z']) ids.push((await callIn(A, 'addItem', pid, 'activities', activity(p0, name), { parentId: p0.id })).itemId);
    const [xId, yId, zId] = ids;
    const fl1 = (await callIn(A, 'addItem', pid, 'flows', flow('F1', xId, yId))).itemId;
    const fl2 = (await callIn(A, 'addItem', pid, 'flows', flow('F2', yId, zId))).itemId;
    const item = async (id, i = 0) => (await acts(i)).find(a => a.id === id);
    const procIdsBefore = (await procs()).map(p => p.id).join();

    // 0. a new process: the id the operation returns is the stored one
    {
      const r = await callIn(A, 'addItem', pid, 'processes', { title: 'New process', activities: [] });
      const stored = (await procs()).map(p => p.id);
      check('addItem of a process: stored with the id it returned', r.status === 'ok' && stored.includes(r.itemId), { result: r, stored });
      if (r.itemId) await callIn(A, 'removeItem', pid, 'processes', r.itemId);
    }

    // 1. different items of the same array at once
    let lost = 0, lostFlows = 0;
    for (let i = 0; i < ROUNDS; i++) {
      const [x, y] = [await item(xId), await item(yId)];
      await Promise.all([callIn(A, 'updateItem', pid, 'activities', xId, { title: { from: x.title, to: 'X by A ' + i } }),
                         callIn(B, 'updateItem', pid, 'activities', yId, { title: { from: y.title, to: 'Y by B ' + i } })]);
      if ((await item(xId)).title !== 'X by A ' + i || (await item(yId)).title !== 'Y by B ' + i) lost++;
      const fl = (await project(pid)).flows;
      await Promise.all([callIn(A, 'updateItem', pid, 'flows', fl1, { title: { from: fl[0].title, to: 'F1 by A ' + i } }),
                         callIn(B, 'updateItem', pid, 'flows', fl2, { title: { from: fl[1].title, to: 'F2 by B ' + i } })]);
      const f2 = (await project(pid)).flows;
      if (f2[0].title !== 'F1 by A ' + i || f2[1].title !== 'F2 by B ' + i) lostFlows++;
    }
    const copies = await db.collection('activities').find({ projectId: pid }).toArray();
    const agree = (await acts()).every(a => { const c = copies.find(x => x._id === a.id); return c && c.activityData.title === a.title; }) && copies.length === (await acts()).length;
    check('different items of one array at once: no edit lost, the copy collection agrees', lost === 0 && lostFlows === 0 && agree,
      { rounds: ROUNDS, activityRoundsWithALostEdit: lost, flowRoundsWithALostEdit: lostFlows, activitiesCollectionAgrees: agree },
      { activityRoundsWithALostEdit: '8/10 and 9/10', flowRoundsWithALostEdit: 0, activitiesCollectionAgrees: false });
    check('process ids unchanged by item writes inside processes', (await procs()).map(p => p.id).join() === procIdsBefore, { before: procIdsBefore, now: (await procs()).map(p => p.id).join() });

    // 2. different fields of the same item: at once, and from a stale form
    {
      const x = await item(xId);
      const [ra, rb] = await Promise.all([callIn(A, 'updateItem', pid, 'activities', xId, { title: { from: x.title, to: 'title by A' } }),
                                          callIn(B, 'updateItem', pid, 'activities', xId, { description: { from: x.description, to: 'description by B' } })]);
      const x2 = await item(xId);
      // B's form opened before A's save, and B changed only the description: B sends only what B changed
      const rs = await callIn(B, 'updateItem', pid, 'activities', xId, { description: { from: 'description by B', to: 'description by B, again' } });
      const x3 = await item(xId);
      const f = (await project(pid)).flows[0];
      const [fa, fb] = await Promise.all([callIn(A, 'updateItem', pid, 'flows', fl1, { title: { from: f.title, to: 'FA' } }),
                                          callIn(B, 'updateItem', pid, 'flows', fl1, { description: { from: f.description, to: 'FB desc' } })]);
      const f2 = (await project(pid)).flows[0];
      check('different fields of one item: both kept (at once, from a stale form, flows too)',
        [ra, rb, rs, fa, fb].every(r => r.status === 'ok') && x2.title === 'title by A' && x2.description === 'description by B' && x3.title === 'title by A' && x3.description === 'description by B, again' && f2.title === 'FA' && f2.description === 'FB desc',
        { atOnce: { title: x2.title, description: x2.description }, staleForm: { title: x3.title, description: x3.description }, flow: { title: f2.title, description: f2.description } },
        { staleModal: 'A\'s title overwritten', flowsAtOnce: 'A\'s title lost (flows.$ replaces the whole flow)' });
    }

    // 3. the same field of the same item at once
    {
      let oks = 0, conflicts = 0, lostText = 0;
      for (let i = 0; i < ROUNDS; i++) {
        const x = await item(xId);
        const res = await Promise.all([callIn(A, 'updateItem', pid, 'activities', xId, { title: { from: x.title, to: 'A' + i } }),
                                       callIn(B, 'updateItem', pid, 'activities', xId, { title: { from: x.title, to: 'B' + i } })]);
        const stored = (await item(xId)).title;
        res.forEach(r => { if (r.status === 'ok') oks++; else if (r.status === 'conflict') conflicts++; });
        const loser = res.find(r => r.status === 'conflict');
        // the loser's text is in its result (the UI shows it), the winner's in the database
        if (!loser || loser.conflicts.title.current !== stored || ![('A' + i), ('B' + i)].includes(loser.conflicts.title.to) || loser.conflicts.title.to === stored) lostText++;
      }
      check('same field at once: exactly one saved, one conflict with both values, every round', oks === ROUNDS && conflicts === ROUNDS && lostText === 0,
        { rounds: ROUNDS, saved: oks, conflicts, roundsWhereAUsersTextWasLost: lostText }, { lastArrivalWins: 'B 9/10, 10/10', told: 'nobody' });
    }

    // 4. delete while editing
    {
      const d1 = (await callIn(A, 'addItem', pid, 'activities', activity(p0, 'D1'), { parentId: p0.id })).itemId;
      const d1item = await item(d1);
      const v0 = (await versionsOf(pid)).length;
      const del = await callIn(A, 'removeItem', pid, 'activities', d1);
      const v1 = (await versionsOf(pid)).length;
      const edit = await callIn(B, 'updateItem', pid, 'activities', d1, { title: { from: d1item.title, to: 'edited after delete' } });
      const v2 = (await versionsOf(pid)).length;
      const inProject = !!(await item(d1)), inCopy = !!(await db.collection('activities').findOne({ _id: d1 })), elements = await db.collection('activityelements').countDocuments({ activityId: d1 });
      check('save into an item deleted meanwhile: not-found, no version, gone everywhere', del.status === 'ok' && edit.status === 'not-found' && v1 === v0 + 1 && v2 === v1 && !inProject && !inCopy && elements === 0,
        { remove: del.status, update: edit.status, versionsAdded: { remove: v1 - v0, update: v2 - v1 }, inProject, inCopy, elements },
        { update: '"Activity successfully edited", nothing changed, a version added' });
      let ghosts = 0;
      for (let i = 0; i < ROUNDS; i++) {
        const r = (await callIn(A, 'addItem', pid, 'activities', activity(p0, 'R' + i), { parentId: p0.id })).itemId;
        const y = await item(yId);
        await Promise.all([callIn(A, 'removeItem', pid, 'activities', r), callIn(B, 'updateItem', pid, 'activities', yId, { title: { from: y.title, to: 'Y ' + i } })]);
        const inP = !!(await item(r)), inC = !!(await db.collection('activities').findOne({ _id: r }));
        if (inP || inC || (await item(yId)).title !== 'Y ' + i) ghosts++;
      }
      check('delete one item while another is edited: no ghost, no lost edit', ghosts === 0, { rounds: ROUNDS, roundsWithAGhostOrALostEdit: ghosts }, { ghost: '1/10 (0/10 in the other run)' });
    }

    // 5. two adds at once
    {
      const before = (await project(pid)).activitiesCount;
      const [ra, rb] = await Promise.all([callIn(A, 'addItem', pid, 'activities', activity(p0, 'N1'), { parentId: p0.id }),
                                          callIn(B, 'addItem', pid, 'activities', activity(p0, 'N2'), { parentId: p0.id })]);
      const after = (await project(pid)).activitiesCount;
      const both = !!(await item(ra.itemId)) && !!(await item(rb.itemId));
      const copies = await db.collection('activities').countDocuments({ _id: { $in: [ra.itemId, rb.itemId] } });
      const elements = await db.collection('activityelements').countDocuments({ activityId: { $in: [ra.itemId, rb.itemId] } });
      check('two adds at once: both added, two numbers, counter +2, copies made', both && ra.number !== rb.number && after === before + 2 && copies === 2 && elements === 14,
        { numbers: [ra.number, rb.number], counter: { before, after }, copies, elements }, { numbers: 'both 16', counter: '+1' });
    }

    // 6. rapid edits: one field, one user, within 60 s: one version; the edit statistics count each save
    {
      const v0 = (await versionsOf(pid)).length, e0 = await editsOf(pid);
      let x = await item(zId);
      for (let i = 0; i < 20; i++) {
        await callIn(A, 'updateItem', pid, 'activities', zId, { description: { from: x.description, to: 'typing ' + i } });
        x = await item(zId);
      }
      const vs = await versionsOf(pid), last = vs[vs.length - 1];
      const e1 = await editsOf(pid);
      check('20 quick saves of one field: one version (first from, last to), 20 edits counted', vs.length === v0 + 1 && last.fields.description.from === 'd Z' && last.fields.description.to === 'typing 19' && last.edits === 20 && e1 - e0 === 20,
        { versionsAdded: vs.length - v0, version: last.fields, edits: last.edits, editStats: e1 - e0 }, { versionsAdded: 20 });
      await callIn(A, 'updateItem', pid, 'activities', zId, { title: { from: x.title, to: 'Z retitled' } });
      await callIn(B, 'updateItem', pid, 'activities', zId, { description: { from: 'typing 19', to: 'B typing' } });
      await callIn(A, 'updateItem', pid, 'activities', zId, { description: { from: 'B typing', to: 'A again' } });
      const vs2 = await versionsOf(pid);
      check('another field, another user, or another user in between: a new version each', vs2.length === vs.length + 3, { versionsAdded: vs2.length - vs.length });
      if (!process.env.QUICK) {
        await wait(61 * 1000);
        await callIn(A, 'updateItem', pid, 'activities', zId, { description: { from: 'A again', to: 'A after 61 s' } });
        await callIn(A, 'updateItem', pid, 'activities', zId, { description: { from: 'A after 61 s', to: 'A after 61 s, then quick' } });
        const vs3 = await versionsOf(pid);
        check('the same field again after 61 s: a new version (then merged again)', vs3.length === vs2.length + 1, { versionsAdded: vs3.length - vs2.length });
      }
    }

    // 7. overlapping edits in the history: each version holds only its own change and its author
    {
      const x = await item(xId), y = await item(yId);
      const v0 = (await versionsOf(pid)).length;
      await Promise.all([callIn(A, 'updateItem', pid, 'activities', xId, { description: { from: x.description, to: 'overlap A' } }),
                         callIn(B, 'updateItem', pid, 'activities', yId, { description: { from: y.description, to: 'overlap B' } })]);
      const vs = (await versionsOf(pid)).slice(v0);
      const mine = (who, id, to) => vs.find(v => v.updatedAtBy === who && v.itemId === id && Object.keys(v.fields).join() === 'description' && v.fields.description.to === to);
      check('overlapping edits: two versions, each with only its own change and author', vs.length === 2 && !!mine(nameA, xId, 'overlap A') && !!mine(nameB, yId, 'overlap B'),
        vs.map(v => ({ number: v.number, by: v.updatedAtBy, itemId: v.itemId, fields: v.fields })),
        { oneVersionBothChanges: 'or two identical versions, one write in none' });
    }

    // 8. offline replay: A's queued save of a field B changed meanwhile is a conflict, its other field is saved
    {
      const x = await item(xId);
      await A.evaluate(() => Meteor.disconnect()); await A.waitForTimeout(500);
      await callIn(B, 'updateItem', pid, 'activities', xId, { title: { from: x.title, to: 'title by B while A offline' } });
      await A.evaluate(([pid, id, x]) => { window.__off = new Promise(r => Meteor.call('updateItem', pid, 'activities', id, {
        title: { from: x.title, to: 'title by A offline' }, description: { from: x.description, to: 'description by A offline' } }, (e, res) => r(e ? { error: e.error } : res))); }, [pid, xId, x]);
      await A.evaluate(() => Meteor.reconnect());
      const res = await A.evaluate(() => window.__off);
      const x2 = await item(xId);
      check('offline replay: the queued save conflicts on the field B changed, the other field is saved', res.status === 'conflict' && res.applied.join() === 'description' &&
        res.conflicts.title.current === 'title by B while A offline' && res.conflicts.title.to === 'title by A offline' && x2.title === 'title by B while A offline' && x2.description === 'description by A offline',
        { result: { status: res.status, applied: res.applied, conflict: res.conflicts && res.conflicts.title }, stored: { title: x2.title, description: x2.description } },
        { replayed: 'A\'s stale copy overwrote B\'s title' });
    }

    // 9. move to another process while the other user edits the item
    {
      const y = await item(yId);
      const [rm, ru] = await Promise.all([
        callIn(A, 'moveItem', pid, 'activities', yId, { parentId: p1.id, at: 0, fields: { processId: { from: p0.id, to: p1.id }, processTitle: { from: p0.title, to: p1.title } } }),
        callIn(B, 'updateItem', pid, 'activities', yId, { title: { from: y.title, to: 'Y edited during the move' } })]);
      const inP0 = !!(await item(yId, 0)), moved = await item(yId, 1);
      const copy = await db.collection('activities').findOne({ _id: yId });
      const elems = await db.collection('activityelements').find({ activityId: yId }).toArray();
      check('move while the other edits: moved once, the edit kept, the copies follow', rm.status === 'ok' && ru.status === 'ok' && !inP0 && moved && (await acts(1))[0].id === yId &&
        moved.title === 'Y edited during the move' && moved.processId === p1.id && copy.processId === p1.id && copy.activityData.processId === p1.id && copy.activityData.title === 'Y edited during the move' && elems.every(e => e.processId === p1.id),
        { move: rm.status, update: ru.status, stillInFirstProcess: inP0, inSecond: !!moved, title: moved && moved.title, copyProcess: copy && copy.processId });
      const gone = await callIn(A, 'moveItem', pid, 'activities', 'no-such-item', { parentId: p0.id });
      check('move of an item that is gone: not-found', gone.status === 'not-found', gone);
    }
  }

  check('no page errors', pageErrors.length === 0, pageErrors);
  report.failures = failures;
  if (out) fs.writeFileSync(out, JSON.stringify(report, null, 1));
  await b.close();
  console.log(failures ? failures + ' FAILED' : 'ALL PASS');
  process.exit(failures ? 1 : 0);
})().catch(e => { console.error(e); console.log('FAILED (exception)'); process.exit(1); });

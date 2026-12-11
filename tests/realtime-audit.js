// Real-time collaboration audit (branch realtime-audit, docs/platform/REALTIME.md): what happens today when two
// users edit the same project at the same time. Not a check: it records what it sees (nothing PASSes or FAILs) and
// changes no code. Its results on platform 0.3 are in REALTIME.md (section 4); realtime-items.js checks the same cases
// on 0.4 through the item operations. Run it against a FRESH database: it signs up users and makes projects.
// Usage: BASE=http://localhost:3300 node tests/realtime-audit.js [out.json]
// Two logged-in browser contexts, A (the project's owner) and B (invited), both on the project page. The calls are
// the ones the UI makes (Meteor.apply from each page), fired at the same moment with Promise.all for the races.
// OpenMetaDesign (a new project has `processes`): every case; any other product (the template): the platform's
// fields and the template's notes (tplEditNotes), the cases about arrays are skipped (the template has none).
const { chromium } = require('playwright-core');
const fs = require('fs');
const helpers = require('./omp/helpers.js');
const { base, mongoUrl, login, register, adminUser, password, mongodb } = helpers;
const { MongoClient } = mongodb();
const out = process.argv[2];
const ROUNDS = Number(process.env.ROUNDS || 10);

const callIn = (p, name, ...args) => p.evaluate(([n, a]) => new Promise(res => Meteor.apply(n, a, (e, x) =>
  res(e ? { error: e.error, reason: e.reason } : { result: x === undefined ? null : x }))), [name, args]);
const wait = ms => new Promise(r => setTimeout(r, ms));
const activity = (proc, title) => ({
  processId: proc.id, processTitle: proc.title, title, description: 'd ' + title, id: 'newIdToBeReplaced',
  subject: { title: 'subject', description: 's', id: 'x' }, object: { title: 'object', description: 'o', id: 'x' },
  outcome: { title: 'outcome', description: 'u', id: 'x' }, tools: { title: 'tools', description: 't', id: 'x' },
  rules: { title: 'rules', description: 'r', id: 'x' }, roles: { title: 'roles', description: 'ro', id: 'x' },
  community: { title: 'community', description: 'c', id: 'x' },
  time: { start: new Date('2026-01-01T10:00:00Z'), end: new Date('2026-01-02T10:00:00Z') }, participation: 'Shared control',
});
const flow = (title, a, b) => ({ title, description: 'fd', resource: 'r', type: 'financial resources', weight: 2, firstNode: a, secondNode: b });

(async () => {
  const b = await chromium.launch({ channel: 'chrome' });
  const db = (await MongoClient.connect(mongoUrl)).db();
  // Platform 0.4 moved the versions to their own collection: read them into project.versions, so the audit still runs
  const project = async id => { const pr = await db.collection('projects').findOne({ _id: id }); if (pr && !pr.versions) pr.versions = await db.collection('projectVersions').find({ projectId: id }).sort({ number: 1 }).toArray(); return pr; };
  const report = { base, cases: {} };
  const note = (key, value) => { report.cases[key] = value; console.log('\n== ' + key + '\n' + JSON.stringify(value, null, 1)); };

  // Users: the admin first on a fresh database (the first sign-up becomes admin), then A and B (not admins)
  if (!(await db.collection('users').findOne({ username: adminUser }))) await (await register(b, adminUser)).context().close();
  const t = Date.now().toString(36);
  const nameA = 'rta' + t, nameB = 'rtb' + t;
  const A = await register(b, nameA), B = await register(b, nameB);
  report.users = { A: nameA, B: nameB };
  for (const p of [A, B]) p.on('pageerror', e => (report.pageErrors = report.pageErrors || []).push(String(e).slice(0, 200)));

  // A project of A's, B invited; both on its page
  const newProject = async () => {
    const pid = (await callIn(A, 'createProject')).result;
    await callIn(A, 'updateInvitedUsersToProject', pid, [nameB]);
    return pid;
  };
  const openPage = async (p, pid) => { await p.goto(base + '/projects/' + pid); await p.waitForTimeout(3500); };
  const versions = async pid => (await project(pid)).versions.length;
  const lastDiffs = async (pid, n) => (await project(pid)).versions.slice(-n).map(v => ({ number: v.number, diff: v.diff && JSON.parse(v.diff).map(d => ({ kind: d.kind, path: (d.path || []).join('.'), lhs: typeof d.lhs === 'object' ? '[obj]' : d.lhs, rhs: typeof d.rhs === 'object' ? '[obj]' : d.rhs, item: d.item && d.item.kind })) }));

  let pid = await newProject();
  const omd = Array.isArray((await project(pid)).processes);
  report.product = omd ? 'OpenMetaDesign' : 'other (template)';
  await openPage(A, pid); await openPage(B, pid);
  report.modalGlobal = await A.evaluate(() => typeof Modal);

  // ---- OpenMetaDesign: arrays ----
  if (omd) {
    const proc = async () => (await project(pid)).processes[0];
    const acts = async () => (await proc()).activities;
    const p0 = await proc();
    for (const name of ['X', 'Y', 'Z']) await callIn(A, 'addActivity', pid, p0.id, activity(p0, name));
    let [X, Y, Z] = await acts();
    await callIn(A, 'addFlow', pid, flow('F1', X.id, Y.id)); await callIn(A, 'addFlow', pid, flow('F2', Y.id, Z.id));

    // 1. Two users edit different items of the same array, at the same moment
    let lostDiff = 0, lostFlows = 0;
    for (let i = 0; i < ROUNDS; i++) {
      [X, Y] = await acts();
      await Promise.all([callIn(A, 'editActivity', pid, p0.id, X.id, Object.assign({}, X, { title: 'X by A ' + i })),
                         callIn(B, 'editActivity', pid, p0.id, Y.id, Object.assign({}, Y, { title: 'Y by B ' + i }))]);
      const [x2, y2] = await acts();
      if (x2.title !== 'X by A ' + i || y2.title !== 'Y by B ' + i) lostDiff++;
      const fl = (await project(pid)).flows;
      await Promise.all([callIn(A, 'updateFlow', pid, fl[0].id, Object.assign({}, fl[0], { title: 'F1 by A ' + i })),
                         callIn(B, 'updateFlow', pid, fl[1].id, Object.assign({}, fl[1], { title: 'F2 by B ' + i }))]);
      const fl2 = (await project(pid)).flows;
      if (fl2[0].title !== 'F1 by A ' + i || fl2[1].title !== 'F2 by B ' + i) lostFlows++;
    }
    const v = await project(pid);
    const actCollection = await db.collection('activities').find({ projectId: pid }).toArray();
    note('1 different items, same array', {
      rounds: ROUNDS, activityRoundsWithALostEdit: lostDiff, flowRoundsWithALostEdit: lostFlows,
      projectDocVsActivitiesCollection: actCollection.map(a => ({ id: a._id, collection: a.activityData.title, project: (v.processes[0].activities.find(x => x.id === a._id) || {}).title })),
      lastFourVersionDiffs: await lastDiffs(pid, 4),
    });

    // 1b. Two users edit different items, sequentially, B from the modal it opened before A saved (the activity
    // edit modal keeps a snapshot of the activity; the save sends the whole activity)
    [X, Y] = await acts();
    const bSnapshotX = await B.evaluate(id => Meteor.connection._mongo_livedata_collections.projects.findOne().processes[0].activities.find(a => a.id === id), X.id).catch(() => null);
    note('1b snapshot available in B', { ok: !!bSnapshotX });

    // 2. Two users edit the same field of the same item, at the same moment; and sequentially from stale modals
    let aWins = 0, bWins = 0, other = 0;
    for (let i = 0; i < ROUNDS; i++) {
      [X] = await acts();
      await Promise.all([callIn(A, 'editActivity', pid, p0.id, X.id, Object.assign({}, X, { title: 'A' + i })),
                         callIn(B, 'editActivity', pid, p0.id, X.id, Object.assign({}, X, { title: 'B' + i }))]);
      const tt = (await acts())[0].title;
      if (tt === 'A' + i) aWins++; else if (tt === 'B' + i) bWins++; else other++;
    }
    [X] = await acts();
    const staleB = Object.assign({}, X);   // what B's open modal holds
    await callIn(A, 'editActivity', pid, p0.id, X.id, Object.assign({}, X, { title: 'title changed by A' }));
    await callIn(B, 'editActivity', pid, p0.id, X.id, Object.assign({}, staleB, { description: 'description changed by B' }));
    const afterStale = (await acts())[0];
    note('2 same item: same field at once; different fields from a stale modal', {
      sameFieldAtOnce: { rounds: ROUNDS, aWins, bWins, other },
      staleModal: { title: afterStale.title, description: afterStale.description, aTitleLost: afterStale.title !== 'title changed by A' },
      flowsSameField: await (async () => {
        const f = (await project(pid)).flows[0];
        const [ra, rb] = await Promise.all([callIn(A, 'updateFlow', pid, f.id, Object.assign({}, f, { title: 'FA' })), callIn(B, 'updateFlow', pid, f.id, Object.assign({}, f, { description: 'FB desc' }))]);
        const g = (await project(pid)).flows[0]; return { ra, rb, title: g.title, description: g.description };
      })(),
    });

    // 3. One deletes an item while the other edits it (or edits another item of the same array)
    const res3 = {};
    for (const name of ['D1', 'D2']) await callIn(A, 'addActivity', pid, p0.id, activity(p0, name));
    let all = await acts(); let D1 = all.find(a => a.title === 'D1'), D2 = all.find(a => a.title === 'D2');
    let v0 = await versions(pid);
    // sequential: delete, then B saves its open modal
    res3.deleteThenEdit = { del: await callIn(A, 'deleteActivity', pid, p0.id, D1.id), edit: await callIn(B, 'editActivity', pid, p0.id, D1.id, Object.assign({}, D1, { title: 'D1 edited after delete' })) };
    res3.deleteThenEdit.inProject = !!(await acts()).find(a => a.id === D1.id);
    res3.deleteThenEdit.inCollection = !!(await db.collection('activities').findOne({ _id: D1.id }));
    res3.deleteThenEdit.versionsAdded = (await versions(pid)) - v0;
    res3.deleteThenEdit.lastVersionDiff = (await lastDiffs(pid, 1))[0];
    // at the same moment: A deletes D2, B edits another activity of the same process (Y)
    let resurrected = 0, ghostRounds = [];
    for (let i = 0; i < ROUNDS; i++) {
      await callIn(A, 'addActivity', pid, p0.id, activity(p0, 'R' + i));
      all = await acts(); const R = all.find(a => a.title === 'R' + i); Y = all.find(a => a.id !== R.id);
      await Promise.all([callIn(A, 'deleteActivity', pid, p0.id, R.id), callIn(B, 'editActivity', pid, p0.id, Y.id, Object.assign({}, Y, { title: 'Y ' + i }))]);
      const inProject = !!(await acts()).find(a => a.id === R.id), inCollection = !!(await db.collection('activities').findOne({ _id: R.id }));
      if (inProject && !inCollection) { resurrected++; ghostRounds.push(i); }
    }
    res3.deleteVsEditOtherAtOnce = { rounds: ROUNDS, deletedActivityBackInProjectButNotInCollection: resurrected, ghostRounds };
    // flows: delete F2 while B updates it
    const f2 = (await project(pid)).flows[1];
    res3.flowDeleteVsUpdate = await (async () => {
      const [rd, ru] = await Promise.all([callIn(A, 'deleteFlow', f2.id, pid), callIn(B, 'updateFlow', pid, f2.id, Object.assign({}, f2, { title: 'F2 updated' }))]);
      return { rd, ru, inProject: !!(await project(pid)).flows.find(f => f.id === f2.id), inCollection: !!(await db.collection('flows').findOne({ _id: f2.id })) };
    })();
    note('3 delete while the other edits', res3);

    // 4. Two add items at the same moment
    const before = (await acts()).length, countBefore = (await project(pid)).activitiesCount;
    await Promise.all([callIn(A, 'addActivity', pid, p0.id, activity(p0, 'addA')), callIn(B, 'addActivity', pid, p0.id, activity(p0, 'addB'))]);
    const after = await acts(); const added = after.filter(a => a.title === 'addA' || a.title === 'addB');
    const fBefore = (await project(pid)).flows.length;
    await Promise.all([callIn(A, 'addFlow', pid, flow('nfA', X.id, Y.id)), callIn(B, 'addFlow', pid, flow('nfB', Y.id, X.id))]);
    note('4 two adds at once', { activitiesBefore: before, activitiesAfter: after.length, numbers: added.map(a => a.number), activitiesCountBefore: countBefore, activitiesCountAfter: (await project(pid)).activitiesCount, flowsBefore: fBefore, flowsAfter: (await project(pid)).flows.length });

    // 5. A modal open while the other changes the same item (the UI's own modals)
    const res5 = {};
    [X] = await acts();
    // 5a. activity: A opens the activity modal (as the visualization's edit button does), B changes the title
    await A.evaluate(([pr, proc, act]) => Modal.show('OmdActivity', () => ({ project: pr, process: proc, activity: act, mode: 'edit' })), [pid, p0.id, X.id]);
    await A.waitForTimeout(1500);
    await A.evaluate(() => { const t = document.querySelector('#activity-edit-tab #new-title') || document.querySelector('#new-title'); t.value = t.value + ' (A typing)'; });
    await callIn(B, 'editActivity', pid, p0.id, X.id, Object.assign({}, X, { title: 'title saved by B while A had the modal open', description: 'desc by B' }));
    await A.waitForTimeout(1500);
    res5.activityModal = await A.evaluate(() => ({ title: document.querySelector('#new-title').value, description: document.querySelector('#new-description').value, viewTitle: (document.querySelector('#activity-view-tab') || {}).innerText }));
    res5.activityModal.viewTab = (res5.activityModal.viewTitle || '').slice(0, 160); delete res5.activityModal.viewTitle;
    await A.evaluate(() => document.querySelector('#save-activity-button').click());
    await A.waitForTimeout(2000);
    const x5 = (await acts()).find(a => a.id === X.id);
    res5.afterASaves = { title: x5.title, description: x5.description, bsDescriptionLost: x5.description !== 'desc by B' };
    await A.evaluate(() => document.querySelectorAll('.modal.show [data-bs-dismiss=modal]').forEach(b => b.click())); await A.waitForTimeout(1000);
    // 5b. flow: A opens the flow modal, types in the title, B saves another title
    const f1 = (await project(pid)).flows[0];
    await A.evaluate(([pr, f]) => Modal.show('OmdFlow', () => ({ projectId: pr, flowId: f, mode: 'edit' })), [pid, f1.id]);
    await A.waitForTimeout(1500);
    await A.evaluate(() => { const t = document.querySelector('#new-flow-title'); t.value = 'A is typing a flow title'; const d = document.querySelector('#new-flow-description'); d.value = 'A is typing a description'; });
    await callIn(B, 'updateFlow', pid, f1.id, Object.assign({}, f1, { title: 'flow title saved by B' }));
    await A.waitForTimeout(1500);
    res5.flowModal = await A.evaluate(() => ({ title: document.querySelector('#new-flow-title').value, description: document.querySelector('#new-flow-description').value }));
    await A.evaluate(() => document.querySelectorAll('.modal.show [data-bs-dismiss=modal], .modal.show #cancel-edit-save-flow-button').forEach(b => b.click())); await A.waitForTimeout(1000);
    // 5c. B deletes the activity A has open
    await callIn(A, 'addActivity', pid, p0.id, activity(p0, 'open-then-deleted'));
    const OD = (await acts()).find(a => a.title === 'open-then-deleted');
    await A.evaluate(([pr, proc, act]) => Modal.show('OmdActivity', () => ({ project: pr, process: proc, activity: act, mode: 'edit' })), [pid, p0.id, OD.id]);
    await A.waitForTimeout(1500);
    await callIn(B, 'deleteActivity', pid, p0.id, OD.id); await A.waitForTimeout(1500);
    res5.deletedWhileOpen = { modalStillOpen: await A.evaluate(() => !!document.querySelector('.modal.show')) };
    const vBefore = await versions(pid);
    await A.evaluate(() => { document.querySelector('#new-title').value = 'saved into a deleted activity'; document.querySelector('#save-activity-button').click(); });
    await A.waitForTimeout(2000);
    res5.deletedWhileOpen.afterSave = { inProject: !!(await acts()).find(a => a.id === OD.id), versionsAdded: (await versions(pid)) - vBefore, notice: await A.evaluate(() => [...document.querySelectorAll('.ui-pnotify, .pnotify')].map(n => n.innerText.trim()).join(' | ')) };
    await A.evaluate(() => document.querySelectorAll('.modal.show [data-bs-dismiss=modal]').forEach(b => b.click())); await A.waitForTimeout(800);
    note('5 modal open while the other changes the item', res5);

    // D3: zoom and pan in A, B edits, what A's view keeps (a fresh page: no modal left over)
    await openPage(A, pid);
    await A.locator('#d3-container').scrollIntoViewIfNeeded(); await A.waitForTimeout(500);
    const box = await A.locator('#d3-container svg').first().boundingBox();
    const zy = Math.max(box.y, 0) + 250;   // a point of the SVG inside the viewport (the SVG is taller than it)
    await A.mouse.move(box.x + 300, zy);
    for (let i = 0; i < 5; i++) { await A.mouse.wheel(0, -200); await A.waitForTimeout(100); }
    await A.mouse.down(); await A.mouse.move(box.x + 200, zy - 50, { steps: 5 }); await A.mouse.up();
    await A.waitForTimeout(500);
    const tf = () => A.evaluate(() => { const g = document.querySelector('#sectionsSVG'); const s = document.querySelector('#d3-container svg'); return { sections: g && g.getAttribute('transform'), svgZoomState: s && s.__zoom ? String(s.__zoom) : null, sectionsNodes: document.querySelectorAll('#sectionsSVG').length }; });
    const zoomed = await tf();
    [X] = await acts();
    await callIn(B, 'editActivity', pid, p0.id, X.id, Object.assign({}, X, { title: 'redraw trigger' }));
    await A.waitForTimeout(1500);
    const afterRedraw = await tf();
    await A.mouse.move(box.x + 300, zy); await A.mouse.wheel(0, -100); await A.waitForTimeout(500);
    const afterNextWheel = await tf();
    // B adds a chat message: does the view redraw? (it shouldn't: the chat is not the project)
    note('D3 zoom/pan across a remote edit', { zoomed, afterRemoteEdit: afterRedraw, afterNextWheel });
  }

  // ---- Every product: the platform's fields ----
  // 2'. Two users save the same field (description) at the same moment
  {
    let aWins = 0, bWins = 0;
    for (let i = 0; i < ROUNDS; i++) {
      await Promise.all([callIn(A, 'editProjectField', pid, 'description', 'desc A ' + i), callIn(B, 'editProjectField', pid, 'description', 'desc B ' + i)]);
      const d = (await project(pid)).description; if (d === 'desc A ' + i) aWins++; else if (d === 'desc B ' + i) bWins++;
    }
    note('2p description saved by both at once', { rounds: ROUNDS, aWins, bWins, lastTwoVersions: await lastDiffs(pid, 2) });
    if (!omd) {
      let na = 0, nb = 0;
      for (let i = 0; i < ROUNDS; i++) {
        await Promise.all([callIn(A, 'tplEditNotes', pid, 'notes A ' + i), callIn(B, 'tplEditNotes', pid, 'notes B ' + i)]);
        const n = (await project(pid)).notes; if (n === 'notes A ' + i) na++; else if (n === 'notes B ' + i) nb++;
      }
      note('2t notes saved by both at once', { rounds: ROUNDS, aWins: na, bWins: nb });
    }
  }

  // 6. A types in the description (the platform's field editor) while B saves it
  {
    await openPage(A, pid);
    await A.locator('#html-edit-button-description g.svg-button').click(); await A.waitForTimeout(1200);
    await A.fill('#new-field', 'A is typing a new description');
    // B saves another field first (title): does A's form keep what A typed?
    await callIn(B, 'editProjectField', pid, 'title', 'title saved by B'); await A.waitForTimeout(1200);
    const afterOtherField = await A.inputValue('#new-field');
    await callIn(B, 'editProjectField', pid, 'description', 'description saved by B'); await A.waitForTimeout(1200);
    const afterSameField = await A.inputValue('#new-field');
    await A.click('#confirm'); await A.waitForTimeout(1500);
    note('6 typing in the description while the other saves it', { afterBSavesTitle: afterOtherField, afterBSavesDescription: afterSameField, storedAfterASaves: (await project(pid)).description });
    if (!omd) {
      await A.click('.tpl-notes-edit'); await A.waitForTimeout(1200);
      await A.fill('.tpl-notes-input', 'A is typing notes');
      await callIn(B, 'editProjectField', pid, 'title', 'title again by B'); await A.waitForTimeout(1200);
      const n1 = await A.inputValue('.tpl-notes-input');
      await callIn(B, 'tplEditNotes', pid, 'notes saved by B'); await A.waitForTimeout(1200);
      const n2 = await A.inputValue('.tpl-notes-input');
      await A.click('.tpl-notes-save'); await A.waitForTimeout(1500);
      note('6t typing in the notes while the other saves them', { afterBSavesTitle: n1, afterBSavesNotes: n2, storedAfterASaves: (await project(pid)).notes });
    }
  }

  // 7. Rapid edits: how many versions, how big the document grows
  {
    const size = async () => JSON.stringify(await project(pid)).length;
    const v0 = await versions(pid), s0 = await size(), t0 = Date.now();
    for (let i = 0; i < 20; i++) await callIn(A, 'editProjectField', pid, 'description', 'typing ' + 'x'.repeat(i));
    const t1 = Date.now(), v1 = await versions(pid), s1 = await size();
    // fired without waiting (a client that saves on every keystroke)
    await A.evaluate(pid => Promise.all(Array.from({ length: 20 }, (_, i) => new Promise(r => Meteor.call('editProjectField', pid, 'description', 'burst ' + i, r)))), pid);
    const v2 = await versions(pid), s2 = await size();
    const stats = await db.collection('editstats').countDocuments({ projectId: pid });
    note('7 rapid edits', { sequential20: { versionsAdded: v1 - v0, ms: t1 - t0, bytesAdded: s1 - s0 }, burst20: { versionsAdded: v2 - v1, bytesAdded: s2 - s1 }, editStatsDocs: stats, documentBytes: s2, versions: v2 });
  }

  // 8. A goes offline, B edits, A edits while offline, A reconnects
  {
    await openPage(A, pid); await openPage(B, pid);
    const res8 = {};
    await A.evaluate(() => Meteor.disconnect()); await A.waitForTimeout(500);
    res8.aStatusOffline = await A.evaluate(() => Meteor.status().status);
    await callIn(B, 'editProjectField', pid, 'description', 'B while A offline');
    if (omd) {
      const X = (await project(pid)).processes[0].activities[0];
      await callIn(B, 'editActivity', pid, X.processId || (await project(pid)).processes[0].id, X.id, Object.assign({}, X, { title: 'X by B while A offline' }));
      res8.aSnapshotTitle = await A.evaluate(() => Meteor.connection._mongo_livedata_collections.projects.findOne().processes[0].activities[0].title);
      // A saves the activity from its stale copy, offline (the call is queued)
      await A.evaluate(() => { const p = Meteor.connection._mongo_livedata_collections.projects.findOne(); const x = p.processes[0].activities[0]; window.__off = new Promise(r => Meteor.call('editActivity', p._id, p.processes[0].id, x.id, Object.assign({}, x, { description: 'desc by A offline' }), (e) => r(e ? String(e.error) : 'ok'))); });
    }
    await A.evaluate(pid => { window.__off2 = new Promise(r => Meteor.call('editProjectField', pid, 'title', 'title by A offline', (e) => r(e ? String(e.error) : 'ok'))); }, pid);
    res8.aSeesWhileOffline = await A.evaluate(() => ({ description: Meteor.connection._mongo_livedata_collections.projects.findOne().description, title: Meteor.connection._mongo_livedata_collections.projects.findOne().title }));
    await A.waitForTimeout(1000);
    await A.evaluate(() => Meteor.reconnect()); await A.waitForTimeout(3500);
    res8.aStatusAfter = await A.evaluate(() => Meteor.status().status);
    res8.queuedCallsResult = await A.evaluate(async () => ({ title: await window.__off2, activity: window.__off ? await window.__off : null }));
    const p8 = await project(pid);
    res8.stored = { description: p8.description, title: p8.title };
    if (omd) res8.stored.activity = { title: p8.processes[0].activities[0].title, description: p8.processes[0].activities[0].description };
    res8.aSeesAfter = await A.evaluate(() => ({ description: Meteor.connection._mongo_livedata_collections.projects.findOne().description, title: Meteor.connection._mongo_livedata_collections.projects.findOne().title }));
    note('8 offline and reconnect', res8);
  }

  // 9. Chat and presence
  {
    const res9 = {};
    const room = pid + '-description';
    for (const p of [A, B]) await p.evaluate(r => Session.set('discussionToShow', r), room);
    for (const p of [A, B]) { await p.goto(base + '/projects/' + pid); await p.waitForTimeout(3000); await p.locator('#html-edit-button-description g.svg-button').click(); await p.waitForTimeout(1500); await p.click('a[href="#html-discuss-tab"]'); await p.waitForTimeout(800); }
    const t0 = Date.now();
    await A.evaluate(() => { const i = document.querySelector('.modal.show .discuss textarea, .modal.show .discuss input[type=text], .modal.show #simple-chat-message'); return !!i; }).then(x => res9.aHasChatInput = x);
    await A.locator('#simple-chat-message').fill('hello from A'); await A.locator('#simple-chat-message').press('Enter');
    await B.waitForFunction(() => document.body.innerText.includes('hello from A'), null, { timeout: 8000 }).then(() => res9.bReceivedMs = Date.now() - t0).catch(() => res9.bReceivedMs = 'not seen in 8 s');
    res9.discussionsDoc = await db.collection('discussions').findOne({ roomId: room }, { projection: { numberOfComments: 1 } });
    res9.rooms = await db.collection('simpleRooms').findOne({ _id: room });
    res9.clientCollections = await A.evaluate(() => Object.keys(Meteor.connection._mongo_livedata_collections || {}));
    res9.presenceInPage = await A.evaluate(() => /online|is editing|is here|viewing/i.test(document.body.innerText));
    res9.projectUsersShown = await A.evaluate(() => (Meteor.connection._mongo_livedata_collections.projects.findOne().users || []).map(u => u.username));
    note('9 chat and presence', res9);
  }

  report.versionsTotal = await versions(pid);
  report.pageErrors = (report.pageErrors || []).slice(0, 20);
  console.log('\npage errors:', JSON.stringify(report.pageErrors, null, 1));
  if (out) fs.writeFileSync(out, JSON.stringify(report, null, 1));
  await b.close(); process.exit(0);
})().catch(e => { console.error('FAIL', e); process.exit(1); });

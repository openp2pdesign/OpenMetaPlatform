// Presence and the form rules (platform 0.4, docs/platform/REALTIME.md sections 10 and 13), with two logged-in users
// on the same project page: A (the owner) and B (invited), and S, a user not invited. A check: PASS/FAIL per case,
// ends with ALL PASS.
// Usage: BASE=http://localhost:3300 tests/run presence.js [out.json]   (a dev database: it signs users up)
// Presence: "who is here" shows B on A's page; a stranger receives no presence and leaves none; the outline and the
// label "B is editing this now" appear on A's field editor when B focuses the same field, move with B to another
// field, stay while B is in the chat dock, linger 10 s after B leaves the field otherwise (changed or not; coming back
// within 10 s keeps them: the rule of 12 December 2026), and go at once when B saves, closes the editor, and when B's
// heartbeat stops (expiry) or B closes the page.
// The field editor (the platform's form helper, client/lib/form_session.js): a field A is not editing follows B's
// save live; a field A is typing in is never overwritten, B's value is shown with a choice; saving from a stale value
// gives a conflict with both values, and "Take theirs" / "Save mine instead" work.
// Screenshots (tests/traces/screenshots/ or SCREENSHOTS): presence-marker.png, presence-who.png, form-remote.png,
// form-conflict.png.
// With a product that uses the shell (it edits these fields in its Details tab), this runs shell-presence.js instead.
if (require('./omp/helpers.js').usesShell) { require('./shell-presence.js'); return; }
const { chromium } = require('playwright-core');
const fs = require('fs');
const path = require('path');
const { base, mongoUrl, register, adminUser, mongodb, screenshotsDir } = require('./omp/helpers.js');
const { MongoClient } = mongodb();
const out = process.argv[2];

const callIn = (p, name, ...args) => p.evaluate(([n, a]) => new Promise(res => Meteor.apply(n, a, (e, x) =>
  res(e ? { error: e.error, reason: e.reason } : x === undefined ? null : x))), [name, args]);
const wait = ms => new Promise(r => setTimeout(r, ms));
// Waits until fn() is truthy (polling), up to ms; returns the last value and how long it took
const until = async (fn, ms, step = 250) => {
  const t0 = Date.now(); let v;
  while (Date.now() - t0 < ms) { v = await fn(); if (v) return { v, after: Date.now() - t0 }; await wait(step); }
  return { v, after: null };
};

(async () => {
  const b = await chromium.launch({ channel: 'chrome' });
  const client = await MongoClient.connect(mongoUrl); const db = client.db();
  const shots = screenshotsDir; fs.mkdirSync(shots, { recursive: true });
  const report = { base, cases: {} };
  let failures = 0;
  const check = (name, ok, now) => {
    if (!ok) failures++;
    report.cases[name] = { ok: !!ok, now };
    console.log((ok ? 'PASS ' : 'FAIL ') + name + '\n     ' + JSON.stringify(now));
  };

  if (!(await db.collection('users').findOne({ username: adminUser }))) await (await register(b, adminUser)).context().close();
  const t = Date.now().toString(36);
  const nameA = 'pra' + t, nameB = 'prb' + t, nameS = 'prs' + t;
  const A = await register(b, nameA), B = await register(b, nameB), S = await register(b, nameS);
  const pageErrors = [];
  for (const p of [A, B]) p.on('pageerror', e => pageErrors.push(String(e).slice(0, 200)));
  const pid = await callIn(A, 'createProject');
  await callIn(A, 'updateInvitedUsersToProject', pid, [nameB]);
  const userB = await db.collection('users').findOne({ username: nameB });
  for (const p of [A, B]) { await p.goto(base + '/projects/' + pid); await p.waitForSelector('#html-edit-button-title svg', { timeout: 30000 }); }
  console.log('project ' + pid + ', A ' + nameA + ', B ' + nameB + ', S ' + nameS);

  // ---------------- who is here
  const whoOn = p => p.$$eval('.omp-presence-list .omp-presence-user', els => els.map(e => e.textContent.trim()));
  {
    const r = await until(async () => { const w = await whoOn(A); return w.includes('@' + nameB) && w.some(x => x.startsWith('@' + nameA)) && w; }, 5000);
    check('who is here: B appears on A\'s page (and A, as "you")', !!r.after, { who: r.v || await whoOn(A), afterMs: r.after });
    await A.screenshot({ path: path.join(shots, 'presence-who.png'), clip: { x: 0, y: 0, width: 1280, height: 420 } });
  }
  {
    // The stranger asks for the project's presence: nothing received, nothing recorded
    const got = await S.evaluate(pid => new Promise(res => {
      Meteor.subscribe('projectPresence', pid, { onReady: () => setTimeout(() => res('ready'), 1000), onStop: e => res('stopped ' + (e && e.error)) });
    }), pid);
    const docs = await db.collection('projectPresence').countDocuments({ projectId: pid, username: nameS });
    const received = await S.evaluate(pid => (Meteor.connection._mongo_livedata_collections || {}).projectPresence ?
      Meteor.connection._mongo_livedata_collections.projectPresence.find({ projectId: pid }).count() : 0, pid);
    check('a user not invited receives no presence and leaves none', docs === 0 && received === 0, { recordedForStranger: docs, received, subscription: got });
  }

  // ---------------- markers in the field editor
  const openEditor = async (p, field) => {
    await p.click('#html-edit-button-' + field);
    await p.waitForSelector('.edit-html .modal.show #new-field', { timeout: 10000 });
    await p.waitForTimeout(400);
  };
  const closeEditor = async p => {
    await p.click('.edit-html .modal.show #cancel');
    await p.waitForSelector('.edit-html .modal', { state: 'detached', timeout: 10000 });
  };
  const markerOn = p => p.evaluate(() => {
    const input = document.querySelector('.edit-html .modal.show #new-field');
    if (!input) return null;
    const labels = Array.from(input.parentNode.querySelectorAll('.omp-presence-labels .omp-presence-label')).map(l => l.textContent.trim());
    return { outlined: input.classList.contains('omp-presence-editing'), color: getComputedStyle(input).outlineColor, labels };
  });
  await openEditor(A, 'title');
  await openEditor(B, 'title');
  await B.focus('.edit-html .modal.show #new-field');
  {
    const r = await until(async () => { const m = await markerOn(A); return m && m.outlined && m.labels.includes(nameB + ' is editing this now') && m; }, 3000, 100);
    check('marker appears: B focuses the title, A sees the outline and "B is editing this now"', !!r.after, { marker: r.v || await markerOn(A), afterMs: r.after });
    await A.screenshot({ path: path.join(shots, 'presence-marker.png') });
  }
  // After B leaves the field without going to another one: marked at 5 s, gone between 9 and 12.5 s (the 10 s linger)
  const isMarked = m => !!(m && m.outlined && m.labels.includes(nameB + ' is editing this now'));
  const lingers = async t0 => {
    await wait(Math.max(0, t0 + 5000 - Date.now()));
    const at5 = await markerOn(A);
    const r = await until(async () => { const m = await markerOn(A); return m && !m.outlined && m.labels.length === 0; }, Math.max(0, t0 + 14000 - Date.now()), 100);
    const goneAt = r.after === null ? null : Date.now() - t0;
    return { ok: isMarked(at5) && goneAt !== null && goneAt >= 9000 && goneAt <= 12500, at5, goneAt };
  };
  const chatInput = async p => ((await p.$('#omp-chat-dock-modal')) ? '#omp-chat-dock-modal' : '#omp-chat-dock') + ' #simple-chat-message';
  {
    // B leaves the field unchanged: the marker lingers 10 s, then goes
    await B.evaluate(() => document.activeElement.blur());
    const r = await lingers(Date.now());
    check('marker lingers 10 s when B leaves the field unchanged (there at 5 s, gone by 12 s)', r.ok, r);
  }
  {
    // B types and leaves the field: changed and not saved, the same (one active field, the one B is in: the rule of
    // 11 December 2026, with the linger of 12 December 2026; before 11 December, it stayed)
    await B.focus('.edit-html .modal.show #new-field');
    await B.fill('.edit-html .modal.show #new-field', 'B is typing a title');
    await B.evaluate(() => document.activeElement.blur());
    const r = await lingers(Date.now());
    check('marker lingers 10 s when B leaves a field B changed and did not save, then goes', r.ok, r);
  }
  {
    // B goes from the field into the chat dock and types there: the marker stays (also past 10 s)
    await B.focus('.edit-html .modal.show #new-field');
    const on = await until(async () => isMarked(await markerOn(A)), 3000, 100);
    const input = await chatInput(B);
    await B.click(input); await B.type(input, 'B writes in the chat');
    await wait(12000);
    const m = await markerOn(A);
    check('marker stays while B is in the chat dock (typing there, 12 s)', !!on.after && isMarked(m) && input.startsWith('#omp-chat-dock-modal'), { dock: input, marker: m });
    await B.fill(input, '');
  }
  {
    // B goes back into the field within the 10 s: the marker stays
    await B.focus('.edit-html .modal.show #new-field');
    await B.evaluate(() => document.activeElement.blur());
    const t0 = Date.now();
    await wait(3000);
    await B.focus('.edit-html .modal.show #new-field');
    await wait(Math.max(0, t0 + 13000 - Date.now()));
    const m = await markerOn(A);
    check('marker stays when B comes back to the field within 10 s (13 s after leaving it)', isMarked(m), { marker: m });
  }
  {
    // B goes back into the field, then closes the editor without saving: the marker goes
    await B.focus('.edit-html .modal.show #new-field');
    const on = await until(async () => { const m = await markerOn(A); return m && m.outlined && m; }, 3000, 100);
    if (!on.after) check('marker back when B focuses the field again', false, { marker: await markerOn(A) });
    await closeEditor(B);
    const r = await until(async () => { const m = await markerOn(A); return m && !m.outlined; }, 3000, 100);
    check('marker goes at once when B closes the editor', !!r.after && r.after <= 2000, { marker: await markerOn(A), afterMs: r.after });
  }
  {
    // The marker moves: B edits the description; A's title is clear, and A's description editor shows B
    await openEditor(B, 'description');
    await B.focus('.edit-html .modal.show #new-field');
    await wait(1000);
    const onTitle = await markerOn(A);
    await closeEditor(A);
    await openEditor(A, 'description');
    const r = await until(async () => { const m = await markerOn(A); return m && m.outlined && m; }, 3000, 100);
    check('marker moves with B to another field', onTitle && !onTitle.outlined && !!r.after, { title: onTitle, description: r.v, afterMs: r.after });
  }
  {
    // B saves: the marker goes, and A's description (not being edited) shows B's value live
    await B.fill('.edit-html .modal.show #new-field', 'Description saved by B');
    await B.click('.edit-html .modal.show #confirm');
    await B.waitForSelector('.edit-html .modal', { state: 'detached', timeout: 10000 });
    const r = await until(async () => A.evaluate(() => {
      const i = document.querySelector('.edit-html .modal.show #new-field');
      return i && i.value === 'Description saved by B' && !i.classList.contains('omp-presence-editing');
    }), 3000, 100);
    check('form: a field A is not editing follows B\'s save live; B\'s marker goes on save', !!r.after,
      { value: await A.inputValue('.edit-html .modal.show #new-field'), marker: await markerOn(A), afterMs: r.after });
  }
  {
    // A types; B saves the same field: A's typing stays, B's value is shown with a choice
    await A.focus('.edit-html .modal.show #new-field');
    await A.fill('.edit-html .modal.show #new-field', 'A is typing');
    const p0 = await db.collection('projects').findOne({ _id: pid });
    const rb = await callIn(B, 'updateProjectFields', pid, { description: { from: p0.description, to: 'B saved again' } });
    const r = await until(async () => A.evaluate(() => {
      const n = document.querySelector('.edit-html .modal.show .omp-form-notice .omp-form-theirs');
      return n && n.textContent === 'B saved again';
    }), 3000, 100);
    const typed = await A.inputValue('.edit-html .modal.show #new-field');
    check('form: what A types is never overwritten; B\'s value is shown under it', rb.status === 'ok' && typed === 'A is typing' && !!r.after,
      { b: rb.status, typed, notice: await A.$eval('.edit-html .modal.show .omp-form-notice', e => e.textContent.trim()).catch(() => null) });
    await A.screenshot({ path: path.join(shots, 'form-remote.png') });
    // "Use theirs"
    await A.click('.edit-html .modal.show .omp-form-use-theirs', { delay: 100 });
    check('form: "Use theirs" puts B\'s value in the field', await A.inputValue('.edit-html .modal.show #new-field') === 'B saved again', {});
  }
  {
    // A saves from a stale value (B saves between A's last look and A's save): a conflict with both values
    await A.fill('.edit-html .modal.show #new-field', 'A version');
    // B's save arrives while A's form still holds the old start: simulate the race by writing directly, before A's
    // page has seen it (the same race as two saves at once, see realtime-items.js)
    await A.evaluate(() => Meteor.disconnect());
    await callIn(B, 'updateProjectFields', pid, { description: { from: 'B saved again', to: 'B wins the race' } });
    await A.evaluate(() => Meteor.reconnect());
    await A.click('.edit-html .modal.show #confirm');
    const r = await until(async () => A.evaluate(() => {
      const n = document.querySelector('.edit-html .modal.show .omp-form-notice');
      return n && n.querySelector('.omp-form-save-mine') && n.textContent;
    }), 5000, 100);
    const stored = (await db.collection('projects').findOne({ _id: pid })).description;
    check('form: a stale save is a conflict showing both values and who saved; nothing overwritten', !!r.after &&
      r.v.includes('B wins the race') && r.v.includes('A version') && r.v.includes(nameB) && stored === 'B wins the race', { notice: r.v, stored });
    await A.screenshot({ path: path.join(shots, 'form-conflict.png') });
    await A.click('.edit-html .modal.show .omp-form-save-mine', { delay: 100 });
    const r2 = await until(async () => (await db.collection('projects').findOne({ _id: pid })).description === 'A version', 5000);
    check('form: "Save mine instead" saves A\'s value over B\'s, knowingly', !!r2.after, { stored: (await db.collection('projects').findOne({ _id: pid })).description });
  }

  // ---------------- expiry and closing
  {
    // B's heartbeat stops (a frozen tab: the connection stays open)
    await openEditor(B, 'description');
    await B.focus('.edit-html .modal.show #new-field');
    await until(async () => { const m = await markerOn(A); return m && m.outlined; }, 3000, 100);
    await B.evaluate(() => { const call = Meteor.call; Meteor.call = function(name, ...args) { if (name === 'presenceBeat') return; return call.call(this, name, ...args); }; });
    const t0 = Date.now();
    const r = await until(async () => { const m = await markerOn(A); const w = await whoOn(A); return m && !m.outlined && !w.includes('@' + nameB); }, 60000, 500);
    check('marker and "who is here" go when B\'s heartbeat expires (30 s, swept every 5 s)', !!r.after && r.after >= 20000,
      { afterMs: r.after, recorded: await db.collection('projectPresence').countDocuments({ projectId: pid, username: nameB }) });
  }
  {
    // B reloads (heartbeat again), then closes the page
    await B.reload(); await B.waitForSelector('#html-edit-button-title svg', { timeout: 30000 });
    const back = await until(async () => (await whoOn(A)).includes('@' + nameB), 5000);
    await B.context().close();
    const r = await until(async () => !(await whoOn(A)).includes('@' + nameB), 45000, 500);
    check('B is back after a reload, and goes when B closes the page (the connection\'s close, at most the DDP heartbeat)', !!back.after && !!r.after, { backAfterMs: back.after, goneAfterMs: r.after });
  }

  check('no page errors', pageErrors.length === 0, pageErrors.slice(0, 5));
  report.failures = failures;
  if (out) fs.writeFileSync(out, JSON.stringify(report, null, 2));
  await client.close(); await b.close();
  console.log(failures ? failures + ' FAILED' : 'ALL PASS');
})().catch(e => { console.error(e); console.log('ERROR'); process.exit(1); });

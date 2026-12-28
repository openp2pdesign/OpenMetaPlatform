// Presence and the form rules in the shell (presence.js for a product with "layout": "shell"; presence.js runs this by
// itself then): the project's title, version and description, edited in the Details tab. PASS/FAIL per case, ends with
// ALL PASS. Three pairs of users at once, A (the owner) and B (invited), and S, a user not invited.
// Usage: BASE=http://localhost:3100 tests/run shell-presence.js [out.json]   (a dev database: it signs users up)
// - who is here; a stranger receives no presence;
// - "B is editing this now": when B is in the field, not when B only opens the form; it moves with B, lingers 10 s after
//   B leaves the field, stays while B is in the Chat tab (the tab's button, or its message box), goes at once when B
//   cancels or saves, and when B's heartbeat stops or B leaves;
// - a field A is not editing follows B live; what A types is never overwritten, with "Use theirs" / "Keep mine"; both
//   type in the same field and both save: a conflict with both values, "Take theirs" / "Save mine instead".
// (The buttons of the notice are pressed for 100 ms, as a person does: more in shell-notice.js.)
// Screenshots: shell-presence-marker.png, shell-form-remote.png, shell-form-conflict.png.
const path = require('path');
const T = require('./omp/shell.js');
const { wait, until, call, field, openForm, markerOn } = T;
if (!T.usesShell) { console.log('This product does not use the shell: run presence.js'); process.exit(1); }

(async () => {
  const b = await T.launch(); const { check, end } = T.reporter(); const pageErrors = [];
  const client = await T.mongodb().MongoClient.connect(T.mongoUrl); const db = client.db();
  if (!(await db.collection('users').findOne({ username: T.adminUser }))) await (await T.register(b, T.adminUser)).context().close();
  const stored = async (pid, name) => (await db.collection('projects').findOne({ _id: pid }))[name];
  const shot = (p, name) => p.screenshot({ path: path.join(T.screenshotsDir, name + '.png') });
  const blur = p => p.evaluate(() => document.activeElement.blur());
  const whoOn = p => p.$$eval('.omp-shell-header .omp-presence-user', els => els.map(e => e.getAttribute('title')));

  const markers = async () => {
    const { A, B, nameA, nameB, pid } = await T.pair(b, 'spm', pageErrors);
    const marked = async (name = 'title') => { const m = await markerOn(A, name); return !!(m && m.outlined && m.labels.includes(nameB + ' is editing this now')); };
    const clear = async (name = 'title') => { const m = await markerOn(A, name); return !!m && !m.outlined && !m.labels.length; };
    const lingers = async t0 => {
      await wait(Math.max(0, t0 + 5000 - Date.now())); const at5 = await marked();
      const r = await until(clear, t0 + 14000 - Date.now()); const goneAt = r.after === null ? null : Date.now() - t0;
      return { ok: at5 && goneAt >= 9000 && goneAt <= 12500, at5, goneAt };
    };
    const who = await until(async () => { const w = await whoOn(A); return w.includes('@' + nameB) && w.some(x => x.startsWith('@' + nameA)) && w; });
    check('who is here: B appears on A\'s page (and A, as "you")', !!who.after, who.v);
    const S = await T.register(b, 'sps' + Date.now().toString(36));
    const received = await S.evaluate(pid => new Promise(res => Meteor.subscribe('projectPresence', pid, { onReady: () => setTimeout(() => res(((Meteor.connection._mongo_livedata_collections || {}).projectPresence || { find: () => ({ count: () => 0 }) }).find({ projectId: pid }).count()), 1000), onStop: () => res(0) })), pid);
    check('a user not invited receives no presence', received === 0, received); await S.context().close();
    await Promise.all([openForm(A, 'heading'), openForm(B, 'heading')]); await wait(1500);
    check('B opened the form and is in no field: no marker', await clear());
    await B.focus(field('title'));
    const on = await until(marked, 3000);
    check('B is in the title: A sees the outline and "B is editing this now"', !!on.after, { afterMs: on.after }); await shot(A, 'shell-presence-marker');
    await B.focus(field('release'));
    check('B goes to the version: the marker moves at once', !!(await until(async () => await clear() && await marked('release'), 2500)).after);
    await B.focus(field('title')); await until(marked); await blur(B); let r = await lingers(Date.now());
    check('B leaves the field: the marker stays 10 s, then goes', r.ok, r);
    await B.focus(field('title')); await until(marked); await B.click('[data-panel-tab=chat]'); await wait(12500);
    check('B opens the Chat tab and only reads: the marker stays (12 s)', await marked());
    await B.click('.omp-chat-panel #simple-chat-message'); await B.keyboard.type('talking about the title'); await wait(11500);
    check('B types in the chat: the marker stays (12 s)', await marked()); await B.fill('.omp-chat-panel #simple-chat-message', ''); await wait(100);
    await B.click('[data-panel-tab=details]'); r = await lingers(Date.now());
    check('B goes back to Details, in no field: the marker goes after 10 s', r.ok, r);
    await B.focus(field('title')); await until(marked); await B.click('.omp-shell-cancel');
    r = await until(clear, 3000); check('B cancels: the marker goes at once', r.after !== null && r.after <= 2000, r.after);
    await A.context().close(); await B.context().close();
  };

  const forms = async () => {
    const { A, B, nameB, pid } = await T.pair(b, 'spf', pageErrors); const F = field('description');
    const save = (p, from, to) => call(p, 'updateProjectFields', pid, { description: { from, to } });
    const notice = p => p.$eval('.omp-shell-form .omp-form-notice:not(.d-none)', e => e.textContent).catch(() => '');
    const theirs = value => until(() => A.$eval('.omp-form-theirs', (e, v) => e.textContent === v, value).catch(() => false));
    await openForm(A, 'description');
    await openForm(B, 'description'); await B.fill(F, 'Saved by B'); await B.click('.omp-shell-form [data-form-save]');
    check('B saves: B\'s form closes, and A\'s field (not being edited) follows live', !!(await until(async () => await A.inputValue(F) === 'Saved by B' && !(await T.isOpen(B)))).after);
    await A.fill(F, 'A is typing'); await save(B, 'Saved by B', 'B saved again'); await theirs('B saved again');
    check('what A types is never overwritten; B\'s value is under it, with B\'s name', await A.inputValue(F) === 'A is typing' && (await notice(A)).includes(nameB), await notice(A)); await shot(A, 'shell-form-remote');
    await A.click('.omp-form-use-theirs', { delay: 100 }); check('"Use theirs" puts B\'s value in the field', await A.inputValue(F) === 'B saved again');
    await A.fill(F, 'A keeps this'); await save(B, 'B saved again', 'B, third'); await theirs('B, third'); await A.click('.omp-form-keep-mine', { delay: 100 }); await A.click('.omp-shell-form [data-form-save]');
    check('"Keep mine", then Save: A\'s value is stored, knowingly', !!(await until(async () => await stored(pid, 'description') === 'A keeps this')).after);
    // Both type in the same field; B's save reaches the server while A does not see it yet
    const both = async (mine, his) => {
      await until(async () => !(await T.isOpen(A))); await openForm(A, 'description'); await openForm(B, 'description');
      await A.fill(F, mine); await B.fill(F, his); await A.evaluate(() => Meteor.disconnect()); await B.click('.omp-shell-form [data-form-save]'); await until(async () => await stored(pid, 'description') === his);
      // A saves first, then connects: the save is the first thing the server hears
      await A.click('.omp-shell-form [data-form-save]'); await A.evaluate(() => Meteor.reconnect()); return (await until(() => A.$('.omp-form-save-mine'), 8000)).after !== null;
    };
    let conflict = await both('A version', 'B wins the race'); let text = await notice(A);
    check('both edit the same field and save: a conflict with both values and who saved; nothing overwritten; the form stays', conflict && text.includes('B wins the race') && text.includes('A version') && text.includes(nameB) && await stored(pid, 'description') === 'B wins the race', text); await shot(A, 'shell-form-conflict');
    await A.click('.omp-form-save-mine', { delay: 100 }); check('"Save mine instead" saves A\'s value', !!(await until(async () => await stored(pid, 'description') === 'A version')).after);
    await A.click('.omp-shell-cancel');
    conflict = await both('A again', 'B again'); if (conflict) await A.click('.omp-form-take-theirs', { delay: 100 });
    check('"Take theirs" puts B\'s value in the field; nothing is saved', conflict && await A.inputValue(F) === 'B again' && await stored(pid, 'description') === 'B again');
    // Two fields of one form: each on its own
    await A.click('.omp-shell-cancel'); await openForm(A, 'heading'); await A.fill(field('title'), 'Our garden'); await call(B, 'updateProjectFields', pid, { release: { from: '0.1', to: '0.2' } });
    check('B changes the version while A types the title: the version follows, the title stays', !!(await until(async () => await A.inputValue(field('release')) === '0.2')).after && await A.inputValue(field('title')) === 'Our garden');
    const before = await db.collection('projectVersions').countDocuments({ projectId: pid }); await A.fill(field('release'), '0.3'); await A.click('.omp-shell-form [data-form-save]'); await until(async () => await stored(pid, 'title') === 'Our garden' && await db.collection('projectVersions').countDocuments({ projectId: pid }) > before);
    check('title and version are saved together, as one version of the project', await stored(pid, 'release') === '0.3' && await db.collection('projectVersions').countDocuments({ projectId: pid }) === before + 1);
    await A.context().close(); await B.context().close();
  };

  const leaving = async () => {
    const { A, B, nameB, pid } = await T.pair(b, 'spl', pageErrors);
    await Promise.all([openForm(A, 'heading'), openForm(B, 'heading')]); await B.focus(field('title'));
    const on = await until(async () => (await markerOn(A, 'title')).outlined);
    await B.evaluate(() => { const c = Meteor.call; Meteor.call = function(name, ...args) { if (name === 'presenceBeat') return; return c.call(this, name, ...args); }; });
    const r = await until(async () => !(await markerOn(A, 'title')).outlined && !(await whoOn(A)).includes('@' + nameB), 60000, 500);
    check('B\'s heartbeat stops: the marker and "who is here" go (30 s, swept every 5 s)', !!on.after && r.after >= 20000, r.after);
    await T.openPage(B, pid); const back = await until(async () => (await whoOn(A)).includes('@' + nameB)); await B.context().close();
    const gone = await until(async () => !(await whoOn(A)).includes('@' + nameB), 45000, 500);
    check('B is back after a reload, and goes when B closes the page', !!back.after && !!gone.after, gone.after); await A.context().close();
  };

  await Promise.all([markers(), forms(), leaving()]);
  check('no page errors', !pageErrors.length, pageErrors.slice(0, 5));
  await client.close(); await b.close(); process.exit(end(process.argv[2]));
})().catch(e => { console.error(e); console.log('ERROR'); process.exit(1); });

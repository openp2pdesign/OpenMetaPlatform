// Nothing typed is lost in the shell (imports/platform/shell/leave.js, details.js), one user. PASS/FAIL per case, ends
// with ALL PASS. The parts run at the same time, each with its own new users.
// Usage: BASE=http://localhost:3100 tests/run shell-leave.js [out.json]   (a dev database: it signs users up)
// - a link, the browser's Back button and signing out, with unsaved changes: Save, Discard, Stay; without: no question;
// - a reload: the browser's own warning, only with unsaved changes;
// - Cancel asks only if something changed;
// - "Unsaved" next to the item, on the button that opens the panel (1024 and 390px) and on the Details tab.
// Screenshots: shell-unsaved-<width>.png, and shell-leave-<width>-ask.png.
const path = require('path');
const T = require('./omp/shell.js');
const { wait, until, field, openForm } = T;
if (!T.usesShell) { console.log('This product does not use the shell'); process.exit(1); }

(async () => {
  const b = await T.launch(); const { check, end } = T.reporter(); const pageErrors = [];
  const client = await T.mongodb().MongoClient.connect(T.mongoUrl); const db = client.db();
  const stored = async (pid, name) => (await db.collection('projects').findOne({ _id: pid }))[name];
  const shot = (p, name) => p.screenshot({ path: path.join(T.screenshotsDir, name + '.png') });
  const F = field('title'), D = field('description'), BRAND = '.omp-shell-brand';
  const asked = p => p.isVisible('.omp-shell-ask'), ask = p => until(() => asked(p), 3000), text = p => p.textContent('#omp-shell-ask-text');
  const at = p => new URL(p.url()).pathname, gone = (p, to) => until(async () => at(p) === to && !(await p.$('.omp-shell')), 8000);
  const marks = p => p.$$eval('.omp-shell-unsaved', e => e.filter(x => x.checkVisibility()).map(x => x.closest('.omp-shell-panel-toggle') ? 'button' : (x.closest('section, .omp\\:flex').querySelector('h1, h2') || x).textContent));
  const one = async prefix => { const r = await T.pair(b, prefix, pageErrors); await r.B.context().close(); return r; };
  // The page opened from the projects' list, inside the app, so that Back goes there
  const fromList = async (p, pid) => { await p.goto(T.base + '/projects/list'); await wait(1500); await p.evaluate(id => Router.go('projectsViz', { _id: id }, { query: 'view=overview' }), pid); await p.waitForSelector('[data-edit-field=title]'); await wait(500); };

  const links = async () => {
    const { A, pid } = await one('sll'); const here = '/projects/' + pid;
    await openForm(A, 'heading'); await A.click(BRAND);
    check('nothing typed: a link leaves without a question', (await gone(A, '/projects/list')).after !== null);
    await T.openPage(A, pid); await openForm(A, 'heading'); await A.fill(F, 'Half a title'); await A.click(BRAND); await ask(A);
    check('a link with unsaved changes asks; still on the project, the text is there', await asked(A) && at(A) === here && await A.inputValue(F) === 'Half a title' && /leave this project/.test(await text(A)), await text(A)); await shot(A, 'shell-leave-1440-ask');
    check('the question has the focus on Save', await A.evaluate(() => document.activeElement.classList.contains('omp-shell-ask-save')));
    await A.click('.omp-shell-ask-stay'); await wait(500);
    check('Stay: the same page, the text', !(await asked(A)) && at(A) === here && await A.inputValue(F) === 'Half a title');
    await A.click(BRAND); await ask(A); await A.click('.omp-shell-ask-discard');
    check('Discard: it leaves, nothing is saved', (await gone(A, '/projects/list')).after !== null && await stored(pid, 'title') === 'Community garden');
    await T.openPage(A, pid); await openForm(A, 'heading'); await A.fill(F, 'Saved on leaving'); await A.click('.omp-shell-account summary'); await A.click('.omp-shell-account a[href="/projects/list"]'); await ask(A); await A.click('.omp-shell-ask-save');
    check('Save (from the account menu): it is saved, then it leaves', (await gone(A, '/projects/list')).after !== null && await stored(pid, 'title') === 'Saved on leaving');
    // A conflict on that Save: it stays
    await T.openPage(A, pid); await openForm(A, 'description'); await A.fill(D, 'Mine'); await A.evaluate(() => Meteor.disconnect());
    await db.collection('projects').updateOne({ _id: pid }, { $set: { description: 'Theirs' } }); await A.click(BRAND); await ask(A); await A.click('.omp-shell-ask-save'); await A.evaluate(() => Meteor.reconnect());
    check('Save meets a conflict: it stays, with the choice', (await until(() => A.$('.omp-form-save-mine'), 8000)).after !== null && at(A) === here && !(await asked(A))); await A.click('.omp-form-take-theirs', { delay: 100 }); await A.click('.omp-shell-cancel');
    await openForm(A, 'heading'); await A.fill(F, 'Before signing out'); await A.click('.omp-shell-account summary'); await A.click('.omp-shell-signout'); await ask(A);
    check('signing out asks too, still signed in', await asked(A) && await A.evaluate(() => !!Meteor.userId())); await A.click('.omp-shell-ask-discard');
    check('Discard: signed out', (await until(() => A.evaluate(() => !Meteor.userId()), 8000)).after !== null); await A.context().close();
  };

  const back = async () => {
    const { A, pid } = await one('slb'); const here = '/projects/' + pid;
    await fromList(A, pid); await openForm(A, 'heading'); await A.fill(F, 'Half a title'); await A.evaluate(() => history.back()); await ask(A); await wait(300);
    check('Back with unsaved changes asks; the address is still the project\'s, the text is there', await asked(A) && at(A) === here && new URL(A.url()).searchParams.get('view') === 'overview' && await A.inputValue(F) === 'Half a title', A.url());
    await A.click('.omp-shell-ask-stay'); await A.evaluate(() => history.back()); await ask(A);
    check('Stay, then Back again: it asks again', await asked(A) && at(A) === here); await A.click('.omp-shell-ask-discard');
    check('Discard: it goes back to the list', (await gone(A, '/projects/list')).after !== null && await stored(pid, 'title') === 'Community garden');
    await fromList(A, pid); await openForm(A, 'heading'); await A.fill(F, 'Saved, then back'); await A.evaluate(() => history.back()); await ask(A); await A.click('.omp-shell-ask-save');
    check('Save: it is saved, then it goes back', (await gone(A, '/projects/list')).after !== null && await stored(pid, 'title') === 'Saved, then back');
    await fromList(A, pid); await openForm(A, 'heading'); await A.evaluate(() => history.back());
    check('nothing typed: Back goes back', (await gone(A, '/projects/list')).after !== null); await A.context().close();
  };

  const reload = async () => {
    const { A, pid } = await one('slr'); const dialogs = []; A.on('dialog', d => { dialogs.push(d.type()); d.accept(); });
    await openForm(A, 'heading'); await A.click(F); await A.keyboard.type('x'); await A.keyboard.press('Backspace'); await A.reload(); await A.waitForSelector('[data-edit-field=title]'); await wait(800);
    check('a reload with nothing changed (typed, then deleted): no warning', !dialogs.length, dialogs);
    await openForm(A, 'heading'); await A.click(F); await A.keyboard.type('x'); await wait(300); await A.reload(); await A.waitForSelector('[data-edit-field=title]'); await wait(800);
    check('a reload with unsaved changes: the browser\'s own warning', dialogs.join() === 'beforeunload', dialogs);
    // Cancel
    await openForm(A, 'heading'); await A.click('.omp-shell-cancel'); await wait(300);
    check('Cancel with nothing changed: no question, the form closes', !(await asked(A)) && !(await T.isOpen(A)));
    await openForm(A, 'heading'); await A.fill(F, 'Changed'); await A.click('.omp-shell-cancel'); await ask(A);
    check('Cancel with a change asks', await asked(A) && /form closes/.test(await text(A)), await text(A)); await A.click('.omp-shell-ask-stay'); await wait(200);
    check('Stay: the form, the text', !(await asked(A)) && await A.inputValue(F) === 'Changed'); await A.click('.omp-shell-cancel'); await A.click('.omp-shell-ask-discard'); await wait(300);
    check('Discard: the form closes, nothing saved', !(await T.isOpen(A)) && await stored(pid, 'title') === 'Community garden');
    await openForm(A, 'heading'); await A.fill(F, 'Saved by Cancel'); await A.click('.omp-shell-cancel'); await A.click('.omp-shell-ask-save');
    check('Save: saved, the form closes', (await until(async () => !(await T.isOpen(A)) && await stored(pid, 'title') === 'Saved by Cancel')).after !== null); await A.context().close();
  };

  const mark = async (w, h) => {
    const { A, pid } = await one('slm' + w); await A.setViewportSize({ width: w, height: h }); await wait(300); const wide = w >= 1280, phone = w < 768;
    const button = () => phone ? A.$eval('.omp-shell-panel-button', e => [e.innerText.trim(), e.getAttribute('aria-label')]) : A.$eval('.omp-shell-panel-toggle', e => [e.innerText.trim(), e.getAttribute('aria-label')]);
    check(w + ': no mark before', !(await marks(A)).length); await openForm(A, 'description'); await A.fill(D, 'New'); await wait(200);
    if (!wide) await A.keyboard.press('Escape'); else await A.click('[data-panel-tab=chat]'); await wait(300);
    const m = await marks(A); check(w + ': "Unsaved" next to the description only', m.filter(x => x !== 'button').join() === 'Project description', m);
    if (wide) check(w + ': a mark on the Details tab while Chat is open', !!(await A.$('[data-panel-tab=details] .omp-shell-unsaved-dot')));
    else check(w + ': "Unsaved" on the button that opens the panel, for screen readers too', (await button()).join('|') === 'Unsaved|' + (phone ? 'Panel' : 'Details') + ': Unsaved', await button());
    await shot(A, 'shell-unsaved-' + w);
    if (!wide) await A.click(phone ? '.omp-shell-panel-button' : '.omp-shell-panel-toggle'); else await A.click('[data-panel-tab=details]');
    check(w + ': opened again, the text is there', (await until(() => A.isVisible(D), 3000)).after !== null && await A.inputValue(D) === 'New'); await A.fill(D, 'A shared garden behind the library.'); await wait(200);
    check(w + ': the first text typed again: no mark', !(await marks(A)).length); await A.fill(D, 'New'); await A.click('.omp-shell-form [data-form-save]'); await until(async () => !(await T.isOpen(A))); await wait(300);
    check(w + ': saved: no mark', !(await marks(A)).length && await stored(pid, 'description') === 'New'); await A.context().close();
  };

  await Promise.all([links(), back(), reload(), mark(1440, 900), mark(1024, 768), mark(390, 844)]);
  check('no page errors', !pageErrors.length, pageErrors.slice(0, 5));
  await client.close(); await b.close(); process.exit(end(process.argv[2]));
})().catch(e => { console.error(e); console.log('ERROR'); process.exit(1); });

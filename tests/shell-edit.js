// Editing in the shell's Details tab, two users, A (the owner) and B (invited): what presence and the form rules don't
// cover (shell-presence.js). PASS/FAIL per case, ends with ALL PASS.
// Usage: BASE=http://localhost:3100 tests/run shell-edit.js [out.json]   (a dev database: it signs users up)
// - one edit button for title and version, one for the description; no modal; Cancel; the focus; Enter saves;
// - unsaved text survives Details, Chat and Pins, another view, and the drawer or the sheet closed;
// - selecting something else with unsaved changes asks: Stay, Discard, Save; a conflict on that Save stays in the form;
// - the Chat tab follows what is selected ("This item"), offers the switch while a message is being typed, and the dot
//   covers the item's chat too;
// - at 1024 and 390px: the same form in the drawer and the sheet, which closes on Save.
// Screenshots: shell-edit-<width>-form.png, -other.png (B is editing), -conflict.png, -ask.png, and shell-edit-1440-chat.png.
const path = require('path');
const T = require('./omp/shell.js');
const { wait, until, call, field, openForm } = T;
if (!T.usesShell) { console.log('This product does not use the shell'); process.exit(1); }
const CHAT = '.omp-chat-panel', TAB = '[data-panel-tab=chat]', SAVE = '.omp-shell-form [data-form-save]';

(async () => {
  const b = await T.launch(); const { check, end } = T.reporter(); const pageErrors = [];
  const client = await T.mongodb().MongoClient.connect(T.mongoUrl); const db = client.db();
  const stored = async (pid, name) => (await db.collection('projects').findOne({ _id: pid }))[name];
  const shot = (p, name) => p.screenshot({ path: path.join(T.screenshotsDir, 'shell-edit-' + name + '.png') });
  const title = p => p.$eval('#omp-shell-form-title', e => e.textContent).catch(() => null);
  const asked = p => p.isVisible('.omp-shell-ask');
  const focused = p => p.evaluate(() => { const e = document.activeElement; return e.getAttribute('data-field') || e.getAttribute('data-edit-field') || e.id || e.className; });

  const form = async () => {
    const { A, B, nameB, pid } = await T.pair(b, 'sef', pageErrors); const F = field('title'), D = field('description');
    // (the project's own part: a product may add buttons for its fields below it, projectPage.info)
    check('two edit buttons on the Overview: title and version, description', JSON.stringify(await A.$$eval('#view-overview > .omp-ui [data-edit-field]', e => e.map(x => x.getAttribute('aria-label')))) === '["Edit: Title and version","Edit: Description"]');
    await openForm(A, 'heading');
    check('the form is in the Details tab, not in a modal, with title and version', !(await A.$('.modal')) && await A.inputValue(F) === 'Community garden' && await A.inputValue(field('release')) === '0.1' && await focused(A) === 'omp-shell-form-title', await focused(A));
    await A.fill(F, 'Not saved'); await A.click('.omp-shell-cancel'); await A.click('.omp-shell-ask-discard'); await wait(300);
    check('Cancel, then Discard (more in shell-leave.js), closes the form without saving; the focus is back on the edit button', !(await T.isOpen(A)) && await stored(pid, 'title') === 'Community garden' && await focused(A) === 'title', await focused(A));
    await openForm(A, 'heading'); await A.fill(F, 'Garden'); await A.press(F, 'Enter');
    check('Enter saves and closes the form; the Overview shows it', !!(await until(async () => await stored(pid, 'title') === 'Garden' && !(await T.isOpen(A)) && (await A.textContent('.omp-shell-main h1')) === 'Garden')).after);
    // Unsaved text
    await openForm(A, 'heading'); await A.fill(F, 'Half a tit');
    for (const tab of ['chat', 'pins', 'details']) { await A.click(`[data-panel-tab=${tab}]`); await wait(300); }
    await A.click('[data-view=view-versions]'); await wait(500); await A.click('[data-view=view-overview]'); await wait(300);
    check('unsaved text survives Chat, Pins and another view', await A.isVisible(F) && await A.inputValue(F) === 'Half a tit');
    await A.click('[data-panel-tab=pins]'); await call(B, 'updateProjectFields', pid, { title: { from: 'Garden', to: 'Ours' }, release: { from: '0.1', to: '0.2' } }); await wait(800); await A.click('[data-panel-tab=details]'); await until(() => A.isVisible('.omp-form-keep-mine'));
    check('while the tab was hidden B saved both: the version followed, the title has the choice, the text is there', await A.inputValue(F) === 'Half a tit' && await A.inputValue(field('release')) === '0.2' && await A.isVisible('.omp-form-keep-mine'), { title: await A.inputValue(F), release: await A.inputValue(field('release')), choice: await A.isVisible('.omp-form-keep-mine'), stored: await stored(pid, 'release') }); await A.click('.omp-form-keep-mine', { delay: 100 });
    // The prompt
    await A.click('[data-edit-field=description]'); await until(() => asked(A));
    check('selecting the description with unsaved changes asks; the form is still there', await asked(A) && await title(A) === 'Title and version' && await A.inputValue(F) === 'Half a tit' && JSON.stringify(await A.$$eval('.omp-shell-ask button', e => e.map(x => x.textContent))) === '["Save","Discard","Stay"]', await A.textContent('.omp-shell-ask').then(t => t.replace(/\s+/g, ' ')));
    await A.click('.omp-shell-ask-stay'); await wait(300);
    check('Stay: the same form, the text, the focus in the field', !(await asked(A)) && await A.inputValue(F) === 'Half a tit' && await focused(A) === 'title');
    await A.click('[data-edit-field=description]'); await A.click('.omp-shell-ask-discard'); await A.waitForSelector(D);
    check('Discard: the description, the title not saved', await title(A) === 'Description' && await stored(pid, 'title') === 'Ours');
    await A.fill(D, 'New text'); await A.click('[data-edit-field=title]'); await A.click('.omp-shell-ask-save');
    check('Save: the description is saved, then the title and version open', !!(await until(async () => await stored(pid, 'description') === 'New text' && await title(A) === 'Title and version')).after && await A.inputValue(F) === 'Ours');
    await A.click('[data-edit-field=description]'); await A.waitForSelector(D);
    check('nothing changed: no question', !(await asked(A)));
    // The prompt's Save meets a conflict
    await A.fill(D, 'A text'); await A.evaluate(() => Meteor.disconnect()); await call(B, 'updateProjectFields', pid, { description: { from: 'New text', to: 'B text' } });
    await A.click('[data-edit-field=title]'); await A.click('.omp-shell-ask-save'); await A.evaluate(() => Meteor.reconnect());
    const c = await until(() => A.$('.omp-form-save-mine'), 8000);
    check('Save in the question, and a conflict: it stays on the description, with the choice; nothing lost', !!c.after && !(await asked(A)) && await title(A) === 'Description' && await stored(pid, 'description') === 'B text' && (await A.textContent('.omp-form-mine')) === 'A text');
    await A.click('.omp-form-take-theirs', { delay: 100 }); await A.click('.omp-shell-cancel');
    await A.context().close(); await B.context().close();
  };

  const chat = async () => {
    const { A, B, nameB, pid } = await T.pair(b, 'sec', pageErrors);
    const dock = p => p.evaluate(s => { const d = document.querySelector(s); if (!d) return null; const on = d.querySelector('.omp-chat-dock-tabs .active'); return { title: d.querySelector('.omp-chat-dock-title').textContent, tab: on && on.getAttribute('data-tab'), offer: !!d.querySelector('.omp-chat-offer') }; }, CHAT);
    const say = (room, text) => call(B, 'SimpleChat.newMessage', text, pid + '-' + room, nameB, null, nameB);
    const dot = async p => !!(await p.$(TAB + ' .omp-shell-dot'));
    await openForm(A, 'description'); await say('description', 'about the text');
    check('a message in the item\'s chat: the dot is on', !!(await until(() => dot(A))).after);
    await A.click(TAB); await wait(500); let d = await dock(A);
    check('the Chat tab is on "This item", titled "Description", with the message', d.tab === 'item' && d.title === 'Description' && !!(await until(async () => (await A.textContent(CHAT)).includes('about the text'))).after, d);
    check('then the dot goes', !!(await until(async () => !(await dot(A)))).after);
    await say('project', 'about everything');
    check('a message in the whole project\'s chat, while on "This item": the dot is on, the tab counts 1', !!(await until(async () => await dot(A) && await A.$eval(CHAT + ' .omp-chat-unread[data-tab=project]', e => e.firstChild.textContent) === '1')).after); await shot(A, '1440-chat');
    await A.click(CHAT + ' [data-tab=project]'); const all = await until(async () => (await A.textContent(CHAT)).includes('about everything') && !(await dot(A)));
    check('"Whole project" shows it; the dot goes', all.after !== null, { afterMs: all.after, dot: await dot(A), text: (await A.textContent(CHAT)).replace(/\s+/g, ' ').slice(-150) });
    await A.click('[data-edit-field=title]'); await wait(300); await A.click(TAB); await wait(400); d = await dock(A);
    check('selecting title and version: the chat follows', d.tab === 'item' && d.title === 'Title and version', d);
    await A.click(CHAT + ' #simple-chat-message'); await A.keyboard.type('half a mess'); await A.click('[data-edit-field=description]'); await A.click(TAB); await wait(400); d = await dock(A);
    check('while a message is being typed: it offers the switch, the text stays', d.offer && d.title === 'Title and version' && await A.inputValue(CHAT + ' #simple-chat-message') === 'half a mess', d);
    await A.click(CHAT + ' .omp-chat-switch'); await wait(300); check('"Switch" goes to the description\'s chat', (await dock(A)).title === 'Description'); await A.fill(CHAT + ' #simple-chat-message', ''); await wait(200);
    await A.click('.omp-shell-main .omp-discuss-button'); await wait(300); check('the Overview\'s discuss button: "Whole project"; the form\'s: "This item"', (await dock(A)).tab === 'project' && (await A.click('[data-panel-tab=details]'), await A.click('.omp-shell-form .omp-discuss-button'), await wait(300), (await dock(A)).tab === 'item'));
    await A.click('[data-panel-tab=details]'); await A.click('.omp-shell-cancel'); await A.click(TAB); await wait(400); d = await dock(A);
    check('nothing selected: "Whole project", without tabs', d.tab === null && d.title === 'Whole project', d);
    await A.context().close(); await B.context().close();
  };

  // The three widths, with the screenshots: one pair of users each
  const width = async (w, height, phone) => {
    const { A, B, nameB, pid } = await T.pair(b, 'sew' + w, pageErrors); let p = A;
    if (phone) {
      const token = await A.evaluate(() => localStorage.getItem('Meteor.loginToken')); await A.context().close();
      p = await (await b.newContext({ viewport: { width: w, height }, isMobile: true, hasTouch: true })).newPage(); p.on('pageerror', e => pageErrors.push(String(e).slice(0, 200)));
      await p.goto(T.base + '/'); await T.loginWithToken(p, token); await T.openPage(p, pid);
    } else await p.setViewportSize({ width: w, height });
    const F = field('title'), D = field('description'), close = w < 1280;
    await openForm(p, 'heading'); check(w + ': the edit button opens the form', await p.isVisible(F)); await p.fill(F, 'The library garden'); await shot(p, w + '-form');
    if (close) { await p.click('.omp-shell-close'); await wait(300); check(w + ': closed, it is not on the screen', !(await p.isVisible(F))); await p.click('[data-edit-field=title]'); await wait(300); check(w + ': opened again, the unsaved text is there, no question', await p.inputValue(F) === 'The library garden' && !(await asked(p))); }
    await openForm(B, 'heading'); await B.focus(F); await until(async () => (await T.markerOn(p, 'title')).outlined);
    check(w + ': "B is editing this now"', (await T.markerOn(p, 'title')).labels.includes(nameB + ' is editing this now')); await shot(p, w + '-other'); await B.click('.omp-shell-cancel');
    if (phone) {
      const small = await p.$$eval('.omp-shell-form button, .omp-shell-form input', e => e.filter(x => x.offsetWidth && x.getBoundingClientRect().height + (getComputedStyle(x, '::after').position === 'absolute' ? 20 : 0) < 43.5).map(x => x.className));
      check(w + ': the form\'s fields and buttons are at least 44px high', !small.length, small);
    }
    if (close) await p.click('.omp-shell-close'); await wait(200); await p.click('[data-edit-field=description]'); await until(() => asked(p)); await wait(300);
    check(w + ': the question is on the screen', await p.$eval('.omp-shell-ask', e => { const r = e.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight && r.right <= innerWidth; })); await shot(p, w + '-ask');
    await p.click('.omp-shell-ask-discard'); await p.waitForSelector(D); await p.fill(D, 'Beds, tools, and a rota for watering.');
    await p.evaluate(() => Meteor.disconnect()); await call(B, 'updateProjectFields', pid, { description: { from: 'A shared garden behind the library.', to: 'A garden for everybody.' } });
    await p.click(SAVE); await p.evaluate(() => Meteor.reconnect()); const c = await until(() => p.$('.omp-form-save-mine'), 8000); await wait(500);
    check(w + ': a conflict, with the choice', !!c.after); await shot(p, w + '-conflict'); await p.click('.omp-form-save-mine', { delay: 100 }); await until(async () => /^Beds/.test(await stored(pid, 'description'))); await wait(500);
    await p.fill(D, 'Beds and tools.'); await p.click(SAVE);
    check(w + ': Save stores it and closes the form' + (close ? ' and the panel' : ''), !!(await until(async () => await stored(pid, 'description') === 'Beds and tools.' && !(await T.isOpen(p)) && (!close || !(await p.isVisible('#omp-shell-panel'))))).after);
    await p.context().close(); await B.context().close();
  };

  await Promise.all([form(), chat(), width(1440, 900, false), width(1024, 768, false), width(390, 844, true)]);
  check('no page errors', !pageErrors.length, pageErrors.slice(0, 5));
  await client.close(); await b.close(); process.exit(end(process.argv[2]));
})().catch(e => { console.error(e); console.log('ERROR'); process.exit(1); });

// The chat in the shell (chat-dock.js for a product with "layout": "shell"; chat-dock.js runs this by itself then), with
// two users on one project: A (the owner) and B (invited). A check: PASS/FAIL per case, ends with ALL PASS.
// Usage: BASE=http://localhost:3100 tests/run shell-chat-dock.js [out.json]   (a dev database: it signs users up)
// - the chat is in the page only while the Chat tab can be seen: a message that arrives otherwise is not marked as read,
//   whatever the window does (focus, resize, scroll), nor in a hidden tab of the browser;
// - the dot: on the Chat tab, and on the button that opens the panel at 1024 and 390px, with a text; off once read;
// - the draft stays when the tab, the drawer or the sheet closes; the chat opens at its last message; it still works
//   after many openings (simple-chat's listeners don't pile up);
// - the discuss button opens the Chat tab, at the three widths;
// - with a modal open, the chat is a column of the modal, as without the shell, and the presence marker stays while the
//   other user is in that column.
// Screenshots: shell-chat-<width>-open.png, shell-chat-<width>-dot.png, shell-chat-modal.png.
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright-core');
const { base, mongoUrl, register, adminUser, mongodb, screenshotsDir, usesShell } = require('./omp/helpers.js');
const out = process.argv[2];
if (!usesShell) { console.log('This product does not use the shell: run chat-dock.js'); process.exit(1); }

const wait = ms => new Promise(r => setTimeout(r, ms));
const until = async (fn, ms = 6000) => { const t0 = Date.now(); for (;;) { const v = await fn(); if (v || Date.now() - t0 > ms) return v; await wait(100); } };
const call = (p, ...args) => p.evaluate(a => Meteor.callAsync(...a), args);
const INPUT = '.omp-chat-panel #simple-chat-message';
const TAB = '[data-panel-tab=chat]';

(async () => {
  const b = await chromium.launch({ channel: 'chrome' });
  const client = await mongodb().MongoClient.connect(mongoUrl); const db = client.db();
  const report = { base, cases: {} }; let failures = 0;
  const check = (name, ok, now) => { if (!ok) failures++; report.cases[name] = { ok: !!ok, now }; console.log((ok ? 'PASS ' : 'FAIL ') + name + (now === undefined ? '' : '\n     ' + JSON.stringify(now))); };
  const shot = (p, name) => p.screenshot({ path: path.join(screenshotsDir, 'shell-chat-' + name + '.png') });
  if (!(await db.collection('users').findOne({ username: adminUser }))) await (await register(b, adminUser)).context().close();
  const t = Date.now().toString(36), nameA = 'sca' + t, nameB = 'scb' + t;
  const [A, B] = await Promise.all([register(b, nameA), register(b, nameB)]);
  const pageErrors = [];
  const watch = p => { p.on('pageerror', e => pageErrors.push(String(e).slice(0, 200))); p.on('console', m => { if (/^Exception/.test(m.text())) pageErrors.push(m.text().slice(0, 200)); }); };
  for (const p of [A, B]) { watch(p); await p.setViewportSize({ width: 1440, height: 900 }); }
  const pid = await call(A, 'createProject'), room = pid + '-project';
  await call(A, 'editProjectField', pid, 'title', 'Community garden'); await call(A, 'updateInvitedUsersToProject', pid, [nameB]);
  const open = async p => { await p.goto(base + '/projects/' + pid + '?view=overview'); await p.waitForSelector('[data-edit-field=title]', { timeout: 30000 }); await wait(800); };
  await Promise.all([open(A), open(B)]);
  const tokenA = await A.evaluate(() => localStorage.getItem('Meteor.loginToken'));

  const dot = (p, where = TAB) => p.$eval(where + ' .omp-shell-dot', e => e.textContent.trim()).catch(() => null);
  const inPage = async p => !!(await p.$('.simple-chat, .omp-chat-dock'));
  const readByA = async text => (((await db.collection('simpleChats').findOne({ roomId: room, message: text })) || {}).viewedBy || []).includes(nameA);
  const texts = (p, s = '.omp-chat-panel') => p.$$eval(s + ' .direct-chat-text', e => e.map(x => x.innerText.trim()));
  const value = (p, s = INPUT) => p.$eval(s, e => e.value).catch(() => null);
  const say = async text => { await B.fill(INPUT, text); await B.click('.omp-chat-panel #message-send'); };
  const type = async (p, text, s = INPUT) => { await p.click(s); await p.keyboard.type(text); };

  // ---------------- closed: nothing is read
  check('the Chat tab closed: the chat is not in the page, no dot', !(await inPage(A)) && await dot(A) === null);
  await B.click(TAB); await B.waitForSelector(INPUT);
  check('the Chat tab open: titled "Whole project", without tabs for an item', await B.$eval('.omp-chat-dock-title', e => e.textContent) === 'Whole project' && !(await B.$('.omp-chat-dock-tabs')));
  await say('first');
  check('a new message: the dot is on, "New messages"', await until(async () => await dot(A) === 'New messages'), await dot(A));
  await shot(A, '1440-dot');
  await A.evaluate(() => { for (const type of ['focus', 'resize', 'scroll']) window.dispatchEvent(new Event(type)); }); await A.setViewportSize({ width: 1430, height: 890 }); await A.click('[data-panel-tab=pins]'); await wait(2500);
  check('it is not marked as read, after focus, resize, scroll and another tab', !(await readByA('first')) && await dot(A) !== null);
  await A.setViewportSize({ width: 1440, height: 900 });

  // ---------------- open: read
  await A.click('button.omp-discuss-button');
  check('1440: the discuss button opens the Chat tab, with the message', await until(async () => (await texts(A)).includes('first')) && await A.getAttribute(TAB, 'aria-selected') === 'true');
  check('then it is marked as read and the dot goes', await until(() => readByA('first')) && await until(async () => await dot(A) === null));

  // ---------------- a hidden tab of the browser
  const hide = hidden => A.evaluate(h => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => h }); Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => h ? 'hidden' : 'visible' }); document.dispatchEvent(new Event('visibilitychange')); }, hidden);
  await hide(true); await say('while hidden'); await until(async () => (await texts(A)).includes('while hidden')); await wait(2000);
  check('the Chat tab open in a hidden tab of the browser: not marked as read, the dot is on', !(await readByA('while hidden')) && await dot(A) !== null);
  await hide(false);
  check('back in the browser tab: marked as read, no dot', await until(() => readByA('while hidden')) && await until(async () => await dot(A) === null));

  // ---------------- the draft, and many openings
  await type(A, 'half a sent');
  for (const tab of ['details', 'pins']) { await A.click(`[data-panel-tab=${tab}]`); await wait(200); await A.click(TAB); await until(() => value(A)); }
  check('the draft is kept through Details and Pins', await value(A) === 'half a sent', await value(A));
  const listeners = () => A.evaluate(() => ['SimpleChat', 'scroll', 'focus', 'resize'].map(k => (($._data(window, 'events') || {})[k] || []).length));
  const before = await listeners();
  for (let i = 0; i < 6; i++) { await A.click('[data-panel-tab=details]'); await wait(100); await A.click(TAB); await A.waitForSelector(INPUT); }
  check('simple-chat\'s listeners do not pile up', JSON.stringify(await listeners()) === JSON.stringify(before), { before, after: await listeners() });
  // (not all at once: the window stops following when it is more than 350px behind)
  for (let i = 1; i <= 24; i++) { await call(B, 'SimpleChat.newMessage', 'line ' + i, room, nameB, null, nameB); await wait(300); }
  const atEnd = () => A.$eval('.omp-chat-panel .direct-chat-messages', e => e.scrollHeight > e.clientHeight && e.scrollHeight - e.scrollTop - e.clientHeight < 40);
  check('messages that arrive while it is open: shown once, scrolled to the last', await until(async () => (await texts(A)).filter(x => x === 'line 24').length === 1) && await until(atEnd));
  check('the message box is still on the screen', await A.$eval(INPUT, e => e.getBoundingClientRect().bottom <= innerHeight));
  await A.click('[data-panel-tab=details]'); await wait(200); await A.click(TAB); await A.waitForSelector(INPUT);
  check('opened again: at the last message, the draft still there', await until(atEnd) && await until(async () => await value(A) === 'half a sent'), await value(A));

  // ---------------- a modal
  // (the platform's field editor, as a product's own fields open it; the project's own are in the Details tab)
  const editor = p => p.evaluate(id => Modal.show('EditHtml', () => ({ project: id, field: 'title', mode: 'edit' })), pid);
  await editor(A); await A.waitForSelector('#omp-chat-dock-modal #simple-chat-message'); await wait(600);
  const M = '#omp-chat-dock-modal';
  const modal = await A.evaluate(m => ({ offer: !!document.querySelector(m + ' .omp-chat-offer'), draft: document.querySelector(m + ' #simple-chat-message').value, panel: document.querySelector('.omp-shell-panel-body').innerText.trim(), windows: document.querySelectorAll('.omp-shell-panel .simple-chat').length }), M);
  check('a modal opens while A is typing: the chat is its column, with the draft and the offer to switch; the panel says so', modal.offer && modal.draft === 'half a sent' && !modal.windows && /open window/.test(modal.panel), modal);
  await A.click(M + ' .omp-chat-switch'); await wait(500);
  check('"Switch" opens "Title and version"', await A.$eval(M + ' .omp-chat-dock-title', e => e.textContent) === 'Title and version');
  await shot(A, 'modal');
  await editor(B); await B.waitForSelector('.modal.show #new-field'); await wait(500); await B.focus('.modal.show #new-field');
  const marker = () => A.$$eval('.modal.show .omp-presence-label', e => e.map(x => x.textContent.trim())).then(l => l.includes(nameB + ' is editing this now'));
  check('B is in the title: A sees the marker', await until(marker));
  await B.click(M + ' #simple-chat-message'); await wait(11500);
  check('B goes to the modal\'s chat: the marker stays (12 s)', await marker());
  await A.fill(M + ' #simple-chat-message', ''); await wait(200);
  for (const p of [A, B]) { await p.click('.modal.show #cancel'); await p.waitForSelector('.modal', { state: 'detached' }); }
  check('the modal closes: the chat is back in the panel, "Whole project"', await until(async () => await A.$eval('.omp-chat-panel .omp-chat-dock-title', e => e.textContent).catch(() => '') === 'Whole project' && !!(await A.$('.omp-chat-panel .simple-chat'))));
  await call(B, 'SimpleChat.newMessage', 'Shall we water on Sunday?', room, nameB, null, nameB); await until(async () => (await texts(A)).includes('Shall we water on Sunday?')); await wait(500); await shot(A, '1440-open');
  await A.click('[data-panel-tab=details]');

  // ---------------- a tablet and a phone (one after the other: they share A's unread messages)
  for (const [width, height, phone] of [[1024, 768, false], [390, 844, true]]) {
    const c = await b.newContext({ viewport: { width, height }, hasTouch: phone, isMobile: phone }); const p = await c.newPage(); watch(p);
    await p.goto(base + '/'); await wait(1000); await p.evaluate(k => new Promise((r, j) => Meteor.loginWithToken(k, e => e ? j(e) : r())), tokenA); await open(p);
    const opener = phone ? '.omp-shell-panel-button' : '.omp-shell-panel-toggle', text = 'for ' + width;
    check(width + ': no dot at first', await dot(p, opener) === null);
    await say(text);
    const name = () => p.$eval(opener, e => e.getAttribute('aria-label') || e.innerText.replace(/\s+/g, ' ').trim() + ' ' + e.textContent.replace(/\s+/g, ' '));
    check(width + ': the dot is on the button that opens the panel, and in its name', await until(async () => await dot(p, opener) !== null) && /New messages/.test(await name()), await name());
    await shot(p, width + '-dot');
    await p.click(opener); await wait(1200);
    check(width + ': the panel open on Details: the dot is on the Chat tab, nothing is read', await dot(p) !== null && !(await readByA(text)) && !(await inPage(p)));
    await p.click(TAB);
    check(width + ': the Chat tab open: read, no dot', await until(() => readByA(text)) && await until(async () => await dot(p) === null && await dot(p, opener) === null));
    await wait(500); await shot(p, width + '-open');
    if (phone) {
      const small = await p.$$eval('.omp-chat-panel button, .omp-chat-panel input', e => e.map(x => [x.id, x.getBoundingClientRect().height]).filter(x => x[1] < 43.5));
      check('390: the chat\'s input and button are at least 44px high', !small.length, small);
    }
    await type(p, 'draft at ' + width); await p.click('.omp-shell-close'); await wait(400);
    check(width + ': the panel closed: the chat is not in the page', !(await inPage(p)));
    await p.click('button.omp-discuss-button');
    check(width + ': the discuss button opens the Chat tab, with the draft', await until(async () => await value(p) === 'draft at ' + width) && await p.getAttribute(TAB, 'aria-selected') === 'true', await value(p));
    await c.close();
  }
  check('no page errors', !pageErrors.length, pageErrors.slice(0, 5));
  report.failures = failures; if (out) fs.writeFileSync(out, JSON.stringify(report, null, 2));
  await client.close(); await b.close();
  console.log(failures ? failures + ' FAILED' : 'ALL PASS'); process.exit(failures ? 1 : 0);
})().catch(e => { console.error(e); console.log('ERROR'); process.exit(1); });

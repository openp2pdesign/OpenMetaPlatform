// The chat dock (platform 0.4, docs/platform/REALTIME.md section 13), with two logged-in users on the same project
// page: A (the owner) and B (invited). A check: PASS/FAIL per case, ends with ALL PASS.
// Usage: BASE=http://localhost:3300 tests/run chat-dock.js [out.json]   (a dev database: it signs users up)
// - the dock is on the project page, titled "Whole project", in the room <projectId>-project (a discussion "Whole
//   project");
// - it follows what is open: the field editor's room, titled "Field: <name>"; back to the whole project when it closes;
// - unread counts on the tab not shown, none on the tab shown;
// - while A is typing a message it does not switch: it offers the switch, keeps what A typed, and switches on "Switch";
// - with a modal open, the chat is a column of the modal (the author's choice): both the form and the chat can be
//   typed in, the modal keeps its focus trap (Tab stays inside it), and the old ?chat=B no longer changes anything;
// - below lg, a "Chat" button opens the dock as a drawer; with a modal open, the chat is under the modal's content.
// Screenshots (tests/traces/screenshots/ or SCREENSHOTS): dock-page.png, dock-unread.png, dock-offer.png,
// dock-modal.png, dock-mobile.png, dock-mobile-open.png, dock-mobile-modal.png.
// With a product that uses the shell (its chat is in the panel's Chat tab), this runs shell-chat-dock.js instead.
if (require('./omp/helpers.js').usesShell) { require('./shell-chat-dock.js'); return; }
const { chromium } = require('playwright-core');
const fs = require('fs');
const path = require('path');
const { base, mongoUrl, register, adminUser, mongodb, screenshotsDir } = require('./omp/helpers.js');
const { MongoClient } = mongodb();
const out = process.argv[2];

const callIn = (p, name, ...args) => p.evaluate(([n, a]) => new Promise(res => Meteor.apply(n, a, (e, x) =>
  res(e ? { error: e.error, reason: e.reason } : x === undefined ? null : x))), [name, args]);
const wait = ms => new Promise(r => setTimeout(r, ms));
const until = async (fn, ms, step = 200) => {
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
  const nameA = 'cda' + t, nameB = 'cdb' + t;
  const A = await register(b, nameA), B = await register(b, nameB);
  const pageErrors = [];
  for (const p of [A, B]) {
    p.on('pageerror', e => pageErrors.push(String(e).slice(0, 200)));
    p.on('console', m => { if (/^Exception/.test(m.text())) pageErrors.push(m.text().slice(0, 200)); });
    await p.setViewportSize({ width: 1440, height: 900 });
  }
  const pid = await callIn(A, 'createProject');
  await callIn(A, 'updateInvitedUsersToProject', pid, [nameB]);
  const open = async (p, query = '') => {
    await p.goto(base + '/projects/' + pid + query);
    await p.waitForSelector('#html-edit-button-title svg', { timeout: 30000 });
    await p.waitForSelector('#omp-chat-dock .simple-chat', { state: 'attached', timeout: 10000 });
    await p.waitForTimeout(800);
  };
  await open(A); await open(B);
  console.log('project ' + pid + ', A ' + nameA + ', B ' + nameB);

  // The dock that is visible: the modal's (with a modal open) or the page's
  const dockSel = async p => (await p.$('#omp-chat-dock-modal')) ? '#omp-chat-dock-modal' : '#omp-chat-dock';
  const dock = p => p.evaluate(() => {
    const d = document.querySelector('#omp-chat-dock-modal') || document.querySelector('#omp-chat-dock');
    if (!d) return null;
    const tab = name => {
      const el = d.querySelector('.omp-chat-dock-tabs [data-tab="' + name + '"]');
      const badge = el && el.querySelector('.omp-chat-unread');
      return el && { active: el.classList.contains('active'), disabled: el.disabled, unread: badge ? Number(badge.firstChild.textContent) : 0 };
    };
    const offer = d.querySelector('.omp-chat-offer');
    const input = d.querySelector('#simple-chat-message');
    return {
      host: d.getAttribute('data-host'),
      title: (d.querySelector('.omp-chat-dock-title') || {}).textContent,
      project: tab('project'), item: tab('item'),
      offer: offer && offer.textContent.replace(/\s+/g, ' ').trim(),
      draft: input && input.value,
      messages: Array.from(d.querySelectorAll('.direct-chat-msg .direct-chat-text')).map(e => e.textContent.trim())
    };
  });
  const post = async (p, text) => {
    const s = await dockSel(p);
    await p.fill(s + ' #simple-chat-message', text);
    await p.click(s + ' #message-send');
  };
  const openEditor = async (p, field) => {
    await p.click('#html-edit-button-' + field);
    await p.waitForSelector('.edit-html .modal.show #new-field', { timeout: 10000 });
    await p.waitForTimeout(800);
  };
  const closeEditor = async p => {
    await p.click('.edit-html .modal.show #cancel');
    await p.waitForSelector('.edit-html .modal', { state: 'detached', timeout: 10000 });
    await p.waitForTimeout(500);
  };

  // ---------------- the project's room
  {
    const d = await dock(A);
    check('the dock is on the project page, "Whole project", its tab active, "This item" disabled',
      d && d.host === 'page' && d.title === 'Whole project' && d.project.active && d.item.disabled, d);
    await A.screenshot({ path: path.join(shots, 'dock-page.png') });
    await post(B, 'hello from B to the project');
    const r = await until(async () => (await dock(A)).messages.includes('hello from B to the project'), 5000);
    const msg = await db.collection('simpleChats').findOne({ message: 'hello from B to the project', roomId: { $regex: '^' + pid } });
    const discussion = await db.collection('discussions').findOne({ roomId: pid + '-project' });
    check('B\'s message reaches A in the room <projectId>-project, recorded as the discussion "Whole project"', !!r.after && msg && msg.roomId === pid + '-project' &&
      discussion && discussion.attachedToDescription === 'Whole project', { room: msg && msg.roomId, discussion: discussion && discussion.attachedToDescription, afterMs: r.after });
  }

  // ---------------- it follows what is open, with unread counts
  {
    await openEditor(A, 'title');
    const d = await dock(A);
    check('with the field editor open, the dock is a column of the modal, on "This item", titled "Field: title"',
      d.host === 'modal' && d.title === 'Field: title' && d.item.active && !d.project.active, d);
    await post(B, 'second message to the project');
    const r = await until(async () => { const x = await dock(A); return x.project.unread === 1 && x; }, 5000);
    check('a message in the tab not shown: "Whole project" shows 1 unread; the shown tab none', !!r.after && r.v.item.unread === 0, r.v || await dock(A));
    await openEditor(B, 'title');
    await post(B, 'B on the title field');
    const r2 = await until(async () => (await dock(A)).messages.includes('B on the title field'), 5000);
    const msg = await db.collection('simpleChats').findOne({ message: 'B on the title field', roomId: { $regex: '^' + pid } });
    check('B\'s message in the field\'s room reaches A\'s "This item" (room <projectId>-title), no unread there', !!r2.after && msg.roomId === pid + '-title' && (await dock(A)).item.unread === 0,
      { room: msg.roomId, dock: await dock(A) });
    await A.screenshot({ path: path.join(shots, 'dock-modal.png') });
    await closeEditor(B);
    // A reads the project tab: the count goes
    await A.click('#omp-chat-dock-modal [data-tab="project"]');
    const r3 = await until(async () => { const x = await dock(A); return x.project.active && x.project.unread === 0 && x.messages.includes('second message to the project') && x; }, 5000);
    check('opening "Whole project" shows its messages and its unread count goes', !!r3.after, r3.v || await dock(A));
    await A.click('#omp-chat-dock-modal [data-tab="item"]');
    await post(B, 'third message to the project');
    await until(async () => (await dock(A)).project.unread === 1, 5000);
    await A.screenshot({ path: path.join(shots, 'dock-unread.png') });
    await closeEditor(A);
    const d2 = await dock(A);
    check('when the editor closes, the dock goes back to "Whole project" (A was not typing)', d2.host === 'page' && d2.title === 'Whole project' && d2.project.active && d2.item.disabled, d2);
  }

  // ---------------- no switch while typing
  {
    await A.fill('#omp-chat-dock #simple-chat-message', 'A is writing to the project');
    await A.dispatchEvent('#omp-chat-dock #simple-chat-message', 'input');
    await A.waitForTimeout(300);
    await openEditor(A, 'description');
    const d = await dock(A);
    check('A is typing: opening the description editor does not switch the room; the switch is offered; the text is kept',
      d.title === 'Whole project' && d.project.active && d.offer && d.offer.includes('Field: description') && d.draft === 'A is writing to the project', d);
    await A.screenshot({ path: path.join(shots, 'dock-offer.png') });
    await A.click((await dockSel(A)) + ' .omp-chat-switch');
    await A.waitForTimeout(500);
    const d2 = await dock(A);
    check('"Switch" opens "Field: description"', d2.title === 'Field: description' && d2.item.active && !d2.offer, d2);
    await A.fill((await dockSel(A)) + ' #simple-chat-message', '');
    await A.dispatchEvent((await dockSel(A)) + ' #simple-chat-message', 'input');
    await closeEditor(A);
  }

  // ---------------- the column of the modal: both typed in, the focus trap kept
  {
    await open(A, '?chat=B');
    await openEditor(A, 'title');
    const d = await dock(A);
    // Typing in the chat column, then in the form, then in the chat: each keeps the focus and the text
    await A.click('#omp-chat-dock-modal #simple-chat-message');
    await A.keyboard.type('typed in the chat');
    const inDock = await A.evaluate(() => document.activeElement && document.activeElement.closest('#omp-chat-dock-modal') !== null);
    await A.click('.edit-html .modal.show #new-field');
    await A.keyboard.press('End');
    await A.keyboard.type(' and in the form');
    const inForm = await A.evaluate(() => document.activeElement && document.activeElement.id === 'new-field');
    await A.click('#omp-chat-dock-modal #simple-chat-message');
    await A.keyboard.press('End');
    await A.keyboard.type('!');
    const values = await A.evaluate(() => [document.querySelector('#omp-chat-dock-modal #simple-chat-message').value, document.querySelector('.edit-html .modal.show #new-field').value]);
    // Tab 40 times: the focus never leaves the modal
    let outside = 0; const escaped = [];
    for (let i = 0; i < 40; i++) {
      await A.keyboard.press('Tab');
      // (document.body: the focus went to the browser's own controls after the page's last element, as without the dock)
      const where = await A.evaluate(() => { const e = document.activeElement; return !e || e === document.body ? 'body' : e.closest('.modal.show') ? 'modal' : e.tagName + '#' + e.id + '.' + e.className; });
      if (where !== 'modal' && where !== 'body') { outside++; escaped.push(where); }
    }
    const pageDock = await A.$eval('#omp-chat-dock', e => e.innerText.trim());
    check('?chat=B changes nothing: the chat is a column of the modal; the form and the chat can both be typed in; Tab stays in the modal',
      d.host === 'modal' && d.title === 'Field: title' && inDock && inForm && values[0] === 'typed in the chat!' && /and in the form$/.test(values[1]) && outside === 0,
      { dock: d, inDock, inForm, values, tabsOutside: outside, escaped, pageDock: pageDock.slice(0, 80) });
    await A.fill('#omp-chat-dock-modal #simple-chat-message', '');
    await A.dispatchEvent('#omp-chat-dock-modal #simple-chat-message', 'input');
    await closeEditor(A);
    const stored = await A.evaluate(() => localStorage.getItem('omp.chatVariant'));
    check('no chat variant is stored', stored === null, { stored });
  }

  // ---------------- small screens
  {
    await A.setViewportSize({ width: 390, height: 844 });
    await open(A);
    const hidden = await A.$eval('#omp-chat-dock', e => { const r = e.getBoundingClientRect(); return r.left >= window.innerWidth || getComputedStyle(e).visibility === 'hidden'; });
    const button = await A.isVisible('.omp-chat-toggle');
    await A.screenshot({ path: path.join(shots, 'dock-mobile.png') });
    await A.click('.omp-chat-toggle');
    await A.waitForTimeout(700);
    const shown = await A.$eval('#omp-chat-dock', e => { const r = e.getBoundingClientRect(); return e.classList.contains('show') && r.left < window.innerWidth && getComputedStyle(e).visibility !== 'hidden'; });
    await A.screenshot({ path: path.join(shots, 'dock-mobile-open.png') });
    check('below lg: the dock is hidden, the "Chat" button opens it as a drawer', hidden && button && shown, { hidden, button, shown });
    await A.click('#omp-chat-dock .btn-close'); await A.waitForTimeout(500);
    await openEditor(A, 'title');
    await A.screenshot({ path: path.join(shots, 'dock-mobile-modal.png'), fullPage: false });
    const inModal = await A.$('#omp-chat-dock-modal');
    check('below lg, with a modal open: the chat is under the modal\'s content', !!inModal, {});
    await closeEditor(A);
  }

  check('no page errors', pageErrors.length === 0, pageErrors.slice(0, 5));
  report.failures = failures;
  if (out) fs.writeFileSync(out, JSON.stringify(report, null, 2));
  await client.close(); await b.close();
  console.log(failures ? failures + ' FAILED' : 'ALL PASS');
})().catch(e => { console.error(e); console.log('ERROR'); process.exit(1); });

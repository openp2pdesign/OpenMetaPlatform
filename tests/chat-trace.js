// simple-chat end to end, for comparing package versions: two users in one activity discussion of a fresh project.
// A (tester1) fills the room with 55 messages (one with HTML characters), B opens the chat (50 shown + Load More),
// both send through the input, B leaves; then the chat documents (simpleChats / simpleRooms / discussions) are
// dumped with ids and dates normalised. The project and its chat documents are deleted at the end.
// Three older messages are inserted directly, to check the date formats: the dates shown are in the trace as they are,
// and checkpoint.sh compares them with omp/chat-dates.js, which knows what they should be on the day of the run.
// Usage: node chat-trace.js <userB> <out.json> [userC]   (passwords Passw0rd!x)
// userC (optional, fix/permissions-2): a user NOT invited to the project; C opens the chat and sends through the
// input: the message must not appear in the room (A's and C's windows) nor in simpleChats. Recorded in log.C_*.
// With another product than OpenMetaDesign (a new project has no `processes`) the room is the project description's,
// opened from its edit button (the platform's EditHtml modal, Discuss tab) instead of an activity's; in the shell,
// it is the panel's Chat tab, with the description selected.
const { chromium } = require('playwright-core');
const fs = require('fs');
const helpers = require('./omp/helpers.js');
const { base, mongoUrl, adminUser, password, mongodb, usesShell } = helpers;
const { MongoClient } = mongodb();
const [userB, out, userC] = process.argv.slice(2);
if (!userB || !out) { console.error('usage: node chat-trace.js <userB> <out.json>'); process.exit(1); }
const errs = [];
const log = {};
async function login(b, user) {
  const p = await (await b.newContext({ viewport: { width: 1400, height: 900 } })).newPage();
  p.on('pageerror', e => errs.push(user + ' pageerror: ' + (e.message || '').slice(0, 150)));
  p.on('console', m => { if (/^Exception (in|from)/.test(m.text()) || m.type() === 'error' && !/unload/.test(m.text())) errs.push(user + ' ' + m.text().slice(0, 150)); });
  await p.goto(base + '/login'); await p.waitForSelector('#at-field-username_and_email');
  await p.fill('#at-field-username_and_email', user); await p.fill('#at-field-password', password);
  await p.click('#at-btn'); await p.waitForURL('**/projects/list', { timeout: 15000 });
  return p;
}
let omd = true, M = '#activity-modal', W = M + ' .modal-content';
async function openChat(p, pid) {
  if (!omd) {
    const button = usesShell ? '[data-edit-field=description]' : '#html-edit-button-description';
    await p.goto(base + '/projects/' + pid + (usesShell ? '?view=overview' : '')); await p.waitForSelector(button + (usesShell ? '' : ' [data-mode]'), { state: 'attached', timeout: 20000 }); await p.waitForTimeout(2000);
    await p.click(button);
    if (usesShell) { await p.click('[data-panel-tab=chat]'); await p.waitForSelector('#simple-chat-message', { state: 'visible' }); await p.waitForTimeout(3000); return; }
    await p.waitForSelector(M); await p.click(M + ' a[href="#html-discuss-tab"]'); await p.waitForSelector('#simple-chat-message', { state: 'visible' }); await p.waitForTimeout(3000);
    return;
  }
  await p.goto(base + '/projects/' + pid); await p.waitForSelector('.activity-button[data-activity-mode="edit"]', { state: 'attached', timeout: 20000 }); await p.waitForTimeout(2000);
  await p.evaluate(() => { const el = document.querySelector('.activity-button[data-activity-mode="edit"]'); el.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
  await p.waitForSelector('#activity-modal.show'); await p.click('#discuss-tab-li a'); await p.waitForSelector('#simple-chat-message', { state: 'visible' }); await p.waitForTimeout(3000);
}
// The modal's own chat window (.modal-content): the chat dock is a column of the same modal
const shown = p => p.$$eval(W + ' .direct-chat-text', e => e.length);
const texts = p => p.$$eval(W + ' .direct-chat-text', e => e.map(x => x.innerText.trim()));
const send = async (p, text) => { await p.click(W + ' #simple-chat-message'); await p.keyboard.type(text, { delay: 10 }); await p.keyboard.press('Enter'); await p.waitForTimeout(2500); };
(async () => {
  const b = await chromium.launch({ channel: 'chrome' });
  const c = await MongoClient.connect(mongoUrl); const db = c.db();
  const A = await login(b, adminUser);
  const call = (n, ...a) => A.evaluate(([n, a]) => new Promise((res, rej) => Meteor.apply(n, a, (e, x) => e ? rej(new Error(n + ': ' + e.reason)) : res(x))), [n, a]);
  // Fresh project with one activity
  const pid = await call('createProject');
  // B must be invited to write in the project's discussions (fix/permissions); harmless before
  await call('updateInvitedUsersToProject', pid, [userB]);
  const processes = (await db.collection('projects').findOne({ _id: pid })).processes;
  omd = Array.isArray(processes);
  if (!omd) { M = usesShell ? '.omp-chat-panel' : '.modal.show'; W = usesShell ? M : M + ' .modal-content'; log.product = 'other: the description room'; }
  const p0 = omd && processes[0];
  const el = t => ({ title: t, description: t, id: 'newIdToBeReplaced' });
  if (omd) await call('addActivity', pid, p0.id, { processId: p0.id, processTitle: p0.title, title: 'Chat', description: 'd', id: 'newIdToBeReplaced',
    subject: el('subject'), object: el('object'), outcome: el('outcome'), tools: el('tools'), rules: el('rules'), roles: el('roles'), community: el('community'),
    time: { start: new Date('2026-01-01T10:00:00Z'), end: new Date('2026-01-02T10:00:00Z') }, participation: 'Shared control' });
  await A.waitForTimeout(1500);
  await openChat(A, pid);
  const roomId = usesShell && !omd ? pid + '-description' : await A.evaluate(() => Session.get('discussionToShow'));
  const me = await A.evaluate(() => ({ username: Meteor.user().username, avatar: Meteor.user().profile.avatar || null, name: Meteor.user().profile.firstName || null }));
  // 55 messages from A, through the package's method like the input does
  for (let i = 1; i <= 55; i++) {
    const text = i === 1 ? `<b>"x" & 'y'</b> \`z\`` : 'message ' + i;
    await A.evaluate(([t, r, m]) => new Promise((res, rej) => Meteor.call('SimpleChat.newMessage', t, r, m.username, m.avatar, m.name, undefined, e => e ? rej(e) : res())), [text, roomId, me]);
  }
  // Three older messages, for the date formats (yesterday, last week, older)
  const day = (n, h, m) => { const d = new Date(); d.setDate(d.getDate() - n); d.setHours(h, m, 0, 0); return d; };
  const uid = await A.evaluate(() => Meteor.userId());
  for (const [i, d] of [[1, day(40, 10, 0)], [2, day(3, 14, 30)], [3, day(1, 9, 15)]])
    await db.collection('simpleChats').insertOne({ _id: 'pastMessage' + i, roomId, message: 'past ' + i, username: me.username, name: me.name, avatar: me.avatar,
      sent: true, receivedBy: [], receivedAll: false, viewedBy: [], viewedAll: false, userId: uid, date: d });
  await A.waitForTimeout(3000);
  log.A_shown_after_55 = await shown(A);
  // B opens the chat: 50 shown + Load More
  const B = await login(b, userB);
  await openChat(B, pid);
  log.B_shown = await shown(B);
  log.B_loadMore = !!(await B.$(W + ' #simple-chat-load-more'));
  if (log.B_loadMore) { await B.click(W + ' #simple-chat-load-more'); await B.waitForTimeout(3000); }
  log.B_shown_after_loadMore = await shown(B);
  log.B_loadMore_after = !!(await B.$(W + ' #simple-chat-load-more'));
  log.B_first_text = (await texts(B))[0];
  log.B_dates = await B.$$eval(M + ' .direct-chat-timestamp', e => e.slice(0, 5).map(x => x.innerText.trim()));
  const ranAt = new Date(); // what the dates above depend on (checkpoint.sh: omp/chat-dates.js)
  // Both send through the input
  await send(A, 'from A <i>hi</i>');
  await send(B, 'from B & more');
  log.A_last = (await texts(A)).slice(-2); log.B_last = (await texts(B)).slice(-2);
  await A.waitForTimeout(3000);
  if (userC) {
    // C, not invited, opens the same chat and sends through the input
    // (Since project-visibility C can't see the project: the page has no timeline and no chat. C then joins the
    // room and sends through the package's methods, as a client could; log.C_sees_project says which way it went.)
    const C = await login(b, userC);
    log.C_sees_project = await openChat(C, pid).then(() => true, () => false);
    const cText = 'from C not invited ' + Date.now().toString(36);
    const cErrors = []; C.on('console', m => cErrors.push(m.type() + ': ' + m.text().slice(0, 120)));
    if (log.C_sees_project) { await send(C, cText); await C.waitForTimeout(2500); }
    else {
      const r = await C.evaluate(([t, r, u]) => new Promise(res => Meteor.call('SimpleChat.join', r, u, null, null, () =>
        Meteor.call('SimpleChat.newMessage', t, r, u, null, null, undefined, e => res(e ? 'error: ' + (e.error || e.message) : 'sent')))), [cText, roomId, userC]);
      cErrors.push(r); await C.waitForTimeout(2500);
    }
    log.C_in_A_window = (await texts(A)).includes(cText);
    log.C_in_C_window = log.C_sees_project ? (await texts(C)).includes(cText) : false;
    log.C_in_simpleChats = await db.collection('simpleChats').countDocuments({ roomId, message: cText });
    log.C_in_discussion = (await db.collection('discussions').findOne({ roomId })).comments.some(x => x.body === cText);
    log.C_console = cErrors.filter(x => /not-authorized|cannot post|error/i.test(x)).slice(0, 2);
    await C.context().close();
    // (C's join, leave and console error are in the dump too: compare runs with C only with runs with C)
    await A.waitForTimeout(1000);
  }
  // Discussions table (project page tab)
  await B.keyboard.press('Escape'); await B.waitForTimeout(1000);
  await B.click(usesShell ? '.omp-shell-views [data-view=view-discussions]' : 'a[href="#view-discussions"]'); await B.waitForTimeout(2000);
  log.B_discussions_tab = (await B.$eval('#view-discussions', e => e.innerText)).replace(/\s+/g, ' ').replace(/Today at \d\d?:\d\d [AP]M -- .*?\([^)]*\)/g, '<date>').slice(0, 400);
  const dumpChats = async () => (await db.collection('simpleChats').find({ roomId }).sort({ date: 1, message: 1 }).toArray())
    .map(({ _id, date, ...m }) => m);
  const room1 = await db.collection('simpleRooms').findOne({ _id: roomId });
  // B leaves (connection closes)
  // On Meteor 3 the server notices a closed browser at the next DDP heartbeat (up to ~15 s): wait for the leave
  await B.context().close(); const tLeft = Date.now();
  for (let i = 0; i < 40; i++) { await A.waitForTimeout(500); if (!((await db.collection('simpleRooms').findOne({ _id: roomId })).usernames || []).includes(userB)) break; }
  log.B_left_after_s = Math.round((Date.now() - tLeft) / 5000) * 5; await A.waitForTimeout(1000);
  const room2 = await db.collection('simpleRooms').findOne({ _id: roomId });
  const chats = await dumpChats();
  const two = n => String(n).padStart(2, '0');
  const dump = {
    ranAt: [ranAt.getFullYear(), two(ranAt.getMonth() + 1), two(ranAt.getDate())].join('-') + 'T' + two(ranAt.getHours()) + ':' + two(ranAt.getMinutes()),
    log, roomBefore: room1, roomAfterBLeft: room2,
    chats: chats.slice(0, 3).concat(chats.slice(-3)), chatsCount: chats.length,
    chatsFlags: chats.reduce((a, m) => { const k = [m.sent, m.receivedAll, m.viewedAll, (m.receivedBy || []).join('+'), (m.viewedBy || []).join('+'), m.userId ? 'uid' : 'nouid', m.username].join('|'); a[k] = (a[k] || 0) + 1; return a; }, {}),
    discussion: await db.collection('discussions').findOne({ roomId }, { projection: { comments: 0 } }),
    discussionComments: (await db.collection('discussions').findOne({ roomId })).comments.map(({ commentId, createdAt, ...x }) => x).slice(-3),
    discussionCommentsCount: (await db.collection('discussions').findOne({ roomId })).comments.length,
  };
  dump.errors = [...new Set(errs)];
  // Cleanup
  await call('deleteProject', pid);
  await db.collection('simpleChats').deleteMany({ roomId }); await db.collection('simpleRooms').deleteMany({ _id: roomId });
  await c.close(); await b.close();
  let json = JSON.stringify(dump, null, 1);
  const ids = new Map();
  json = json.replace(/\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z/g, '<date>');
  json = json.replace(/\b[23456789ABCDEFGHJKLMNPQRSTWXYZabcdefghijkmnopqrstuvwxyz]{17}\b/g, m => { if (!ids.has(m)) ids.set(m, '<id' + ids.size + '>'); return ids.get(m); });
  fs.writeFileSync(out, json);
  console.log(JSON.stringify(log));
  console.log('chats', dump.chatsCount, JSON.stringify(dump.chatsFlags), '| room', JSON.stringify(room1 && room1.usernames), '->', JSON.stringify(room2 && room2.usernames), '| comments', dump.discussionCommentsCount, '| errors', JSON.stringify(dump.errors));
})().catch(e => { console.error('FAIL', e.stack); process.exit(1); });

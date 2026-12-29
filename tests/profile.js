// The Profile page (client/templates/me): the name and the bio, the last projects and discussions, "As others see you",
// the e-mail, the password, and the circle with the initial instead of a picture, also in the chat.
// Usage: tests/run profile.js   (app on BASE, dev DB). Its users and its project are deleted at the end.
// Prints PASS/FAIL per check and "ALL PASS" or the number of failures.
const { chromium } = require('playwright-core');
const H = require('./omp/helpers.js');
const { base, mongoUrl, password, DOM_READY, mongodb, ready, register, loginWithPassword } = H;
let failures = 0;
const check = (what, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) failures++;
  console.log((ok ? 'PASS ' : 'FAIL ') + what + (ok ? '' : ': ' + JSON.stringify(got) + ' (expected ' + JSON.stringify(want) + ')'));
};
(async () => {
  const b = await chromium.launch({ channel: 'chrome' });
  const mc = await mongodb().MongoClient.connect(mongoUrl), db = mc.db(), users = db.collection('users');
  const t = Date.now().toString(36), name = 'profile' + t, other = 'profileb' + t;
  const drawn = p => p.waitForTimeout(500);
  const me = () => users.findOne({ username: name });
  const call = (p, ...a) => p.evaluate(x => Meteor.callAsync(...x), a);
  let pid;
  try {
    const [p, q] = await Promise.all([register(b, name), register(b, other)]);
    const outside = []; p.on('request', r => { if (new URL(r.url()).host !== new URL(base).host && /^http/.test(r.url())) outside.push(new URL(r.url()).host); });
    const errors = []; p.on('pageerror', e => errors.push(e.message));
    pid = await call(p, 'createProject'); await call(p, 'updateInvitedUsersToProject', pid, [other]);
    await call(p, 'createProject');
    const room = pid + '-project';
    await call(p, 'SimpleChat.newMessage', 'mine', room, name, 'https://example.com/picture.png', name);
    await call(q, 'SimpleChat.newMessage', 'a < b & "c"', room, other, null, other);
    check('a message has no picture, also when the client sends one', await db.collection('simpleChats').countDocuments({ roomId: room, avatar: { $type: 'string' } }), 0);

    await p.goto(base + '/me', DOM_READY); await ready(p); await p.waitForSelector('.omp-profile-discussion');
    check('the card', [await p.innerText('.omp-profile-who h2'), await p.innerText('.omp-profile-who .omp-muted'), await p.innerText('.omp-profile-card .omp-user')], ['X X', '@' + name, 'P']);
    check('the discussion: the last message, as it was written', await p.innerText('.omp-profile-last'), other + ': a < b & "c"');
    check('two projects', await p.$$eval('.omp-profile-projects a', e => e.length), 2);

    // Edit
    await p.click('#edit-profile'); await drawn(p);
    check('Edit: the focus is in the name', await p.evaluate(() => document.activeElement.id), 'new-firstname');
    await p.fill('#new-firstname', ' '); await p.click('#confirm'); await drawn(p);
    check('Edit: a name is needed', await p.getAttribute('#new-firstname', 'aria-invalid'), 'true');
    await p.fill('#new-firstname', 'Ada'); await p.fill('#new-lastname', 'Test'); await p.fill('#new-bio', 'Two\nlines <b>'); await p.click('#confirm'); await p.waitForSelector('#edit-profile');
    check('Edit: saved and shown', [(await me()).profile, await p.innerText('.omp-profile-who h2'), await p.innerText('.omp-profile-who p')], [{ firstName: 'Ada', lastName: 'Test', bio: 'Two\nlines <b>' }, 'Ada Test', 'Two\nlines <b>']);
    await drawn(p); check('Edit: the focus is back on it', await p.evaluate(() => document.activeElement.id), 'edit-profile');
    await p.click('#edit-profile'); await p.fill('#new-bio', ''); await p.click('#confirm'); await p.waitForSelector('#edit-profile');
    check('Edit: the bio can be emptied', (await me()).profile.bio, '');

    // As others see you
    await p.click('[data-look=others]'); await drawn(p);
    check('as others see you: no e-mail, no Edit, only the shared project', [(await p.innerText('main')).includes('@example.com'), await p.$$eval('#edit-profile, [data-change]', e => e.length), await p.$$eval('.omp-profile-projects a', e => e.map(x => x.pathname))], [false, 0, ['/projects/' + pid]]);
    await p.click('[data-look=me]');

    // The e-mail
    const alert = () => p.waitForSelector('.omp-account-form .omp-error', { timeout: 8000 }).then(e => e.innerText(), () => null);
    await p.click('[data-change=email]'); await p.fill('#new-email', other + '@example.com'); await p.press('#new-email', 'Enter');
    check('e-mail: another account\'s is refused', [await alert(), (await me()).emails[0].address], ['This e-mail is already used by another account.', name + '@example.com']);
    await p.fill('#new-email', 'new' + name + '@example.com'); await p.press('#new-email', 'Enter'); await p.waitForSelector('.omp-account-form', { state: 'detached' });
    check('e-mail: changed', [(await me()).emails[0].address, await p.innerText('.omp-profile-note[role=status]')], ['new' + name + '@example.com', 'Email changed.']);

    // The password
    await p.click('[data-change=password]'); await p.fill('#current-password', 'no'); await p.fill('#new-password', password + '2'); await p.press('#new-password', 'Enter');
    check('password: the current one is checked', await alert(), 'The current password is not right.');
    await p.fill('#current-password', password); await p.press('#new-password', 'Enter'); await p.waitForSelector('.omp-account-form', { state: 'detached' });
    const r = await H.anonymous(b); await r.evaluate(([u, w]) => new Promise((ok, no) => Meteor.loginWithPassword(u, w, e => e ? no(e) : ok())), [name, password + '2']);
    check('password: the new one signs in', await r.evaluate(() => !!Meteor.userId()), true);

    // The chat's pictures
    await db.collection('simpleChats').updateMany({ roomId: room }, { $set: { avatar: 'https://www.gravatar.com/avatar/0' } });
    await p.goto(base + '/projects/' + pid, DOM_READY); await ready(p);
    if (H.usesShell) await p.click('[data-panel-tab=chat]');
    await p.waitForSelector('.direct-chat-msg .direct-chat-img', { state: 'attached' });
    const pictures = await p.$$eval('.direct-chat-msg:not(.join) .direct-chat-img', e => e.map(x => decodeURIComponent(x.src)));
    check('chat: circles with the initial, also for the old messages', [pictures.length, pictures.every(x => x.startsWith('data:image/svg+xml') && x.includes('>P<'))], [2, true]);
    check('nothing comes from other sites', [...new Set(outside)], []);
    check('no page errors', errors, []);
    await p.goto(base + '/me', DOM_READY); await ready(p); await p.click('main .omp-shell-signout'); await p.waitForURL(base + '/');
    check('Sign out', await p.evaluate(() => Meteor.userId()), null);
  } finally {
    const a = await H.anonymous(b); await loginWithPassword(a, H.adminUser);
    for (const { _id } of await db.collection('projects').find({ createdBy: name }).toArray()) await call(a, 'deleteProject', _id);
    const mine = { username: { $in: [name, other] } }, ids = (await users.find(mine).toArray()).map(u => u._id);
    await users.deleteMany(mine); await db.collection('role-assignment').deleteMany({ 'user._id': { $in: ids } });
    await mc.close(); await b.close();
  }
  console.log(failures ? failures + ' FAILURES' : 'ALL PASS'); process.exit(failures ? 1 : 0);
})().catch(e => { console.error('FAIL', e); process.exit(1); });

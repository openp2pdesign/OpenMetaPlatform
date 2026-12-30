// The Admin page (client/templates/admin) and the small windows (client/templates/modals): people, projects, invitations.
// The settings are in settings.js; who may do what, on the server, in permissions.js.
// Usage: tests/run admin.js   (app on BASE, dev DB, its admin tester1). Its users and project are deleted at the end.
// Prints PASS/FAIL per check and "ALL PASS" or the number of failures.
const { chromium } = require('playwright-core');
const H = require('./omp/helpers.js');
const { base, mongoUrl, DOM_READY, mongodb, ready, register, login } = H;
let failures = 0;
const check = (what, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) failures++;
  console.log((ok ? 'PASS ' : 'FAIL ') + what + (ok ? '' : ': ' + JSON.stringify(got) + ' (expected ' + JSON.stringify(want) + ')'));
};
(async () => {
  const b = await chromium.launch({ channel: 'chrome' });
  const mc = await mongodb().MongoClient.connect(mongoUrl), db = mc.db(), users = db.collection('users');
  const t = Date.now().toString(36), names = ['adma' + t, 'admb' + t, 'admc' + t, 'admd' + t], title = 'Admin test ' + t;
  const call = (p, ...a) => p.evaluate(x => Meteor.callAsync(...x), a);
  const user = name => users.findOne({ username: name });
  try {
    const [admin, A] = await Promise.all([login(b, H.adminUser), register(b, names[0]), register(b, names[1])]);
    const errors = []; admin.on('pageerror', e => errors.push(e.message));
    const pid = await call(A, 'createProject'); await call(A, 'updateProjectFields', pid, { title: { from: 'Title...', to: title } });
    const open = async (tab, search) => { await admin.goto(base + '/admin' + tab, DOM_READY); await ready(admin); await admin.waitForSelector('.omp-admin [aria-busy=false]'); await admin.fill('.omp-admin-search', search); await admin.waitForTimeout(300); };
    const rows = () => admin.$$eval('.omp-admin .omp-rows > li', e => e.length);
    const menu = async entry => { await admin.click('.omp-admin .omp-row summary'); await admin.click('.omp-admin .omp-row ' + entry); await admin.waitForTimeout(400); };
    const closed = () => admin.waitForSelector('.modal', { state: 'detached' });
    const note = () => admin.innerText('.omp-admin-note');
    const focus = () => admin.evaluate(() => document.activeElement.tagName);

    // People
    await open('', names[0]);
    check('Actors is the first tab', await admin.innerText('.omp-tabs [aria-current=page]'), 'Actors');
    check('the search finds one person, with their projects', [await rows(), await admin.innerText('.omp-admin-count'), (await admin.innerText('.omp-row-text')).includes('@' + names[0] + ', ' + names[0] + '@example.com')], [1, '1 project', true]);
    await menu('.edit-user'); await admin.fill('#new-firstname', 'Ada'); await admin.fill('#new-bio', 'Hello'); await admin.fill('#new-email', names[1] + '@example.com'); await admin.click('#confirm');
    const refused = await (await admin.waitForSelector('.modal .omp-error')).innerText();
    check('Edit: an e-mail of another account is refused, the window stays', [refused.includes('already used'), (await user(names[0])).profile.firstName], [true, 'X']);
    await admin.fill('#new-email', names[0] + '@example.com'); await admin.click('#confirm'); await closed(); await admin.waitForTimeout(300);
    const { profile } = await user(names[0]); check('Edit: saved, and the focus is back', [profile.firstName, profile.bio, await focus()], ['Ada', 'Hello', 'SUMMARY']);
    const isAdmin = async name => await db.collection('role-assignment').countDocuments({ 'user._id': (await user(name))._id, 'role._id': 'admin' });
    await menu('.edit-admin'); check('Make admin', [await isAdmin(names[0]), await note()], [1, 'Ada X is an admin now.']);
    await menu('.delete-user'); check('an admin is not deleted', [await admin.$$eval('.modal', e => e.length), await note()], [0, 'Remove this actor as admin first.']);
    await menu('.edit-admin'); check('Remove as admin', [await isAdmin(names[0]), await note()], [0, 'Ada X is not an admin any more.']);

    // Projects, and the invitations
    await open('?tab=projects', title);
    check('the search finds one project', [await rows(), await admin.innerText('.omp-admin-projects .omp-row-text .omp-muted')], [1, '@' + names[0] + ', 1 actor']);
    const invited = async () => ((await db.collection('invited_users_to_projects').findOne({ projectId: pid })) || { users: [] }).users.map(u => u.username);
    await menu('.invite-project'); await admin.waitForSelector('#confirm:not([disabled])');
    await admin.fill('#new-user-invited', 'nobody' + t); await admin.press('#new-user-invited', 'Enter'); await admin.click('#confirm');
    check('Invite: an unknown name is refused, the window stays', [(await (await admin.waitForSelector('.modal .omp-error')).innerText()).includes('There is no actor nobody' + t), await invited()], [true, []]);
    await admin.click('[data-remove]'); await admin.fill('#new-user-invited', '@' + names[1]); await admin.click('#confirm'); await closed();
    check('Invite: the name in the field is invited too', await invited(), [names[1]]);
    await menu('.invite-project'); await admin.click('[data-remove="' + names[1] + '"]'); await admin.click('.modal [data-bs-dismiss=modal].btn'); await closed();
    check('Invite: Cancel changes nothing', await invited(), [names[1]]);
    await menu('.invite-project'); await admin.click('[data-remove="' + names[1] + '"]'); await admin.click('#confirm'); await closed();
    check('Invite: one is removed', await invited(), []);
    await menu('.delete-project'); await admin.waitForFunction(() => document.activeElement.closest('.modal'));  await admin.keyboard.press('Escape'); await closed(); check('Delete a project: Escape does nothing', await db.collection('projects').countDocuments({ _id: pid }), 1);
    const legible = async () => { const e = await admin.$eval('.modal .btn-danger', x => getComputedStyle(x).color); const c = await H.contrast(admin, '.modal .btn-danger'); return [e, c.every(x => x >= 4.5)]; };
    await menu('.delete-project'); check('Delete a project: white on red, at least 4.5:1, also when pointed at', await legible(), ['rgb(255, 255, 255)', true]); await admin.click('.modal .btn-danger'); await closed(); await admin.waitForTimeout(500);
    check('Delete a project', [await db.collection('projects').countDocuments({ _id: pid }), await focus()], [0, 'MAIN']);
    await open('', names[1]); await menu('.delete-user'); check('Delete a person: the same', await legible(), ['rgb(255, 255, 255)', true]); await admin.click('.modal .btn-danger'); await closed(); check('Delete a person', await users.countDocuments({ username: names[1] }), 0);

    // The last admin, on the server. C and D are the only admins for a moment: the others' roles are put back
    const roles = db.collection('role-assignment'), C = await register(b, names[2]), D = await register(b, names[3]);
    const c = (await user(names[2]))._id, d = (await user(names[3]))._id;
    const tried = (p, ...a) => p.evaluate(x => Meteor.callAsync(...x).then(() => 'done', e => e.error), a);
    const left = async () => (await roles.find({ 'role._id': 'admin' }).toArray()).length;
    await call(admin, 'addAdmin', c); await call(admin, 'addAdmin', d);
    const others = await roles.find({ 'role._id': 'admin', 'user._id': { $nin: [c, d] } }).toArray();
    const ghost = { _id: 'ghost' + t, user: { _id: 'nobody' + t }, role: { _id: 'admin' }, inheritedRoles: [{ _id: 'admin' }], scope: null };
    try {
      await roles.deleteMany({ _id: { $in: others.map(r => r._id) } });
      const each = [];
      for (let i = 0; i < 10; i++) {
        const got = await Promise.all([tried(C, 'deleteAdmin', d), tried(D, 'deleteAdmin', c)]);
        each.push([...got].sort().join() + ' ' + await left());
        if (i < 9) await tried(got[0] === 'done' ? C : D, 'addAdmin', got[0] === 'done' ? d : c);
      }
      check('two admins remove each other at the same moment, 10 times: one stays', [...new Set(each)], ['done,not-authorized 1']);
      const [last, id] = await roles.countDocuments({ 'user._id': c, 'role._id': 'admin' }) ? [C, c] : [D, d];
      await roles.insertOne(ghost);
      check('the last admin keeps the role and is not deleted (a role of nobody does not count)', [await tried(last, 'deleteAdmin', id), await tried(last, 'deleteUser', id), await users.countDocuments({ _id: id })], ['last-admin', 'last-admin', 1]);
      await roles.deleteOne({ _id: ghost._id });
      await tried(last, 'addAdmin', id === c ? d : c);
      const got = await Promise.all([tried(C, 'deleteUser', d), tried(D, 'deleteUser', c)]);
      check('two admins delete each other at the same moment: one stays', [got.filter(r => r === 'done').length, await users.countDocuments({ _id: { $in: [c, d] } }), await left()], [1, 1, 1]);
    } finally {
      await roles.deleteOne({ _id: ghost._id });
      if (others.length) await roles.insertMany(others);
    }
    check('no page errors', errors, []);
  } finally {
    const mine = { username: { $in: names } }, left = await users.find(mine).toArray();
    if (left.length) { const a = await login(b, H.adminUser); for (const { _id } of await db.collection('projects').find({ createdBy: { $in: names } }).toArray()) await call(a, 'deleteProject', _id); }
    await users.deleteMany(mine); await db.collection('role-assignment').deleteMany({ 'user._id': { $in: left.map(u => u._id) } });
    await mc.close(); await b.close();
  }
  console.log(failures ? failures + ' FAILURES' : 'ALL PASS'); process.exit(failures ? 1 : 0);
})().catch(e => { console.error('FAIL', e); process.exit(1); });

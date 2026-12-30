// The account forms (client/templates/login): sign in, create an account, "I forgot my password" and the link of its
// e-mail. Usage: tests/run accounts.js   (app on BASE, dev DB). Its users are deleted at the end.
// Prints PASS/FAIL per check and "ALL PASS" or the number of failures.
const { chromium } = require('playwright-core');
const { base, mongoUrl, password, DOM_READY, mongodb, ready, newPage } = require('./omp/helpers.js');
const { MongoClient } = mongodb();
let failures = 0;
const check = (what, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) failures++;
  console.log((ok ? 'PASS ' : 'FAIL ') + what + (ok ? '' : ': ' + JSON.stringify(got) + ' (expected ' + JSON.stringify(want) + ')'));
};
(async () => {
  const b = await chromium.launch({ channel: 'chrome' });
  const mc = await MongoClient.connect(mongoUrl), users = mc.db().collection('users');
  const name = 'account' + Date.now().toString(36), email = name + '@example.com';
  const open = async (path = '/login') => { const p = await newPage(b); await p.goto(base + path, DOM_READY); await ready(p); await p.waitForSelector('#at-pwd-form'); return p; };
  const fill = async (p, values) => { for (const [id, value] of Object.entries(values)) await p.fill('#at-field-' + id, value); };
  // (the page is drawn again a moment after an event)
  const drawn = p => p.waitForTimeout(300);
  const invalid = async p => { await drawn(p); return p.$$eval('#at-pwd-form [aria-invalid=true]', e => e.map(x => x.name)); };
  const alert = p => p.waitForSelector('.omp-login-form .omp-error', { timeout: 10000 }).then(e => e.innerText(), () => null);
  const title = p => p.innerText('.omp-login-form h1');
  const inProjects = p => p.waitForURL('**/projects/list', { ...DOM_READY, timeout: 15000 }).then(() => true, () => false);
  try {
    // Create an account
    const p = await open();
    check('sign in: empty fields are named', [await p.click('#at-btn').then(() => null), await invalid(p)], [null, ['username_and_email', 'password']]);
    check('sign in: the first wrong field has the focus', await p.evaluate(() => document.activeElement.name), 'username_and_email');
    await p.click('#at-signUp'); await drawn(p);
    check('create an account: the fields', await p.$$eval('#at-pwd-form .omp-field input', e => e.map(x => x.name)), ['firstName', 'lastName', 'username', 'email', 'password']);
    await fill(p, { firstName: 'Ada', lastName: 'Test', username: name.toUpperCase() + ' ', email: 'no', password: '12345' });
    await p.click('#at-btn');
    check('create an account: a wrong e-mail and a short password are refused', await invalid(p), ['email', 'password']);
    check('the username is lowercase', await p.inputValue('#at-field-username'), name);
    await fill(p, { email, password });
    await p.check('.omp-login-see'); await drawn(p);
    check('the password can be shown', await p.getAttribute('#at-field-password', 'type'), 'text');
    await p.click('#at-btn');
    check('create an account: signed in, on the projects', await inProjects(p), true);
    const user = await users.findOne({ username: name });
    check('the profile has the name and the surname only', user.profile, { firstName: 'Ada', lastName: 'Test' });
    await p.goto(base + '/login', DOM_READY);
    check('signed in: /login goes to the projects', await inProjects(p), true);

    // Taken
    const q = await open(); await q.click('#at-signUp');
    await fill(q, { firstName: 'Ada', lastName: 'Test', username: name }); await q.focus('#at-field-email'); await q.waitForTimeout(1000);
    check('a taken username is said when the field is left', await invalid(q), ['username']);
    await fill(q, { username: name + '2', email, password }); await q.click('#at-btn');
    check('a taken e-mail is refused, without saying whose it is', [await alert(q), await users.countDocuments({ username: name + '2' })], ['The account was not created. Maybe this email already has one.', 0]);
    await fill(q, { username: name, email: 'other-' + email }); await q.click('#at-btn');
    check('a taken username is refused', [await q.waitForSelector('#at-field-username[aria-invalid=true]').then(() => true, () => false), await users.countDocuments({ username: name })], [true, 1]);

    // Sign in
    await q.click('#at-signIn');
    check('the password is empty when the form changes', await q.inputValue('#at-field-password'), '');
    await fill(q, { username_and_email: name, password: password + 'x' }); await q.click('#at-btn');
    check('a wrong password: one sentence, that does not say what is wrong', await alert(q), 'The username, the email or the password is not right.');
    await fill(q, { username_and_email: email, password }); await q.press('#at-field-password', 'Enter');
    check('sign in with the e-mail, with Enter', await inProjects(q), true);
    // A link opened without an account: after the sign-in, that page; the time after, and after a sign-out, the projects
    const signIn = async w => { await w.click('.omp-header-links a[href="/login"]'); await w.waitForSelector('#at-pwd-form'); await fill(w, { username_and_email: name, password }); await w.click('#at-btn'); };
    const w = await newPage(b), out = async () => { await w.click('.omp-shell-account summary'); await w.click('.omp-shell-account .omp-shell-signout'); await w.waitForSelector('.omp-header-links a[href="/login"]'); await drawn(w); };
    await w.goto(base + '/me?from=link', DOM_READY); await ready(w); await w.waitForURL(base + '/'); await signIn(w);
    check('a link opened before the sign-in: then that page', await w.waitForURL('**/me?from=link', { ...DOM_READY, timeout: 15000 }).then(() => true, () => false), true);
    await out(); check('Sign out: the home page', new URL(w.url()).pathname, '/'); await signIn(w);
    check('after a sign-out: the projects', await inProjects(w), true); await w.context().close();

    // I forgot my password
    const r = await open();
    const forgot = async address => { await r.click('#at-forgotPwd'); await fill(r, { email: address }); await r.click('#at-btn'); await r.waitForFunction(() => !document.querySelector('#at-pwd-form'), null, { timeout: 15000 }).catch(() => {}); const t = await title(r); await r.click('#at-signIn'); return t; };
    check('forgot: an unknown e-mail gets the same answer', [await forgot('nobody-' + email), await forgot(email)], ['Check your email', 'Check your email']);
    const reset = (((await users.findOne({ _id: user._id })).services.password || {}).reset || {}).token;
    check('forgot: a link was made', !!reset, true);
    const s = await open('/#/reset-password/' + reset);
    check('the link of the e-mail opens the form', [await title(s), new URL(s.url()).pathname], ['Choose a new password', '/login']);
    await fill(s, { password: password + 'new' }); await s.click('#at-btn');
    check('the new password is saved, and signs in', await inProjects(s), true);
    const old = await open('/#/reset-password/' + reset);
    await fill(old, { password: password + 'again' }); await old.click('#at-btn');
    check('a used link is refused', await alert(old), 'This link is too old, or it was already used. Ask for a new one.');
    await old.click('#at-signIn'); await fill(old, { username_and_email: name, password: password + 'new' }); await old.click('#at-btn');
    check('sign in with the new password', await inProjects(old), true);
  } finally {
    const mine = { username: { $in: [name, name + '2'] } };
    const ids = (await users.find(mine).toArray()).map(u => u._id);
    await users.deleteMany(mine); await mc.db().collection('role-assignment').deleteMany({ 'user._id': { $in: ids } });
    await mc.close(); await b.close();
  }
  console.log(failures ? failures + ' FAILURES' : 'ALL PASS');
  process.exit(failures ? 1 : 0);
})().catch(e => { console.error('FAIL', e); process.exit(1); });

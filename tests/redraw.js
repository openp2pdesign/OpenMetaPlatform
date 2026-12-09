// The redraw helper (platform 0.4, client/lib/redraw.js: redrawFrom), with any product. A check: PASS/FAIL per case,
// ends with ALL PASS.
// Usage: BASE=http://localhost:3300 tests/run redraw.js [out.json]   (a dev database: it signs users up)
// Two users on the same project, A (the owner, on the project page) and B (invited):
// - the redraws a product's views run (redrawStats().active) don't grow with visits of the project page
//   (client-side routing), and none is left running once the page is closed;
// - a change of what no view draws (B's presence, a chat message) redraws nothing;
// - when the product's views use the helper, a change B makes to the project redraws each of them at most once.
// What a product's view must keep (its zoom, its selection) is its own check: OpenMetaDesign's
// tests/app/timeline-redraw.js.
const { chromium } = require('playwright-core');
const fs = require('fs');
const { base, mongoUrl, register, adminUser, mongodb } = require('./omp/helpers.js');
const { MongoClient } = mongodb();
const out = process.argv[2];

const callIn = (p, name, ...args) => p.evaluate(([n, a]) => new Promise(res => Meteor.apply(n, a, (e, x) =>
  res(e ? { error: e.error, reason: e.reason } : x === undefined ? null : x))), [name, args]);
const wait = ms => new Promise(r => setTimeout(r, ms));
const stats = p => p.evaluate(() => require('/client/lib/redraw.js').redrawStats());

(async () => {
  const b = await chromium.launch({ channel: 'chrome' });
  const client = await MongoClient.connect(mongoUrl); const db = client.db();
  const report = { base, cases: {} };
  let failures = 0;
  const check = (name, ok, now) => {
    if (!ok) failures++;
    report.cases[name] = { ok: !!ok, now };
    console.log((ok ? 'PASS ' : 'FAIL ') + name + '\n     ' + JSON.stringify(now));
  };

  if (!(await db.collection('users').findOne({ username: adminUser }))) await (await register(b, adminUser)).context().close();
  const t = Date.now().toString(36);
  const nameA = 'rda' + t, nameB = 'rdb' + t;
  const A = await register(b, nameA), B = await register(b, nameB);
  const pageErrors = [];
  A.on('pageerror', e => pageErrors.push(String(e).slice(0, 200)));
  A.on('console', m => { if (/^Exception/.test(m.text())) pageErrors.push(m.text().slice(0, 200)); });
  const pid = await callIn(A, 'createProject');
  await callIn(A, 'updateInvitedUsersToProject', pid, [nameB]);
  await A.goto(base + '/projects/' + pid);
  await A.waitForSelector('.omp-presence-list', { timeout: 30000 });
  await A.waitForTimeout(2000);
  const first = await stats(A);
  console.log('project ' + pid + ', redraws on the page: ' + first.active);

  {
    const counts = [];
    for (let i = 0; i < 3; i++) {
      await A.evaluate(() => Router.go('/projects'));
      await A.waitForTimeout(800);
      await A.evaluate(pid => Router.go('/projects/' + pid), pid);
      await A.waitForSelector('.omp-presence-list', { timeout: 20000 });
      await A.waitForTimeout(1200);
      counts.push((await stats(A)).active);
    }
    check('the redraws running don\'t grow with visits of the project page', counts.every(n => n === first.active), { first: first.active, afterVisits: counts });
  }
  {
    const s0 = await stats(A);
    await B.goto(base + '/projects/' + pid);
    await B.waitForSelector('.omp-presence-list', { timeout: 30000 });
    await callIn(B, 'SimpleChat.newMessage', 'a message', pid + '-project', nameB, '', nameB, null);
    await wait(2000);
    const s1 = await stats(A);
    check('B arriving (presence) and a chat message redraw nothing', s1.draws === s0.draws, { draws: s1.draws - s0.draws });
  }
  {
    const s0 = await stats(A);
    const p = await db.collection('projects').findOne({ _id: pid });
    const r = await callIn(B, 'updateProjectFields', pid, { title: { from: p.title, to: 'Title by B' } });
    await wait(2000);
    const s1 = await stats(A);
    check('a change of the project redraws each view at most once', r.status === 'ok' && s1.draws - s0.draws <= s1.active, { status: r.status, draws: s1.draws - s0.draws, active: s1.active });
  }
  {
    await A.evaluate(() => Router.go('/projects'));
    await A.waitForTimeout(1000);
    const s = await stats(A);
    check('no redraw left running once the project page is closed', s.active === 0, s);
  }

  check('no page errors', pageErrors.length === 0, pageErrors.slice(0, 5));
  report.failures = failures;
  if (out) fs.writeFileSync(out, JSON.stringify(report, null, 2));
  await client.close(); await b.close();
  console.log(failures ? failures + ' FAILED' : 'ALL PASS');
})().catch(e => { console.error(e); console.log('ERROR'); process.exit(1); });

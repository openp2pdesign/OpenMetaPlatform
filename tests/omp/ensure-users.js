// Makes sure these users exist: logs each one in, or else signs it up (helpers.register). For the scripts that take
// existing users as arguments (chat-trace.js). Usage: node omp/ensure-users.js <username>...
const { chromium } = require('playwright-core');
const { base, password, register } = require('./helpers.js');
(async () => {
  const b = await chromium.launch({ channel: 'chrome' });
  for (const name of process.argv.slice(2)) {
    const p = await (await b.newContext()).newPage();
    await p.goto(base + '/'); await p.waitForTimeout(2500);
    const error = await p.evaluate(([u, pw]) => new Promise(r => Meteor.loginWithPassword(u, pw, e => r(e ? String(e.reason || e.error) : null))), [name, password]);
    await p.context().close();
    if (error) { await (await register(b, name)).context().close(); console.log('ensure-users: ' + name + ' signed up'); }
    else console.log('ensure-users: ' + name + ' exists');
  }
  await b.close();
})().catch(e => { console.error('FAIL', e); process.exit(1); });

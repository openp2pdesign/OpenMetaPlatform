const { chromium } = require('playwright-core'); const H = require('omp/helpers.js');
(async () => {
  const out = process.env.OUT; const b = await chromium.launch({ channel: 'chrome' });
  const client = await H.mongodb().MongoClient.connect(H.mongoUrl); const pid = (await client.db().collection('projects').findOne({ title: 'Community garden', createdBy: 'anna' }))._id; await client.close();
  await Promise.all([[1440, 900], [820, 1180], [390, 844]].map(async ([w, h]) => {
    const c = await b.newContext({ viewport: { width: w, height: h }, hasTouch: w < 1000, isMobile: w < 500 }); const p = await c.newPage();
    p.setDefaultTimeout(5000); p.setDefaultNavigationTimeout(30000); p.on('pageerror', e => console.log(w, 'PAGEERROR', e.stack.slice(0, 600))); p.on('console', m => m.type() === 'error' && !/Permissions policy/.test(m.text()) && console.log(w, 'console', m.text().slice(0, 300)));
    await p.goto(H.base + '/'); await p.waitForTimeout(1500);
    await p.evaluate(pw => new Promise(r => Meteor.loginWithPassword('anna', pw, r)), H.password);
    await p.goto(H.base + '/projects/list'); await p.waitForTimeout(2500); await p.screenshot({ path: `${out}/list-${w}.png` });
    await p.click('.omp-project-menu summary >> nth=0').catch(e => console.log(w, e.message.slice(0, 900))); await p.waitForTimeout(200); await p.screenshot({ path: `${out}/list-menu-${w}.png` });
    await p.goto(H.base + '/projects/' + pid); await p.waitForTimeout(3000); await p.screenshot({ path: `${out}/project-${w}.png` });
    await p.goto(H.base + '/projects/' + pid + '?view=overview'); await p.waitForTimeout(2500); await p.screenshot({ path: `${out}/overview-${w}.png` });
    const o = await p.evaluate(() => document.documentElement.scrollWidth > innerWidth); if (o) console.log(w, 'overflows');
  }));
  await b.close();
})().catch(e => { console.error('FAIL', e); process.exit(1); });

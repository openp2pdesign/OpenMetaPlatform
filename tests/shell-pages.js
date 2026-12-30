// The shell's pages say what they are, one user: the browser's title, the page's language (also in a product without the
// shell), the activity chart, the help of the empty Details tab, the tablet's rail, the style, where the notices are. PASS/FAIL per
// case, ends with ALL PASS. The parts run at the same time, each with its own new user.
// Usage: BASE=http://localhost:3100 tests/run shell-pages.js [out.json]   (a dev database: it signs users up)
// Screenshots: shell-pages-<width>-overview.png, shell-pages-<width>-deleted.png (with a product that has items).
const path = require('path');
const T = require('./omp/shell.js');
const { wait, until, call, field, openForm } = T;

(async () => {
  const b = await T.launch(); const { check, end } = T.reporter(); const pageErrors = [];
  const setLanguage = (p, tag) => p.evaluate(t => require('/client/lib/i18n.js').setLanguage(t), tag);
  const lang = p => p.evaluate(() => document.documentElement.lang);

  const language = async () => {
    const html = await (await fetch(T.base + '/')).text();
    check('lang: the server writes the default language', /<html[^>]* lang="en"/.test(html), html.match(/<html[^>]*>/)[0]);
    const p = await T.anonymous(b); check('lang: en at first', await lang(p) === 'en'); await setLanguage(p, 'es'); await wait(200);
    check('lang: it follows the user\'s choice', await lang(p) === 'es'); await p.reload(); await T.ready(p); await wait(300); check('lang: and it is kept after a reload', await lang(p) === 'es'); await p.context().close();
  };
  if (!T.usesShell) { await language(); await b.close(); process.exit(end(process.argv[2])); }

  const client = await T.mongodb().MongoClient.connect(T.mongoUrl); const db = client.db();
  const one = async (prefix, w, h) => { const r = await T.pair(b, prefix, pageErrors); await r.B.context().close(); if (w) { await r.A.setViewportSize({ width: w, height: h }); await wait(400); } return r; };
  const views = p => p.$$eval('.omp-shell-views .omp-shell-view', e => e.map(x => [x.dataset.view, x.innerText.trim()]));

  const titles = async () => {
    const { A, pid } = await one('spt'); const brand = await A.evaluate(() => require('/lib/product.js').brandDisplay.pageTitle);
    const title = () => A.evaluate(() => document.title), helps = {}; let ok = true; const seen = [];
    for (const [id, name] of await views(A)) {
      await A.click(`.omp-shell-views [data-view=${id}]`); await wait(300); seen.push(await title()); if (seen[seen.length - 1] !== name + ' · Community garden · ' + brand) ok = false;
      helps[id] = await A.$eval('.omp-shell-help', e => e.innerText.replace(/\s+/g, ' ').trim());
    }
    check('title: view, project, product, in every view', ok && new Set(seen).size === seen.length, seen);
    check('help: another text in every view, about the buttons in the Overview', new Set(Object.values(helps)).size === Object.keys(helps).length && /Edit: changes/.test(helps['view-overview']) && Object.values(helps).every(Boolean), helps);
    await A.click('.omp-shell-views [data-view=view-overview]'); await call(A, 'updateProjectFields', pid, { title: { from: 'Community garden', to: 'Library garden' } });
    check('title: it follows the project\'s name', (await until(async () => await title() === 'Overview · Library garden · ' + brand)).after !== null, await title());
    await setLanguage(A, 'es'); await wait(300); const es = await views(A);
    check('Spanish: the title and every name in the sidebar', await title() === 'Resumen · Library garden · ' + brand && es.filter(v => /^view-(overview|discussions|jsoncode|versions)$/.test(v[0])).every(v => v[1]), es);
    await A.click('.omp-shell-brand'); check('title: on the other pages, the product\'s', (await until(async () => await title() === brand && await A.isVisible('.omp-projects'))).after !== null, await title()); await A.context().close();
  };

  const chart = async () => {
    const { A, pid } = await one('spc'); const at = (day, hour) => new Date(2026, 2, day, hour);
    await db.collection('projectstats').updateOne({ projectId: pid }, { $set: { dataByTopic: [{ topic: 1, topicName: 'Edits', dates: [{ date: at(3, 9), value: 2 }, { date: at(3, 15), value: 1 }, { date: at(6, 1), value: 4 }] }, { topic: 2, topicName: 'Comments', dates: [{ date: at(4, 12), value: 5 }] }] } });
    const read = () => A.evaluate(() => { const c = require('echarts/core').getInstanceByDom(document.querySelector('.omp-shell-activity')).getOption(); return { days: c.xAxis[0].data, series: c.series.map(s => [s.type, s.name, s.data.join()]) }; });
    const want = { days: ['03-03-2026', '04-03-2026', '05-03-2026', '06-03-2026'], series: [['bar', 'Edits', '3,0,0,4'], ['bar', 'Comments', '0,5,0,0']] };
    check('chart: a bar per day, the samples of a day added up, the empty days too', (await until(async () => JSON.stringify(await read()) === JSON.stringify(want), 8000)).after !== null, await read());
    const colours = await A.evaluate(() => require('echarts/core').getInstanceByDom(document.querySelector('.omp-shell-activity')).getOption().color.slice(0, 2));
    check('chart: the edits in the edit colour, the comments in the discuss colour', colours.join() === '#ec7014,#d03a50', colours);
    const text = () => A.textContent('.omp-shell-activity-text'); check('chart: the summary in words', await text() === 'Edits: 7. Comments: 5. From 03-03-2026 to 06-03-2026.', await text());
    check('chart: an image with a name', await A.$eval('.omp-shell-activity', e => e.getAttribute('role') + ':' + e.getAttribute('aria-label')) === 'img:Edits and comments per day');
    await db.collection('projectstats').updateOne({ projectId: pid }, { $set: { dataByTopic: [{ topic: 1, topicName: 'Edits', dates: [{ date: at(3, 9), value: 2 }] }, { topic: 2, topicName: 'Comments', dates: [] }] } });
    check('chart: a single day', (await until(async () => await text() === 'Edits: 2. Comments: 0. On 03-03-2026.', 8000)).after !== null, await text()); await A.context().close();
  };

  // The rail (1024px, with a mouse and with touch), and the notices at each width
  const width = async (w, h) => {
    const { A } = await one('spw' + w, w, h); const phone = w < 768, wide = w >= 1280; await A.screenshot({ path: path.join(T.screenshotsDir, `shell-pages-${w}-overview.png`) });
    if (!phone && !wide) {
      const token = await A.evaluate(() => localStorage.getItem('Meteor.loginToken'));
      const touch = await (await b.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true })).newPage(); await touch.goto(T.base + '/'); await T.loginWithToken(touch, token); await touch.goto(A.url()); await touch.waitForSelector('.omp-shell-view'); await wait(800);
      for (const [name, p] of [['mouse', A], ['touch', touch]]) {
        const rail = await p.evaluate(() => ({ width: Math.round(document.querySelector('.omp-shell-views').getBoundingClientRect().width), items: [...document.querySelectorAll('.omp-shell-views .omp-shell-view')].filter(e => e.checkVisibility()).map(e => { const r = e.getBoundingClientRect(), i = e.querySelector('.fa, .omp-icon').getBoundingClientRect(), t = [...e.querySelectorAll('.omp-shell-view-name')].find(x => x.checkVisibility()), s = t.getBoundingClientRect(); return { name: t.textContent, cut: t.scrollWidth > t.clientWidth + 1, height: Math.round(r.height), below: s.top >= i.bottom - 1, off: Math.round(Math.abs((i.top + s.bottom) / 2 - (r.top + r.bottom) / 2)), side: Math.round(Math.abs((i.left + i.right) / 2 - (r.left + r.right) / 2)) }; }) }));
        check(`rail (${name}): 84px, the whole name under each icon, both in the middle`, rail.width === 84 && rail.items.length > 1 && rail.items.every(i => i.name && !i.cut && i.below && i.off <= 2 && i.side <= 1 && i.height >= (name === 'mouse' ? 40 : 44)), rail);
      }
      await touch.context().close();
    }
    const nav = phone ? '.omp-shell-tabbar' : '.omp-shell-views'; const other = await A.$(nav + ' [data-view]:not([data-view=view-overview])'); await other.click(); await wait(300);
    if (await A.$('[data-add-item]')) {
      const style = await A.$eval('[data-add-item]', e => { const c = getComputedStyle(e); return [c.fontSize, c.fontWeight, c.color, c.backgroundColor, c.borderTopColor, Math.round(e.getBoundingClientRect().height)].join(' '); });
      check(w + ': the style of a button: weight 500, white, a thin border; 12px and 30px high, on a phone 14px and 44px', style === (phone ? '14px' : '12px') + ' 500 rgb(32, 37, 74) rgb(255, 255, 255) rgb(205, 209, 225) ' + (phone ? 44 : 30), style);
      await A.click('[data-add-item]'); await A.waitForSelector(field('title')); await A.fill(field('title'), 'One'); await A.click('.omp-shell-save'); await A.waitForSelector('[data-edit-item]');
      const box = s => A.$eval(s, e => { const r = e.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom }; }), over = (x, y) => x.left < y.right && y.left < x.right && x.top < y.bottom && y.top < x.bottom;
      await A.click('[data-edit-item]'); await A.click('.omp-shell-delete'); await A.waitForSelector('.omp-shell-confirm.show'); await wait(400); const red = await T.contrast(A, '.omp-shell-confirm-delete'); check(w + ': deleting: the text of the red button is at least 4.5:1, also when pointed at', red.every(x => x >= 4.5), red); await A.click('.omp-shell-confirm-delete'); await until(() => A.$$eval('.omp-shell-notice', e => e.some(x => /Deleted/.test(x.textContent)))); await wait(700);
      if (!wide) await A.click(phone ? '.omp-shell-panel-button' : '.omp-shell-panel-toggle'); await wait(300); await A.screenshot({ path: path.join(T.screenshotsDir, `shell-pages-${w}-deleted.png`) });
      const n = await box('.omp-shell-notice'), tabs = await box('.omp-shell-tabs'), notices = (await A.$$('.omp-shell-notice')).length;
      check(w + ': "Deleted." is on the screen, one notice, and not over the panel\'s tabs', !over(n, tabs) && n.left >= 0 && n.top >= 0 && n.right <= w && n.bottom <= h && n.right - n.left > 100 && notices === 1, { n, tabs, notices });
    }
    await A.context().close();
  };

  // On a slow connection the saved item is in the page before the answer to Save, which closes the form: an item that the
  // user selects in between is opened, not lost
  const slowSave = async () => {
    const { A, B } = await T.pair(b, 'spw', pageErrors); await B.context().close();
    for (const id of await A.$$eval('.omp-shell-views [data-view]', e => e.map(x => x.dataset.view))) { await T.showView(A, id); await wait(200); if (await A.$('[data-add-item]')) break; }
    if (await A.$('[data-add-item]')) {
      await A.evaluate(() => { const call = Meteor.callAsync; Meteor.callAsync = function(name) { const answer = call.apply(this, arguments); return name === 'addItem' ? answer.then(async r => { await new Promise(done => setTimeout(done, 1500)); return r; }) : answer; }; });
      await A.click('[data-add-item]'); await A.fill(field('title'), 'Slow'); await A.click('.omp-shell-save'); await A.waitForSelector('.omp-shell-main [data-edit-item]'); await A.click('.omp-shell-main [data-edit-item]');
      await wait(2500); const now = await A.evaluate(() => ({ form: !!document.querySelector('.omp-shell-form'), remove: !!document.querySelector('.omp-shell-delete'), asks: !!document.querySelector('.omp-shell-ask') }));
      check('an item selected while Save waits for its answer is opened', now.form && now.remove && !now.asks, now);
    }
    await A.context().close();
  };

  await Promise.all([language(), titles(), chart(), slowSave(), width(1440, 900), width(1024, 768), width(390, 844)]);
  check('no page errors', !pageErrors.length, pageErrors.slice(0, 5));
  await client.close(); await b.close(); process.exit(end(process.argv[2]));
})().catch(e => { console.error(e); console.log('ERROR'); process.exit(1); });

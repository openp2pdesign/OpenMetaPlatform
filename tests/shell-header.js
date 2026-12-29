// The header of the project page with many people, and the section "Open source". PASS/FAIL per case, ends with ALL PASS.
// Usage: BASE=http://localhost:3100 tests/run shell-header.js [out.json]   (a dev database: it signs users up)
// - with 1, 3, 8 and 13 people here, at 1440, 820, 390 and 320 pixels, and with a long title: the page is never wider than
//   the screen, only the circles that fit are there, whole, and the last says how many more ("+5") and who; the title has
//   some room. (The others are put in the database: opening 13 browsers would say nothing more.)
// - "Open source": the project's licence, the platform's views, the platform's repository, at the three widths.
// Screenshots: shell-people-*.png, shell-open-*.png.
const path = require('path');
const T = require('./omp/shell.js');
const { wait, until } = T;
if (!T.usesShell) { console.log('This product does not use the shell'); process.exit(1); }
const WIDTHS = [[1440, 900], [820, 1180], [390, 844], [320, 640]];

(async () => {
  const b = await T.launch(); const { check, end } = T.reporter(); const pageErrors = [];
  const client = await T.mongodb().MongoClient.connect(T.mongoUrl); const db = client.db();
  const { A, B, pid } = await T.pair(b, 'she', pageErrors); await B.context().close(); await db.collection('projectPresence').deleteMany({ projectId: pid, username: { $regex: '^sheb' } });
  const shot = name => A.screenshot({ path: path.join(T.screenshotsDir, name + '.png') });
  const presence = db.collection('projectPresence');
  const read = () => A.evaluate(() => {
    const box = e => e.getBoundingClientRect(), header = box(document.querySelector('.omp-shell-header')), inside = [...document.querySelector('.omp-shell-header').querySelectorAll('.omp-user, .omp-shell-chat-button, .omp-header-home')].filter(e => e.offsetWidth).map(box);
    const more = document.querySelector('.omp-shell-people-more'), title = document.querySelector('.omp-header-title');
    return { wider: document.documentElement.scrollWidth - innerWidth, shown: document.querySelectorAll('.omp-shell-header .omp-presence-user').length, more: more ? parseInt(more.innerText.replace('+', ''), 10) : 0, names: more ? more.title.split(', ').length : 0,
      whole: inside.every(r => r.left >= header.left && r.right <= header.right + 0.5), over: inside.some((r, i) => inside.some((o, j) => j > i && r.left < o.right - 0.5 && o.left < r.right - 0.5)), title: Math.round(box(title).width) };
  });
  for (const long of [false, true]) {
    if (long) { await T.call(A, 'updateProjectFields', pid, { title: { from: 'Community garden', to: 'The community garden behind the library of the old town' } }); await wait(400); }
    for (const people of [1, 3, 8, 13]) {
      await presence.deleteMany({ _id: /^test-/ });
      if (people > 1) await presence.insertMany(Array.from({ length: people - 1 }, (_, i) => ({ _id: `test-${pid}-${i}`, projectId: pid, userId: 'test' + i, username: 'person' + i, connectionId: 'test' + i, editing: [], seenAt: new Date(Date.now() + 60000) })));
      for (const [w, h] of WIDTHS) {
        await A.setViewportSize({ width: w, height: h });
        const all = r => r.shown + r.more === people; await until(async () => all(await read()), 5000); await wait(250); const r = await read();
        check(`${w}, ${people} people${long ? ', a long title' : ''}: not wider than the screen, whole circles, the rest counted and named`, r.wider <= 0 && r.whole && !r.over && all(r) && r.names === r.more && r.more !== 1 && r.title >= 60, r);
        if (people === 13 || (people === 8 && w === 390)) await shot(`shell-people-${w}-${people}${long ? '-long' : ''}`);
      }
      const wide = await (async () => { await A.setViewportSize({ width: 1440, height: 900 }); await wait(250); return read(); })();
      check(`1440, ${people} people${long ? ', a long title' : ''}: all of them`, wide.more === 0 && wide.shown === people, wide);
    }
  }
  await presence.deleteMany({ _id: /^test-/ });

  // ---------------- "Open source"
  for (const [w, h] of WIDTHS.slice(0, 3)) {
    await A.setViewportSize({ width: w, height: h }); await T.showView(A, 'view-versions'); await A.waitForSelector('#view-versions'); await wait(400);
    const nav = w < 768 ? '.omp-shell-tabbar' : '.omp-shell-views';
    const links = await A.$$eval(nav + ' a[target=_blank]', e => e.filter(x => x.checkVisibility()).map(x => [x.innerText.replace(/\s+/g, ' ').trim(), x.href, x.rel]));
    check(w + ': the licence and the platform\'s repository', links.length === 4 && /CC-BY/.test(links[0][0]) && links[0][1].startsWith('https://creativecommons.org/') && links.slice(1).every(x => x[1].startsWith('https://github.com/openp2pdesign/OpenMetaPlatform')) && links.every(x => x[2] === 'noopener'), links);
    check(w + ': the platform\'s three views', (await A.$$eval(nav + ' [data-view]', e => e.filter(x => x.checkVisibility()).map(x => x.dataset.view))).filter(x => ['view-discussions', 'view-jsoncode', 'view-versions'].includes(x)).length === 3);
    if (w >= 1280) check(w + ': the two parts have their names', (await A.$$eval(nav + ' .omp-shell-part', e => e.map(x => x.innerText))).join() === 'This project,The platform');
    check(w + ': not wider than the screen', (await read()).wider <= 0); await shot('shell-open-' + w);
  }
  check('no page errors', !pageErrors.length, pageErrors.slice(0, 5));
  await client.close(); await b.close(); process.exit(end(process.argv[2]));
})().catch(e => { console.error(e); console.log('ERROR'); process.exit(1); });

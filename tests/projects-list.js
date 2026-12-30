// The page of the projects (client/templates/projects/list). PASS/FAIL per case, ends with ALL PASS.
// Usage: BASE=http://localhost:3100 tests/run projects-list.js [out.json]   (a dev database: it signs users up)
// - one list with one's own projects and those one is invited to, the last changed first; a stranger's are not there;
// - the search, All / Mine / Shared with me, and what is said when nothing is found or there is nothing yet;
// - New project opens its Overview, with the title selected in its field, also on a phone; the menu: Invite actors and Delete open their windows for the owner, not for who is invited; a
//   deleted project leaves the list; Escape closes the menu and gives the focus back;
// - the tooltips;
// - at 1440, 820 and 390 pixels the page is not wider than the screen; with touch, what is pressed is 44 pixels high.
const T = require('./omp/shell.js');
const { wait, until, call } = T;

(async () => {
  const b = await T.launch(); const { check, end } = T.reporter(); const pageErrors = [];
  const t = Date.now().toString(36), names = ['pla' + t, 'plb' + t];
  const [A, B] = await Promise.all(names.map(n => T.register(b, n)));
  for (const p of [A, B]) p.on('pageerror', e => pageErrors.push(String(e).slice(0, 200)));
  const open = async p => { await p.goto(T.base + '/projects/list', T.DOM_READY); await p.waitForSelector('.omp-projects[aria-busy=false]', { timeout: 30000 }); await wait(300); };
  const titles = p => p.$$eval('.omp-project-name > a', e => e.map(x => x.textContent.trim()));
  const none = p => p.$eval('.omp-projects-none', e => e.textContent.trim()).catch(() => null);
  const make = async (p, title, description) => { const id = await call(p, 'createProject'); await call(p, 'updateProjectFields', id, { title: { from: 'Title...', to: title }, description: { from: 'Description...', to: description } }); await wait(50); return id; };
  await open(A); check('nothing yet', await none(A) === 'No projects yet.' && !(await titles(A)).length, await none(A));
  const own = await make(A, 'Garden', 'Beds and compost'), shared = await make(B, 'Repairs', 'Bikes and lamps'); await make(B, 'Secret', 'Not for A');
  await call(B, 'updateInvitedUsersToProject', shared, [names[0]]); await open(A); await open(B);
  check('one list: one\'s own and shared, not the others\'', (await titles(A)).sort().join() === 'Garden,Repairs', await titles(A));
  check('the last changed first', (await titles(B)).join() === 'Secret,Repairs', await titles(B));
  const press = async id => { await A.click(`[data-filter=${id}]`); await wait(150); return (await titles(A)).join() + '|' + await A.getAttribute(`[data-filter=${id}]`, 'aria-pressed'); };
  check('Mine', await press('mine') === 'Garden|true'); check('Shared with me', await press('shared') === 'Repairs|true'); await press('all');
  await A.fill('.omp-projects-search', 'LAMPS'); await wait(150); check('the search looks in the description too', (await titles(A)).join() === 'Repairs', await titles(A));
  await A.fill('.omp-projects-search', 'zzz'); await wait(150); check('nothing found', await none(A) === 'No projects found.', await none(A)); await A.fill('.omp-projects-search', '');  await wait(150);
  const row = id => `[data-project-id="${id}"]`, items = async (p, id) => { await p.click(row(id) + ' summary'); await wait(100); return p.$$eval(row(id) + ' .omp-menu li', e => e.map(x => x.textContent.trim()).join()); };
  if (T.usesShell) {
    await A.click(row(shared) + ' .omp-project-name > a'); check('a project of the list opens on its Overview', !!(await until(() => A.$('#view-overview'), 8000)).after, A.url()); await open(A);
  }
  check('the menu of the owner', await items(A, own) === 'Open,Invite actors,Delete');
  await A.keyboard.press('Escape'); check('Escape closes it, the focus is on its button', await A.evaluate(s => !document.querySelector('.omp-menu[open]') && document.activeElement === document.querySelector(s), row(own) + ' summary'));
  check('the menu of who is invited: Open only', await items(A, shared) === 'Open'); await A.keyboard.press('Escape');
  await items(A, own); await A.click(row(own) + ' .invite-project'); check('Invite actors opens its window', !!(await until(() => A.$('.modal.show'), 5000)).after); await wait(400);
  await A.click('.modal.show [data-bs-dismiss=modal]'); await until(async () => !(await A.$('.modal.show, .modal-backdrop')), 5000);
  await items(A, own); await A.click(row(own) + ' .delete-project'); await A.waitForSelector('.modal.show .btn-danger'); await wait(400); await A.click('.modal.show .btn-danger');
  check('Delete asks, then the project leaves the list', !!(await until(async () => (await titles(A)).join() === 'Repairs', 6000)).after, await titles(A)); await wait(600);
  await A.click('#create-project-button'); await until(() => new RegExp('/projects/\\w{17}').test(A.url()), 8000);
  check('New project makes one and opens it', /\/projects\/\w{17}/.test(A.url()), A.url());
  // The shell only: the title is selected in its field, and what is typed takes its place
  const ready = async (p, w) => {
    const s = () => p.evaluate(() => { const e = document.activeElement; return { view: new URL(location).searchParams.get('view'), overview: !!document.querySelector('#view-overview'), field: e.getAttribute('data-field'), selected: e.value ? e.value.slice(e.selectionStart, e.selectionEnd) : '' }; });
    await until(async () => (await s()).field === 'title', 6000); await wait(600); const now = await s();
    check(w + ': a new project opens on its Overview, the title ready to edit', now.view === 'overview' && now.overview && now.field === 'title' && now.selected === 'Title...', now);
  };
  if (T.usesShell) {
    await ready(A, 1440); await A.keyboard.type('Brand new'); await A.keyboard.press('Enter'); check('the new title is saved', !!(await until(async () => /Brand new/.test(await A.title()), 5000)).after, await A.title());
    const pid = new URL(A.url()).pathname.split('/').pop(); await call(A, 'updateProjectFields', pid, { title: { from: 'Brand new', to: 'Title...' } });
  }
  await open(A);
  check('it is in the list, first', (await titles(A)).join() === 'Title...,Repairs', await titles(A));
  // Tooltips: with the mouse and with the keyboard, on what has only an icon, an initial or a short date
  const tip = async () => { const r = await until(() => A.$$eval('.tooltip.omp-tip.show', e => e.map(x => x.textContent.trim()).join('|')), 1500); await wait(200); return r.v; };
  const TIPS = [['.omp-shell-account summary', /^Your account$/], [row(shared) + ' summary', /^More for Repairs$/], [row(shared) + ' .omp-project-people', new RegExp('^@' + names[1] + ', @' + names[0] + '$')], [row(shared) + ' time', /^\d{1,2} \w+ \d{4}, \d\d:\d\d$/]];
  for (const [selector, want] of TIPS) {
    await A.hover(selector); const mouse = await tip(); await A.mouse.move(5, 400); await wait(300); const left = await A.$$eval('.tooltip', e => e.length);
    const date = selector.endsWith(' time');
    await A.focus(selector); const keys = date ? mouse : await tip(); await A.keyboard.press('Escape'); await wait(300); const closed = await A.$$eval('.tooltip', e => e.length); await A.evaluate(() => document.activeElement.blur());
    check('tooltip of ' + selector.replace(/^\[.*?\] /, '') + ': mouse' + (date ? '' : ' and keyboard') + '; it goes', want.test(mouse) && mouse === keys && !left && !closed, { mouse, keys, left, closed });
  }
  const access = await A.$eval(row(shared), e => { const q = s => e.querySelector(s), people = q('.omp-project-people'); return { stops: [...e.querySelectorAll('.omp-project-people, .omp-project-people *, time, time *')].filter(x => x.tabIndex === 0).length, circles: people.children.length, label: people.getAttribute('aria-label'), date: q('time .omp\\:sr-only').textContent === q('time').dataset.tip, day: q('time [aria-hidden=true]').textContent }; });
  check('one stop of the Tab key for the circles, none for the date; a screen reader gets the names and the full date', access.stops === 1 && access.circles === 2 && access.label === `Actors: @${names[1]}, @${names[0]}` && access.date && access.day === 'Today', access);
  const token = await A.evaluate(() => localStorage.getItem('Meteor.loginToken'));
  for (const [w, h, touch] of [[1440, 900, false], [820, 1180, true], [390, 844, true]]) {
    const c = await b.newContext({ viewport: { width: w, height: h }, hasTouch: touch, isMobile: touch }); const p = await c.newPage(); await p.goto(T.base + '/', T.DOM_READY); await T.loginWithToken(p, token); await open(p);
    check(w + ': not wider than the screen', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    if (touch) { await p.click('.omp-project summary'); await wait(200); const small = await p.$$eval('#create-project-button, .omp-projects-search, .omp-choices button, .omp-header summary, .omp-project summary, .omp-project .omp-menu[open] li > *', e => e.filter(x => x.checkVisibility()).map(x => [x.textContent.trim() || x.className, Math.round(x.getBoundingClientRect().height)]).filter(x => x[1] < 44)); check(w + ': what is touched is 44px high', !small.length, small); }
    if (w === 390 && T.usesShell) { await p.keyboard.press('Escape'); await p.click('#create-project-button'); await ready(p, w); }
    await c.close();
  }
  check('no page errors', !pageErrors.length, pageErrors.slice(0, 5));
  await b.close(); process.exit(end(process.argv[2]));
})().catch(e => { console.error(e); console.log('ERROR'); process.exit(1); });

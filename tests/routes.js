// Visits every route, anonymous and logged in, and records for each: the final URL, the page's visible text length,
// whether it has elements, the title and the errors in the console. Usage: node routes.js <out.json>
// The lists of users and projects (/admin, /projects/list, /me) grow with every script that signs users up. The text
// length leaves out their rows and page numbers, and `tables` says instead, for each list, what must stay the same with
// any number of rows: its columns, its line "Showing # to # of # entries", whether every row in the page is whole, and
// the row of this run, looked for with the list's own search: the project made here, or a user signed up here (not the
// dev user: everyone always receives themselves, also when the list of the others is broken). Both are deleted at the end.
// /admin has lists too, People and Projects (?tab=projects): `admin` says whether every row is whole (a name, a line below it, a
// menu with the same entries), and what the page's own search finds for this run's user or project.
// /projects/list is not a table: `list` says whether every row is whole, and what is in the row of this run's project.
const { chromium } = require('playwright-core');
const helpers = require('./omp/helpers.js');
const { base, loginWithPassword, ready, registerId } = helpers;
const WRAPPER = '.dataTables_wrapper';
// In the page: the visible text's length without what depends on the number of rows
const readPage = wrapper => {
  const hidden = [...document.querySelectorAll(['tbody', '.dataTables_info', '.dataTables_paginate'].map(s => `${wrapper} ${s}`).concat('.omp-projects', '.omp-admin .omp-rows', '.omp-profile .omp-profile-projects', '.omp-profile .omp-profile-discussions').join())];
  const before = hidden.map(e => e.style.display);
  hidden.forEach(e => { e.style.display = 'none'; });
  const text = document.body.innerText.replace(/\s+/g, ' ').replace(/[A-Za-z0-9]{17}/g, '<id>').replace(/\d/g, '#').length;
  hidden.forEach((e, i) => { e.style.display = before[i]; });
  return { url: location.pathname, text, elements: document.body.querySelectorAll('*').length > 0, title: document.title };
};
// In the page: one list. A row is whole when it has a cell for each column, something in the first one, and the same
// buttons as the others; a list without rows says so in its only cell.
const readTable = w => {
  const clean = e => (e ? e.innerText.replace(/\s+/g, ' ').trim() : null);
  const columns = [...w.querySelectorAll('thead th')].map(clean), info = clean(w.querySelector('.dataTables_info')) || '';
  const rows = [...w.querySelectorAll('tbody tr')].filter(r => !r.querySelector('.dataTables_empty')).map(r => [...r.cells].map(clean));
  const [from, to] = (info.match(/\d[\d,.]*/g) || []).map(n => Number(n.replace(/\D/g, '')));
  const buttons = rows.length ? rows[0][rows[0].length - 1] : null;
  const whole = rows.length
    ? to - from + 1 === rows.length && !!buttons && rows.every(r => r.length === columns.length && !!r[0] && r[r.length - 1] === buttons)
    : to === 0 && !!clean(w.querySelector('.dataTables_empty'));
  return { columns, info: info.replace(/\d[\d,.]*/g, '#'), pages: !!w.querySelector('.dataTables_paginate .previous') && !!w.querySelector('.dataTables_paginate .next'), whole, rows };
};
// In the page: the list of projects (client/templates/projects/list), or null
const readProjects = id => {
  if (!document.querySelector('.omp-projects')) return null;
  const read = row => ({ title: row.querySelector('a').innerText.trim(), counts: row.querySelectorAll('.omp-project-counts > span').length, people: row.querySelectorAll('.omp-project-people > li').length > 0, when: row.querySelector('.omp-project-when').textContent.trim().length > 0, menu: [...row.querySelectorAll('.omp-menu li')].map(e => e.textContent.trim()) });
  const rows = [...document.querySelectorAll('.omp-project')], mine = rows.find(r => r.dataset.projectId === id);
  return { whole: rows.length > 0 && rows.every(r => { const x = read(r); return !!x.title && x.people && x.when && x.menu.length > 0; }), row: mine ? read(mine) : null };
};
// In the page: a list of Admin (client/templates/admin)
const readAdmin = () => {
  const row = r => ({ name: !!r.querySelector('.omp-row-text > *').textContent.trim(), about: r.querySelector('.omp-muted').textContent.trim(), menu: [...r.querySelectorAll('.omp-menu li')].map(e => e.textContent.trim()).filter(x => !/admin/.test(x)).join() });
  const rows = [...document.querySelectorAll('.omp-admin .omp-rows > .omp-row')].map(row);
  return { whole: rows.length > 0 && rows.every(r => r.name && r.about && r.menu && r.menu === rows[0].menu), rows: rows.length, menu: rows.length ? rows[0].menu : null, first: rows.length ? rows[0].about : null };
};
(async () => {
  const b = await chromium.launch({ channel: 'chrome' });
  const p = await (await b.newContext({ viewport: { width: 1400, height: 1000 } })).newPage();
  let errors = [];
  p.on('pageerror', e => errors.push(e.message));
  p.on('console', m => { if (m.type() === 'error' && !/unload is not allowed/.test(m.text())) errors.push(m.text()); });
  const out = {};
  let pid = null;
  const title = 'Routes ' + Date.now().toString(36);
  const username = 'routes' + Date.now().toString(36), userId = await registerId(b, username);
  const visit = async (label, path) => {
    errors = [];
    await p.goto(base + path); await ready(p); await p.waitForTimeout(3000);
    out[label] = await p.evaluate(readPage, WRAPPER);
    const tables = [];
    for (const w of await p.$$(WRAPPER)) {
      const { rows, ...table } = await w.evaluate(readTable);
      // The row of this run: its first cell is the project's id or the username
      let row = null;
      for (const [name, key] of [['this project', pid], ['this user', username]]) {
        await (await w.$('input[type=search]')).fill(key); await p.waitForTimeout(300);
        const found = (await w.evaluate(readTable)).rows.find(r => r[0] === key);
        if (found) row = { of: name, filled: found.map(c => !!c), buttons: found[found.length - 1] };
      }
      tables.push({ ...table, row });
    }
    if (tables.length) out[label].tables = tables;
    const list = await p.evaluate(readProjects, pid);
    if (list) out[label].list = list;
    const search = await p.$('.omp-admin-search');
    if (search) {
      const { whole, menu } = await p.evaluate(readAdmin);
      await search.fill(/projects/.test(path) ? title : username); await p.waitForTimeout(300);
      const { rows, first } = await p.evaluate(readAdmin);
      out[label].admin = { whole, menu, found: rows, first: first && first.replaceAll(username, '<user>') };
    }
    out[label].errors = errors;
  };
  for (const r of ['/', '/login', '/tos', '/privacy', '/help', '/projects/list', '/me', '/admin']) await visit('anon ' + r, r);
  await loginWithPassword(p);
  pid = await p.evaluate(() => new Promise(r => Meteor.call('createProject', (e, x) => r(x))));
  await p.evaluate(([id, to]) => Meteor.callAsync('updateProjectFields', id, { title: { from: 'Title...', to } }), [pid, title]);
  for (const r of ['/', '/tos', '/privacy', '/help', '/projects/list', '/me', '/admin', '/admin?tab=projects', '/admin?tab=settings', '/projects/' + pid]) await visit('user ' + r.replace(pid, '<pid>'), r);
  for (const [method, id] of [['deleteProject', pid], ['deleteUser', userId]]) {
    const error = await p.evaluate(([m, id]) => new Promise(r => Meteor.call(m, id, e => r(e ? e.message : null))), [method, id]);
    if (error) throw new Error(method + ': ' + error);
  }
  for (const k in out) out[k].url = out[k].url.replace(pid, '<pid>');
  require('fs').writeFileSync(process.argv[2], JSON.stringify(out, null, 1));
  console.log(Object.entries(out).map(([k, v]) => `${k}: ${v.url} ${v.text}${(v.tables || []).map(t => ` [${t.columns.length} columns, ${t.whole ? 'whole' : 'NOT WHOLE'}, ${t.row ? t.row.of : 'no row of this run'}]`).join('')} ${v.admin ? JSON.stringify(v.admin) : ''} ${v.errors.length ? 'ERR ' + v.errors.join('; ').slice(0, 100) : ''}`).join('\n'));
  await b.close(); process.exit(0);
})().catch(e => { console.error('FAIL', e); process.exit(1); });

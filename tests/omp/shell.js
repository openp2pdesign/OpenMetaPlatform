// Shared by the shell's scripts (shell-presence.js, shell-edit.js): two users on one project, and its Details form.
const { chromium } = require('playwright-core');
const H = require('./helpers.js');

const wait = ms => new Promise(r => setTimeout(r, ms));
// Waits until fn() is truthy, up to ms: { v: the last value, after: how long it took, or null }
// (after is at least 1)
const until = async (fn, ms = 5000, step = 100) => {
  const t0 = Date.now(); let v;
  for (;;) { v = await fn(); if (v) return { v, after: Math.max(1, Date.now() - t0) }; if (Date.now() - t0 > ms) return { v, after: null }; await wait(step); }
};
const call = (p, ...args) => p.evaluate(a => Meteor.callAsync(...a), args);
const field = name => '.omp-shell-form [data-field=' + name + ']';
const ITEM = { heading: 'title', description: 'description' };

// The report: check(name, ok, now) prints PASS or FAIL
const reporter = () => {
  const report = { base: H.base, cases: {} }; let failures = 0;
  return {
    report,
    check: (name, ok, now) => { if (!ok) failures++; report.cases[name] = { ok: !!ok, now }; console.log((ok ? 'PASS ' : 'FAIL ') + name + (now === undefined ? '' : '\n     ' + JSON.stringify(now))); },
    end: out => { report.failures = failures; if (out) require('fs').writeFileSync(out, JSON.stringify(report, null, 2)); console.log(failures ? failures + ' FAILED' : 'ALL PASS'); return failures ? 1 : 0; }
  };
};

// Two new users, A (the owner) and B (invited), each on the project's Overview
async function pair(b, prefix, pageErrors) {
  const t = Date.now().toString(36), names = [prefix + 'a' + t, prefix + 'b' + t];
  const [A, B] = await Promise.all(names.map(n => H.register(b, n)));
  for (const p of [A, B]) { await p.setViewportSize({ width: 1440, height: 900 }); if (pageErrors) { p.on('pageerror', e => pageErrors.push(String(e).slice(0, 200))); p.on('console', m => { if (/^Exception/.test(m.text())) pageErrors.push(m.text().slice(0, 200)); }); } }
  const pid = await call(A, 'createProject');
  await call(A, 'updateProjectFields', pid, { title: { from: 'Title...', to: 'Community garden' }, description: { from: 'Description...', to: 'A shared garden behind the library.' } });
  await call(A, 'updateInvitedUsersToProject', pid, [names[1]]);
  await Promise.all([A, B].map(p => openPage(p, pid)));
  return { A, B, nameA: names[0], nameB: names[1], pid };
}
const openPage = async (p, pid) => { await p.goto(H.base + '/projects/' + pid + '?view=overview', H.DOM_READY); await p.waitForSelector('[data-edit-field=title]', { timeout: 30000 }); await p.waitForTimeout(800); };
// Shows a view: with its link, in the sidebar, the tablet's rail or the phone's tabs; if it is in another section, the
// section's button first
const showView = async (p, id) => {
  const link = `[data-view=${id}] >> visible=true`;
  if (!(await p.$(link))) {
    const section = await p.evaluate(v => require('/imports/platform/shell/state.js').sections.find(s => s.views.some(x => x.id === v)).id, id);
    await p.click(`[data-section=${section}] >> visible=true`); await p.waitForTimeout(200);
  }
  await p.click(link);
};
// Selects "heading" (title and version) or "description" with its edit button
const openForm = async (p, item) => { await p.click('[data-edit-field=' + ITEM[item] + ']'); await p.waitForSelector(field(ITEM[item])); await p.waitForTimeout(300); };
const isOpen = async p => !!(await p.$('.omp-shell-form'));
// The marker of a field: outlined, and the labels under it
const markerOn = (p, name) => p.evaluate(s => {
  const input = document.querySelector(s); if (!input) return null;
  return { outlined: input.classList.contains('omp-presence-editing'), labels: [...input.parentNode.querySelectorAll('.omp-presence-label')].map(l => l.textContent.trim()) };
}, field(name));
const launch = () => chromium.launch({ channel: 'chrome' });

module.exports = { ...H, wait, until, call, field, reporter, pair, openPage, showView, openForm, isOpen, markerOn, launch };

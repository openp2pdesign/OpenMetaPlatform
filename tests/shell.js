// The shell (app/imports/platform/shell/), with a product that has "layout": "shell"; with another it only checks
// that the project page has nothing of it. At 1440, 1024 and 390px: the views, ?view=, the panel (column, drawer,
// bottom sheet), the chat in the Chat tab (the dot, what is read, the draft: two users), the edit buttons, touch targets.
// Ends with ALL PASS. Screenshots: shell-<width>-<what>.png in SCREENSHOTS.
const path = require('path');
const { chromium } = require('playwright-core');
const H = require('omp/shell.js');

const isShell = H.usesShell;
let failures = 0;
const check = (what, ok, more = '') => { if (!ok) failures++; console.log((ok ? 'ok    ' : 'FAIL  ') + what + (more ? ': ' + more : '')); };
const end = () => { console.log(failures ? failures + ' FAILED' : 'ALL PASS'); process.exit(failures ? 1 : 0); };
const method = (p, ...args) => p.evaluate(a => Meteor.callAsync(...a), args);
const visible = (p, selector) => p.evaluate(s => {
  const e = document.querySelector(s); if (!e) return false;
  const r = e.getBoundingClientRect(), c = getComputedStyle(e);
  return c.visibility === 'visible' && c.display !== 'none' && r.width > 0 && r.left < innerWidth && r.top < innerHeight;
}, selector);
const open = async (p, url) => { await p.goto(H.base + url); await p.waitForSelector('#omp-shell-panel', { state: 'attached', timeout: 20000 }); await p.waitForTimeout(1200); };

(async () => {
  const b = await chromium.launch({ channel: 'chrome' });
  const stamp = Date.now();
  const names = ['shella' + stamp, 'shellb' + stamp];
  const [A, B] = await Promise.all(names.map(n => H.register(b, n)));
  await method(A, 'createProject'); await A.goto(H.base + '/projects/list'); await A.waitForTimeout(2000);
  const M = await H.mongodb().MongoClient.connect(H.mongoUrl); const db = M.db();
  const project = await db.collection('projects').findOne({ createdByID: await A.evaluate(() => Meteor.userId()) });
  const id = project._id; const page = '/projects/' + id;
  await method(A, 'editProjectField', id, 'title', 'Community garden'); await method(A, 'editProjectField', id, 'description', 'A shared garden behind the library: beds, tools, and a rota for watering.');
  await method(A, 'updateInvitedUsersToProject', id, [names[1]]);
  const token = await A.evaluate(() => localStorage.getItem('Meteor.loginToken'));
  if (!isShell) {
    await A.goto(H.base + page); await A.waitForTimeout(3000);
    check('no shell on the project page', !(await A.$('[class*="omp-shell"]')) && !!(await A.$('.navbar')));
    check('no shell in the CSS', await A.evaluate(() => ![...document.styleSheets].some(s => { try { return [...s.cssRules].some(r => r.cssText.includes('.omp-shell-page')); } catch (e) { return false; } })));
    await b.close(); await M.close(); end();
  }
  await Promise.all([['1440', 900], ['1024', 768], ['390', 844]].map(async ([name, height]) => {
    const phone = name === '390', desktop = name === '1440';
    const c = await b.newContext({ viewport: { width: Number(name), height }, hasTouch: phone, isMobile: phone });
    const p = await c.newPage(); const errors = []; p.on('pageerror', e => errors.push(e.message));
    const shot = what => p.screenshot({ path: path.join(H.screenshotsDir, `shell-${name}-${what}.png`) });
    const is = (what, ok, more) => check(name + ' ' + what, ok, more);
    await p.goto(H.base + '/'); await H.loginWithToken(p, token);
    await open(p, page);
    const opener = phone ? '.omp-shell-panel-button' : '.omp-shell-panel-toggle';
    is('without a view in the address: the Overview', !!(await p.$('#view-overview')));
    const other = await p.evaluate(() => { const { views } = require('/imports/platform/shell/state.js'); const v = views[1]; return [v.id, v.slug]; });
    await open(p, page + '?view=' + other[1]); is('an address with a view opens it', !!(await p.$('#' + other[0])) && !(await p.$('#view-overview')), other[1]); await open(p, page);
    is('no sideways scroll', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    is('panel ' + (desktop ? 'shown' : 'closed'), await visible(p, '#omp-shell-panel') === desktop); await shot('closed');
    if (!desktop) { await p.click(opener); await p.waitForTimeout(200); is('panel opens', await visible(p, '#omp-shell-panel')); await shot('panel-details'); }
    await p.click('[data-panel-tab=chat]'); await p.waitForTimeout(800);
    const gap = await p.evaluate(() => { const [d, q] = ['.omp-chat-dock', '.omp-shell-panel-body'].map(s => document.querySelector(s).getBoundingClientRect()); return ['left', 'top', 'right', 'bottom'].map(k => Math.round(d[k] - q[k])); });
    is('the chat dock fills the Chat tab', await visible(p, '.omp-chat-dock') && gap.every(x => Math.abs(x) <= 1), gap.join(' ')); await shot('panel-chat');
    await p.click('[data-panel-tab=details]'); await p.waitForTimeout(200); is('Details: the chat is not in the page', !(await p.$('.omp-chat-dock, .simple-chat')));
    if (desktop) {
      await p.click('.omp-shell-close'); await p.waitForTimeout(200); is('the panel closes, the focus is on what opens it', !(await visible(p, '#omp-shell-panel')) && await p.evaluate(() => document.activeElement.getAttribute('data-open-panel') === 'details')); await shot('panel-folded');
      await p.click('.omp-shell-rail [data-open-panel=chat]'); await p.waitForTimeout(400); is('a button of the narrow bar opens it on its tab', await visible(p, '.omp-chat-dock') && await p.evaluate(() => document.activeElement.getAttribute('data-panel-tab') === 'chat')); await p.click('[data-panel-tab=details]');
    }
    if (!desktop) {
      await p.keyboard.press('Escape'); await p.waitForTimeout(200);
      is('Escape closes it, the focus goes back', !(await visible(p, '#omp-shell-panel')) && await p.evaluate(s => document.activeElement === document.querySelector(s), opener));
      await p.click(opener); await p.waitForTimeout(200);
      if (phone) { await p.mouse.click(5, 100); await p.waitForTimeout(200); is('a click on the dimmed page closes the sheet', !(await visible(p, '#omp-shell-panel'))); }
      else {
        is('drawer: the page is not dimmed', !(await visible(p, '.omp-shell-backdrop')));
        await H.showView(p, 'view-versions'); await p.waitForSelector('#view-versions', { timeout: 5000 }).catch(() => {});
        is('drawer: the page is clickable, the drawer stays', !!(await p.$('#view-versions')) && await visible(p, '#omp-shell-panel')); await p.keyboard.press('Escape');
      }
    }
    await H.showView(p, 'view-overview'); await p.waitForTimeout(800);
    is('Overview: address, chart', new URL(p.url()).searchParams.get('view') === 'overview' && !!(await p.$('.omp-shell-activity canvas'))); await shot('overview');
    const drawn = await p.evaluate(() => {
      // A colour as drawn (computed styles may be written oklch(...))
      const x2d = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
      const n = c => { x2d.fillStyle = c; x2d.fillRect(0, 0, 1, 1); return [...x2d.getImageData(0, 0, 1, 1).data].slice(0, 3); }, css = (s, k) => getComputedStyle(document.querySelector(s))[k];
      const lum = c => n(c).map(x => x / 255).map(x => x <= .03928 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4).reduce((t, x, i) => t + x * [.2126, .7152, .0722][i], 0);
      const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + .05) / (y + .05); };
      const box = document.querySelector('.omp-shell-activity').getBoundingClientRect();
      const on = e => ({ white: [e, e + ' .omp-icon'].every(s => ratio(css(s, 'color'), 'rgb(255, 255, 255)') < 1.01), ratio: ratio(css(e, 'backgroundColor'), css(e, 'color')) });
      return { edit: on('.omp-shell-main .omp-edit-button'), discuss: on('.omp-shell-main .omp-discuss-button'), chart: [box.width, box.height].map(Math.round) };
    });
    // White text on the edit colour is below 4.5:1 by the author's decision (contract, section 4)
    is('edit and discuss buttons: white on them, at least 3:1 and 4.5:1', drawn.edit.white && drawn.discuss.white && drawn.edit.ratio >= 3 && drawn.discuss.ratio >= 4.5, drawn.edit.ratio.toFixed(2) + ' / ' + drawn.discuss.ratio.toFixed(2));
    await p.waitForFunction(() => { const c = require('echarts/core').getInstanceByDom(document.querySelector('.omp-shell-activity')); return c && (c.getOption().series || []).some(s => s.data.length); }, null, { timeout: 8000 }).catch(() => {});
    is('chart: bars (more in shell-pages.js)', await p.evaluate(() => require('echarts/core').getInstanceByDom(document.querySelector('.omp-shell-activity')).getOption().series.every(s => s.type === 'bar')));
    is('chart: about a quarter of its width high', drawn.chart[1] <= Math.max(150, drawn.chart[0] / 4 + 1), drawn.chart.join('x'));
    await p.reload(); await p.waitForSelector('#view-overview', { timeout: 15000 }).catch(() => {}); is('a reload keeps the view', !!(await p.$('#view-overview'))); await p.waitForTimeout(800);
    if (phone) {
      const small = await p.evaluate(() => {
        // What takes a touch: the element's box, or its ::after where that is larger
        const size = e => { const r = e.getBoundingClientRect(), a = getComputedStyle(e, '::after'); const grow = a.position === 'absolute' && a.content !== 'none' ? -2 * parseFloat(a.top) : 0; return [r.width + grow, r.height + grow]; };
        return [...document.querySelectorAll('.omp-shell button, .omp-shell a, .omp-shell summary')].filter(e => e.checkVisibility({ visibilityProperty: true, contentVisibilityAuto: true }) && !e.closest('details:not([open]) ul') && size(e).some(x => x < 43.5)).map(e => e.className + ' ' + size(e).map(Math.round).join('x'));
      });
      is('touch targets of at least 44px', !small.length, small.join(' | '));
    }
    await H.showView(p, 'view-versions');
    await p.waitForSelector('#view-versions', { timeout: 5000 }).catch(() => {}); is('Versions', !!(await p.$('#view-versions'))); await p.waitForTimeout(500);
    is('a long view scrolls inside the window', await p.evaluate(() => { const m = document.querySelector('.omp-shell-main'); return m.scrollHeight > m.clientHeight && m.getBoundingClientRect().bottom <= innerHeight + 1; })); await shot('versions');
    await p.click('.omp-shell-account summary'); await p.waitForTimeout(300); is('account menu', await visible(p, '.omp-shell-signout')); await shot('account'); await p.keyboard.press('Escape');
    await H.showView(p, 'view-overview'); await p.click('[data-edit-field=title]'); await p.waitForSelector('.omp-shell-form', { timeout: 5000 }).catch(() => {}); await p.waitForTimeout(500);
    is('the edit button opens the form in the Details tab, no modal (more in shell-edit.js)', await visible(p, '.omp-shell-form') && !(await p.$('.modal')));
    is('no page errors', !errors.length, errors.join(' | ')); await c.close();
  }));
  // The chat, two users (more in shell-chat-dock.js): the dot, no message read while hidden, the draft
  await Promise.all([open(A, page), open(B, page)]);
  check('who is here: both', (await A.$$('.omp-shell-header .omp-presence-user')).length === 2);
  const text = 'Shall we water on Sunday?';
  const readByA = async () => (((await db.collection('simpleChats').findOne({ message: text, roomId: id + '-project' })) || {}).viewedBy || []).includes(names[0]);
  const dot = p => p.$eval('[data-panel-tab=chat] .omp-shell-dot', e => e.textContent.trim()).catch(() => null);
  check('no messages: no dot', await dot(A) === null);
  await B.click('[data-panel-tab=chat]'); await B.waitForSelector('.omp-chat-panel #simple-chat-message'); await B.fill('.omp-chat-panel #simple-chat-message', text); await B.click('.omp-chat-panel #message-send');
  await A.waitForSelector('[data-panel-tab=chat] .omp-shell-dot', { timeout: 5000 }).catch(() => {}); await A.waitForTimeout(1500);
  check('Chat tab closed: the dot is on, with a text for screen readers', await dot(A) === 'New messages', String(await dot(A)));
  check('Chat tab closed: the message is not marked as read', !(await readByA()));
  await A.click('[data-panel-tab=chat]'); await A.waitForSelector('[data-panel-tab=chat] .omp-shell-dot', { state: 'detached', timeout: 5000 }).catch(() => {}); await A.waitForTimeout(800);
  check('Chat tab open: the dot is off, the message is marked as read', await dot(A) === null && await readByA());
  await A.waitForSelector('.omp-chat-panel #simple-chat-message'); await A.click('.omp-chat-panel #simple-chat-message'); await A.keyboard.type('Sunday is fi');
  await A.click('[data-panel-tab=details]'); await A.waitForTimeout(300); await A.click('[data-panel-tab=chat]'); await A.waitForTimeout(800);
  check('the draft is kept when the tab changes', await A.$eval('.omp-chat-panel #simple-chat-message', e => e.value).catch(() => null) === 'Sunday is fi');
  await A.fill('.omp-chat-panel #simple-chat-message', ''); await A.waitForTimeout(200);
  await b.close(); await M.close();
  end();
})().catch(e => { console.error(e); process.exit(1); });

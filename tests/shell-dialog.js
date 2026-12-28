// The shell's panel with the keyboard (imports/platform/shell/project.js, keyboard.js), one user. PASS/FAIL per case,
// ends with ALL PASS. The parts run at the same time, each with its own new user.
// Usage: BASE=http://localhost:3100 tests/run shell-dialog.js [out.json]   (a dev database: it signs users up)
// - 390px: the sheet is a dialog, the page behind it is inert, Tab and Shift+Tab stay inside, Escape closes it and the
//   focus goes back to what opened it, also in a browser that doesn't focus a button one clicks (Safari); Escape on a
//   question is Stay; the confirmation of a delete, over it, is still usable (with a product that has itemForms);
// - 1024px: the drawer is not a dialog, the page beside it is in use, Escape closes it;
// - the on-screen keyboard (simulated: a smaller visualViewport): the field and Save are in what is left to see, also
//   with a long text; the panel doesn't move when the field loses the focus, and does when the keyboard goes.
// What it can't show: a real phone's keyboard. Screenshots: shell-keyboard-<width>.png.
const path = require('path');
const T = require('./omp/shell.js');
const { wait, until, field, openForm } = T;
if (!T.usesShell) { console.log('This product does not use the shell'); process.exit(1); }

(async () => {
  const b = await T.launch(); const { check, end } = T.reporter(); const pageErrors = [];
  const D = field('description'), F = field('title'), PANEL = '#omp-shell-panel';
  const one = async (prefix, w, h) => { const r = await T.pair(b, prefix, pageErrors); await r.B.context().close(); await r.A.setViewportSize({ width: w, height: h }); await wait(400); return r; };
  const shown = p => p.isVisible(PANEL), closed = p => until(async () => !(await shown(p)), 3000);
  const inert = p => p.evaluate(() => ['.omp-shell-header', '.omp-shell-main', '.omp-shell-views', '.omp-shell-bar'].map(s => document.querySelector(s).inert));
  const role = p => p.$eval(PANEL, e => [e.getAttribute('role'), e.getAttribute('aria-modal'), e.getAttribute('aria-label')].join());
  const inside = p => p.evaluate(s => document.querySelector(s).contains(document.activeElement), PANEL);
  const active = p => p.evaluate(() => { const e = document.activeElement; return e.getAttribute('data-edit-field') || e.className || e.tagName; });
  const walk = async (p, key, n) => { const seen = new Set(); let out = 0; for (let i = 0; i < n; i++) { await p.keyboard.press(key); if (!(await inside(p))) out++; seen.add(await p.evaluate(() => document.activeElement.className + (document.activeElement.dataset.field || document.activeElement.dataset.panelTab || ''))); } return { out, stops: seen.size }; };

  const sheet = async () => {
    const { A } = await one('sdp', 390, 844);
    check('sheet closed: no dialog, nothing inert', await role(A) === ',,Panel' && (await inert(A)).every(x => !x), await role(A));
    await openForm(A, 'heading');
    check('sheet open: a modal dialog with a name; the header, the page and the bar are inert', await role(A) === 'dialog,true,Panel' && (await inert(A)).every(Boolean), [await role(A), await inert(A)]);
    const on = await walk(A, 'Tab', 24), back = await walk(A, 'Shift+Tab', 24);
    check('Tab and Shift+Tab go round inside it', !on.out && !back.out && on.stops >= 8 && back.stops >= 8, { on, back });
    await A.keyboard.press('Escape');
    check('Escape closes it; the focus is on the edit button; nothing inert', (await closed(A)).after !== null && await active(A) === 'title' && (await inert(A)).every(x => !x) && await role(A) === ',,Panel', await active(A));
    // As Safari does: the click doesn't focus the button
    await A.evaluate(() => { document.activeElement.blur(); document.addEventListener('mousedown', e => e.preventDefault(), true); });
    await openForm(A, 'description'); await A.keyboard.press('Escape'); await closed(A);
    check('without a focus on the clicked button (Safari): the focus goes back to it all the same', await active(A) === 'description', await active(A));
    await openForm(A, 'heading'); await A.fill(F, 'x'); await A.click('.omp-shell-cancel'); await until(() => A.isVisible('.omp-shell-ask')); const saves = (await A.$$eval('.omp-shell-save', e => e.filter(x => x.checkVisibility()).length)); check('the question shows one Save only', saves === 1, saves); await A.keyboard.press('Escape'); await wait(300);
    check('Escape on the question is Stay: the sheet is open, the text is there', await shown(A) && !(await A.isVisible('.omp-shell-ask')) && await A.inputValue(F) === 'x');
    await A.click('.omp-shell-cancel'); await A.click('.omp-shell-ask-discard');
    check('the form done: the sheet closes, the focus is back on the edit button', (await closed(A)).after !== null && (await until(async () => await active(A) === 'title', 2000)).after !== null, await active(A));
    // (items with a form in the Details tab: a product may edit its items in modals instead)
    const kind = await A.evaluate(() => Object.keys(require('/client/product.js').projectPage.itemForms || {})[0]);
    if (kind) {
      const nav = await A.$('.omp-shell-bar [data-view]:not([data-view=view-overview])'); await nav.click(); await A.waitForSelector('[data-add-item]'); await A.click('[data-add-item]'); await A.waitForSelector(F); await A.fill(F, 'One'); await A.click('.omp-shell-save'); await closed(A); await A.waitForSelector('[data-edit-item]');
      await A.click('[data-edit-item]'); await A.click('.omp-shell-delete'); await A.waitForSelector('.omp-shell-confirm.show'); await wait(500); await A.keyboard.press('Tab'); await A.keyboard.press('Tab');
      check('deleting: the confirmation over the sheet has the focus', await A.evaluate(() => document.querySelector('.omp-shell-confirm').contains(document.activeElement))); await A.click('.omp-shell-confirm-delete');
      check('deleted: the sheet closes, the page is in use again', (await closed(A)).after !== null && (await inert(A)).every(x => !x) && (await until(async () => !(await A.$('[data-edit-item]')))).after !== null);
    }
    await A.context().close();
  };

  const drawer = async () => {
    const { A } = await one('sdt', 1024, 768); await openForm(A, 'heading');
    check('drawer: not a dialog, nothing inert', await role(A) === ',,Panel' && (await inert(A)).every(x => !x), await role(A));
    await A.click('.omp-shell-views [data-view=view-versions]'); await A.waitForSelector('#view-versions');
    check('drawer: the page beside it is in use', await shown(A)); await A.click('.omp-shell-views [data-view=view-overview]'); await A.focus(F); await A.keyboard.press('Escape');
    check('Escape closes the drawer', (await closed(A)).after !== null); await A.context().close();
  };

  const keyboard = async (w, h, covered) => {
    const { A, pid } = await one('sdk' + w, w, h);
    await A.addInitScript(() => { const v = new EventTarget(); Object.assign(v, { width: innerWidth, height: innerHeight, offsetTop: 0, offsetLeft: 0, scale: 1 }); window.fakeView = v; Object.defineProperty(window, 'visualViewport', { value: v }); });
    await T.openPage(A, pid); const view = (height, offsetTop) => A.evaluate(([y, t]) => { fakeView.height = y; fakeView.offsetTop = t; fakeView.dispatchEvent(new Event('resize')); }, [height, offsetTop]);
    const left = h - covered, top = 60;
    const seen = s => A.$eval(s, (e, [t, y]) => { const r = e.getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom), ok: r.top >= t && r.bottom <= t + y && r.height > 20 }; }, [top, left]);
    await openForm(A, 'description'); await A.fill(D, 'A long text.\n'.repeat(60)); await A.focus(D); await A.waitForTimeout(100); await view(left, top); await wait(300);
    const at = [await seen(D), await seen('.omp-shell-form [data-form-save]')];
    check(w + ': the keyboard open: the field and Save are in sight', at.every(x => x.ok), at); await A.screenshot({ path: path.join(T.screenshotsDir, 'shell-keyboard-' + w + '.png'), clip: { x: 0, y: top, width: w, height: left } });
    const box = () => A.$eval(PANEL, e => JSON.stringify(e.getBoundingClientRect())); const before = await box(); await A.evaluate(() => document.activeElement.blur()); await wait(200);
    check(w + ': the field loses the focus: nothing moves (a tap on Save reaches it)', await box() === before); await view(h, 0); await wait(200);
    check(w + ': the keyboard closed: the panel is as before', !(await A.evaluate(() => document.documentElement.classList.contains('omp-shell-keyboard'))) && await A.$eval(PANEL, e => Math.round(e.getBoundingClientRect().bottom) === innerHeight));
    await A.click('.omp-shell-cancel'); await A.click('.omp-shell-ask-discard'); await openForm(A, 'heading'); await A.focus(field('release')); await view(left, top); await wait(300); const two = [await seen(field('release')), await seen('.omp-shell-form [data-form-save]')];
    check(w + ': title and version: the same', two.every(x => x.ok), two); await A.context().close();
  };

  await Promise.all([sheet(), drawer(), keyboard(390, 844, 390), keyboard(1024, 768, 400)]);
  check('no page errors', !pageErrors.length, pageErrors.slice(0, 5));
  await b.close(); process.exit(end(process.argv[2]));
})().catch(e => { console.error(e); console.log('ERROR'); process.exit(1); });

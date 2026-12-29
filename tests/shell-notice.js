// The buttons of the notice under a field that someone else changed ("Use theirs" / "Keep mine", "Take theirs" / "Save
// mine instead"; client/lib/form_session.js), pressed as a person does: down, 100 ms, up. PASS/FAIL per case, ends with
// ALL PASS. Three pairs of users at once: A edits the description, with the mouse, a finger (on a phone's page) or the
// keyboard, and B saves it meanwhile.
// Usage: BASE=http://localhost:3100 tests/run shell-notice.js [out.json]   (a dev database: it signs users up)
// - the first press chooses, also in a field A is in and did not change;
// - the notice is drawn again only when something in it changes: not when A leaves the field, nor when B saves another;
// - B's value changes while the button is down: nothing is chosen, the new value is shown, and the next press takes it;
//   the same if B takes the change back and the notice goes: the finger does not press what comes under it;
// - what moves the buttons waits for the end of the press: Save and Cancel, when the notice above them goes because A left
//   the field; the notice's own buttons, when "B is editing this now" above them goes.
const T = require('./omp/shell.js');
const { wait, until, call, field, openForm } = T;
if (!T.usesShell) { console.log('This product does not use the shell'); process.exit(1); }
const PRESS_MS = 100;
const F = field('description');
const USE = '.omp-form-use-theirs', KEEP = '.omp-form-keep-mine', TAKE = '.omp-form-take-theirs', MINE = '.omp-form-save-mine';
const SAVE = '.omp-shell-form [data-form-save]', CANCEL = '.omp-shell-cancel';

// One press: down(page, selector), then up(). `during` runs while it is down
const center = async (p, s) => {
  await p.locator(s).scrollIntoViewIfNeeded(); const r = await p.locator(s).boundingBox();
  return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
};
const press = {
  mouse: async (p, s, during = () => wait(PRESS_MS)) => {
    const { x, y } = await center(p, s); await p.mouse.move(x, y); await p.mouse.down(); await during(); await p.mouse.up();
  },
  touch: async (p, s, during = () => wait(PRESS_MS)) => {
    const { x, y } = await center(p, s); const cdp = await p.context().newCDPSession(p);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); await during();
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await cdp.detach();
  },
  // From the field with Tab, as many times as there are buttons on the way (if the focus is lost, the press is too); then
  // the space bar (a button is pressed when it comes up)
  keyboard: async (p, s, during = () => wait(PRESS_MS)) => {
    for (let i = s === USE || s === MINE ? 1 : 2; i; i--) { await p.keyboard.press('Tab'); await wait(PRESS_MS); }
    await p.keyboard.down('Space'); await during(); await p.keyboard.up('Space');
  }
};

(async () => {
  const b = await T.launch(); const { check, end } = T.reporter(); const pageErrors = [];
  const run = async how => {
    const { A, B, nameA, pid } = await T.pair(b, 'spn' + how[0], pageErrors);
    const phone = how === 'touch' && await T.login(b, nameA, async b => (await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })).newPage());
    if (phone) {
      phone.on('pageerror', e => pageErrors.push(String(e).slice(0, 200)));
      await phone.goto(T.base + '/projects/' + pid + '?view=overview', T.DOM_READY); await phone.waitForSelector('[data-edit-field=title]', { timeout: 30000 }); await wait(800);
    }

    const now = () => B.evaluate(pid => Package['mongo'] && Meteor.connection._mongo_livedata_collections.projects.findOne(pid), pid);
    const saveB = async (to, name = 'description') => {
      const from = (await now())[name]; const r = await call(B, 'updateProjectFields', pid, { [name]: { from, to } });
      if (r.status !== 'ok') throw new Error('B could not save: ' + JSON.stringify(r)); await until(async () => (await now())[name] === to);
    };
    const theirs = p => p.$eval('.omp-shell-form .omp-form-theirs', e => e.textContent).catch(() => null);
    const shows = (p, value) => until(async () => (await theirs(p)) === value, 5000, 20);
    const value = p => p.inputValue(F);
    const pressed = (p, s) => p.evaluate(s => { const e = document.querySelector(s); if (e) e.click(); }, s);
    let n = 0;
    // A has the form open and is in the field (typed: with a text of A's own), and the notice shows B's value
    // (A press only if the button is there, in one step: after a save the form closes with the server's answer, which comes
    // after the stored value)
    const setUp = async (p, typed = true) => {
      if (await T.isOpen(p)) { await pressed(p, CANCEL); await wait(200); await pressed(p, '.omp-shell-ask-discard'); await until(async () => !(await T.isOpen(p))); await wait(500); }
      n++; await openForm(p, 'description'); await p.focus(F); const before = await value(p); const mine = typed ? 'A writes ' + n : before; if (typed) await p.fill(F, mine);
      const his = 'B saved ' + n; await saveB(his); await shows(p, his); await wait(100);
      return { mine, his, before };
    };
    // What the form is about to save: nothing (B's value taken), or A's text over B's
    const state = async p => (await T.isOpen(p)) ? { value: await value(p), notice: await theirs(p) } : 'the form closed';
    const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

    {
      const p = phone || A, go = press[how];
      for (const typed of [true, false]) {
        const field = typed ? 'a field A changed' : 'a field A is in and did not change';
        let s = await setUp(p, typed); await go(p, USE); await wait(300); let r = await state(p);
        check(how + ', ' + field + ': the first press on "Use theirs" works', eq(r, { value: s.his, notice: null }), r);
        s = await setUp(p, typed); await go(p, KEEP); await wait(300); r = await state(p);
        check(how + ', ' + field + ': the first press on "Keep mine" works', eq(r, { value: s.mine, notice: null }), r);
        await pressed(p, SAVE);
        const stored = await until(async () => (await now()).description === s.mine, 3000);
        check(how + ', ' + field + ': "Keep mine", then Save stores A\'s value', !!stored.after, (await now()).description);
      }
      for (const [button, name] of [[USE, 'Use theirs'], [KEEP, 'Keep mine']]) {
        const s = await setUp(p); const newer = s.his + ', and again';
        await go(p, button, async () => { await wait(50); await saveB(newer); await shows(p, newer); await wait(50); });
        await wait(300); let r = await state(p);
        check(how + ': B\'s value changes while "' + name + '" is down: nothing is chosen, the new value is shown', eq(r, { value: s.mine, notice: newer }), r);
        if (how === 'keyboard') await p.focus(F);
        if (await theirs(p)) await go(p, button);
        await wait(300); r = await state(p);
        check(how + ': the next press on "' + name + '" works, with the new value', eq(r, { value: button === USE ? newer : s.mine, notice: null }), r);
      }
      {
        const s = await setUp(p);
        await go(p, USE, async () => { await wait(50); await saveB(s.before); await until(async () => !(await theirs(p)), 5000, 20); await wait(50); }); await wait(500);
        const r = { open: await T.isOpen(p), value: await T.isOpen(p) && await value(p), asks: !!(await p.$('.omp-shell-ask')), stored: (await now()).description };
        check(how + ': B takes the change back while "Use theirs" is down: nothing is chosen nor pressed', eq(r, { open: true, value: s.mine, asks: false, stored: s.before }), r);
      }
      {
        // A's save reaches the server before B's value reaches A
        const conflict = async () => {
          const s = await setUp(p); await p.evaluate(s => document.querySelector(s).click(), KEEP);
          await p.evaluate(() => Meteor.disconnect()); const his = s.his + ', first'; await saveB(his);
          await p.evaluate(s => { document.querySelector(s).click(); Meteor.reconnect(); }, SAVE);
          await p.waitForSelector(TAKE, { timeout: 10000 }); await wait(500); await p.focus(F); await wait(200);
          return { mine: s.mine, his };
        };
        let s = await conflict(); await go(p, TAKE); await wait(300); const r = await state(p);
        check(how + ': a conflict, the first press on "Take theirs" works', eq(r, { value: s.his, notice: null }), r);
        s = await conflict(); await go(p, MINE); const stored = await until(async () => (await now()).description === s.mine, 3000);
        check(how + ': a conflict, the first press on "Save mine instead" works', !!stored.after, (await now()).description);
      }
      if (how !== 'keyboard') {
        // "B is editing this now" is above the notice: when it goes, the notice moves up
        const s = await setUp(p); await openForm(B, 'description'); await B.focus(F);
        const on = await until(async () => (await T.markerOn(p, 'description')).outlined); await wait(200);
        await go(p, USE, async () => { await wait(50); await B.click(CANCEL); await wait(500); });
        await wait(300); const chosen = await state(p); const off = await until(async () => { const m = await T.markerOn(p, 'description'); return !m.outlined && !m.labels.length; }, 3000);
        check(how + ': the first press works when "B is editing this now" goes meanwhile, and the marker goes after it', !!on.after && eq(chosen, { value: s.his, notice: null }) && !!off.after, { chosen, off: off.after });
        await setUp(p, false); await go(p, CANCEL); let r = await until(async () => !(await T.isOpen(p)), 1500);
        check(how + ': the first press on Cancel works when the notice above it goes', !!r.after);
        await setUp(p, false); await go(p, SAVE); r = await until(async () => !(await T.isOpen(p)), 1500);
        check(how + ': the first press on Save works when the notice above it goes', !!r.after);
      }
    }

    if (how === 'mouse') {
      const s = await setUp(A);
      await A.evaluate(s => { window.kept = document.querySelector(s); }, USE);
      const same = () => A.evaluate(s => document.querySelector(s) === window.kept, USE);
      await A.focus('#omp-shell-form-title'); await wait(300); const left = await same();
      await saveB('0.' + n + '.1', 'release'); await wait(500);
      check('the notice is not drawn again when A leaves the field, nor when B saves another field', left && await same(), { left, other: await same() });
      await A.focus(F); await saveB(s.his + ', newer'); const r = await shows(A, s.his + ', newer');
      check('it is drawn again when B\'s value changes', !!r.after && !(await same()));
    }
    if (how === 'keyboard') {
      // A in the field, unchanged, goes to the notice and then elsewhere: the field follows B, as when A leaves it
      const s = await setUp(A, false); await A.keyboard.press('Tab'); await wait(300); const kept = await state(A);
      await A.focus('#omp-shell-form-title'); await wait(300); const r = await state(A);
      check('an unchanged field waits while A is on the notice\'s buttons, and follows B when A goes elsewhere', eq(kept, { value: s.before, notice: s.his }) && eq(r, { value: s.his, notice: null }), { kept, r });
    }
  };
  await Promise.all(Object.keys(press).map(run));
  check('no page errors', !pageErrors.length, pageErrors.slice(0, 5));
  await b.close(); process.exit(end(process.argv[2]));
})().catch(e => { console.error(e); console.log('ERROR'); process.exit(1); });

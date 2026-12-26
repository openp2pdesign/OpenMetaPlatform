// Shared by the platform's scripts and the products' (tests/app/ in a product: `require('omp/helpers.js')`, with
// tests/run or checkpoint.sh, which put tests/ and tests/node_modules on NODE_PATH).
// The dev user: an admin with the password below (ADMIN_USER, default tester1; PASSWORD, default Passw0rd!x). Every
// user the scripts register gets the same password.
const fs = require('fs');
const os = require('os');
const path = require('path');
const env = require('./env.js');

const adminUser = process.env.ADMIN_USER || 'tester1';
const password = process.env.PASSWORD || 'Passw0rd!x';

// The MongoDB driver: Meteor's own copy (~/.meteor/packages/npm-mongo/<version>/npm/node_modules/mongodb), so the
// tests install no driver of their own. MONGODB_DRIVER: the path of another one. 4.17.2 if Meteor has it (the
// scripts were written with it), or else the newest.
function mongodb() {
  if (process.env.MONGODB_DRIVER) return require(path.resolve(process.env.MONGODB_DRIVER));
  const dir = path.join(os.homedir(), '.meteor/packages/npm-mongo');
  const versions = fs.existsSync(dir) ? fs.readdirSync(dir).filter(v => fs.existsSync(path.join(dir, v, 'npm/node_modules/mongodb'))) : [];
  if (!versions.length) throw new Error('no MongoDB driver in ' + dir + ' (run the app once with meteor run, or set MONGODB_DRIVER)');
  const num = v => v.split(/[.+_-]/).map(Number);
  versions.sort((a, b) => { const x = num(a), y = num(b); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i]; return 0; });
  const version = versions.includes('4.17.2') ? '4.17.2' : versions[versions.length - 1];
  return require(path.join(dir, version, 'npm/node_modules/mongodb'));
}

// A new page in a new browser context (cookies and local storage of its own: one user per context)
const newPage = async b => (await b.newContext()).newPage();

// Waits until Meteor has started on the page and is connected to the server, however long the bundle takes to load
// (up to `timeout` ms). Before anything that uses Meteor in the page: never a fixed time after goto().
// It does not wait for the page's "load" event, nor do the helpers' goto() (DOM_READY): the icon font's stylesheet comes
// from a CDN (natestrauser:font-awesome), and when that connection stalls "load" never comes, though the page works:
// goto() then fails after 30 seconds.
const DOM_READY = { waitUntil: 'domcontentloaded' };
const ready = (p, timeout = 60000) => p.waitForFunction(() => {
  const M = window.Meteor; return document.readyState !== 'loading' && !!M && !!M.status && M.status().connected && !!(window.Package || {})['accounts-password'];
}, null, { timeout });

// Signs up a new user through the sign-up form (its e-mail <name>@example.com, every other field "X"); returns the
// logged-in page. makePage: how to open the page (default newPage).
async function register(b, name, makePage = newPage) {
  const p = await makePage(b);
  await p.goto(env.base + '/login', DOM_READY); await p.click('#at-signUp'); await p.waitForSelector('#at-field-password_again');
  for (const id of await p.$$eval('.at-form input:not([type=hidden])', e => e.map(x => x.id))) {
    const f = id.replace('at-field-', '');
    await p.fill('#' + id, f.startsWith('password') ? password : f === 'email' ? name + '@example.com' : f === 'username' ? name : 'X');
  }
  await p.click('#at-btn'); await p.waitForURL('**/me', DOM_READY); await p.waitForTimeout(1000);
  return p;
}
// Signs up a new user and returns its id (its browser context is closed)
async function registerId(b, name) {
  const p = await register(b, name);
  const id = await p.evaluate(() => Meteor.userId()); await p.context().close(); return id;
}
// Logs a user in through the login form; returns the page
async function login(b, user, makePage = newPage) {
  const p = await makePage(b);
  await p.goto(env.base + '/login', DOM_READY); await p.waitForSelector('#at-field-username_and_email');
  await p.fill('#at-field-username_and_email', user); await p.fill('#at-field-password', password);
  await p.click('#at-btn'); await p.waitForURL('**/me', DOM_READY); await p.waitForTimeout(1000); return p;
}
// A logged-out page, once Meteor has started
async function anonymous(b) {
  const p = await newPage(b); await p.goto(env.base + '/', DOM_READY); await ready(p); return p;
}
// Logs the admin in on a page with Meteor.loginWithPassword (faster than the form), once Meteor has started
async function loginWithPassword(p, user = adminUser) {
  await ready(p);
  await p.evaluate(([u, pw]) => new Promise((r, j) => Meteor.loginWithPassword(u, pw, e => e ? j(e) : r())), [user, password]);
}
// The same with a login token (localStorage's Meteor.loginToken of a page of that user)
async function loginWithToken(p, token) {
  await ready(p);
  await p.evaluate(t => new Promise((r, j) => Meteor.loginWithToken(t, e => e ? j(e) : r())), token);
}

// Where scripts put their screenshots: SCREENSHOTS, or else tests/traces/screenshots/ (not in git); made if missing
const screenshotsDir = path.resolve(process.env.SCREENSHOTS || path.join(env.testsDir, 'traces/screenshots'));
fs.mkdirSync(screenshotsDir, { recursive: true });

// Whether the product in the slot uses the shell ("layout": "shell" in its product.json): another project page
const manifest = path.join(env.productDir, 'product.json');
const usesShell = fs.existsSync(manifest) && JSON.parse(fs.readFileSync(manifest, 'utf8')).layout === 'shell';

module.exports = { ...env, DOM_READY, usesShell, adminUser, password, mongodb, screenshotsDir, newPage, register, registerId, login, anonymous, ready, loginWithPassword, loginWithToken };

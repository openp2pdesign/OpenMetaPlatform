# Tests against the running app

The platform's checks of what only a running app shows: methods and their permissions, publications and who reads what, the chat, settings, the product's public files, every route. They drive a browser (Playwright, with your installed Chrome) and raw DDP connections, and read the app's MongoDB.

Without the app, `bin/check-product` checks the product in the slot (the contract, and the product's unit tests `tests/**/*.test.js`). The platform's own unit tests, no app either: `node --test tests/product-rules.test.js` (the rules for a product's stylesheets and for the views' names). This folder is the other half.

This folder is not part of the app: its `package.json` and `package-lock.json` are its own (`playwright-core`, a dev dependency), nothing here is in `app/package.json`, and the Docker build (context `app/`) never sees it.

## Run them

Once:

```
cd tests
meteor npm ci
```

Then start the app with a product in the slot (`bin/use-product`, `cd app && meteor run`) and, in another terminal, from the repo root:

```
tests/checkpoint.sh baseline        # on the code before your change: the reference run
# ... change the code ...
tests/checkpoint.sh my-change       # again: checks, and traces compared with baseline
tests/run permissions.js out.json   # one script (the platform's, or the product's tests/app/)
```

`checkpoint.sh` prints `OK` or `FAIL` per script, then `CHECKPOINT OK` or `CHECKPOINT FAILED` (exit code 1). `--against <label>` compares with another run than `baseline`.

What they need:

- **The dev user**: an admin `tester1` with the password `Passw0rd!x` (on a new database the first user who signs up becomes admin: sign up `tester1` first). Other names: `ADMIN_USER`, `PASSWORD`. The scripts sign up the other users they need (with the same password), so they leave users in the database: use a dev database, never a real one.
- **Where the app is** (`omp/env.js`): `BASE` (default `http://localhost:3000`), `MONGO_URL` (default: the dev database `meteor run` starts on the app's port + 1), `APP` (default this repo's `app/`), `PRODUCT_DIR` (default `$APP/imports/product`). A second app, for instance with the template on port 3100: `BASE=http://localhost:3100 tests/checkpoint.sh baseline` (from that checkout, or with `APP` and `PRODUCT_DIR` pointing at it).
- **Chrome** installed (Playwright uses it: `channel: 'chrome'`; nothing is downloaded), and the MongoDB driver that Meteor already has (`~/.meteor/packages/npm-mongo/`; `MONGODB_DRIVER` for another).
- **Node.js**: the `node` on the `PATH`, or else Meteor's.
- **`ANALYSIS_URL`**, for `networks.js`: start the app with `ANALYSIS_URL=http://127.0.0.1:8099 meteor run`. At this address the test makes its own false service. The numbers of the example come from the real service, which must run at `ANALYSIS_REAL_URL` (default `http://127.0.0.1:8000`, [analysis/README.md](../analysis/README.md#start-it-for-meteor-run)). Without it these checks are skipped, and a line says so.
- `SERVER_LOG`: the file `meteor run`'s output goes to, for the scripts that look for exceptions in it (OMD's `geocoding-key.js`).

## Traces and baselines are not committed

Everything the scripts write goes to `tests/traces/` (git-ignored): `tests/traces/<product>/<label>/` for each checkpoint run (each script's output `<script>.txt`, and its JSON trace), `tests/traces/screenshots/` (or `SCREENSHOTS`). A reference is a run on your machine: `tests/checkpoint.sh baseline` on the code before a change. The traces hold ids, user names and dates of your dev database, so they would not compare across machines anyway.

## The platform's scripts

Checks end with `ALL PASS` (or the failures); traces record what they see and are compared with the reference run. `checkpoint.sh` runs the ones marked "check (shell)" only for a product with `"layout": "shell"`; for the others it says so and goes on (`shell.js` and `shell-pages.js` can still be run by hand there: that nothing of the shell is in the page, and `lang`).

| Script | Kind | What it checks |
|---|---|---|
| `example-projects.js` | tool | Not a test: five invented projects with their people (anna, ben, carla, davide, elena), through the app's methods, so that the pages of a development database are not empty. Run again, it makes them again. Only on this computer. |
| `actions.js` | check | The list of a project's actions (`exportProjectActions`): with OMD, the story of `fixtures/actions-example.json` made again through the methods and compared with it, with and without codes; permissions, codes, mentions, automatic actions, old versions (prepared in the database); the invitation records; what `deleteProject` removes. Raw DDP, about 70 seconds. |
| `networks.js` | check | The networks (`projectNetwork`, `similarToMe`, `docs/platform/NETWORKS.md`): who may ask, wrong options, the ids in place of the codes, the kept results, two people at the same moment, the service off, slow, stopped or wrong, and what the service and the database never receive. The app asks a false service that the test makes: see below. Raw DDP, about 90 seconds. |
| `permissions.js [out.json]` | check | Every project method as owner, invited user, user not invited, admin and anonymous: `not-authorized` where the rules say (`CLAUDE.md`, Permissions). Unknown usernames in invitations, unknown projects, ids of another project's documents, chat messages, anonymous account and admin methods. |
| `visibility.js [out.json]` | check | Who reads a project, through every publication: owner, invited and admin get all of it, a stranger and anonymous nothing; users only the people who share a project; live changes (uninvited, invited, made admin and back); the chat's `canRead`. |
| `accounts.js` | check | The account forms: sign in, create an account, "I forgot my password" and the link of its e-mail; wrong and taken values. Its users are deleted. |
| `profile.js` | check | The Profile page: name and bio, "As others see you", the e-mail and the password, the last projects and discussions; the circles with the initial in the chat, and nothing asked to other sites. |
| `admin.js` | check | The Admin page, People and Projects, with their searches and menus, and the small windows: edit a person, make and remove an admin, invite, delete. The server keeps the last admin (for a moment the other admins of the dev DB lose the role; it gives it back). |
| `settings.js [out.json]` | check | Who receives which settings field (`settings`, `adminSettings`), `updateSettings` (refused, rejected, saved, emptied), the Admin page form, the terms page. A secret field the database doesn't have is stored for the checks. Restores the settings at the end. |
| `assets.js [out.json]` | check | Every file of the product's `public/` answers at `/product/...` with its own bytes; every `/product/` URL in the product's code and the served head exists; no failed `/product/` request on the main pages. |
| `realtime-items.js [out.json]` | check | Two users at once through the item operations (platform 0.4): different items and fields kept, the same field a `conflict` with both values, deleted items `not-found`, adds numbered apart, coalesced versions, offline replay, moves; with OpenMetaDesign also contradictions (the level when two users change its elements), nested fields (`time.start`, `subject.description`), deleting an activity (one version, its flows and contradictions in its `cascade`) and moves through the activity modal (`QUICK=1` skips the 61-second wait). |
| `presence.js [out.json]` | check | Presence and the form rules: "who is here", the "X is editing this now" outline and label (appear, move, stay on an unsaved change, go on blur, save, close, heartbeat expiry and page close), a stranger gets nothing; the field editor follows others live, never overwrites typing, shows conflicts with both values. |
| `chat-dock.js [out.json]` | check | The chat dock: the project's room and the open item's, unread counts, no switch while typing (it offers), the chat as a column of an open modal (focus trap kept), the drawer below lg. Screenshots `dock-*.png`. |
| `pixel-diff.js <before dir> <after dir> [<diff dir>]` | report | Compares two folders of screenshots pixel by pixel (in the browser's canvas, no image library): differing pixels, their share and box per image, diff images with the differences in red. With OMD's `tests/app/modal-shots.js` (every tab of its modals) it shows what a change does to the modals. |
| `projects-list.js [out.json]` | check | The page of the projects: one list, search, filters, New project, the menu (invite, delete), the tooltips, three widths, touch. |
| `shell-header.js [out.json]` | check (shell) | The header: up to 13 people at four widths ("+5"), the pages of the site, the menus; the title of the page; and the section "Open source". |
| `redraw.js [out.json]` | check | The redraw helper: the redraws running don't grow with visits and stop when the page closes; presence and chat redraw nothing. |
| `chat-trace.js <userB> <out.json> [userC]` | trace | The chat end to end on a fresh project: 55 messages, Load More, escaping, received and viewed flags, join and leave, the discussion; userC, not invited, can't post. The dates it shows are compared with what they should be on the day of the run (`omp/chat-dates.js`): a right one becomes a placeholder, a wrong one stays and shows as a difference. |
| `security.js`, `security2.js` | trace | Methods and publications as a normal user, anonymous and admin over raw DDP (admin methods, user updates, settings, client writes, autocomplete publications). Output compared without ids and tokens. |
| `shell-chat-dock.js [out.json]` | check | The chat in the shell, two users: in the page only while it can be seen, the dot, what is marked as read, the draft, the discuss button, a modal's chat column and the presence marker. `chat-dock.js` runs it by itself for a product with the shell. Screenshots `shell-chat-*.png`. |
| `shell-dialog.js [out.json]` | check (shell) | The shell's panel with the keyboard: the phone's sheet as a dialog (focus, inert page, Escape), the tablet's drawer, and the on-screen keyboard, simulated with a smaller `visualViewport` (a real phone has to be tried by hand). Screenshots `shell-keyboard-*.png`. |
| `shell-edit.js [out.json]` | check (shell) | Editing in the shell's Details tab, two users: the two edit buttons, unsaved text across the tabs, the views and the closed drawer or sheet, the question (Save, Discard, Stay), a conflict, the chat that follows what is selected and its dot; at 1440, 1024 and 390px. Screenshots `shell-edit-*.png`. |
| `shell-leave.js [out.json]` | check (shell) | Unsaved text in the shell: a link, Back, signing out and Cancel ask (Save, Discard, Stay), a reload gives the browser's warning, nothing asks without changes; the "Unsaved" marks at 1440, 1024 and 390px. Screenshots `shell-unsaved-*.png`, `shell-leave-*.png`. |
| `shell-notice.js [out.json]` | check (shell) | The buttons of the notice under a field that someone else changed, pressed for 100 ms with the mouse, a finger and the keyboard: the first press works, nothing is chosen if the value changes while the button is down, and no button moves away during a press. |
| `shell-pages.js [out.json]` | check (shell) | `lang` on `<html>` (with any product); in the shell, the browser's title, the chart of edits and comments, the help of the empty Details tab, the tablet's rail, the style of a button, and that a notice doesn't cover the panel's tabs. Screenshots `shell-pages-*.png`. |
| `shell-presence.js [out.json]` | check | `presence.js` for a product with the shell (`presence.js` runs it by itself): the markers, the Chat tab that counts as the chat, the others' changes, two users in the same field. About a minute. |
| `shell.js` | check (shell) | The shell, with a product that has `"layout": "shell"` (with another: that the page and the CSS have nothing of it): views, panel, chat tab and unread messages, edit buttons and touch targets at 1440, 1024 and 390px. Screenshots `shell-*.png`. |
| `routes.js <out.json>` | trace | Every route, anonymous and logged in: final URL, length of the visible text, title, console errors. The lists of users and projects (`/admin`, `/projects/list`, `/me`) don't depend on how many there are: their rows are not in the length, and each list's columns, whole rows, and the row of a project and a user made by the run (and deleted at the end) are recorded instead. A reference made before this (without `tables`) differs: make it again. |

`checkpoint.sh` also checks that the three vendored CSS files exist in `app/client/lib/` (`meteor npm run copy-css`). `chat-trace.js` gets two users, `CHAT_B` and `CHAT_C` (default `chatuserb`, `chatuserc`), signed up by `omp/ensure-users.js` if missing.

`permissions.js`, `visibility.js` and `chat-trace.js` still know OpenMetaDesign: when a new project has `processes`, they also test OMD's methods, documents and an activity's chat; with any other product, the platform's rules only (`docs/platform/TODO.md`).

## How a product plugs in

A product keeps its own scripts in its repo, in `tests/app/`:

```
my-product/
  tests/
    score.test.js        unit tests, no app (bin/check-product runs tests/**/*.test.js)
    app/
      suite.json         what checkpoint.sh runs, and the product's settings fields
      notes.js           scripts against the running app: never named *.test.js
```

`tests/app/suite.json`:

```json
{
  "settings": {
    "public": { "tplNotesHint": "textarea" },
    "secret": { "myApiKey": "text" }
  },
  "scripts": [
    { "run": "notes.js", "timeout": 300 },
    { "run": "methods-trace.js", "trace": "methods.json" }
  ]
}
```

- `settings`: the product's `settingsFields`, public and secret, each `text` or `textarea`: `settings.js` checks that each reaches only whom it should and has its input on the Admin page. A product with settings and no `suite.json` fails `settings.js`.
- `scripts`, run in order after the platform's: `run`, a file in `tests/app/`; without `trace`, a check, which must end with the line `ALL PASS`; with `trace`, it is called with the path of a file to write (`tests/traces/<product>/<label>/<trace>`), compared with the reference run's; `timeout` in seconds (default 300).

A product's script is plain Node (CommonJS). `tests/run` and `checkpoint.sh` put `tests/` and `tests/node_modules` on `NODE_PATH`, so it can:

```js
const { chromium } = require('playwright-core');
const { base, mongoUrl, adminUser, login, register, anonymous, loginWithPassword, mongodb, screenshotsDir } = require('omp/helpers.js');
const { MongoClient } = mongodb();
```

`omp/helpers.js`: `ready(page)` waits until Meteor has started on a page and is connected (after each `goto`, before anything that uses `Meteor` in the page; never a fixed time), `register(browser, name)` signs a user up through the form and returns its page, `login(browser, user)` logs one in, `anonymous(browser)` a logged-out page, `loginWithPassword(page)` the admin without the form, `loginWithToken(page, token)` (both wait with `ready`), `mongodb()` Meteor's MongoDB driver, `screenshotsDir`. Meteor ignores `tests/` folders, so the scripts are not app code; `bin/check-product` neither runs them nor checks their imports.

Examples: OpenMetaTemplate's `tests/app/notes.js` (its items as every actor, two users editing them, its setting) and OpenMetaDesign's `tests/app/` (method traces, data invariants, the UI checklist).

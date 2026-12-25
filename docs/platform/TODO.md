# Platform split: what is left

After the spike (`platform-split`, see `BOUNDARY-MAP.md` section 10), the second product (`platform-contract`) and the API changes (`platform-api`, platform 0.2). The contract is `PRODUCT-CONTRACT.md`. The product lives in `app/imports/product/` and reaches the platform through `app/imports/platform/api.js`.

Done on `platform-contract`: every hook and every part of `projectPage` has a default; the field edit buttons are drawn by the platform; `product.json` with a platform version check; the home and help pages come from the product, or a generic page; OMD's page CSS, brand CSS and icon font are in the product; the language key in `localStorage` comes from `product.json`; `bin/use-product`.

Done on `platform-api` (platform 0.2):
- **Settings.** The platform declares `TOS` and `privacy`, the product its `settingsFields` (OMD: `GoogleMapsAPIkey`, secret). `updateSettings(values)` takes an object of declared keys (admins only). The `settings` publication sends only public fields (it sent the Google key to every client, logged out ones included); secret ones go to admins through `adminSettings`. The Admin page draws its form from the declarations. Client writes to `Settings` are denied (admins could write it from the client before).
- **Public assets.** OMD's files moved from `app/public/` to the product's `public/`, served at `/product/` (copied by `scripts/copy-product-public.js`).
- **API.** `defineProduct` checked at startup; `editProject`; `currentProject()`, `currentProjectId()` and `i18n` in the API; tab titles as i18n keys; the template prefix in `product.json`, checked; OMD's templates all prefixed `Omd`.
- **Licence** in `product.json`, reported by `bin/use-product` (the template: MIT; OMD: AGPL-3.0).

## Still OpenMetaDesign's, in the platform (with a proposal each)

- Done on `product-style` (platform 0.3): OMD's colours, fonts (now self-hosted in OMD's `public/fonts/`, no Google Fonts) and 14px base are in its `tokens.json`; the platform's CSS uses `--omp-*` variables, plain Bootstrap by default (`PRODUCT-STYLE.md`). Left in the platform's CSS, layout rather than look: the navbar brand's `max-height: 52px` (sized for OMD's square logo) and the Bootstrap 3 classes kept for `useraccounts`.
- Done on `brand-mark`: the page title `÷÷÷Open Meta Design` is built by the platform from OMD's brand: its `mark` (`÷÷÷`) and `title`. Still the product's own: the ÷÷÷ drawn in OMD's SVG logos. Its CSS no longer writes it (`.logoOMD::after` until `font-plex`): its home, help and about pages use `{{> BrandName}}`.
- **Dockerfile and docker-compose** say OpenMetaDesign (container, image and project names): right for this app; the platform repo will need its own. Since branch `platform-compose`, `docker-compose.yml` holds only what any product's server needs (proxy, app, MongoDB, with only their variables required); LimeSurvey with MariaDB (`docker-compose.limesurvey.yml`) and Portainer (`docker-compose.portainer.yml`) are optional files, so the platform's compose file can start from the base one.
- Done on `product-style`: `leaflet`, `node-geocoder`, `d3` (v7) moved from the platform's `package.json` to OMD's own (contract section 10).

Not OMD's, although a grep finds them: `ProjectActivityViz` (the platform's chart of edits and comments), DataTables' `processing` option, the `pre` and `.svg-button` styles (the field buttons), the field editor `EditHtml` (generic: its label is the field's id; an i18n label per field would be better).

## Platform API, still to do

- The product's own routes and nav items (contract items 6 and 9 of `BOUNDARY-MAP.md` section 8): neither product needed them yet.
- Platform version ranges (`"platform": ">=0.2 <0.4"`) once there is a third platform version.
- `defineProduct` checks types, not the shape of `projectFields` (SimpleSchema checks that when the schema is extended) nor that template names in `projectPage` exist (Blaze renders nothing for a missing one).
- The CSS class prefix (`omd-`, `tpl-`) is a convention, not checked. OMD's CSS classes are not prefixed.
- A product's public file changed while `meteor run` is running is not copied again by itself: run `meteor npm run copy-product-public` (a watcher, or a Meteor build plugin, would do it).

## The shell, still to do

- `realtime-audit.js` looks for the classic page's buttons (`#html-edit-button-title`): with a product that uses the shell, it needs the shell's.
- `projectPage.itemForms` has text fields only. OpenMetaDesign's editors (selects, dates, a map) need more: a template of the product's own in the Details tab.
- Leaving the page with unsaved changes asks in the shell; the modals (every product) don't. Safari on the iPhone shows no warning on a reload or when the tab is closed: only a draft kept in the browser would save the text there.
- simple-chat's `messageViewed` fails when it reaches the server before the room exists (the first `join` makes it). The shell's panel tries again; the classic dock does not, so there the message may stay unread until the page is opened again (read in the code, not tested).
- simple-chat (0.6.3), to fix in its own repo: its window leaves its listeners on `window` when it is removed (after a modal closes too); it stops following new messages when it is more than 350px high; its "is the page visible" flag reads the wrong name after a `visibilitychange`, so it can mark messages as read in a hidden tab of the browser. The shell works around the three (`imports/platform/shell/chat.js`, `showViewed` in the panel's dock); the classic page has them.
- `shell.js`, `shell-edit.js`, `shell-leave.js` and `shell-dialog.js` are not in `tests/checkpoint.sh`.
- The chart of edits and comments, on the classic page (every product without the shell): a topic with a single sample, such as a project edited only within 10 minutes, shows a scale and nothing else, because the points are hidden. The shell shows them (`project_activity_viz.js`, `points`).
- The statistics' sampling (`resampleStats`, both layouts; read in the code, not tested): the last `else` also replaces the samples by day and by month, so a project older than 5 days is sampled every 10 minutes.

## Known bugs and leftovers (behaviour kept as it was)

- Done on `discussion-fix`: `updateDiscussion` records a discussion (project's `discussions`, the product's `discussionAdded`) once, at its first comment, and cuts the room's name at its first `-` only. Data written before: a discussion with one comment is not recorded, one with n comments is recorded n - 1 times in the project's `discussions`; a discussion on an element whose id has a `-` is attached to the part before it. Nothing reads `discussions` or OMD's `*Data.discussion`,, and there is no production data: no migration.
- Done on `project-visibility`: a project and what belongs to it are published only to its owner, invited users and admins (`publishProjectDocuments`), users only to the people who share a project with them. The chat, on `chat-canread`: simple-chat 0.6.3 (fork branch `canread`) awaits `publishChats` in an async `simpleChats` publication and adds a `canRead(userId, roomId)` option, checked there and by `SimpleChat.join`, `messageReceived` and `messageViewed`; `server/chat.js` sets it to `canReadProject`. To do: once the fork's `canread` is merged there (after PR #26), point the submodule at the merged commit.
- `publishProjectDocuments` runs one observer per project and cursor. Fine for a few hundred projects; an admin of thousands would want one cursor over all projects instead (the admin case can be special-cased).
- ActivityElements written before `fix/data-bugs` may have stale descriptions or `processId` (no rebuild script, by decision).
- Spanish translations are missing or empty for many keys (both platform and product). The keys added on `platform-api` (settings labels, tab titles) have Spanish texts.
- The Versions tab is not reactive: it shows the versions the project had when the page opened (`Tracker.nonreactive(currentProject)`, as it was with the old global). A new edit shows after a reload.
- A tab's tooltip doesn't change language until the page is drawn again (Bootstrap's tooltip keeps the text it read at start).
- OMD's activity buttons open `Modal.show('ActivityFlows')` and `Modal.show('ActivityIssues')`: there are no such templates, so the `.flows-button` and `.issues-button` handlers do nothing (they were like that before the split).
- OMD's `logo/favicon/manifest.json` lists its icons at the site root (`/android-icon-36x36.png`...), where they never were: the web app manifest's icons don't load (also before the move to `/product/`).
- When an admin calls `editProjectField` on a project that does not exist, the server throws a `TypeError` in `deep-diff` via `saveProjectChange` (after logging "updated successfully"): it should be a clean not-found error. `tests/permissions.js` records it as "ERR 500 ... (no rule: recorded only)".
- OMD's geocoding errors (a wrong key, an address not found) reach the client as a generic 500, not as a `Meteor.Error` with a reason.
- OMD's `editActivity`, `editActivityNewProcess` and `editActivityLocation` change a shallow copy of the project, so the version's diff is probably taken against an already-changed `processes` array (read in the code, not checked; kept as it was, since `methods-trace.js` compares the dumps).
- OMD's contradiction modal (`ui/modals/project/contradiction_edit/contradiction_edit.js`) calls a `contradictionLevel` method when an element is picked, to show the level before saving: there is no such method (the level is computed on the server by `items.js`'s `contradictionLevel` function, not a method), so the call fails and the live level preview has never worked. The saved level is right. (OMD's `tests/app/methods-trace.js` also calls it and records the error.)
- OMD's timeline redraws when an activity's place changes, which it doesn't draw: what its `redrawFrom` watches is the whole `processes` (REALTIME.md section 14.3). Once per change, its zoom kept; watching only the fields it draws would avoid it.
- Presence tells a session's own presence from the others' by `Meteor.connection._lastSessionId` (`editorsOf` in `client/lib/presence.js`, compared with the server's `connection.id`): a private field of Meteor's DDP client, which a Meteor update may rename or drop. Replace it with a session id generated by the client (one per page load, e.g. `Random.id()`) and sent in the heartbeat (`presenceBeat`, and the `projectPresence` subscription that records the presence), stored in the presence document and compared by `editorsOf` (REALTIME.md 14.8).
- OMD's `ui/globals.js` declares `width` and `height`: the flow and contradiction views assign them (the container's size) and nothing reads them. They can go, with the two assignments.
- The template's `public/logo-large.svg` and `public/logo-small.svg` (its navbar logo and favicon, `brand.js`) have live text in `sans-serif` ("OT" in 700, "OpenMetaTemplate" in 400), drawn in whatever font the viewer has: outline them (as OMD's drawings, branch `svg-fonts` of OpenMetaDesign, its `scripts/outline-svg-text.py` and `docs/SVG-DRAWINGS.md`), with the brand text in Dosis 700 (the platform's brand font) and the "OT" decided with the author.
- OMD's label images (`<img class="svg" src="/product/..._label.svg">` in the activity view and the help tabs) have no `alt`: the `<title>` and `aria-label` inside the SVGs (since `svg-fonts`) are not read through an `<img>`. Adding `alt` (or `alt=""` where the word is also in the text beside) changes the templates: decide with the author.
- `app/client/stylesheets/main.css` starts with an `@import` of `pretty-checkbox` from `node_modules`, which is dead: Meteor merges it after other rules, where browsers ignore an `@import`. No template uses its classes. Remove the import, and the `pretty-checkbox` dependency with it (ask first).
- `tests/checkpoint.sh` accepts a stale vendored CSS file: it only checks that `bootstrap.css`, `select2.css` and `tempus-dominus.css` are there and not empty (`[ -s ... ]`). A `bootstrap.css` copied before a change of version, branch or of `scripts/copy-vendor-css.js` (e.g. without `@layer bootstrap`) passes. Compare each with what `copy-vendor-css.js` would write now.

## Then

- Done, on branch `platform-slot` of this repo (OpenMetaPlatform, cut from OpenMetaDesign with its history) and branch `product-only` of OpenMetaDesign (the product moved to the repo root): the slot `app/imports/product/` ships empty (`.gitkeep`, `README-SLOT.md`; git ignores the rest), `bin/use-product` takes `--ref` and defaults to OpenMetaTemplate (`PRODUCT_REPO`, `PRODUCT_REF`), and so does the Docker build.
- Done on `platform-tests`: the platform's checks are in `tests/` (see `tests/README.md`), the products' in their `tests/app/` (OMD's, the template's `notes.js`). Left: `permissions.js`, `visibility.js` and `chat-trace.js` still know OMD (they detect it by the new project's `processes` and then test its methods, fixture and activity chat); a product hook in `suite.json` (a fixture, its methods with their expected verdicts) would take that out of the platform. Older one-off scripts (screenshots and comparisons of select2, tables, the D3 timeline, pages; mention, datepicker, admin...) stayed outside the repos.

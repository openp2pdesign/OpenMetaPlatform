# OpenMetaPlatform: instructions for Claude Code

OpenMetaPlatform is the shared platform of the OpenMeta apps: accounts, roles, projects, permissions, discussions, versions and statistics, chat, layout and the Admin page. Each app is a **product**, in its own repo, put in the platform's product slot `app/imports/product/`. Author and owner: Massimo Menichinelli (openp2pdesign). Licence: AGPL-3.0 (see `LICENSE`). The platform was cut out of OpenMetaDesign (the app behind his doctoral research, whose name, repo and DOI stay as they are) with its full git history.

## Two repos (and more products)

- **This repo, OpenMetaPlatform** (`../OpenMetaPlatform`): everything but the product. The slot `app/imports/product/` holds only `.gitkeep` and `README-SLOT.md`; the root `.gitignore` ignores everything else in it, so a product cloned there is never committed here.
- **OpenMetaDesign** (`../OpenMetaDesign`): OMD's product only, at its repo root (`product.json`, `both.js`, `server.js`, `client.js`, `ui/`, `i18n/`, `public/`...). Its history before the split is the whole app's.
- **OpenMetaTemplate** (`../OpenMetaTemplate`, MIT): the minimal product (projects with notes), and the **default product** (`bin/use-product` without an argument, and the Docker build with an empty slot and no `PRODUCT_REPO`).

Workflow:
- Put a product in the slot with `bin/use-product <git URL or folder>` (`--ref <ref>`, `--force` to replace, `--copy`). A git product is a nested clone: change the product **inside the slot** and commit and push it with `git -C app/imports/product ...` (it is the product's repo, not this one). Platform changes are committed here. Never mix the two in one change without saying so.
- A change to the platform API (`app/imports/platform/api.js`, `docs/platform/PRODUCT-CONTRACT.md`) is a change to every product: bump `platformVersion` when it breaks the contract, update `product.json`'s `platform` in each product, and check both OMD and the template.
- Docker: `PRODUCT_REPO`/`PRODUCT_REF` (in `.env`) are cloned at build time; without them the product in the slot is used, or else the template.
- Releases: the platform and each product are tagged and released separately (each release gets a DOI on Zenodo). Ask first.

## Stack

Read from the repo in December 2026. Check against `app/.meteor/release` and `app/package.json` if in doubt.

- Meteor 3.6.2, with **Blaze** templates (not React). Bootstrap 5.3.9 from npm. Routing with `vlasky:galvanized-iron-router`. Accounts with `useraccounts:bootstrap` and `alanning:roles` 4.
- Chat: `cesarve:simple-chat`, a **git submodule** in `app/packages/simple-chat` (fork `openp2pdesign/simple-chat`, branches `master` and `meteor3`; 0.6.x adds the server options used in `server/chat.js`; 0.6.3, `canRead`, is on the branch `canread`). It is a separate repo: do not edit it without asking.
- The platform's edit-statistics chart uses ECharts (modular imports, `project_activity_viz/`). OMD's product uses D3 v7 (its timeline, flow and contradiction views), Leaflet and `node-geocoder`: they are in OMD's own `package.json` and lockfile, installed in the slot (`app/imports/product/node_modules`) by `app/scripts/install-product-deps.js` (postinstall, `bin/use-product`, the Dockerfile); packages the platform has are the product's peer dependencies (see the contract, section 10).
- `client/lib/bootstrap/bootstrap.css`, `client/lib/select2/select2.css` and `client/lib/datetimepicker/tempus-dominus.css` are not in git: `app/scripts/copy-vendor-css.js` copies them from `node_modules` on `postinstall` (or `meteor npm run copy-css`), so that Meteor merges them before the app's CSS. `app/scripts/` is in `.meteorignore`.
- `app/public/product/` is not in git either: `app/scripts/copy-product-public.js` copies the product's `public/` folder there on `postinstall` (or `meteor npm run copy-product-public`, `bin/use-product`, the Dockerfile). A product's logos, favicons and other files are in its `public/` and served at `/product/...`. After changing one, copy again.
- Production: `docker-compose.yml` at the repo root (nginx proxy manager, the Meteor bundle, MongoDB: what any server needs; and the analysis service, `analysis/`, on `backend` only, off with `ANALYSIS_ENABLED=0`; the app asks it at `ANALYSIS_URL`, and must always work without it); optional files added with `-f` or `COMPOSE_FILE` in `.env`: `docker-compose.limesurvey.yml` (LimeSurvey with MariaDB), `docker-compose.portainer.yml`; `docker-compose.local.yml` (and `docker-compose.limesurvey.local.yml`) publish on localhost for tests. `app/Dockerfile` installs with `meteor npm ci`, then the product's packages, so each `package-lock.json` must always match its `package.json`.

## Running it

```
bin/use-product <product>   # or no argument: OpenMetaTemplate
cd app
meteor npm install
meteor run          # http://localhost:3000
```

- Always use `meteor npm`, never a separate `npm`. Stop `meteor run` before installing packages.
- The first user who registers becomes admin. With OMD, geocoding needs a Google API key, set on the Admin page.
- If `app/packages/simple-chat` is empty: `git submodule update --init`.
- Never run `meteor test-packages` inside `app/packages/...`: it replaces folders of `app/node_modules` packages (jquery, @babel/runtime, meteor-node-stubs) with links into its temporary test app, which then dangle (blank page, "jQuery not found"). Test simple-chat in its own clone (`../simple-chat`). `scripts/check-node-modules.js` (postinstall) catches it; repair with `meteor npm ci`.
- With an empty slot the app does not build (`/imports/product/...` can't be resolved): run `bin/use-product` first.

## Rules

- **Blaze stays.** Do not rewrite the UI, replace templates or change what users see unless asked. An earlier React port lost the chat, layout and icons and was rejected.
- **Meteor 3 means async on the server.** Use `findOneAsync`, `insertAsync`, `updateAsync`, `removeAsync`, `countAsync`, `fetchAsync`, `Meteor.callAsync`, `Roles.*Async`. No synchronous collection calls on the server.
- **Security.** All writes go through Meteor methods that check the user and their role (client-side writes are denied). Never trust client input. Never commit `.env` or any secret. Do not run `npm audit fix --force`.
- **Dependencies.** Ask before adding or upgrading one, and say why. Keep `package-lock.json` in sync.
- **Git.** Work on a branch, make small commits, and never push or merge without asking. Do not create tags or GitHub releases without asking: every release is archived on Zenodo and gets a DOI.
- **Say what you verified.** Report separately what you ran (and how) and what you only read in the code.

## Permissions

Checked on the server in every method, first, with `this.userId` (`app/server/lib/permissions.js`). Decided by the owner:

- Anonymous users can call no method except the account ones (`userExists`, Accounts).
- Create a project: any logged-in user.
- Edit a project: an admin, its owner (`project.createdByID`, set on insert only) or a user invited to it (its `InvitedUsersToProjects` document, `users[].userId`). `project.users[]` is only the history of who edited: it gives no rights.
- Delete a project, change its invited users: the owner or an admin.
- Admin methods (`addAdmin`, `deleteAdmin`, `deleteUser`, `updateSettings`): admins only. The last admin can't be deleted nor lose the role (`last-admin`; `removeUnlessLastAdmin`). The `updateUser*` methods: the user or an admin.
- Settings: `updateSettings(values)` takes an object of declared settings fields (the platform's `TOS`, `privacy`; the product's `settingsFields`), strings only; an unknown key is `Meteor.Error('invalid-field')`; an empty value removes the field. The `settings` publication sends only public fields, to everyone; secret ones (OMD's `GoogleMapsAPIkey`) go to admins only, through `adminSettings`. Client writes to `Settings` are denied.
- Reading a project, and everything that belongs to it (discussions, stats, invitations, the product's documents, the chat): an admin, its owner or a user invited to it (`canReadProject`). Anonymous users read no project. Publications go through `publishProjectDocuments` (`app/server/lib/project_publications.js`), which follows changes of access (an uninvited user loses the project at once). Users: each user receives only the people who share a project with them and themselves (`usersList`, `autocompleteUsers`, `autocompleteUsernames`); admins receive everyone. The invite modal lists those people, and others are invited by typing their username.
- The list of a project's actions (`exportProjectActions`, `docs/platform/ACTIONS.md`): its owner or an admin. `projectInvitations` (who invited whom) and `serverSecrets` (the secret of the codes) are for the server only: never publish, return or log them. Messages are read for the list only in `server/lib/action_messages.js`.
- The networks (`projectNetwork`, `similarToMe`, `docs/platform/NETWORKS.md`): whoever can read the project (`requireProjectReader`), and all see the same network. `similarToMe` is only about `this.userId`; it takes no person, and gives an empty answer to who is not logged in. Never return the list of actions or a code. `networkResults` (the kept results, with codes) is for the server only: never publish it, and never save an id or a username of a person in it. The log never has the text of an error of the service.
- Product methods (OMD's activities, flows, contradictions) select their documents by id and project id, so that an editor of one project can't reach another's.
- `project.createdByID` and `createdBy` are set on insert only: no update changes them (an explicit `$set` is stripped).
- `editProjectField` changes only `title`, `description`, `release`, `license` and the product's `editableProjectFields` (OMD: `community`, `designers`); any other field is a `Meteor.Error('invalid-field')`.
- Comments (`updateDiscussion`): the author and the date come from the server (logged-in user, server time), never from the arguments.
- Chat (`server/chat.js`, simple-chat's `canRead`, `canPost`, `requireLogin`, `usernameFromUser`, `nameFromUser`, `avatarFromUser`): only the readers of the room's project (`canReadProject`) receive its messages, join it and mark messages as received or viewed; only its editors can post, checked before the message is saved; joining, receipts and views need a logged-in user; usernames and display names come from the server; no picture is stored (`client/lib/user_circle.js` draws the circle with the initial).

`tests/permissions.js` checks the methods, `tests/visibility.js` who reads what.

## Testing

In this repo, `bin/check-product` (no app needed) runs the platform's startup checks on the product in the slot (`app/scripts/check-product.js`, with Meteor's Node; the product's Meteor and npm imports, templates and side-effect-only modules are replaced by stand-ins), then the product's own `tests/**/*.test.js` with `node --test`. The platform's own unit tests of those checks: `node --test tests/product-rules.test.js`.

With the app running, `tests/` (Playwright and raw DDP; see `tests/README.md`): its own `package.json` and lockfile (`playwright-core`, a dev dependency, never in `app/package.json` nor the bundle; `meteor npm ci` in `tests/` once), and the dev user `tester1` / `Passw0rd!x` (an admin). `tests/omp/env.js` says where things are: `BASE` (the app's URL), `MONGO_URL` (default: port + 1), `APP` (default this repo's `app/`) and `PRODUCT_DIR` (default `$APP/imports/product`). All of them run with any product.

- `permissions.js`: the permission rules above, as owner, invited, not invited, admin and anonymous users. `visibility.js`: who reads what, also live.
- `chat-trace.js`, `security.js`, `security2.js`: the chat, and methods and publications as anonymous, normal and admin users.
- `accounts.js`, `profile.js`, `admin.js`: the pages Sign in, Profile and Admin, and the small windows.
- `settings.js`: who receives which settings field, `updateSettings`, the Admin page form (the product's fields from its `tests/app/suite.json`).
- `actions.js`: the list of a project's actions (compared with `tests/fixtures/`), the invitation records, what `deleteProject` removes. It takes a little more than a minute (versions of the last 60 seconds are left out).
- `networks.js`: the two methods of the networks, the kept results, and the analysis service off, slow or wrong. Start the app with `ANALYSIS_URL=http://127.0.0.1:8099` (the test's false service), and the real service on port 8000 for the numbers. About 90 seconds.
- `assets.js`: every file of the product's `public/` answers at `/product/...` with its own bytes, and every `/product/` URL of the product's code exists. `routes.js`: every route, anonymous and logged in.
- `tests/checkpoint.sh <label> [--against <ref>]` runs them all, then the product's scripts (its `tests/app/`, listed in `tests/app/suite.json`), and compares the traces with a reference run (default `baseline`). `tests/run <script>` runs one, the platform's or the product's.
- Traces and screenshots go to `tests/traces/` (git-ignored, never committed): take the reference with `tests/checkpoint.sh baseline` on the code before a change.
- A product's scripts are in its own repo (`tests/app/`, not `*.test.js`): OMD's `methods-trace.js` (run before and after any change to `server/methods.js`), `checklist.js` (the UI checklist), `delete-activity.js`, `versions.js`, `create-project.js`, `activity-elements.js`, `chat-avatar.js`, `discussion-attach.js`, `project-page.js`, `brand-texts.js`, `geocoding-key.js`; the template's `notes.js`.

## How the platform was made

OpenMetaDesign was split into this platform and products (branches `platform-split`, `platform-contract`, `platform-api` and `platform-compose` of OpenMetaDesign, then `platform-slot` here), so that other apps reuse accounts, roles, projects list, discussions, versions, layout and chat, and differ only in branding and in what a project is and how it is edited. Other apps (such as OpenActivitySystems) become further products. The website, openmetadesign.org, documents the platform and all the apps.

- A product is a folder in `app/imports/product/`, **not a Meteor package** (a package can't import app code). Its entry points `both.js`, `server.js`, `client.js` are imported by the platform's `lib/product.js`, `server/product.js`, `client/product.js`. Product code imports the platform only through `app/imports/platform/api.js`. The contract is `docs/platform/PRODUCT-CONTRACT.md` (platform 0.5); each entry file ends with `export default defineProduct({...})`, checked at startup; `product.json` has `platform`, `prefix` (every product template starts with it: OMD's `Omd...`, the template's `Tpl...`) and `license` (a product keeps its own licence, compatible with the AGPL-3.0).
- `saveProjectChange` (`app/server/lib/save_project_change.js`) is the platform function for "a project changed": it pushes the version (numbered `versions.length + 1`, atomically), adds the user to `users[]`, counts the edit and resamples the stats. `createProject` uses it; every other project method goes through `editProject` (`app/server/lib/edit_project.js`: permission check, write, `saveProjectChange`).
- Rules for product code: import templates explicitly (`.html`, `.css`, `.js`); nothing in the platform may read a product template at load time; product CSS comes after the platform's in the cascade; no globals. A product's CSS rules are under its own class (`.omd ...`, `.tpl-...`; exceptions only in `product.json`'s `globalStyles`, each with its reason) and its text keys start with its prefix (`omd_`, `tpl_`): `bin/check-product` refuses the others. The platform's pages never use a product's rules.
- A view's address is `?view=<slug>`, or its id without `view-` (`app/lib/project_views.js`); no two views of a project may have the same id or address (checked at startup and by `bin/check-product`). A project will have views of several products one day: write no code that thinks there is only one.
- **The look** (`app/imports/platform/look/`): `look.css` has every value (colours, sizes, corners, shadows) of the new pages, `parts.css` the parts made with them (buttons, fields, tabs, menus, the header, small windows), `projects.css` and `pages.css` the rules of single pages. Never write a colour elsewhere. Every page has the layout `PageLayout`, and `omp-ui` on its own root; only the classic project page has `MasterLayout` and Bootstrap. A small window is a Bootstrap modal with the class `omp-window`, opened with `openWindow` (`client/lib/window.js`). A tooltip is `data-tip="..."` (`look/tips.js`), with `tabindex="0"` on what is not a button (one for a group; a date has its full text for screen readers instead). Icons: `{{> OmpIcon "ti ti-cube"}}`, Tabler's, copied in `app/imports/platform/icons/` (MIT); add there only the ones used.
- **The shell** (`app/imports/platform/shell/`, `"layout": "shell"` in `product.json`; contract, section 4) is the project page of both products, OMD (since its branch `omd-shell`) and the template: views on the left, in groups (`app/lib/view_groups.js`), one in the page at a time, and the panel (Details, Chat) on the right. OMD edits its items in its own modals, the template in the Details tab (`itemForms`). The classic page (`client/templates/projects/viz`) is only for a product without `layout`.
- How the code was classified: `docs/platform/BOUNDARY-MAP.md` (historical). What is left: `docs/platform/TODO.md`.
- Check a platform change with OMD in the slot: `tests/checkpoint.sh baseline` before, `tests/checkpoint.sh <label>` after (compared with the baseline), and the same with the template in the slot (e.g. a second checkout on port 3100, `BASE=http://localhost:3100`).

## Known leftovers

- A product's colours and fonts come from its `tokens.json` (`--omp-*` CSS variables, defaults in `client/stylesheets/tokens.css`: plain Bootstrap with the platform's fonts, IBM Plex Sans, IBM Plex Mono and Dosis for the brand only, files in `app/public/fonts/`; `lib/tokens.js`, put in the head by `server/brand.js`). The platform's CSS uses only the variables: never put a product's value in it.
- A brand's optional `mark` (OMD: `÷÷÷`) is written before the name and the title, joined with nothing in between (any spacing is in the mark): page title `mark + title` (OMD: `÷÷÷Open Meta Design`), navbar brand `mark + name` (the logo's alt text, or text without a logo), `{{brand.pageTitle}}` / `{{brand.displayName}}` (plain strings); as text in the page, `{{> BrandName}}` / `{{> BrandTitle}}` (`<span class="brand-name"><span class="brand-mark">MARK</span>Name</span>`, the only text in the brand font, Dosis). Plain text, at most 8 characters (`lib/brand_mark.js`); `tokens.json` must give the same mark when it gives the name.
- (OMD) The `ActivityElements` collection is a copy of the elements embedded in the project's activities, kept in step by the activity methods. Documents written before `fix/data-bugs` may still have stale descriptions or `processId` (no rebuild script, by decision).

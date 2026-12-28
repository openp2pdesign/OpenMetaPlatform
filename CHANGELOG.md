# Changelog

The platform's changes that matter to products, newest first. The **contract version** is `platformVersion` in `app/imports/platform/api.js`; a product names the one it is written for in `product.json` (`"platform"`), and the platform refuses any other. A new minor version (0.2 → 0.3) breaks existing products; changes within a version add things and break nothing.

How to move a product from one version to the next: the [product contract](docs/platform/PRODUCT-CONTRACT.md), sections 11 to 14.

0.4.0 is the platform's first release. The tags `v1.0` to `v1.6.1` in this repo's history are OpenMetaDesign's, from before the split.

## Unreleased (contract 0.5)

The contract is **0.5**: every product must say `"platform": "0.5"` in `product.json`, and nothing else changes for a product without the shell. A product that uses the shell doesn't work on 0.4, so the number tells the two apart (contract, section 11).

- **A product's own names** (contract, section 4). `bin/check-product` refuses a CSS rule outside the product's class (`.omd ...`, `.tpl-...`; exceptions in `product.json`'s `globalStyles`, each with its reason) and a text key without its prefix. A tab may have a `slug`, its name in the address; two views with the same id or address stop the client at startup.
- The platform's pages have a style of their own where they used OpenMetaDesign's rules: "New project", "Update your password" and the chat's "Load more" have the product's `accent`, 10% darker, as background, with white text and icons and no border (20% darker when pointed at, 30% when pressed; a dark ring with the keyboard's focus); "New project" has no circle behind its icon; the two buttons of the Admin page are Bootstrap's; with OpenMetaDesign, the platform's modals are 500px wide instead of 600.
- The chat's "Load more" has its text again (`chat_load_more`, in English and Spanish): the button was empty, because simple-chat doesn't load the file with its text.
- The **list of a project's actions** (`docs/platform/ACTIONS.md`): who or what did what, on what, and when, as JSON, with codes in place of the people or with their usernames. The method `exportProjectActions`, for the project's owner and admins; no page yet. A product may declare its kinds' names and its automatic fields (`actions` in `server.js`, optional; contract, section 3).
- The **analysis service** (`analysis/`) is in `docker-compose.yml`, on by default: it calculates the network of the people of a project, from codes, and stores nothing. An installation that updates gets it with `docker compose up -d --build`; `ANALYSIS_ENABLED=0` in `.env` switches it off (README, "The analysis service"). Nothing changes for a product.
- The **networks of a project** (`docs/platform/NETWORKS.md`): the methods `projectNetwork`, for everybody who can read the project, and `similarToMe`, for each person about themselves. The app asks the analysis service, at `ANALYSIS_URL` (`docker-compose.yml` sets it), keeps the last 10 results of each project, with codes, in `networkResults` (on the server only), and works also when the service does not answer. No page yet, and not part of the contract: nothing changes for a product. `tests/networks.js`.
- Who invited or removed whom, and when, is recorded (`projectInvitations`, on the server only), from now on.
- `deleteProject` also removes the chat's own copy of the messages, and its rooms. `app/scripts/count-leftover-messages.js` counts the ones left over from projects deleted before; it deletes nothing.
- Tailwind and daisyUI classes have one prefix, `omp:`, in the platform and in every product, with the reset area `.omp-ui` (`docs/platform/UI-THEMES.md`). They are built into every product's CSS.
- The **shell**, a new layout of the project page, for a product with `"layout": "shell"` in `product.json` (contract, section 4): the views in a sidebar, the product's view in the middle, a panel with Details, Chat and Pins; a rail and a drawer on a tablet, a bottom bar and a bottom sheet on a phone. A product without it changes in nothing, its CSS included. The chat is in the panel's Chat tab instead of the dock; with a modal open it is a column of the modal, as without the shell. The project's title and version, and its description, are edited in the Details tab, with the modals' rules (live updates, conflicts, "X is editing this now"); unsaved text stays while another tab is open, and selecting something else asks: Save, Discard or Stay. The Chat tab follows what is selected. A product's items can be edited there too (below). Deleting asks in a modal; inviting is still a modal; Pins is empty.
- `projectPage.itemForms` (contract, section 4): the forms of a product's items in the shell's Details tab, declared, not written: create, edit, delete, the item's chat, and "Save as new" when someone else deletes what one is editing. `selectedItemId()` is the item selected. The template uses both: its notes are now a list (`tplNotes`), and the one text of its version 0.4.0 (`notes`) is not converted: it stays in the database, and the new version does not show it.
- The shell never loses typed text without asking: a link, Back, signing out and Cancel ask (Save, Discard, Stay), a reload gives the browser's warning; "Unsaved" marks the item and the button that opens the panel, `{{> UnsavedMark}}` in a product's templates. `formSession` has an optional `changed` callback. `tests/shell-leave.js`.
- Forms (`formSession`, so the modals too): "Use theirs", "Keep mine", "Take theirs" and "Save mine instead" work at the first press, with the mouse, touch and the keyboard. The notice was drawn again when the field lost the focus, so the button was replaced under the press; now it is drawn again only when it changes. If it changes during the press, the press does nothing and the new value is shown. The buttons no longer move away under the pointer when the notice, or "X is editing this now", above them goes: that waits for the end of the press. `tests/shell-notice.js`.
- The shell's sheet, on a phone, is a dialog: the focus stays inside, the page behind it is inert, Escape closes it and gives the focus back. With the on-screen keyboard open the field and Save stay in sight. A question about unsaved changes no longer shows two Save buttons. `tests/shell-dialog.js`.
- Every product: `<html>` has `lang`, the user's language (`en` from the server, then `client/lib/i18n.js`).
- The shell: the browser's title is view, project, product; the Overview's chart is bars per day, with a summary in words (the pages without the shell keep the line chart, as it was); the Details tab's help is the view's (`help`, an optional i18n key of a tab of `projectPage.tabs`); the tablet's rail has names under the icons; "Saved." and "Deleted." no longer cover the panel. `tests/shell-pages.js`.
- The shell has a thinner style, in variables that daisyUI and Bootstrap follow (contract, section 4): weight 500, text 13px and controls 30px high with a mouse, slate greys, white buttons with a thin border, a thinner focus outline. Sizes on a phone and with touch stay.
- The shell's chart has the edits in the edit colour and the comments in the discuss colour. Its pages have all their texts in Spanish (some were empty, as the chat's Send button); "discuss" is "Conversar", "discussions" "Conversaciones". On a phone a longer name in the bottom bar takes room from the shorter ones instead of being cut.
- The contract lists the shell's style variables and what a product must not change (section 4); `docs/platform/PRODUCT-STYLE.md`, section 6, has the reasons.
- `tests/checkpoint.sh` runs the shell's scripts for a product that uses it. The tests wait for Meteor, not a fixed time, nor the icon font's CDN; `chat-trace.js`'s dates are checked against the day of the run.
- `tests/routes.js` compares the lists of users and projects without counting their rows, so more test users no longer change the result. Make the `baseline` of `tests/checkpoint.sh` again.
- A tab of `projectPage.tabs` may have a `label`, an i18n key: its short name in the shell's sidebar.
- `tests/shell.js` checks the shell, `tests/shell-chat-dock.js` its chat (`chat-dock.js` runs it by itself for a product with the shell), `tests/shell-presence.js` presence and the form rules (`presence.js` runs it in the same way), `tests/shell-edit.js` the rest of the editing; `chat-trace.js` works with both layouts.
- A product can't have the prefix `Omp` in `product.json`: it is the platform's.

## 0.4.0 — 21 December 2026

Branch `svg-fonts` (2026-12-12), nothing changes for a product: the work is in OpenMetaDesign (its branch `svg-fonts`). The text of its 13 SVG drawings (the label images of activity systems, processes, flows and contradictions, and two drawings of the help modals) is outlined from IBM Plex Sans, so they no longer depend on a font the viewer may not have (they named 'Fira Sans'); each `<svg>` has `role="img"`, an `aria-label` and a `<title>`. OpenMetaDesign's `docs/SVG-DRAWINGS.md` and `scripts/outline-svg-text.py` say how. In this repo: two notes in `docs/platform/TODO.md` (the template's logos still have live text; OpenMetaDesign's label images have no `alt`).

Branch `font-plex` (2026-12-12), additive (no version change): fonts and marks, set by the author (docs/platform/PRODUCT-STYLE.md, section 5).
- Default fonts: IBM Plex Sans for all text and IBM Plex Mono for monospace text, instead of Bootstrap's system fonts; Dosis only for the brand (its name with its mark). Self-hosted in `app/public/fonts/` (IBM's official releases; OFL 1.1), `@font-face` in `client/stylesheets/fonts.css`. A product's font tokens still replace them.
- New token `font.mono` (`--omp-font-mono`, also `--bs-font-monospace`). `font.display` is now the brand's font only; the generic home page's tagline is in `font.body`.
- New templates `{{> BrandName}}` and `{{> BrandTitle}}`: `<span class="brand-name"><span class="brand-mark">MARK</span>Name</span>`, as on the project website (the mark at least 1.4em wide). Used for the navbar brand without a logo and the generic home page's heading. `{{brand.displayName}}` and `{{brand.pageTitle}}` stay plain strings.
- Headings heavier: new tokens `font.h1-weight` (default 700) and `font.heading-weight` (default 600, `h2` to `h6`), `$type` `fontWeight`; Bootstrap had 500. A product that gives its body font's files must have a file of each heading weight (checked at startup).
- The brand: one rule on `.brand-name` and `.brand-mark` (the brand token, 700, `font-synthesis: none`).
- Marks aligned with the project website: the platform's is `+++` (`platform.json`, was `■■■`), the template's `---` everywhere (`docs/products.json`, the README, the contract, the student docs; was `□□□`); OpenMetaDesign keeps `÷÷÷`.

Branch `realtime-core` (December 2026): editing by several people at once (docs/platform/REALTIME.md). Breaks 0.3 products: `product.json` must say `"platform": "0.4"`. Merged 2026-12-11, in three stages: A (REALTIME.md section 11: the versions collection and the item operations, the Breaking item and the first four Added items below), B (section 13) and C (section 14), then a follow-up (section 14.7); the presence rules were then refined on branch `presence-fix` (under Changed).

Breaking:
- The version history moved out of the project document into its own collection, `ProjectVersions` (one document per version: `projectId`, `number`, and either `diff`, for `editProject` changes, or an operation entry). `project.versions` no longer exists; `versionsCount` stays. Publication `projectVersions(projectId)`, for the project's readers; the Versions and JSON tabs read it. A startup migration moves existing versions out (development databases are migrated at their first start on 0.4 and can't go back to 0.3 without a backup).

Added:
- Item operations, on the server (`api.js`) and as methods: `addItem`, `updateItem`, `removeItem`, `moveItem`, `updateProjectFields`, with a **per-field check**: each changed field carries the value the user started from, and is written only if the stored value still equals it (one atomic update); otherwise `{ status: 'conflict' }` with both values and who saved; a deleted item gives `{ status: 'not-found' }` and no version. One version per operation, built from the operation (contract, section 3).
- `defineProduct`: `items` (the product's item arrays: `path`, `parent`, `id`, `counter`, `numberField`, `label`), checked at startup and by `bin/check-product`; server hooks `canEditItem`, `prepareItem`, `itemChanged` (the product's copy collections kept in step within the operation).
- Repeated updates of one field by one user within 60 s merge into one version (`COALESCE_MS`); the edit statistics still count each save.
- `tests/realtime-items.js`: two-session checks of all this (results next to the 0.3 audit's).
- Stage B (REALTIME.md section 13), additive: presence (`ProjectPresence`, publication `projectPresence`, method `presenceBeat`; client `setEditing`, `editorsOf`, `whoIsHere`, `userColor`, `presenceMarkers`; "Here now" under Participants; "X is editing this now" markers); the form helper `formSession`; the redraw helpers `redrawFrom` and `zoomKeeper`; the chat dock on project pages (rooms `<projectId>-project` and the open modal's, unread counts, a column of the open modal, a drawer on small screens); `items` kinds may have a `name`. Tests `presence.js`, `chat-dock.js`, `redraw.js`, run by `checkpoint.sh` with `realtime-items.js`.

- Stage C (REALTIME.md section 14), additive: `updateItem` takes paths into an object field of the item (`time.start`, `subject.description`), recorded in versions with `/`; server hook `prepareChanges` (sees an update before it is written: refuse a field, check values, add fields); `itemChanged` may return `{ fields }` it derived and wrote (added to the operation's version); `formSession` follows select2 selects and widgets (`widgets`, and `dateTimeWidget` for the date pickers, in `api.js`), reads number inputs as numbers and takes a custom `save`; presence markers outline a select2's box. `tests/realtime-items.js` also covers contradictions, nested fields and moves through OpenMetaDesign's activity modal; `tests/settings.js` stores a secret field for its checks when the database has none (it failed on fresh databases).

- Follow-up (REALTIME.md section 14.7), additive: `removeItem(userId, projectId, kind, itemId, { with: [{ kind, itemId }] })` on the server removes the item's dependents in the same update (a cascade: OpenMetaDesign's flows and contradictions of a deleted activity), with `canEditItem` and `itemChanged` for each, and records **one** version, its `cascade` listing the dependents as they were removed (shown in the Versions tab); the result's `removed` lists them. The `removeItem` method takes no options; removing one item is unchanged. `tests/realtime-items.js` checks it.

Changed (behaviour):
- The platform's field editor saves with `updateProjectFields` (per-field check) and closes only when the save succeeded; a conflict stays open with both values.
- The element id `project` is reserved: `<projectId>-project` is the whole project's chat room ("Whole project").
- The Modal helper clears `Session 'discussionToShow'` when the last modal closes.
- Fixed: the JSON tab was empty since the versions moved out (minimongo refused the cursor's `{ _id: 0 }`).
- The chat with a modal open is a column of the modal (the author's choice, variant A); variant B (the page's dock above the backdrop, the modal's focus trap off) and the `?chat=A|B` switch were removed.
- Presence (branch `presence-fix`, REALTIME.md section 14.8): a form reports one field, the one the user is in (focused, or a widget clicked), and none once the user leaves it, even if it was changed and not saved (before: every changed field, so one person showed in several fields); the user leaves it with another field, a click outside, closing the form, another tab or window. `editorsOf` leaves out this session only, not this user: another window of the same account is shown. A page that goes (reload, closed) clears its fields at once.
- Presence, refined (branch `presence-fix`, 12 December 2026, REALTIME.md section 14.8; it refines the one-active-field rule above): the field the user left keeps its marker while the user is in the chat dock (the page's, or the modal's column), and for 10 s after any other blur (a click elsewhere, another tab or window; `PRESENCE_LINGER_MS`); coming back to the field within that time keeps it. Another field, closing the form, a reload or closing the page still remove it at once. What counts as being edited (never overwritten, the per-field check) is unchanged. Client only (`formSession`); no UI change.

## Unreleased within 0.3 (before realtime-core)

Branch `student-protocol`. Nothing changes for an existing product.

- `docs/students/`: documentation for doctoral students who build a product: quickstart, protocol, brief, porting guide, checklist, running your own server.
- `bin/check-product`: checks the product in the slot without starting the app, with the platform's own startup checks, then runs the product's tests (`tests/**/*.test.js`).
- `docs/products.json`: the list of approved products, checked by `docs/check-products.mjs`, and shown in the README; issue and pull request templates to propose a product.
- The contract documents `updateProjectAsync`, products that keep their data in the project document, blank strings in arrays, discussions on a product's elements, the mark's glyphs and the visualization's height.
- Branch `discussion-fix`: a discussion is recorded (the project's `discussions`, the product's `discussionAdded`) once, at its first comment, instead of at every comment from the second on; an element's id may contain `-` (the room `<projectId>-item-1` is `item-1`'s, no longer `item`'s); a room without an element is refused (`invalid-room`).
- Branch `platform-tests`: the platform's tests against the running app are in `tests/` (`tests/checkpoint.sh`, `tests/run`, see `tests/README.md`). A product plugs in with its own `tests/app/` scripts and `tests/app/suite.json` (its scripts, and its settings fields for `settings.js`); `bin/check-product` skips the product's `tests/` when it checks imports.

## 0.3 — 7 December 2026

Commit `c1e1447` ("Platform 0.3"), branches `project-visibility` and `product-style`.

Breaking:
- The platform's `app/package.json` no longer has `d3`, `leaflet` and `node-geocoder` (OpenMetaDesign's). A product that imports npm packages the platform doesn't have brings its own `package.json` and `package-lock.json`, installed in the slot; packages the platform has are its peer dependencies (contract, section 10).
- Who reads a project: only an admin, its owner and the users invited to it; anonymous users read no project. A product's publications of project documents go through `publishProjectDocuments`.
- `discussionTarget(attachedTo, projectId)` gets the project's id, and must look the element up in that project only.
- The platform's CSS no longer has OpenMetaDesign's colours and fonts (orange, Fira Sans, Dosis from Google Fonts, 14px): a product without tokens looks like plain Bootstrap.

Added:
- Design tokens: an optional `tokens.json` (W3C Design Tokens format), checked at startup, turned into `--omp-*` CSS variables (contract, section 5).
- In the API: `publishProjectDocuments`, `requireProjectReader`, `canReadProject`, `publishProjectAutocomplete`.

Added later within 0.3, nothing breaks:
- 7 December 2026, commit `3103068` (branch `brand-mark`): the brand's optional `mark`, a short string shown before the name and the title, and its copy in `tokens.json`.
- 7 December 2026: the platform became its own repo, OpenMetaPlatform, with an empty product slot; `bin/use-product` with `--ref` and OpenMetaTemplate as the default product; the Docker build chooses the product (`PRODUCT_REPO`, `PRODUCT_REF`); the compose file split into a base file and optional LimeSurvey and Portainer files.

## 0.2 — 6 December 2026

Commit `0796cb7` ("Platform 0.2") and the rest of branch `platform-api`.

Breaking:
- Each entry file (`both.js`, `server.js`, `client.js`) ends with `export default defineProduct({ ... })`, checked at startup: unknown keys, keys in the wrong file and wrong types stop the app.
- `product.json` has a `prefix`, and every template's name starts with it; and a `license`.
- Settings are declared: the platform's `TOS` and `privacy`, the product's `settingsFields`. `updateSettings(values)` takes an object of declared keys (it took three strings). Secret settings go to admins only.
- Tab titles are i18n keys.
- The globals `thisProject` and `thisProjectID` are gone: `currentProject()` and `currentProjectId()` from the API.
- Static files are in the product's `public/`, served at `/product/...`.

Added:
- `editProject(userId, projectId, change, options)`: the permission check, the write and the version in one call.
- `i18n`, `currentProject`, `currentProjectId` in the API.

## 0.1 — 6 December 2026

Commit `e273332` ("Platform: what a second product needed"), branch `platform-contract`: the first contract, written from the template product. `product.json` with a platform version, defaults for every hook, the generic home and help pages, `bin/use-product`.

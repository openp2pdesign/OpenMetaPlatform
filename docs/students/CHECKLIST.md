# Checklist: before you call a product done

Go through it before a release of your product, before you put it on a server, and before you propose it for the listing. For each item, write down how you checked it: **ran** (a command, a test, a click-through) or **read** (in the code only).

The same list, as tick boxes, is `CHECKLIST.md` in your product's repo (from OpenMetaTemplate), and the PR template of a listing.

## 1. Contract version

- `product.json`'s `platform` is the version of the platform you run on (`platformVersion` in `app/imports/platform/api.js`; today `0.5`).
- You read the platform's [CHANGELOG](../../CHANGELOG.md) since the version you started from.
- How: `bin/check-product` (the line `platform: ...`).

## 2. Tests

- `bin/check-product` ends with `check-product: passed`. It checks `product.json`, the prefix of every template, the three `defineProduct` declarations with the platform's own startup checks, the brand, the mark, `tokens.json`, the logos, the i18n keys of tabs and settings, the prefix of every text key, that every CSS rule is under your own class, that no two views have the same address, imports of the platform only through its API, no `.env`; then it runs your `tests/**/*.test.js`.
- Your pure logic has tests (`tests/*.test.js`, [PORTING-GUIDE.md](PORTING-GUIDE.md#reusing-pure-logic)).
- With the app running and your product in the slot, the platform's `tests/checkpoint.sh <label>` ends with `CHECKPOINT OK`: the platform's permission, visibility, chat, settings and assets checks on your product, then your own scripts (`tests/app/`, listed in `tests/app/suite.json`, with your settings fields; see [tests/README.md](../../tests/README.md)).
- The app starts (`meteor run`) with no error in the terminal or in the browser console, and every view and edit action works: click through it with two accounts.

## 3. Permissions and visibility

Click through with four users: the project's owner, a user invited to it, a user not invited, and logged out. And as the admin.

- Write a script per method in your `tests/app/` (the template's `notes.js` is the model): each actor calls it, and it says who got `not-authorized`.
- Every change of a project goes through the item operations (`updateItem`... or `updateProjectFields`, [contract, section 3](../platform/PRODUCT-CONTRACT.md#item-operations-and-the-per-field-check-04)) or `editProject` (or calls `requireProjectEditor` first). A user not invited gets `not-authorized`, also from the browser console (`Meteor.call('mytAddItem', projectId, ...)`).
- Every publication of your collections goes through `publishProjectDocuments`. A user not invited receives nothing of the project: in the browser's developer tools (Network, the `websocket` connection, Messages), no `added` message carries that project's documents.
- Every method that looks a document up by an id the client sends selects it by `_id` **and** `projectId`.
- Methods that only read call `requireProjectReader`.
- Secret settings are declared `secret: true` and read only on the server.
- How: the rules are in the platform's [CLAUDE.md](../../CLAUDE.md#permissions) and the [contract, section 8](../platform/PRODUCT-CONTRACT.md#8-platform-api-importsplatformapijs).

## 3b. Several people at once

- Your arrays that people edit are declared as `items` (`bin/check-product` lists them), and written with the item operations, not with a `$set` of a whole array built from a copy.
- Your forms take a copy when they open, send `{ from, to }` for the fields the user changed, and show a `conflict` with both values and a choice. Open the same form in two browsers, save in one, then in the other: nothing is lost without a message.
- A form declared in `projectPage.itemForms`, or one that uses `formSession`, does this by itself.
- How: the template's notes and its `tests/app/notes.js` (its part `conflict`), the platform's `tests/realtime-items.js` ([REALTIME.md](../platform/REALTIME.md)).

## 4. Brand mark and tokens

- `brand.js` has your own name, title and description, not the template's. The example mark `---` is replaced or removed; yours is, by convention, one symbol repeated three times, attached to the name (`bin/check-product` notes one that isn't).
- The mark looks right in the page title, the navbar and on the generic home page, in your fonts (`bin/check-product` checks its characters, not whether your fonts draw them).
- `tokens.json`, if any, gives the same name and mark as `brand.js` (checked by `bin/check-product`).
- Your logos and favicon are in `public/` and load (`/product/...`).

- With `"layout": "shell"`: no CSS rule of yours has `.omp-shell`, `.omp-ui`, `.omp-edit-button` or `.omp-discuss-button` in it, or sets a `--omp-` variable (`grep -rnE "\.omp-|--omp-[a-z-]+:" --include='*.css' .` in the product finds nothing). Your view looks right at 1440, 1024 and 390 pixels, and its `label` fits in the tablet's rail.

## 5. Fonts and licences

- Fonts are self-hosted in `public/` (no Google Fonts or other CDN), each with its licence file next to it.
- `product.json` has `license` (SPDX), and `LICENSE` has its text. See [PROTOCOL.md](PROTOCOL.md#licence).
- Every third-party file (fonts, icons, images, copied code) is listed in your README with its licence, and that licence allows the use.
- npm packages: only what you need, each with a licence compatible with yours; `package-lock.json` matches `package.json`.

## 6. No secrets, no `.env`

- No `.env`, API key, password, token or private data in the product's repo, its history included (`git log -p | grep -i 'key\|secret\|password'`).
- No participants' data in the repo, not even as test fixtures.
- `bin/check-product` finds no `.env` (it checks the files, not the history).

## 7. Docker build

- From the platform's root, with your product in the slot: `docker compose build meteor` succeeds, and its log says `Product: the one in app/imports/product`.
- Or, as on a server: `PRODUCT_REPO` and `PRODUCT_REF` (a tag) set in `.env`, and the build clones it. See [RUN-ON-YOUR-SERVER.md](RUN-ON-YOUR-SERVER.md).

## 8. Docs

- Your README says: what the product is (from your brief), the platform version it runs on, how to run it (a link to the platform's [quickstart](README.md#quickstart) is enough), its licence and the licences of third-party files, and how to cite it.
- `BRIEF.md` is up to date.
- `CHANGELOG.md` in your product, with the version in `product.json`.
- A release is a git tag (`v0.1.0`) that matches `product.json`'s `version`.

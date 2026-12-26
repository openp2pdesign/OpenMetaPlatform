# Porting guide: from a prototype to a product

A prototype shows the idea. A product is the same idea, rebuilt inside the platform's rules, so that many people can edit the same project safely, with a history. **A prototype is ported, not copied**: some of its code moves over almost unchanged, most of it is replaced by what the platform already does.

Read the [product contract](../platform/PRODUCT-CONTRACT.md) next to this page: it is the reference, this page is the route.

## What comes from the platform

You don't write any of this. Your product gets it by being in the slot.

| The platform gives | Your prototype probably had |
|---|---|
| Accounts, sign-up, login, password reset, profiles; the first user is admin | fake users, or none |
| The list of projects; create, delete; title, description, release, licence | a single document in memory or in `localStorage` |
| Who may read and edit a project: its owner, the users invited to it, admins ([permissions](../../CLAUDE.md#permissions)) | everyone edits everything |
| A version for every change, with its diff (the Versions tab), and the edit statistics chart | nothing, or undo |
| Discussions attached to the project's fields, and a chat per discussion | nothing |
| The JSON tab (the project's raw data) | a "download JSON" button |
| The Admin page and its settings form; terms of service and privacy pages | config files |
| Layout, navbar, Bootstrap 5, translations (`i18n`), modals (`Modal.show`) | its own page |
| The Docker build and the production stack | nothing |

## What you write

All of it in your product's repo, nothing in the platform's.

| File | What | Contract |
|---|---|---|
| `product.json` | name, title, version, platform version, prefix, licence | [section 1](../platform/PRODUCT-CONTRACT.md#1-files) |
| `brand.js`, `tokens.json`, `public/` | name, mark, logos; colours and fonts; static files at `/product/...` | [sections 5, 6](../platform/PRODUCT-CONTRACT.md#5-brand) |
| `schemas.js`, `both.js` | your fields of the project document (`projectFields`), your collections, your settings | [sections 3, 7](../platform/PRODUCT-CONTRACT.md#3-the-project) |
| `server.js` (and `methods.js`, `publications.js`) | nothing for the items (below); one Meteor method for each other edit action, through `editProject`; publications of your collections through `publishProjectDocuments`; the optional hooks | [sections 3, 8](../platform/PRODUCT-CONTRACT.md#8-platform-api-importsplatformapijs) |
| `client.js`, `ui/` | Blaze templates: the main view, the tabs; the forms of your items (declared), or modals that edit | [section 4](../platform/PRODUCT-CONTRACT.md#4-client-clientjs) |
| `lib/` | your pure logic (below) | |
| `tests/` | tests of the pure logic (`*.test.js`), run by `bin/check-product`; `tests/app/`: scripts run against the app by the platform's `tests/checkpoint.sh` (not `*.test.js`) | [tests/README.md](../../tests/README.md) |
| `i18n/en.i18n.json` | every text shown to users, as keys (`{{_ "myt_title"}}`) | [section 4](../platform/PRODUCT-CONTRACT.md#4-client-clientjs) |
| `package.json`, `package-lock.json` | only if you need npm packages the platform doesn't have (e.g. `d3`) | [section 10](../platform/PRODUCT-CONTRACT.md#10-npm-dependencies) |

The template has each of these in its smallest form. Grow it one step at a time, and run the app after each.

## The route

1. **Sort the prototype's code into three piles.**
   - *Pure logic*: functions that take data and return data (a layout, a score, a parser, a validation). They move over.
   - *Drawing*: D3 or SVG code that turns data into a picture. It moves over, with a new frame around it.
   - *Everything else*: state, storage, users, routing, the UI framework, fetch calls. It is replaced.
2. **Write the data model** (brief section 5) as `projectFields` or collections. Few, small elements can live in the project document, with no collection, no publication and fewer hooks; many, large or often-edited ones belong in collections ([contract, section 3](../platform/PRODUCT-CONTRACT.md#3-the-project), "A product's data in the project document only"). Load the product, create a project, look at the JSON tab.
3. **Write the edit actions** (brief section 3). Arrays of elements: declare them as `items` and use the platform's item operations, which need no method of your own (`Meteor.call('updateItem', projectId, 'cards', cardId, { title: { from: copy.title, to: newTitle } })`): one atomic write per element, conflicts reported, one version each ([contract, section 3](../platform/PRODUCT-CONTRACT.md#item-operations-and-the-per-field-check-04)). Prefer flat arrays with a parent id field to arrays inside arrays. Anything else: one method per action, with `editProject`. Try each from the browser console and watch the Versions tab.
4. **Draw**: the main view, then the tabs. Read the data with `currentProject()` (or your collections), never from a variable the template filled once.
5. **Edit from the UI**: for your items, declare a form and write two buttons (below, "Editing your items"). Anything a form of text fields can't do: a modal that calls the item operations or your methods.
6. **Texts and look**: i18n keys, `tokens.json`.
7. **Check** ([CHECKLIST.md](CHECKLIST.md)).

## Editing your items

With `"layout": "shell"` in `product.json`, the platform edits your items in the panel's Details tab. The template's notes are the example to copy; for cards it would be:

1. The data, in `schemas.js` and `both.js`: an array field, and its name as items.

   ```js
   projectFields: { mytCards: { type: Array, optional: true }, 'mytCards.$': { type: CardSchema } },
   items: { cards: { path: 'mytCards', label: 'title', name: 'myt_card' } }
   ```

2. The form, in `client.js`: which fields, and their names (i18n keys).

   ```js
   projectPage: {
       itemForms: { cards: { fields: [{ name: 'title', label: 'myt_card_title' }, { name: 'text', label: 'myt_card_text', long: true }] } }
   }
   ```

3. The buttons, in your view: `data-edit-item` selects a card, `data-add-item` starts a new one.

   ```html
   <button type="button" data-add-item="cards">{{_ "myt_cards_add"}}</button>
   {{#each card in cards}}
   <button type="button" data-edit-item="cards" data-item-id="{{card.id}}">{{card.title}}</button>
   {{/each}}
   ```

You write no method, no modal and no save. The platform does the rest: the others' changes show at once, a conflict gives a choice, "X is editing this now", unsaved text is kept between the tabs, Save, Discard or Stay when something else is selected, Delete with a confirmation, the item's own chat, and "Save as new" when someone else deleted what you were writing ([contract, section 4](../platform/PRODUCT-CONTRACT.md#the-shell-layout-shell)).

Your view is a tab in `client.js` (`projectPage.tabs`): `label` is its short name in the sidebar (about ten letters), `help` what the Details tab says while nothing is selected. The shell gives your view its text, greys, borders and button sizes: write it with `omp:` classes on a root with `omp-ui`, or with Bootstrap's, and add no colours of your own for text, lines or buttons. Don't restyle the shell, and don't use the edit and discuss colours for anything else ([contract, section 4](../platform/PRODUCT-CONTRACT.md#the-shell-layout-shell), "What a product must not change").

## Reusing pure logic

Put it in `lib/` as plain ES modules that import nothing from Meteor (`meteor/...`) and nothing from the platform (`/imports/platform/api.js`). Then the same file runs in the browser, on the server and in tests.

- Write the file extension in imports between these files (`import { score } from './score.js'`): Meteor accepts it without, Node (the tests) doesn't.
- Test them with Node's built-in test runner, nothing to install. `bin/check-product` runs every `tests/**/*.test.js` of the product:

```js
// tests/score.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { score } from '../lib/score.js';

test('an empty project scores 0', () => {
    assert.equal(score([]), 0);
});
```

- A function that needs the database belongs in a method (server), not in `lib/`.

## Reusing D3 code

D3 v7 is not part of the platform: add it to your product's own `package.json` ([contract, section 10](../platform/PRODUCT-CONTRACT.md#10-npm-dependencies); OpenMetaDesign does the same). The template has none: create it first, in the product's root, **before** any `npm` command there (without it, npm would change the platform's `app/package.json` instead):

```json
{
    "name": "mytool-product",
    "private": true,
    "version": "0.1.0",
    "license": "MIT",
    "dependencies": {}
}
```

Then, from the platform's `app/` folder:

```
(cd imports/product && meteor npm install --package-lock-only d3@^7.9)
meteor npm run install-product-deps
```

Commit both `package.json` and `package-lock.json` in your product. Packages the platform already has (`jquery`, `moment`, `pnotify`, `deep-diff`...) are peer dependencies, never your own.

Then give the drawing code a Blaze frame: draw when the template is on the page, and draw again when the data changes.

```js
// ui/view.js (the template MytView, in ui/view.html: <svg class="myt-view"></svg>)
import { Template } from 'meteor/templating';
import * as d3 from 'd3';
import { currentProject } from '/imports/platform/api.js';
import { layout } from '../lib/layout.js';    // pure logic
import { draw } from './draw.js';            // the prototype's D3 code, as a function draw(svg, data)

Template.MytView.onRendered(function() {
    const svg = d3.select(this.find('svg.myt-view'));
    // Runs again whenever the project changes (another user's edit included)
    this.autorun(() => {
        const project = currentProject();
        if (project) draw(svg, layout(project));
    });
});
```

- Make `draw` idempotent: D3's `join()` instead of `append()` on every call, or clear the SVG first.
- Select inside the template (`this.find`, `this.$`), never `d3.select('body')` or a global id: the page has other things on it.
- Clicks on the drawing call methods (`Meteor.call`), they never change the data in place. The change comes back through `currentProject()` and the autorun redraws.
- Others edit the same project at the same time: the declared forms take care of it. A form of your own takes a copy when it opens and never binds `value=` to reactive data; it sends `{ from, to }` and shows a conflict. A redraw keeps the user's zoom and pan.
- `autorun`s stop by themselves with the template; stop your own timers and window listeners in `onDestroyed`.
- Prefix the CSS classes (`myt-`), and give your container a height in your CSS: the platform fixes none, so a drawing sized from `clientHeight` gets 0 ([contract, section 4](../platform/PRODUCT-CONTRACT.md#4-client-clientjs)).
- Saving what is not content (node positions after a drag, a zoom) with `editProject` makes a version per drag. Use `requireProjectEditor` and then `updateProjectAsync`: no version ([contract, section 8](../platform/PRODUCT-CONTRACT.md#8-platform-api-importsplatformapijs)).
- A discussion on one of your elements: the platform's chat and its `DiscussModal` ([contract, section 3](../platform/PRODUCT-CONTRACT.md#discussions-on-the-products-elements)).

## Tailwind and daisyUI classes

The platform builds Tailwind and daisyUI for your product: you install nothing. Their classes start with `omp:` (`omp:btn`, `omp:flex`), so they don't clash with Bootstrap's. `omp:` is the platform's prefix, the same in every product: it is not your own (`Tpl`, `Myt`), which stays on your templates, methods, i18n keys and your own CSS classes (`tpl-notes`). The new UI area is an element with the class `omp-ui`, and everything inside it:

```html
<div class="omp-ui">
  <button class="omp:btn omp:btn-primary">Save</button>
</div>
```

- **Prefixed classes only inside the new UI area.** Tailwind's reset applies only there: outside it they mix with Bootstrap's styles. `check-ui-css` does not catch this one: look for it yourself.
- **Bootstrap outside it, and only outside.** Inside the area a Bootstrap button loses its background, padding and border.
- **Never an unprefixed Tailwind class.** `flex` does nothing, and `p-4` is Bootstrap's (24px, not Tailwind's 16px). Write `omp:flex`, `omp:p-4`.
- **Never your own prefix with a colon.** `tpl:btn` does nothing: write `omp:btn`.
- **Write class names whole.** Tailwind finds them by reading your files, so `omp:btn-{{kind}}` or `'omp:btn-' + kind` gets no CSS. Write each full name: `{{#if danger}}omp:btn-error{{else}}omp:btn-primary{{/if}}`.
- **Run the check before you commit**, in the platform's `app/`: `meteor npm run check-ui-css`. It must end with `0 errors`; `bin/check-product` runs it too. If it says the CSS is out of date, run `meteor npm run build-ui-css` and check again.

## What does not move over

- **Storage.** No `localStorage`, no files, no fetch to your own backend: the data is the project document and your collections, changed only by methods.
- **Users and rights.** No user list of your own, no "admin mode". Use the platform's roles; check them on the server (`editProject` does).
- **The UI framework.** React, Vue, Svelte components are rewritten as Blaze templates. Keep their logic (pure functions), not their components.
- **Routing.** The platform owns the pages: your views live on the project page (main view, tabs), your forms in its Details tab or in modals.
- **Secrets.** An API key in the prototype becomes a secret setting (`settingsFields` with `secret: true`), set by the admin on the Admin page, read on the server only ([contract, section 7](../platform/PRODUCT-CONTRACT.md#7-settings)).

## Common mistakes

- Writing from the client (`Projects.update(...)` in a template): denied. Call a method.
- A method without `editProject` (or without `requireProjectEditor`): anyone could change any project.
- Saving a whole array (or a whole element) built from a copy the client read earlier: another user's change made meanwhile is lost. Change one element, and only the fields the user changed (the item operations).
- Synchronous database calls on the server (`findOne`, `update`): use `findOneAsync`, `updateAsync`, and `await` them.
- Looking a document up by its id alone: select by `_id` **and** `projectId`, or an editor of one project reaches another's.
- A template, method, setting or i18n key without your prefix: templates are refused at startup; the others clash silently with another product's.
- Importing platform files other than `/imports/platform/api.js` (`bin/check-product` refuses it): they change without notice.
- Relative URLs to your files (`../logo.svg`): write `/product/logo.svg`.
- Changing a file in `public/` and not seeing it: `meteor npm run copy-product-public`.
- A second copy of a library the platform has (`jquery`, `moment`) in your `package.json`: declare it as a peer dependency.
- A text written in a template instead of an i18n key.
- A required string that users may leave blank, inside an array's elements: the whole save fails. Blank strings are removed, also in arrays (an array of strings loses its blank items, and the positions shift): make such strings optional ([contract, section 3](../platform/PRODUCT-CONTRACT.md#3-the-project)).
- Element ids with a `-` (`item-1`): their discussions get mixed up. Use `Random.id()`.
- A mark the product's font can't draw: `bin/check-product` checks the characters, not the font. Look at it in the browser.
- Editing the platform's files to make your product work. Ask instead.

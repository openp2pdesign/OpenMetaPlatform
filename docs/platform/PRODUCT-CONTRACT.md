# The product contract (platform 0.5)

What a product must give the platform, and what it gets from it. Written from what the minimal second product, the template product (`../OpenMetaTemplate`: projects with notes), needed on branch `platform-contract` (platform 0.1), changed on branch `platform-api` (platform 0.2, December 2026): one declaration per entry file (`defineProduct`), `editProject`, settings fields, a `public/` folder, translatable tabs, a template prefix and a licence in `product.json`; and on branches `project-visibility` and `product-style` (platform 0.3, December 2026): who reads a project, design tokens, and the product's own npm dependencies (section 13); and on branch `realtime-core` (platform 0.4, December 2026): the version history in its own collection, and item operations with a per-field check for editing by several people at once (sections 3 and 12); and on branch `ui-shell` (platform 0.5, December 2026): the shell, another project page a product may ask for (sections 4 and 11). Checked against OpenMetaDesign's product (`app/imports/product/`).

A product is a folder, not a Meteor package: the platform's slot `app/imports/product/`. Put one there with `bin/use-product <git URL or folder>` (see the script's header). Meteor loads nothing in `imports/` by itself: the platform imports the product's entry files.

## 1. Files

| File | Required | What it is | Imported by |
|---|---|---|---|
| `product.json` | yes | `name` (lowercase, no spaces), `title`, `description`, `version`, `platform` (the platform API version it is written for, `major.minor`), `prefix` (of its template names, a capitalised word: `Omd`, `Tpl`; not `Omp`, the platform's), `license` (section 9); optional `theme`, the name of its UI theme (default: the prefix in lowercase; section 5), and `layout`: `"shell"` for the shell (section 4; any other value is refused), and `globalStyles`, the stylesheets that reach outside the product's class (section 4) | `lib/product.js` (checked at startup), `client/lib/i18n.js`, `bin/use-product` |
| `both.js` | yes | Client and server: the product's collections and i18n files; ends with `export default defineProduct({ brand, tokens, projectFields, items, settingsFields })` | `lib/product.js` |
| `server.js` | yes | Imports `both.js`; methods, publications; ends with `export default defineProduct({ ...server hooks })` (section 3) | `server/product.js` |
| `client.js` | yes | Imports `both.js` and every template (`.html`, `.css`, `.js`, explicitly); ends with `export default defineProduct({ projectPage, pages })` (section 4) | `client/product.js` |
| `brand.js` | no | The brand (section 5), usually kept apart and imported by `both.js` | `both.js` |
| `tokens.json` | no | Design tokens: colours, fonts and their files, display name and logos (section 5) | `both.js`; the project website |
| `package.json`, `package-lock.json` | no (both or neither) | The product's own npm dependencies (section 10) | `app/scripts/install-product-deps.js` |
| `public/` | no | Static files, served at `/product/...` (section 6) | copied by `bin/use-product` |
| `i18n/<lang>.i18n.json` | no | The product's texts, imported by `both.js` | `both.js` |
| `LICENSE`, `README.md`, anything else | no | | |

`bin/use-product` refuses a product without `product.json`, `both.js`, `server.js` or `client.js`, without `prefix` (or with the platform's, `Omp`), written for another platform version, or with a template whose name doesn't start with the prefix; it warns when `license` is missing. The app refuses to start for the same reasons (`lib/product.js`: "The product X is written for platform Y, this is platform Z"; `client/product.js`: "The product X has templates without its prefix").

## 2. `defineProduct`

Each entry file ends with `export default defineProduct({ ... })` (from `/imports/platform/api.js`), with the keys of that file:

| Key | File | Type | Default |
|---|---|---|---|
| `brand` | `both.js` | object, required (section 5) | |
| `projectFields` | `both.js` | SimpleSchema fields, added to the project schema | `{}` |
| `settingsFields` | `both.js` | array (section 7) | `[]` |
| `tokens` | `both.js` | the product's `tokens.json` (section 5) | the platform's defaults: plain Bootstrap, with the platform's fonts |
| `items` | `both.js` | the product's item arrays (section 3, "Item operations"), 0.4 | none: the item operations change only the project's own fields |
| `canEditItem`, `prepareItem`, `prepareChanges`, `itemChanged` | `server.js` | the item operations' hooks (section 3), 0.4 | yes / unchanged / unchanged / nothing |
| `actions` | `server.js` | for the list of a project's actions: the kinds' names and the automatic fields (section 3, "The list of actions"), 0.5 | the kinds as they are, no automatic field |
| `initialProject`, `editableProjectFields`, `removeProjectData`, `discussionTarget`, `discussionAdded` | `server.js` | section 3 | section 3 |
| `projectPage`, `pages` | `client.js` | section 4 | section 4 |

`defineProduct` checks its argument when it is called, at startup: an unknown key (a typo such as `removeProjectDta`) or a value of the wrong type throws, naming the key. The platform's loaders then check that each file declared only its own keys ("`initialProject` belongs in the product's server.js, not in client.js") and that the file has a declaration at all. On the client, every tab title and settings label must be an i18n key with an English text. Nothing falls back to a default silently any more, except for keys that are left out.

The product's own modules (collections, schemas) may still be named exports of `both.js`: its other files import them from there.

## 3. The project

The platform's `ProjectSchema` has the generic fields: `title`, `description`, `release`, `license`, `createdBy`, `createdByID`, `createdAt`, `users`, `versionsCount`, and the stats. Since 0.4 the version history is **not** in the project document: it is the `ProjectVersions` collection (one document per version, `projectId` and `number`), and `versionsCount` is its count. The product adds its own with `projectFields` in `both.js`; the platform extends the schema with them before it attaches it:

```js
export default defineProduct({
    brand: brand,
    projectFields: { summary: { type: String, max: 10000, optional: true } }
});
```

- Make the product's fields optional, or give them in `initialProject()`.
- collection2 cleans every write: empty strings are removed (`removeEmptyStrings`) and strings trimmed. A field set to `''` is not stored; `$set: { summary: '' }` removes it.
- The same holds **inside arrays and embedded objects**. A blank string (`''`, or only spaces) in an optional field of an array's element is removed from that element; a blank element of an array of strings is removed from the array (`['t', '', ' ']` is stored as `['t']`: the positions after it shift); a blank string in a *required* field fails the whole write (`Meteor.Error` 400, `Label is required (items.0.label) in projects updateAsync`), and nothing is stored. So **make every string that a user may leave blank optional**, also inside arrays, and don't rely on the positions in an array of strings.
- Change a project only through the item operations (below) or `editProject` (section 8): they check the user, write and record the version.

**A product's data in the project document only.** A product may keep all its data in the project document (`projectFields`, arrays of embedded elements included), with no collection of its own: the template does (its notes). Then it needs no publication (the platform's `projects` publication sends the whole project document to the users who can read it), no `removeProjectData` (the data goes with the project) and no `discussionAdded`. Declare its arrays as `items` and change them with the item operations (below): each edit is then one atomic write of one item, and its version holds only that change. (An `editProject` change's version still holds the diff of the whole document.) Two limits:
- A MongoDB document is at most 16 MB. Since 0.4 the version history is no longer in it, but elements that are many, large or edited very often still belong in collections (OpenMetaDesign's flows and contradictions).
- Every reader receives the whole of a changed top-level field on every change (Meteor sends top-level fields whole): an edit of one activity resends all of `processes`.

`discussionTarget` (below) then looks the element up in the project document. Without it, a discussion on the element `a` is listed as `A` (the element's id with a capital first letter, the field editor's rule) with the icon `fa fa-book`:

```js
discussionTarget: async function(attachedTo, projectId) {
    const project = await Projects.findOneAsync({ _id: projectId, 'items.id': attachedTo }, { fields: { items: 1 } });
    const item = project && project.items.find(i => i.id === attachedTo);
    return item ? { description: item.label, icon: 'fa fa-circle' } : undefined;
}
```

Server hooks, all optional (`server/product.js` gives a default for each one the product leaves out):

| Key | Called by | Default |
|---|---|---|
| `initialProject()` → object | `createProject`: the product's fields of a new project | `{}` |
| `editableProjectFields` → array of field names | `editProjectField`: the product's fields the generic field editor may change, besides `title`, `description`, `release`, `license` | `[]` |
| `async removeProjectData(projectId)` | `deleteProject`: removes the product's own documents of the project | nothing |
| `async discussionTarget(attachedTo, projectId)` → `{ description, icon }` or undefined | `updateDiscussion`, for a new discussion: what it is attached to, if that is one of the product's elements of this project (select by `_id` *and* `projectId`: another project's element would show its title to this project's editors) | undefined |
| `async discussionAdded(projectId, elementId, discussionId, writeOptions)` | `updateDiscussion`, once, when the discussion is created (its first comment): records it in the product's element (select by `_id` *and* `projectId`) | nothing |

The template uses only `discussionTarget` (the name of a note's chat) of these. OpenMetaDesign uses all five.

### Item operations and the per-field check (0.4)

Several people may edit the same project, the same item, even the same form, at the same moment. There are no locks; instead every save says, for each field it changes, the value the user **started from** and the new one, and the server applies a field only if its stored value is still the starting one. Different items and different fields of one item never conflict; the same field changed by two people gives the second one a `conflict`, which the UI shows with both values and a choice: nobody's text is lost silently. A save into an item deleted meanwhile returns `not-found` and changes nothing.

Declare the arrays whose items are edited one at a time, in `both.js`:

```js
items: {
    processes:  { path: 'processes', label: 'title' },
    activities: { path: 'activities', parent: 'processes', counter: 'activitiesCount', numberField: 'number', label: 'title' },
    flows:      { path: 'flows' }
}
```

- `path`: the array's field: an `Array` field of `projectFields` whose items are objects, or with `parent`, a field of the parent's items (OpenMetaDesign's `processes[].activities[]`). One level of nesting at most; a new product had better use flat arrays with a parent id field.
- `id` (default `'id'`): the items' id field. `addItem` sets it (`Random.id()`).
- `counter` and `numberField` (together): a `Number` field of `projectFields`, incremented atomically by each `addItem`, whose new value is the new item's `numberField` (two adds at the same moment get two numbers).
- `label`: the field that names an item.
- `name`: what one item is called, for people (an i18n key or plain text): the chat dock's title is `<name>: <label>` (OpenMetaDesign: `Activity: Interviews`). Default: the kind.

`defineProduct` checks the shape and the top-level fields; the app checks nested paths against the project schema when it starts; `bin/check-product` reports the kinds.

The operations, on the server (`api.js`) and as methods of the same names (no method of the product's own is needed):

| Operation | What it writes |
|---|---|
| `addItem(userId, projectId, kind, item, { parentId, at })` → `{ status, itemId, number, version }` | the item, at `at` (default: the end), in its parent (nested kinds) |
| `updateItem(userId, projectId, kind, itemId, { field: { from, to } })` → `{ status, applied, conflicts, version }` | the fields whose stored value is still `from`; a field may be a path into an object field of the item (`time.start`, `subject.description`: up to three names, no `$` nor index), so that two parts of one object never conflict; a field and a path inside it can't be changed together. The version records a path with `/` (`time/start`), the conflict under the path as sent |
| `removeItem(userId, projectId, kind, itemId, { with })` → `{ status, version, removed }` | removes it; `with` (server only, for a product's own method): the items that go with it, `[{ kind, itemId }]` (a cascade: OpenMetaDesign's flows and contradictions of a deleted activity), removed in the same update, each with `canEditItem` and `itemChanged`, all in **one** version; `removed` lists the dependents that were there (one already gone is left out). Kinds in one top-level array (a process and its activities) can't be removed together |
| `moveItem(userId, projectId, kind, itemId, { parentId, at, fields })` → `{ status, moved, version }` | moves it within its array or into another parent, with `fields` changed in the same write (same check) |
| `updateProjectFields(userId, projectId, { field: { from, to } }, { fields })` → like `updateItem` | the project's own fields (`title`, `description`, `release`, `license` and `editableProjectFields`); `options.fields` (server only): the fields a product's own method may change |

From the client: `Meteor.call('updateItem', projectId, 'activities', id, { title: { from: copy.title, to: newTitle } }, callback)`.

`status` is `'ok'`, `'conflict'` or `'not-found'`; with `conflict`, `applied` lists the fields that were saved and `conflicts[field]` is `{ from, to, current, by, at }` (the stored value, and who saved it when). Values are compared as values: `null`, missing and `''` are the same, objects leaf by leaf. Permission and input errors are thrown (`not-authorized`, `invalid-kind`, `invalid-field`, `invalid-parent`, `invalid` for a schema error). Each operation: checks the editor, then the product's `canEditItem`; writes the item with **one atomic MongoDB update** (the check is in the update's selector); runs the product's `itemChanged`; then records one version built from the operation and the edit statistics. A conflict or a not-found makes no version.

Server hooks for the item operations, all optional:

| Key | Called | Default |
|---|---|---|
| `async canEditItem(userId, projectId, kind, op, itemId)` → boolean | after the platform's editor check (`op`: `add`, `update`, `remove`, `move`) | `true` |
| `async prepareItem(kind, item, { projectId, parentId, userId })` → item | `addItem`, before the write (e.g. ids of the item's own sub-elements) | the item |
| `async prepareChanges(kind, itemId, changes, { projectId, userId, item })` → changes | `updateItem`, after the permission check, before the write (`item`: as it is now): refuse a field (throw `invalid-field`), check new values (e.g. ids that must exist in the project), or add fields that follow from the changed ones (with their own `from`). A value derived from another item's field, or from two fields two users may change at once, is better settled in `itemChanged` (below): computed here, from the stored values of the other fields, it may be wrong when another update lands between the two | the changes |
| `async itemChanged(change)` → nothing, or `{ fields: { field: { from, to } } }` | after each item write, in the same operation, before its version: keep the product's copy collections in step. `change`: `{ op, kind, projectId, itemId, parentId, item, fields, from, to, userId, writeOptions }` (`fields`: the applied `{ from, to }` of an update or move, paths with `.`; `item`: the item added, removed, or as it is after an update or move). It may write a field of the item it derives (from the item as stored after the write, with the conditions in its own update's selector) and return it: the fields returned are added to the operation's version (OpenMetaDesign: a contradiction's level, from the two elements stored) | nothing |

The project write and the copy writes are separate writes (MongoDB transactions would need a replica set, which the production compose file doesn't run): if `itemChanged` fails, the error reaches the caller and the project has the change but no version. OpenMetaDesign's `itemChanged` writes only the changed fields to its copies, so that two updates of different fields at the same moment can't undo each other there.

**Versions.** One version per operation, built from the operation, never from a diff of the document: `{ op, kind, itemId, parentId, fields: { field: { from, to } }, item, from, to }` (a removal with `with` adds `cascade`: `[{ kind, itemId, parentId, item }]`, the dependents as they were removed), with `projectId`, `number`, `updatedAt`, `updatedAtBy`, `updatedAtByID` and `edits`. Repeated updates of **one field** of one item by **one user** within **60 seconds** (`COALESCE_MS`), with no other version in between, merge into the last version: its `to` and time change, its first `from` stays, `edits` counts the saves (the edit statistics still count each one). `editProject` changes keep their `{ diff }` versions. The versions are published by `projectVersions(projectId)`, to the project's readers only.

**Forms** (REALTIME.md, rules for products): take a copy of the values when the form opens, never bind `value=` to reactive data, send `{ from: copy, to: input }` for the fields the user changed, and show a `conflict` with both values and a choice. The platform's `formSession` (section 4, "Real-time helpers") does all of it for a form whose inputs carry `data-field="<field>"`; the platform's field editor uses it. In the shell a product writes no form: it declares its fields (`projectPage.itemForms`, section 4), as the template does for its notes.

### The list of actions (0.5)

The platform can list a project's actions, who or what did what, on what, and when ([ACTIONS.md](ACTIONS.md)). It needs nothing from a product. With the optional key `actions`, in `server.js`, a product says two things about its items:

```js
actions: {
    kinds: { activities: 'activity', contradictions: 'contradiction' },
    automatic: [
        { kind: 'contradictions', fields: ['level'], by: 'platform', on: ['add', 'update'] },
        { kind: 'activities', fields: ['location.latitude', 'location.longitude'], by: 'google-geocoding', on: ['update'] }
    ]
}
```

- `kinds` (optional): what **one** item of a kind is called in the list (default: the kind, `activities`). Small letters, digits, `_` and `-`; not `project`, `person`, `system`, `discussion` or `field`.
- `automatic` (optional): the fields of an item that the server fills in, not the person (a value your `prepareItem`, `prepareChanges` or `itemChanged` computes, or what a service answers). They don't appear under the person's name, but as an action of the system, caused by the person's.
  - `fields`: fields of the item, or paths into one (`location.latitude`); a field includes everything inside it.
  - `by`: who sets them: `platform`, or the name of a service.
  - `on`: `add` (when the item is added), `update`, or both. List only what is really automatic then: OpenMetaDesign does not geocode a new activity.

A version with only automatic fields counts as the person's edit. `defineProduct` checks the shape; the kinds and the fields are checked against `items` when the app starts, the kinds also by `bin/check-product`. Items deleted with `removeItem`'s `with`, and the content of a new project, need no declaration.

### Discussions on the product's elements

A discussion is a chat room named `<projectId>-<elementId>`: the platform's field editor uses `<projectId>-title`, `<projectId>-description`..., OpenMetaDesign `<projectId>-<activity's id>`. The project's readers read it, its editors post in it (`server/chat.js`). Each message is saved by the platform's `updateDiscussion` method (the chat calls it), in a `Discussions` document (`roomId`, `projectId`, `attachedTo`, `attachedToDescription`, `icon`, `comments`, `numberOfComments`) that the Discussions tab lists. A comment makes no version; it counts in the comments statistics.

To give one of the product's elements a discussion, on the client:

```js
import { Session } from 'meteor/session';
Session.set('discussionToShow', currentProjectId() + '-' + elementId);
Modal.show('DiscussModal');    // a modal with the chat; or {{> Discuss}} inside the product's own modal or tab
```

- `Discuss` (the chat window of the room in `Session.get('discussionToShow')`) and `DiscussModal` (a modal around it) are the platform's templates. They and the `discussionToShow` key are **not part of the API** (`api.js`): OpenMetaDesign and the field editor use them, and a change to them will be named in the changelog.
- The room's name is cut at its first `-`: before it, the project's id (Meteor's ids, `Random.id()`, have no `-`); after it, the element's id, which may contain `-` (`<projectId>-item-1` is the discussion of `item-1`). A room with nothing after the `-` is refused (`Meteor.Error('invalid-room')`).
- `<projectId>-project` is the whole project's room (the chat dock's "Whole project" tab; its discussion is called "Whole project"): no item or field of a product may have the id `project`.
- The chat dock (section 4) follows `discussionToShow` while a modal is open: a modal that sets it when it opens gets its room in the dock's "This item" tab. The Modal helper clears it when the last modal closes.
- The hooks: when the discussion is created (its first comment), `discussionTarget(elementId, projectId)` gives its description and icon, then the discussion is added to the project's `discussions` (`{ attachedTo, discussion }`) and `discussionAdded` is called, once. Later comments call neither. (Until `discussion-fix`, both happened from the second comment on, once per comment.)

## 4. Client (`client.js`)

```js
export default defineProduct({
    projectPage: {
        tabs: [{ id: 'view-notes', title: 'tpl_notes_tab_title', icon: 'fa fa-sticky-note', template: 'TplNotesTab', order: 10 }],
        visualization: null,   // template name: the big area above the tabs (in the shell: at the end of the Overview)
        info: null,            // template name: the column next to the description (OMD: OmdProjectCommunity)
        events: {},            // an event map added to the project page (ProjectsViz)
        subscriptions: [],     // publications the project page subscribes to
        itemForms: {}          // the forms of the product's items in the shell's Details tab, by kind (below)
    },
    pages: { home: null, help: null }   // template names
});
```

Everything is optional (`client/product.js` fills in the defaults); `projectPage` and each tab are checked for unknown keys too.
- **Tabs.** Shown with the platform's own tabs, Discussions (30), JSON (60) and Versions (70), sorted by `order` (in the shell, in groups: see "The views" below). `icon` is Font Awesome's (`fa fa-sticky-note`) or one of the platform's Tabler icons (`ti ti-cube`; the names are in `app/imports/platform/icons/tabler.js`: an icon that isn't there stops the client at startup, and `bin/check-product` fails). `title` is an **i18n key** (the tab's tooltip): the platform's are `tab_discussions`, `tab_json`, `tab_versions`. Optional `label`, another i18n key: the view's short name in the shell (default: the `title`); keep it to about ten letters, as it is also under the icon in the tablet's rail, 84px wide. For a longer word, the optional `short`, another i18n key: the name under that icon only, while the sidebar and the phone keep the `label` (OpenMetaDesign: "Contradictions", and "Contrad." under the icon). Optional `help`, another i18n key: what the shell's Details tab says in that view while nothing is selected (default: what the edit and discuss buttons do). Optional `slug`, not a key: the view's name in the address (`?view=<slug>`; lowercase letters, digits and `-`). Without it, the address is the `id` without `view-`: `?view=notes` for `view-notes`. OpenMetaDesign's ids have its prefix, and its addresses don't: `id: 'omd-view-flows', slug: 'flows'`. **Every view of a project has its own id and its own address**, the platform's included: the client stops at startup, and `bin/check-product` fails, when two are the same. The check (`viewsProblem` in `lib/project_views.js`) takes a list of the parts that give views to a project, as many as there are.
- **The visualization** (`projectPage.visualization`) is drawn in a full-width row (`col-12`, inside the page's Bootstrap `.container`), between the edits chart and the tabs. **The platform fixes no height**: the row is as tall as the template's content. A drawing that sizes itself from its container (`clientHeight`) gets 0 unless the product's CSS gives the container a height (OpenMetaDesign: `height: 1200px`), or the SVG a `viewBox`. The platform's CSS sets the font of every `svg` (`--omp-font-body`).
- **Pages.** `pages.home` replaces the whole home page. `pages.help` replaces the help page. Without them, the platform shows its own: a home (the brand's title and description, a button to sign in or to the projects, "How to start", and links to the source code, the terms and the privacy policy) and a help page (projects, edit and discuss, who sees what). A product's own page is inside the platform's header, in a Bootstrap `.container`, outside the area `.omp-ui`: it can be written with Bootstrap, or put `omp-ui` on its own root and use the parts of `look/parts.css`.
- **Project fields.** The project page draws the edit buttons of the project's fields itself: every `<span class="html-edit-button" id="html-edit-button-<field>">` in the page, the product's included. A click opens the platform's field editor (`EditHtml`), which also has the field's discussion.
- **Template names** share one namespace with the platform's and with each other: each must start with the product's `prefix` (`product.json`). The client checks it at startup, with the templates registered while the product's `client.js` loads (`imports/platform/template_names.js`); `bin/use-product` checks the `<template name="...">` of the product's `.html` files. So do two other things that share one list with the platform and the other products, checked by `bin/check-product` (not at startup):
  - **Text keys**: each starts with the prefix in lowercase and `_` (`tpl_note`, `omd_flow`), in every `.i18n.json` file; only `_locale` doesn't.
  - **CSS rules**: each selector starts with the product's class, the prefix in lowercase: `.omd ...`, `.omd.flow ...` or `.omd-...` (OpenMetaDesign has the class `omd` on the root of each view, modal and page; the template has classes `tpl-...`). `@media` and the like are looked into, the name of a `@keyframes` starts with `omd-`; `@font-face`, `@import` and any other rule are refused. A product changes Bootstrap inside its own views only (`.omd .modal`): the platform's pages have the platform's look. A stylesheet that must reach outside, in the code or in `public/`, is written in `product.json`, with the reason: `"globalStyles": [{ "file": "public/font/icomoon/style.css", "reason": "..." }]`. There is no other exception. The stylesheets of npm packages that a product imports are listed, not checked.

  Tailwind and daisyUI classes are different: they start with `omp:` in every product ([UI-THEMES.md](UI-THEMES.md)).
- **The current project** is `currentProject()` (the document, reactive) and `currentProjectId()`, from the platform API; undefined outside a project page. The platform no longer has the globals `thisProject` and `thisProjectID`. A product declares no globals: two products would overwrite each other's.

### The shell (`"layout": "shell"`)

A product with `"layout": "shell"` in `product.json` gets another project page (`app/imports/platform/shell/`); every other page, and every other product, stays as it is.

- **The views** are the Overview (the platform's: title, release, description, participants, the edits and comments per day (bars, and a line of text), then `projectPage.info` and `visualization` if there are any) and the tabs above, in a sidebar with groups (`app/lib/view_groups.js`): Design, Meta-Design and Ontological Design, each with its colour and its grid, and shown only if it has views; and, at the bottom, "Open source", in two parts: "This project" (its licence, and the platform's Discussions, JSON and Versions) and "The platform" (its repository). The product in the slot is in Design, after the Overview: it declares nothing for it. The product's views are drawn over the group's grid; a box with `omp:border omp:rounded-box` is white there. The page's top has the group's and the view's name. A project opens on its Overview, with every product, unless the address names another view: `?view=notes` for the tab `view-notes`, or the tab's `slug`. The browser's title is view, project, product ("Notes · Community garden · OpenMetaTemplate"). Only the open view is in the page: a tab's template is created each time it is shown, and destroyed when another is.
- **Widths**: from 1280px a sidebar with labels and the panel as a column, which the user can close; from 768px a rail of icons with short names (the views of the open group) and a drawer, with the page beside it still in use; below, a bottom bar with the groups, the views of the open one as tabs under the title, and a bottom sheet, with the page dimmed. A closed panel (not on a phone) leaves a narrow bar with an icon for each of its tabs. The sheet is a modal dialog: the page behind it is inert and the focus stays inside; the drawer is not. Escape closes both, and the focus goes back to what opened them. With a phone's or a tablet's on-screen keyboard open, the panel takes the height that is left, with the field and Save in sight.
- **A view may be written with Bootstrap or daisyUI**: the main area is not inside `.omp-ui`; a view that uses daisyUI puts `omp-ui` on its own root.
- **The style** is the platform's, in the `--omp-shell-*` variables of `app/imports/platform/look/look.css`: text `#20254a`, secondary text `#535a7d`, borders of fields and buttons `#cdd1e1`, lines `#e4e6f0`, surfaces `#f9f9fd` and `#f2f3fa`; weight 500 for titles, names and labels; text 13px, secondary text 12px and controls 30px high, or 14px, 13px and 44px on a phone and wherever there is touch (fields 16px). The shell gives them to daisyUI's and Bootstrap's own variables, so a view follows them with `omp:text-base-content`, `omp:bg-base-200`, `omp:border-base-300`, `omp:font-semibold`, `omp:btn`... or Bootstrap's classes, and needs no colours or sizes of its own. A button is white with a thin border, unless it is Save, an edit or discuss button, `omp:btn-primary` (the main button, in the product's colour) or `omp:btn-ghost`.
- **The colours of editing and discussing** are the platform's, the same in every product: `--omp-color-edit` (`#ec7014`) and `--omp-color-discuss` (`#d03a50`), in `look.css`; a product's `tokens.json` can't set them. Icons and text on both are white. On the edit colour the contrast is 3.05:1: enough for an icon (WCAG asks 3:1), below the 4.5:1 it asks for text of this size; white text there (Save and similar buttons, `--omp-color-on-edit`) is the author's decision (December 2026). On the discuss colour it is 4.77:1, enough for both. `<button class="omp-edit-button">` and `<button class="omp-discuss-button">`, with an icon and an `aria-label`, are the small filled buttons; the second opens the panel's Chat tab. `data-edit-field="<field>"` on a button edits that field: `title`, `release` and `description` in the Details tab, any other in the platform's field editor (a modal). The `.html-edit-button` spans are not drawn in the shell.
- **Editing in the panel.** The project's title and version, and its description, are edited in the Details tab with `formSession` (below), so with the same live updates, conflicts and presence as in a modal. The form stays in the page while another tab or view is open, or the panel is closed: nothing typed is lost, and being in the Chat tab counts as being in the chat. Selecting something else with unsaved changes asks: Save, Discard or Stay. So do Cancel, a link out of the project, the browser's Back button and signing out; a reload, or closing the tab, gives the browser's own warning (Safari on the iPhone has none). Without changes nothing asks. A save closes the form. "Unsaved" is shown next to what is being edited and on the button that opens the panel.
- **The product's items in the panel.** A kind of item (section 3) with a form is edited in the Details tab too, with the same rules and no code of the product's. The template's notes, in `client.js`:

  ```js
  itemForms: {
      notes: {                                               // a kind of both.js's items
          fields: [
              { name: 'title', label: 'tpl_note_title' },    // a string field of the item; an i18n key
              { name: 'text', label: 'tpl_note_text', long: true }   // long: several lines
          ]
      }
  }
  ```

  In the product's templates, `<button data-edit-item="notes" data-item-id="{{note.id}}">` selects a note, and `<button data-add-item="notes">` opens the form of a new one, which is in the project only once it is saved (`addItem`; an empty one is not saved). `selectedItemId()` (reactive) is the id of the item selected, or null, to mark it. `{{> UnsavedMark kind="notes" id=note.id}}` shows "Unsaved" while that item's form has unsaved changes; without `id`, while a new item's form has (next to the button that adds one). The form has a Delete button, which asks for confirmation in a modal, and a button for the item's own chat. When someone else deletes the item, the form says so, keeps what the user typed, and its Save becomes "Save as new". The fields are text only; an editor that needs more is still a modal. A form for a kind or a field that doesn't exist, or without `"layout": "shell"`, stops the app at startup.
- **The chat** is in the panel's Chat tab, not in the dock's column. It is in the page only while the tab can be seen (the tab open, and the drawer or the sheet too), so a message is marked as read only once the user has it in front of them, and not in a hidden tab of the browser. A dot in the discuss colour, with the text "New messages" for screen readers, is on the Chat tab and on what opens it (the icon of the narrow bar; on a phone, the one in the header and the Panel button), until the messages of the whole project's room and of the selected item's are read; it says nothing about the other rooms (they are in the Discussions view). The tab follows what is selected, with "Whole project" and "This item" (title and version share the title's room, `<projectId>-title`). What the user was typing stays when the tab or the panel closes. While a modal is open the chat is a column of the modal, as described below, and the presence markers follow the same rules.

**The shared style variables** are in `:root`, in `app/imports/platform/look/look.css`, the one file with the values of the platform's new pages. A product's CSS may read them (`color: var(--omp-shell-ink-2)`), where a class doesn't do; it never sets them.

| Variable | What it is | Value |
|---|---|---|
| `--omp-color-edit`, `--omp-color-on-edit` | editing: the fill of edit buttons and Save, what is written on it; the edits in the chart | `#ec7014`, `#fff` |
| `--omp-color-discuss`, `--omp-color-on-discuss` | discussing: the same, for discuss buttons, Send, the dot of new messages; the comments in the chart | `#d03a50`, dark or white by itself |
| `--omp-shell-ink`, `--omp-shell-ink-2` | text, secondary text | `#20254a`, `#535a7d` |
| `--omp-shell-field` | the borders of fields and buttons | `#cdd1e1` |
| `--omp-shell-lines`, `--omp-shell-line` | the colour of lines; a whole border (`1px solid`) | `#e4e6f0` |
| `--omp-shell-surface`, `--omp-shell-surface-2` | the two grey surfaces | `#f9f9fd`, `#f2f3fa` |
| `--omp-shell-weight` | titles, names, labels, buttons | `500` |
| `--omp-shell-text`, `--omp-shell-text-2` | the size of text and of secondary text (larger on a phone and with touch) | 13px, 12px |
| `--omp-shell-size`, `--omp-shell-button` | a tenth of a control's height (larger on a phone and with touch); the side of the small edit and discuss buttons (with touch it stays, and what takes the touch around it is 44px) | 3px, 24px |
| `--omp-shell-header`, `-tabs`, `-panel`, `-views`, `-bar`, `-sheet` | the layout: heights of the header, the panel's tabs, the bottom bar and the sheet, widths of the panel and the sidebar | the platform's only: don't read them either, nor any `--omp-look-...`, `--omp-group-...` or `--omp-user-...` |

**What a product must not change.** The shell is the same in every product, so that who knows one knows the others. A product writes its views, its forms' declaration, its texts and its theme (`tokens.json`); the rest is the platform's:

- the variables above, and the colours of editing and discussing: `tokens.json` refuses them (an unknown token stops the app), a product's CSS must not set them, nor use the two colours for anything else;
- the shell's templates (`Shell...`), elements and classes (`.omp-shell...`, `.omp-ui`, `.omp-edit-button`, `.omp-discuss-button`): a product may put the last three on its own elements, and has no CSS rule for any of them;
- the header, the sidebar, rail and bottom bar, the panel and its two tabs, the widths at which they change, and the platform's own views (Overview, Discussions, JSON, Versions), whose ids (`view-overview`, `view-discussions`, `view-jsoncode`, `view-versions`) no tab of a product may have;
- the forms of the Details tab: their buttons, the questions about unsaved text, conflicts, presence, Delete's confirmation. A product declares the fields; it adds nothing to the form and doesn't save it by itself;
- the address (`?view=`) and the browser's title.

A product uses only what is described here: the attributes `data-edit-item`, `data-add-item`, `data-item-id` and `data-edit-field`, the templates `UnsavedMark`, `selectedItemId()` and the variables. The other `data-` attributes and ids in the shell's templates may change without notice. Only the tokens, the template prefix and the declared forms are checked at startup; the rest is a rule, not a check. If a product needs something else from the shell, it is a change to the platform: ask for it there.

### Real-time helpers (0.4)

Several people may have the same project, the same item, the same form open (REALTIME.md, sections 10 and 13). The platform gives the client side of it:

- **Presence.** The project page records who has it open (`ProjectPresence`, readers only, gone when the page or the connection closes, or 30 s after the last heartbeat) and shows them under "Participants" ("Here now", each user in their colour). `setEditing(key, [{ itemId, field }])` says what one of the product's forms is editing (`[]` when it closes; `itemId` null for a field of the project); `editorsOf(itemId, field)` (reactive) are the users editing that field in another session (another window, the same user's too; never this one): with `formSession`, the field a session is in, or the one it left while it is in the chat dock, or for 10 s after it left it otherwise (since 12 December 2026, REALTIME.md 14.8; another field, closing the form or the page end it at once); `presenceMarkers(template, { itemId, root })` outlines the `[data-field]` elements others are editing, in their colour, with the label "X is editing this now"; `whoIsHere()`, `userColor(userId)`. A warning only: nothing is locked.
- **Forms.** `formSession(template, { projectId, kind, itemId, read, root, changedBy, widgets, save, deletedText })`, in `onRendered`: each `input`, `textarea` or `select` with `data-field="<field>"` (a dotted path for a nested field: `time.start`) is a field; `type="number"` (or `data-field-type="number"`) gives a number (empty: `null`); a `select` made into a select2 is followed (its changes, its focus; markers and notices go on its visible box). A field that is not an input is a widget: `widgets: { field: { element, get, set, subscribe } }`; for the platform's date pickers, `dateTimeWidget(picker, element)` (with `inlineDateTimePicker`; the value is a `Date`). `save(changes)` replaces the default save (e.g. a product method that also moves the item or geocodes first): it returns a promise of a result of the same kind (`{ status, applied, conflicts }`). It copies the values when the form opens (no `value=` in the template), never overwrites what the user is typing (focused, or changed and not saved), updates the other fields live, shows a change made meanwhile under the field with "Use theirs" / "Keep mine", saves the changed fields with their `from` (`updateItem` for a `kind`, `updateProjectFields` without), shows a conflict with both values, who saved, "Save mine instead" / "Take theirs", disables the `[data-form-save]` buttons and says so when the item is deleted (`deletedText`: other words for it), and reports presence and markers by itself. `form.save()` returns a promise of the operation's result (`status: 'unchanged'` when nothing changed): close the modal on `ok`, keep it open otherwise.
- **Redraws.** `redrawFrom(template, { data, draw, keep, restore })` draws a D3 (or any code-drawn) view in the template's own autorun, so it stops with the page; only when `data()` changes (ask it for the fields the view draws: not the whole project, whose versions count, `lastUpdatedAt` and `users` change with every edit); `keep()` before each redraw and `restore(kept)` after it keep the user's zoom, pan and selection. `zoomKeeper(d3, { listen, target, zoom })` gives `keep` and `restore` for a d3-zoom (the platform has no D3: pass the product's). Never use `Tracker.autorun` in a template: it outlives the page (OpenMetaDesign's timeline redrew every project page visited before 0.4).
- **The chat dock.** On a project page (without the shell), the project's chat is in a column on the right (from Bootstrap's `lg` up; below it, a "Chat" button opens it as a drawer), also while a modal is open. Its tabs: "Whole project" (`<projectId>-project`) and "This item" (the room the open modal set in `discussionToShow`), with unread counts; it follows the open modal, but while the user types a message it offers the switch instead. Nothing to do for a product whose modals set `discussionToShow`; give the item kinds a `name` for the dock's title. With a modal open, the dock is a column of the modal (the `Modal` helper adds it to the modal's `.modal-dialog`), so the modal keeps its focus trap; below `lg` it goes under the modal's content.

## 5. Brand

```js
export const brand = {
    name: 'OpenMetaTemplate',            // the product's name in texts
    mark: '---',                         // optional: shown before the name and the title
    title: 'OpenMetaTemplate',           // the page title (after the mark)
    description: '...',                  // the meta description, and the generic home's slogan
    logo: { small: url, large: url },    // the navbar's logos ({{brand.logo.small}})
    headTags: ['<link rel="icon" ...>']  // added to every page's head, after the CSS links
};
```

`name`, `title` and `description` are required, `mark`, `logo` and `headTags` optional; no other key. All of it is in the served HTML (`server/brand.js`). Templates read it with `{{brand.*}}`. URLs of the product's own files start with `/product/` (section 6).

The **mark** is a short string shown before the product's name. By convention it is **one symbol repeated three times, attached to the name with no space**: OpenMetaDesign's `÷÷÷`, the template's `---` (the hyphen-minus three times), the platform's own `+++` (the plus sign three times, in `platform.json`, below).
- The platform writes the mark followed by the text, with nothing in between: the page title is `mark + title` (OpenMetaDesign: `÷÷÷` + `Open Meta Design` = `÷÷÷Open Meta Design`), and the navbar brand is `mark + name`, as the logo images' text alternative, or as text when the product has no logo. The generic home page's heading is `mark + title` too. Templates get the two as `{{brand.pageTitle}}` and `{{brand.displayName}}` (plain strings: the `<title>`, alt texts). Without a mark: the title and the name alone.
- **Shown as text, the brand is markup** in the brand font (`font.display`): `{{> BrandName}}` (mark + name) and `{{> BrandTitle}}` (mark + title) render `<span class="brand-name"><span class="brand-mark">MARK</span>Name</span>` (no `brand-mark` span without a mark), as the project website does. `.brand-mark` is `display: inline-block; min-width: 1.4em`, so marks of different symbols take about the same room; the page's text still reads `mark + name`, with nothing in between. The platform uses them for the navbar brand without a logo and the generic home page's heading; a product uses them wherever it writes its name as the brand (OpenMetaDesign: its home page's heading and its name in the about and help texts). Nothing else is in the brand font.
- The platform adds no space: a mark is written exactly as given, so it reads the same wherever it is used (the app, the project website). A space at the end of a mark would show as a gap before the name; the convention is no gap (`---OpenMetaTemplate`). The convention is not enforced: `bin/check-product` notes a mark that doesn't follow it.
- Plain text, checked at startup (`lib/brand_mark.js`): at most 8 characters; no markup or entity characters (`<`, `>`, `&`, quotes, backticks), control or invisible formatting characters, line breaks, tabs or double spaces; it must not start with a space; an empty string is refused (leave the key out instead).
- A logo drawn as an image (OpenMetaDesign's SVGs) carries its own picture of the mark: the platform doesn't add text next to it.
- **The check limits the characters, not the fonts.** The platform doesn't know which characters the product's fonts (`font.display` for the brand, `font.body`, or the platform's default fonts without tokens) can draw: a mark such as `÷÷÷` that the font lacks is drawn in a fallback font, or as an empty box. Check it in the browser; with self-hosted fonts split by `unicodeRange`, check that a subset covers the mark. `bin/check-product` notes a mark with characters outside ASCII (expected for these marks: the note asks you to look at it in the browser).

**The platform's own identity** is `platform.json` at the root of the platform repo: `{ "name": "OpenMetaPlatform", "title": "OpenMetaPlatform", "mark": "+++" }` (only these three keys). It is for the project website, which shows the platform as `+++OpenMetaPlatform`; the app doesn't read it: every page of the running app, the generic home and help pages included, carries the product's brand. Its mark follows the same rules as a product's, checked by `docs/check-products.mjs` with `lib/brand_mark.js`.

### Design tokens (`tokens.json`)

A product's colours and fonts are not in its CSS but in `tokens.json` at its root, in the [W3C Design Tokens Community Group format](https://www.designtokens.org/) (`$type`, `$value`, groups, `$extensions`), so that other tools read the same file: the project website reads each product's `tokens.json` from its repo at build time. `both.js` passes it to the platform:

```js
import tokens from './tokens.json';
export default defineProduct({ brand, tokens, ... });
```

Without tokens (OpenMetaTemplate), the platform looks like plain Bootstrap 5 (its blue, 16px) with the platform's own fonts: IBM Plex Sans for all text, IBM Plex Mono for monospace text, Dosis only for the brand (the default set by the author on 2026-12-12; the files are the platform's, `app/public/fonts/`, served at `/fonts/`, `@font-face` rules in `app/client/stylesheets/fonts.css`). Fonts are the product's choice: a product's `font.*` tokens and its own font files replace these. The platform knows a fixed set of tokens; each is a CSS variable `--omp-<group>-<name>`, whose default is in `app/client/stylesheets/tokens.css`. An unknown token, a wrong `$type` or a malformed value stops the app at startup (`lib/tokens.js`).

| Token | `$type` | Default | Used for |
|---|---|---|---|
| `color.accent`, `color.accent-hover` | color | Bootstrap primary, `#0b5ed7` | the project page's field buttons and tab icons, the field editor's icons; `accent`, 10% darker, the background of the platform's plain buttons ("New project", "Update your password", the chat's "Load more"), whose text is always white: check that white has at least 3:1 on it |
| `color.on-accent` | color | `#fff` | icons and text on the accent |
| `color.navbar-link`, `-hover`, `-active` | color | Bootstrap's navbar greys | the navbar's links |
| `color.form-button`, `-border`, `-hover` | color | Bootstrap primary, `#0b5ed7` | nothing any more: the account forms have the platform's main button (`color.accent`). A product may still give them |
| `color.muted` | color | Bootstrap's secondary text | the generic home page's tagline |
| `color.chart-1`, `color.chart-2` | color | Bootstrap primary, success | the legend of the edits chart (edits, comments) |
| `font.body` | fontFamily | `"IBM Plex Sans"`, then Bootstrap's system fonts | all text: the body, headings and the UI, SVG, tooltips, notifications, the generic home page's tagline |
| `font.display` | fontFamily | `"Dosis"`, then `font.body` | only the brand: its name with its mark (`.brand-name`, `{{> BrandName}}`, `{{> BrandTitle}}`) |
| `font.mono` | fontFamily | `"IBM Plex Mono"`, then Bootstrap's monospace fonts | monospace text: `code`, `pre`, `kbd` (the JSON and versions tabs); also `--bs-font-monospace` |
| `font.h1-weight`, `font.heading-weight` | fontWeight | `700`, `600` | the weight of `h1` (`.h1`), and of `h2` to `h6` (Bootstrap: 500 for all); a whole number from 1 to 1000, which must be the weight of one of the product's files of its body font when it gives them |
| `font.size-base` | dimension | `1rem` (16px) | the body text's size (`--bs-body-font-size`) |

- Values: a colour is a hex string (`"#f57f2a"`) or the format's object `{ "colorSpace": "srgb", "components": [r, g, b], "hex": "#..." }` (components from 0 to 1, `hex` must match them); a dimension is `{ "value": 14, "unit": "px" }` (`px` or `rem`); a font weight is a whole number (`600`); a font family is a name or an array of names (`["IBM Plex Sans", "sans-serif"]`). A group may give the `$type` of all its tokens.
- `$extensions["org.openmetadesign"]` has what the format has no type for: `name`, the product's display name, `mark` and `logo` (`small`, `large`), which must be the brand's (checked at startup; tokens that give the `name` must also give the brand's `mark`, if it has one, so that the website writes the name as the app does); and `fonts`, the font files, one `@font-face` each: `{ "family", "weight", "style", "src", "unicodeRange" }`, with `src` a `/product/...` URL of a `.woff2`, `.woff`, `.ttf` or `.otf` file in the product's `public/`. Self-host the fonts (OpenMetaDesign: `public/fonts/`, under the OFL): no page asks Google or another host for them.
- The platform puts the tokens in a `<style id="omp-tokens">` in the head of every page (`server/brand.js`), after the app's stylesheet, so they override the defaults.
- The product's own CSS may use the variables too (`color: var(--omp-color-accent)`). Bootstrap's other variables (link colour, buttons...) are not set from the tokens: a product that wants them changed does so in its own CSS.
- The build also makes the product's daisyUI theme from the tokens, named after the product (`omd`; `theme` in `product.json` to choose another name) and selected by `data-theme` on `<html>`: [UI-THEMES.md](UI-THEMES.md) has the mapping, and the platform's defaults where there is no token.

## 6. Public files

A product's `public/` folder is copied to `app/public/product/` and served at `/product/<path>`: `public/logo/OMD_logo_small.svg` is `/product/logo/OMD_logo_small.svg`. The copy is made by `app/scripts/copy-product-public.js`, which runs on `meteor npm install` (postinstall), on `meteor npm run copy-product-public`, in `bin/use-product` and in the Dockerfile; `app/public/product/` is not in git, and `app/imports/product/public/` is in `.meteorignore`. **After changing a file in the product's `public/`, run `meteor npm run copy-product-public`**: Meteor serves the copy.

- Write absolute URLs (`/product/...`). A relative one (`../as_activity_label.svg`) resolves against the page's URL.
- Inside a CSS file in `public/`, relative URLs resolve against the CSS file, as usual (OMD's icon font: `/product/font/icomoon/style.css` loads `fonts/icomoon.woff`).
- `app/public/` itself holds only the platform's own files (none yet).
- Meteor answers an unknown path with the app's HTML page and a 200, so a missing file doesn't show as a 404 (the platform's `tests/assets.js` compares bytes).

## 7. Settings

The settings document (`Settings`, one document, flat: `{ _id, TOS, privacy, <product's keys> }`) holds the platform's fields and the product's. A product declares its own in `both.js`:

```js
settingsFields: [{
    key: 'GoogleMapsAPIkey',            // a word; not TOS, privacy or _id
    label: 'omd_settings_google_key',   // an i18n key
    type: 'text',                       // text or textarea
    secret: true,                       // true: only admins receive it
    link: { url: 'https://...', label: 'omd_get_api_key', icon: 'fa fa-map-marker' }   // optional: a button next to the field
}]
```

- The platform's own fields are `TOS` and `privacy` (textarea, public).
- **The Admin page** draws its form from the declarations: the product's fields first, then the platform's.
- **`updateSettings(values)`** (admins only): an object with some of the declared keys, each a string. An unknown key is refused (`Meteor.Error('invalid-field')`), a wrong type too (`Match failed`), and nothing is saved. An empty value (or only spaces) removes the field.
- **Who receives them:** the `settings` publication sends the public fields to every client (also logged out: the terms of service and privacy pages); `adminSettings` sends the secret ones to admins only. A field stored but not declared (say, another product's) goes to no one. Client writes to `Settings` are denied.
- **Reading them:** on the client, `Settings.findOne()` has the public fields (and, on the Admin page, the secret ones); on the server, `await Settings.findOneAsync()` has all of them (OMD's geocoding reads `GoogleMapsAPIkey` there).
- A new settings document gets `'...'` for the platform's fields; the product's fields are absent until an admin sets them.

## 8. Platform API (`/imports/platform/api.js`)

The product imports platform code only from here. The **bold** names are the ones the template product uses.

| Side | Export | What |
|---|---|---|
| both | `platformVersion` | `'0.5'` |
| both | **`defineProduct`** | the declaration (section 2) |
| both | **`Projects`**, `ProjectSchema`, **`Settings`**, `Discussions` | collections and the project schema |
| both | `i18n` | universe:i18n: `i18n.__('key')`; in templates `{{_ "key"}}` |
| both | `autoValueUsername` | for the product's own schemas' `createdBy` fields |
| both | `ProjectVersions` | the version history (0.4; section 3) |
| server | `updateProjectFields`, `addItem`, `updateItem`, `removeItem`, `moveItem`, `findItem(projectId, kind, itemId)` | item operations with the per-field check (0.4; section 3) |
| server | `recordVersion(userId, projectId, entry)`, `projectVersions(projectId)`, `COALESCE_MS` | the version history (0.4) |
| server | `editProject(userId, projectId, change, options)` | see below |
| server | `requireProjectEditor(userId, projectId)`, `requireProjectReader(userId, projectId)`, `requireLoggedIn(userId)`, `requireProjectOwnerOrAdmin(userId, projectId)`, `canEditProject(userId, projectId)`, `canReadProject(userId, projectId)` | the permission rules: the `require...` ones throw `Meteor.Error('not-authorized')` |
| server | `publishProjectDocuments(sub, projectId => [cursors])` | a publication of what belongs to projects: only the projects the user can read, following changes of access (see "Reading" below) |
| server | `updateProjectAsync`, `saveProjectChange` | the two halves of `editProject`, for special cases (below) |
| server | `autoValueContext(userId)` | write options for the product's own collections' autoValues |
| server | `publishProjectAutocomplete(sub, collection, selector, options, field, fields, projectField)` | an autocomplete search among the documents of the projects the user can read |
| server | `autocompleteCursor` | an autocomplete search on any collection (not limited to readable projects: don't use it for project documents) |
| client | **`currentProject()`**, `currentProjectId()` | the project of the current project page (reactive) |
| client | **`selectedItemId()`** | the id of the product's item selected in the shell's Details tab, or null (reactive; section 4) |
| client | `Modal` | `Modal.show(templateName, data)`, `Modal.hide(templateInstance)` |
| client | `Tables`, `tabTooltips`, `inlineDateTimePicker`, `pickedDate`, `dateTimeWidget` | the platform's tables and form helpers (`dateTimeWidget`: a date picker as a field of `formSession`, 0.4) |
| both | `ProjectPresence` | who has a project open and what they edit (0.4; section 4, "Real-time helpers") |
| client | `formSession`, `editorsOf`, `whoIsHere`, `userColor`, `setEditing`, `presenceMarkers`, `redrawFrom`, `zoomKeeper` | the form rules, presence and redraws (0.4; section 4) |

**`editProject`** checks that the user can edit the project (an admin, its owner or an invited user), makes the change, and saves the new version (numbered, with the diff against the project as it was), adds the user to `users[]` and counts the edit. A method can be one call:

```js
await editProject(this.userId, projectId, { $set: { summary: summary } });
```

When the change is computed from the project, written in several steps, or writes the product's own collections too, pass a function. It runs after the check; `update(selector, modifier, updateOptions)` writes this project only (its `_id` is always added to the selector):

```js
await editProject(this.userId, projectId, async (project, update) => {
    const flowId = await Flows.insertAsync({ projectId: projectId, flowData: flowData });
    await update({}, { $push: { flows: Object.assign(flowData, { id: flowId }) } });
}, {
    beforeStats: async (update) => { /* after the version and users[], before the stats */ },
    afterVersion: async (update) => { /* right after the version */ }
});
```

**Reading.** A project and everything that belongs to it can be read only by an admin, its owner and the users invited to it (`canReadProject`); anonymous users read no project. Every publication of a product's documents that belong to a project goes through `publishProjectDocuments`, which publishes the cursors the function returns for each project the user can read, and adds or removes them as the user is invited, removed from the invitations, made admin or not:

```js
Meteor.publish('flows', function() {
    return publishProjectDocuments(this, projectId => [Flows.find({ projectId: projectId })]);
});
```

The client receives the same documents and fields as from a plain cursor, for the projects it may read. A method that returns a project's data calls `requireProjectReader` first; a method that looks a document up by an id the client sends selects it by `_id` *and* `projectId` (OpenMetaDesign's `contradictionLevel`, `discussionTarget`). The template has no publication of its own (its notes are a field of the project).

**`updateProjectAsync(userId, selector, modifier, options)`** writes the project and nothing else: it is `Projects.updateAsync` with the username of `userId` for the schema's autoValues. **No permission check, no version, no `users[]`, no edit statistics.** Like every update of a project, it sets `lastUpdatedAt`, `lastUpdatedBy` (the username of `userId`) and `lastUpdatedByID`, which comes from the method's `this.userId`: outside a method (a startup script, `meteor shell`) it fails with `Last updated by ID is required`. It returns the number of projects changed. Put `_id: projectId` in the selector yourself.

Use it, instead of `editProject`, for a change that is not an edit of the project's content, so that it doesn't fill the history: the positions of nodes after a drag, a saved zoom. Check the user first:

```js
'mytSavePositions': async function(projectId, positions) {
    check(projectId, String);
    check(positions, [{ id: String, x: Number, y: Number }]);
    await requireProjectEditor(this.userId, projectId);
    await updateProjectAsync(this.userId, { _id: projectId }, { $set: { positions: positions } });
}
```

Such a change shows in no version: the next edit's diff starts from the project as it is then, positions included. "Last updated at" on the project page does change. `saveProjectChange` is the other half (version, `users[]`, statistics), for a write that `editProject` can't express; every method of OpenMetaDesign goes through `editProject` or the item operations.

With a modifier object, `options` may also have `selector` (e.g. `{ 'processes.id': processId }` for a positional `$`) and `updateOptions`. `editProject` returns what the function returns. OpenMetaDesign's twelve methods and the platform's `editProjectField` use it.

## 9. Licence

The platform (this repo, later OpenMetaPlatform) is licensed under the AGPL-3.0. A product running on it is served together with it, as one program; each product keeps its own licence, as long as that licence is compatible with the AGPL-3.0 (MIT, BSD, Apache-2.0, LGPL-3.0, GPL-3.0 and AGPL-3.0 are; GPL-2.0-only is not). Say which one in `product.json`, as an SPDX identifier: `"license": "MIT"` (the template), `"license": "AGPL-3.0"` (OpenMetaDesign). `bin/use-product` reports it and warns when it is missing; put the licence's text in the product's `LICENSE` file.

## 10. npm dependencies

A product that uses npm packages of its own has its own `package.json` and `package-lock.json` (both committed in its repo; `node_modules/` ignored). They are installed in the slot, `app/imports/product/node_modules/`, by `app/scripts/install-product-deps.js` (`npm ci --omit=peer --omit=dev`), which runs on `meteor npm install` (postinstall), on `meteor npm run install-product-deps`, in `bin/use-product` and in the Dockerfile. Meteor resolves them from the product's code, on the client and the server, and `meteor build` bundles them.

- `dependencies`: only the product's own packages (OpenMetaDesign: `d3` v7, `leaflet`, `node-geocoder`).
- `peerDependencies`: the packages it uses that the platform has (OpenMetaDesign: `moment`, `pnotify`, `deep-diff`). They are never installed in the slot: the product's code gets the platform's copy. A second copy of a shared library breaks things (a second `jquery` has none of Bootstrap's plugins, a second `moment` none of the platform's locale settings).
- The script refuses a `package.json` without a lockfile, a dependency that is also the platform's, a peer that the platform doesn't have, and a product package that brings a platform package into the slot.
- After changing the product's `package.json`: `meteor npm install --package-lock-only` in the product, commit both files, then `meteor npm run install-product-deps` in `app/`.
- A product without npm packages (OpenMetaTemplate) has no `package.json`. `npm audit` runs in each repo: the platform's no longer sees the products' packages.

## 11. What changed from platform 0.4

A product written for 0.4 needs one change: `"platform": "0.5"` in `product.json`. Without the shell, nothing else is different for it.

New in 0.5, for a product that wants it: the shell (`"layout": "shell"`), and in it `projectPage.itemForms`, the `label`, `short` and `help` of a tab, `{{> UnsavedMark}}` and `selectedItemId()` (section 4); the key `actions` (section 3, "The list of actions"); Tailwind and daisyUI classes with the prefix `omp:` ([UI-THEMES.md](UI-THEMES.md)). `Omp` is now reserved: no product may have it as its `prefix`.

Added later in 0.5: the optional `slug` of a tab, and `globalStyles` in `product.json` (section 4). `bin/check-product` now refuses a CSS rule outside the product's class and a text key without its prefix; the app doesn't: a product with them still starts. The app does refuse two views with the same id or address.

Nothing that worked in 0.4 stops working; the number changes because the other way round it does: 0.4 refuses `itemForms` as an unknown key, and ignores `layout`. The platform and its products move together: each accepts only the same number.

## 12. What changed from platform 0.3

A product written for 0.3 needs these changes (OpenMetaDesign's and OpenMetaTemplate's commits on their `realtime-core` branches show them):

1. `product.json`: `"platform": "0.4"`.
2. **Versions are no longer in the project document.** Code that reads `project.versions` reads the `ProjectVersions` collection instead (`projectId`, `number`; publication `projectVersions(projectId)`). Neither product's app code did; their test scripts did. `versionsCount` stays in the project. The platform moves the versions of an existing database out at its first start on 0.4 (`server/migrations/versions_collection.js`, idempotent); a database migrated so can no longer be opened by 0.3: back it up first.
3. Optional, recommended for anything several people edit: declare the product's arrays as `items`, and write them with the item operations and the per-field check instead of `editProject` (section 3); forms send `{ from, to }` and show conflicts (`formSession` does it). A product that keeps using `editProject` works as before (with the same lost updates under concurrent edits: REALTIME.md).
4. D3 views: `redrawFrom` in the template instead of `Tracker.autorun` (section 4). No element or item may have the id `project` (the whole project's chat room).

Added later within 0.4, without a version change because nothing existing breaks (branch `font-plex`, 2026-12-12): the `font.mono`, `font.h1-weight` and `font.heading-weight` tokens; the `BrandName` and `BrandTitle` templates (section 5); the default fonts (IBM Plex Sans, IBM Plex Mono, Dosis for the brand only, instead of Bootstrap's system fonts); `font.display` now applies to the brand only, and the generic home page's tagline is in `font.body`. A product without font tokens changes look (its text is in IBM Plex Sans); one with its own `font.body` keeps it. A product that gives `font.mono` needs a platform with this change.

## 13. What changed from platform 0.2

A product written for 0.2 needs these changes (OpenMetaDesign's and OpenMetaTemplate's commits "platform 0.3" show them):

1. `product.json`: `"platform": "0.3"`.
2. npm packages: the platform's `app/package.json` no longer has `d3`, `leaflet` and `node-geocoder` (OpenMetaDesign's). A product that imports npm packages the platform doesn't have adds its own `package.json` and lockfile (section 10).
3. Optional: `tokens.json` (section 5). The platform's CSS no longer has OpenMetaDesign's colours and fonts (orange, Fira Sans, Dosis from Google Fonts, 14px): a product without tokens looks like plain Bootstrap.
4. From `project-visibility`: a product's publications of project documents go through `publishProjectDocuments`, and `discussionTarget(attachedTo, projectId)` gets the project's id (section 3 and the API).

Added later within 0.3, without a version change because nothing existing changes (branch `brand-mark`): the brand's optional `mark` and its copy in `tokens.json` (section 5). A 0.3 product without a mark works and looks as before, including one that wrote its mark into `title` (as OpenMetaDesign did before it moved it to `mark`).

## 14. What changed from platform 0.1

A product written for 0.1 needs these changes (OpenMetaTemplate's commit "Product Template 0.2.0" shows all of them):

1. `product.json`: `"platform": "0.2"`, a `"prefix"`, a `"license"`.
2. `both.js`: `export default defineProduct({ brand, projectFields })` instead of `ProjectSchema.extend(...)` and `export { brand }`.
3. `server.js`: `export default defineProduct({ initialProject, ... })` instead of named exports (`export default defineProduct({})` with no hooks).
4. `client.js`: `export default defineProduct({ projectPage, pages })` instead of named exports.
5. Tab titles: i18n keys.
6. Templates: renamed with the prefix.
7. `thisProject` / `thisProjectID` → `currentProject()` / `currentProjectId()`; `i18n` from the platform API.
8. Methods: `editProject` instead of `requireProjectEditor` + `updateProjectAsync` + `saveProjectChange` (these still work).
9. Static files: in `public/`, with `/product/` URLs.
10. `updateSettings` takes an object (`{ TOS, privacy, ... }`), not three strings.

## 15. What the second product taught us (platform 0.1)

Found by running the platform with the template product (the test scripts, then outside the repos, now in `tests/` and the template's `tests/app/`: `notes.js`, and `routes.js`, `security.js`, `permissions.js`, `chat-trace.js` with `BASE=http://localhost:3100`), and fixed on `platform-contract` or `platform-api`:

1. **Hooks were silently required**: a missing named import is just `undefined`. Every hook got a default; now the declaration is checked too (section 2).
2. **A missing `events` map broke every page.** All of `projectPage` has defaults.
3. **The platform's field edit buttons were drawn by OMD's timeline.** The project page draws them now.
4. **The help page was empty, with no error**, and the home page was OMD's. Both are product pages, with generic fallbacks.
5. **Empty strings are not stored** (collection2's cleaning, section 3).
6. **Implicit globals** (`thisProject`, `i18n`): now `currentProject()` and `i18n` in the API.
7. **The Admin page showed OMD's "Google's Geocoding API Key"**, and the settings publication sent the key to every client, logged out ones included: now declared settings fields, secret ones for admins only (section 7).
8. **Tab titles couldn't be translated**: now i18n keys.
9. **The test scripts assumed OMD**: they read `BASE` (MongoDB on its port + 1); `permissions.js` and `chat-trace.js` check only the platform's rules with another product.

Still open: see `TODO.md`.

# Real-time collaboration: what happens today, and a proposal

Branch `realtime-audit`, 8 December 2026, platform 0.3 (`f67c3ec`), OpenMetaDesign `69724cf`, OpenMetaTemplate `85c6501`. No code was changed: this is an audit and a proposal. The audit script is `tests/realtime-audit.js`.

Every product is meant to be edited by several people at once, on the same project, with the platform's chat. This document says what really happens today when they do it, measured with two logged-in browser sessions, and proposes a collaboration model.

## 1. In short

- **Edits of different items of one array get lost.** OpenMetaDesign saves an activity by rewriting the whole `activities` array of its process from a copy it read a moment before. Two people saving two different activities at the same moment lost one of the two edits in 8 and 9 rounds out of 10. Flows and contradictions, written with a positional `$set`, lost none.
- **The edit modals save the whole item, from what they held when they opened.** A change someone else made to another field of the same item in the meantime is overwritten without notice, both with the modal open and with a call queued while offline.
- **Forms are overwritten while you type,** but only when someone saves the same field: the platform's field editor (description, title...), the template's notes and OMD's flow editor all take the other user's value into the field you are typing in. Save, and you store their text: yours is gone and nothing told you.
- **Deleted items can come back, or be "saved" with a success message.** An activity deleted while someone saves another one can stay in the project but not in the `Activities` collection (1 round out of 10 in one run, 0 in the other). Saving an activity that someone has just deleted says "Activity successfully edited", changes nothing and adds an empty version.
- **Version history is wrong when edits overlap.** Each version is the diff between the project before this method and the project after it. If another edit landed in between, it goes into this version too. Two overlapping edits gave either one version holding both changes and one holding none, or two identical versions with one of the two writes missing from the history altogether.
- **Every edit is a version, and every reader receives the whole history again.** 20 quick saves make 20 versions. `versions` is one field of the project document, and Meteor resends a changed top-level field whole. After about 100 edits, a single edit of the description sent **about 46 KB** to each reader (both products).
- **The OMD timeline loses zoom and pan on every remote change.** The view jumps back to scale 1. d3's own zoom state still holds the old zoom, so the next wheel turn jumps back to it.
- **There is no presence.** Nothing shows who has the project open or who is editing what. Chat messages arrive in about 50 ms.
- **Concurrent writes of one field: the last write wins.** Nobody is told.

## 2. How it works today (read in the code)

### The write path

- `editProject(userId, projectId, change, options)` (`app/server/lib/edit_project.js`) checks the editor (`requireProjectEditor`), reads the whole project (`oldDoc`), applies the change, then calls `saveProjectChange`.
- **`change` is a MongoDB modifier, not a `$set` of top-level fields.** It is either a modifier object (`{ $set: { notes } }`, with `options.selector`, e.g. `{ 'processes.id': id }` for a positional `$`), or a function `(project, update) => ...` whose `update(selector, modifier, updateOptions)` may write this project any number of times (`_id` is always added to the selector). So a product *can* write one array item: OMD's `updateFlow` does `$set: { 'flows.$': flowData }` with `{ 'flows.id': flowId }`, and `deleteFlow` does `$pull`. Nothing in the platform helps with it, and nothing stops the other pattern: read the project, change a copy in JavaScript, write a whole array back. OMD's activity methods do that (`editActivity`, `editActivityNewProcess`, `editActivityLocation`, `deleteActivity`, `deleteActivityButNotFlowsContradictions`: `$set: { 'processes.$.activities': <array built from the copy> }`). Activities are an array inside an array (`processes[].activities[]`): the positional `$` reaches only one level, which is probably why.
- `updateProjectAsync` is `Projects.updateAsync` with the username for the autoValues (`lastUpdatedAt`, `lastUpdatedBy`, `lastUpdatedByID`). collection2 cleans and validates every modifier. There is **no check that the project, or the item, is still what the user saw**: no revision, no compare-and-set.
- The methods have no client stub (OMD's `methods.js` and the platform's `server/methods.js` are server-only). There is no latency compensation: you see your own change after the round trip, and nothing while offline.

### Versions

`saveProjectChange` (`app/server/lib/save_project_change.js`), after the write:
1. reads the project again and computes `deep-diff(oldDoc, project now)`, stored as a JSON string;
2. pushes it as version `versions.length + 1` with a guard (`versions: { $size: length }`, up to 20 tries), so numbers are unique and in order;
3. `$addToSet`s the user in `users[]`;
4. inserts one `EditStats` document and recomputes the project's whole statistics (two aggregations) on every edit.

The numbering is safe under concurrency, the content is not: the diff covers everything that changed between this method's read and its re-read, whoever wrote it. Every diff also holds `lastUpdatedAt/By/ByID`, and some hold `versions` and `versionsCount` (another edit's version push). An edit that changes nothing (a save into a deleted item) still makes a version. The versions live in the project document (`versions[]`, one diff each), next to the content.

### What the client does with a change

- The `projects` publication sends the whole project document, versions included. Mergebox works per top-level field, so a new version resends the whole `versions` array, and an activity change resends all of `processes`.
- `ProjectsViz` (the project page) is `{{#with data}}` on `Projects.findOne`: the text fields update in place, and the page is not re-rendered.
- The platform's field editor (`EditHtml`) binds `value={{field}}` to the reactive project: Blaze writes the new value into the input when, and only when, that field changes.
- The Versions tab reads the project non-reactively: it shows the history as it was when the page opened.
- OMD's activity modal (`OmdActivity` → `OmdActivityEdit`, view, location, delete) copies the project, process and activity into module globals in `onCreated`. It never updates while open, and its save sends the whole activity from that copy.
- OMD's flow and contradiction editors read `Flows.findOne`/`Contradictions.findOne` reactively with `value={{data.title}}`, so they behave like `EditHtml`.
- OMD's timeline (`OmdVizVisualization`) redraws everything in a `Tracker.autorun` on `Projects.findOne` (every field, versions included): it removes `#sectionsSVG`, draws again, and sets the initial zoom transform on the group. That autorun is `Tracker.autorun`, not `this.autorun`, so it is never stopped when the template is destroyed (read, not tested: each visit to a project page probably leaves one more running).
- The template's notes editor binds the textarea to the reactive notes, like `EditHtml`.

### Chat and presence

The chat (simple-chat) works per room (`<projectId>-<element>`). Messages arrive in real time. `SimpleChat.join` keeps the usernames of the open chat windows in `simpleRooms.usernames` (for the "viewed by all" flags), and removes a user when their connection closes. That collection is not published and nothing shows it. `project.users[]` is the history of who has edited; the page shows it as "Participants". There is no "who is here" and no "who is editing".

## 3. What was tested, and how

**Ran:**
- A fresh MongoDB 8.0.29 (Meteor 3.6.2's `mongod`, a one-node replica set so that Meteor tails the oplog as in `meteor run`), in a scratch folder. Two apps against it, each with its own database: this checkout with OpenMetaDesign in the slot on port 3300 (`omd_rt`), and a detached worktree of `f67c3ec` with OpenMetaTemplate (`bin/use-product --copy`) on port 3400 (`tpl_rt`).
- `tests/realtime-audit.js`, twice on OMD and once on the template (`BASE=... MONGO_URL=... node tests/realtime-audit.js out.json`). It signs up `tester1` (admin, first user) and two users, A (owner) and B (invited, not admin). Both open the project page in their own browser context (Playwright, Chrome), and they call the methods the UI calls (`Meteor.apply` in each page), with `Promise.all` for "at the same moment". Each race case runs 10 rounds. The modal, typing, zoom and chat cases go through the real UI (`Modal.show` with the data the UI's buttons pass, the field editor's button, the mouse wheel, the chat input).
- Two probes (in the scratch folder, not committed): D3 zoom with the mouse (wheel and drag at a visible point of the SVG, then a remote edit), the chat through the UI, and the WebSocket bytes B receives for one edit (Chrome DevTools Protocol), after 100 edits, on both apps.

**Only read:** everything in section 2 that has no number next to it; the leaked autorun; OpenActivitySystems (its repo isn't on this machine: what is said about it comes from your brief, "all its data embedded in the project document"); the proposal (nothing of it was tried; one point, `arrayFilters` with collection2, is marked to verify).

## 4. Results

"Lost" means stored nowhere; "overwritten" means someone else's value replaced it without notice.

| # | Case | OpenMetaDesign | OpenMetaTemplate |
|---|---|---|---|
| 1 | Two users edit **different items of the same array** at once | **Activities: one of the two edits lost in 8/10 and 9/10 rounds** (whole-array rewrite from a copy). The project document then disagrees with the `Activities` collection (the collection has the lost title). Flows (`flows.$`): 0/10 lost. | No arrays (only `notes`). |
| 2 | Two users edit **the same field** | At once: last arrival wins (B 9/10, 10/10; nobody is told). **Different fields of the same item:** an activity saved from a modal opened before the other's save overwrote the other's title. Flows: A changed the title, B the description at the same moment, and A's title was lost (`flows.$` replaces the whole flow). | Description at once: last arrival wins (B 10/10). Notes: same (B 9/10). |
| 3 | One **deletes** an item while the other **edits** it | Saving into the deleted activity: no error, "Activity successfully edited", nothing changes, **a version is added** (diff: only `lastUpdated*`). Delete of R at the same moment as an edit of another activity: **R came back in the project but not in `Activities`** in 1/10 rounds (0/10 in the other run): a ghost the timeline draws but whose discussion, flows and location are gone. Flow deleted while updated: gone, no ghost. | n/a |
| 4 | Two **add** items at once | Both activities added, **both numbered 16**; `activitiesCount` went up by 1, not 2. Two flows: both added. | n/a |
| 5 | A **modal is open** while the other changes the same item | Activity modal: shows nothing of B's change (view tab included). A saves: **B's title and description are overwritten** with A's copy. Flow modal: the field B changed (title) **replaced what A was typing**; the other field kept A's typing. Activity deleted by B while A has it open: the modal stays open, A's save says "Success" (case 3). | Notes editor: see 6. |
| 6 | One changes the **description** while the other **types** in it | Field editor: B saves the title → A's typing kept; B saves the description → **A's input now shows B's text**; A clicks Save → B's text stored, A's lost, no warning. | Same for the description. Notes: same (B's notes replace A's typing; A's save stores B's notes). |
| 7 | **Rapid edits** | 20 saves in a row (1.2 s) → **20 versions**, ~375 bytes each for a short text. 20 fired without waiting → 20 versions. Each edit also adds one `EditStats` document and recomputes all the stats. **One edit sends ~47 KB to every reader after ~100 versions** (the whole `versions` array). | Same: 20 → 20 versions; ~46 KB per edit per reader after ~100 versions. |
| 8 | A goes **offline**, B edits, A edits offline, A reconnects | A sees nothing of its own edits while offline (no stubs). Calls are queued and replayed on reconnect; all succeed. **A's activity save, from the copy it had before B's change, overwrote B's change of the title of the same activity.** B's description (a field A didn't touch) survived. | Queued title change replayed and stored; B's description kept. |
| 9 | **Chat** and **presence** | Message seen by B in ~60 ms (B's discuss tab open); counted in `Discussions`. **No presence**: nothing on the page says who is there or editing; `simpleRooms.usernames` tracks open chat windows but is not published. | Same: ~50 ms; no presence. |
| D3 | **Zoom and pan** in A while B edits | After a remote edit A's view **jumps back to scale 1**, at the start. The SVG's zoom state still holds the old zoom (scale 4), so A's next wheel turn jumps back to scale ~4.6. Every version push redraws the whole timeline. | n/a |
| V | **Versions** when edits overlap | One version holds both users' changes, the other only a `versions` push and `lastUpdated*`. Flows: both versions hold both changes. | Two consecutive versions with **the same diff** (`desc B 8 → desc B 9`): A's own write (`desc A 9`) appears in no version. |

No page errors (`pageerror`) in any run.

## 5. Proposal

### 5.1 Item-level operations in the platform API

Four server functions, in `api.js`, next to `editProject`:

```js
await addItem(userId, projectId, 'activities', item, { parent: processId, at: index });   // returns the item's id
await updateItem(userId, projectId, 'activities', itemId, { title: { from: 'Old', to: 'New' } });
await removeItem(userId, projectId, 'activities', itemId);
await moveItem(userId, projectId, 'activities', itemId, { parent: otherProcessId, at: 0 });
```

Each one:
- checks the editor (`requireProjectEditor`), then the product's optional `canEditItem(userId, project, kind, item, op)` hook (for products with per-item roles later);
- checks the item and the values against the product's schema (`check` plus the item's SimpleSchema);
- writes **only that item**, with one atomic MongoDB update: `$push` for an add (an id from `Random.id()`, and a counter, `activitiesCount`, taken with `$inc` in the same update, so two adds get two numbers); `$set` on `<path>.$[item].<field>` for an update; `$pull` by id for a remove; `$pull` + `$push` with `$position` for a move (two updates, or one with a pipeline update);
- records **one version entry**, built from the operation, not from a diff of the whole document: `{ number, op: 'update', kind: 'activities', id, parent, fields: { title: { from, to } }, by, at }`. Nobody else's write can get into it;
- returns `'not-found'` when the item is gone (today: success and an empty version), and `'conflict'` (5.2).

Nested arrays (`processes[].activities[]`) need `arrayFilters` (`$[p]`, `$[a]`). **To verify:** collection2 4.2.2 with simple-schema 2.0.0 shows no sign of supporting `$[...]` keys (no mention in their code). If they refuse them, the item functions validate the item themselves with its schema and write with collection2's validation off for that one update (`bypassCollection2`), keeping the autoValues by hand. Or the product stores nested items in a flat array with a `parent` field, which a new product such as OpenActivitySystems can still choose.

`editProject` stays as it is, for everything else (and for compatibility).

### 5.2 Conflict policy

**Last write wins per field, but only when the writer had seen the value it replaces.** An update sends, for each field it changes, the value it started from (`from`) and the new one (`to`). The server applies a field only if its current value is still `from`. That is one atomic update, with the condition in the array filter (`{ 'a.id': id, 'a.title': from }`) or in the selector. Then:
- different items, or different fields of the same item: never in conflict, both kept (cases 1, 2b, 5, 8 today lose one);
- the same field changed by both: the second save gets `'conflict'` with the current value and who wrote it, and the UI offers "keep theirs / use mine / edit" (5.5). Nothing is overwritten silently;
- a queued offline call replayed after reconnect follows the same rule (case 8);
- deleted item: `'not-found'`; the UI says "deleted by B" (case 3).

For long texts (description, notes), real-time co-typing (a CRDT such as Yjs, with its own persistence) would be better, but it means a new dependency and a separate text store. I'd keep it for later, for the fields that need it, and start with compare-and-set everywhere.

A whole-item `from` (an item revision `rev`, `$inc`ed by each item op) is the simpler alternative. It is coarser, though: two people changing two different fields of one activity would conflict. I recommend per-field.

### 5.3 Versions: coalescing, and out of the document

- **Coalescing.** An item op by the same user on the same item and field within 60 seconds of their previous version, with no other version in between, replaces the last version entry (keeping the first `from` and the new `to`) instead of pushing a new one. 20 quick saves would make 1 version. `EditStats` still counts each save (the edit chart stays honest), but `resampleStats` runs at most once every few seconds per project (debounced), not on every edit.
- **Out of the project document** (breaking, see 6). Move `versions` to a `ProjectVersions` collection (`projectId`, `number`, the entry), published only to the Versions tab when it is open, and keep `versionsCount` in the project. That removes the ~46 KB per edit per reader (growing with every edit) and the 16 MB ceiling that the contract (section 3) warns about, and it stops version pushes from redrawing the product's views. The numbering keeps its guarantee with a unique index on `(projectId, number)`.

### 5.4 Presence and "someone is editing this"

- A `ProjectPresence` collection (server-written only): `{ projectId, userId, username, connectionId, editing: { kind, id, field } | null, seenAt }`, with a TTL index on `seenAt`. A collection rather than server memory, so that it still works with several app containers.
- A publication `projectPresence(projectId)` (readers only, through `publishProjectDocuments`) that adds the user on subscribe and removes them on stop and when the connection closes (Meteor 3 notices a closed browser at the DDP heartbeat, ~15 s; the TTL catches the rest). A method `setEditing(projectId, target | null)`, which the platform's modal helper calls on open and close.
- On the page: the avatars of the people who have the project open, next to "Participants". In the views, a client helper `editorsOf(kind, id)` from the API, which the product uses to draw a marker on an item ("B is editing"). In a modal: "B is editing this too". These are soft locks: a warning, never a block.
- The simple-chat `simpleRooms` usernames are per chat room and per connection: not a basis for presence.

### 5.5 Rules for reactive redraws

For the platform's templates, and written in the contract for products:
1. **Forms take a copy when they open and never bind `value=` to reactive data.** The platform gives a helper, `editSession(template, () => item)`: the copy, `changedFields()` (what the user changed, with its `from`, for `updateItem`), and reactive `remoteChanges()` (fields someone else changed since it opened) and `deletedRemotely()`. The form shows a banner: "B changed the title: [show] [keep mine]", or "B deleted this", with Save disabled. Your typing is never replaced (cases 5, 6).
2. **Views depend only on what they draw**: `Projects.findOne(id, { fields: { processes: 1, flows: 1, contradictions: 1 } })`, not the whole document (no redraw on version pushes, `lastUpdatedAt` or `users`).
3. **D3: keep the zoom.** On redraw, read `d3.zoomTransform(svg.node())` and apply it again, instead of the initial transform. Better, update the drawing with a keyed data join (enter/update/exit by item id) instead of removing it all, so that hover, tooltips and focus survive.
4. **`this.autorun`, not `Tracker.autorun`**, so the redraw stops with the template.
5. **A connection banner** (`Meteor.status()`): "offline: your changes will be sent when you reconnect".

### 5.6 How a product declares its item-addressable arrays

In `both.js` (client and server: the client helpers need it too):

```js
export default defineProduct({
    brand, projectFields,
    items: {
        activities: { path: 'processes.activities', parent: 'processes', id: 'id', schema: ActivitySchema,
                      counter: 'activitiesCount', label: item => item.title },
        flows:          { path: 'flows', id: 'id', schema: FlowSchema, label: item => item.title },
        contradictions: { path: 'contradictions', id: 'id', schema: ContradictionSchema }
    }
});
```

`defineProduct` checks it at startup: the path exists in `projectFields` as an array of objects, the parent is a declared array, and every item has an `id`. `discussionTarget` and the version list can then name an item by its `label` without product code.

## 6. What changes in the contract

**Additive (stays 0.3, as `mark` did):** `items` in `defineProduct`; `addItem`, `updateItem`, `removeItem`, `moveItem` and the hook `canEditItem` (server); `editorsOf`, `editSession` and the presence publication (client); the `op` form of a version entry (the Versions tab shows both kinds); the redraw rules, as guidance. A 0.3 product that uses none of it works as now.

**Breaking (0.4):** moving `versions` out of the project document. Products that read `project.versions` would break: neither product's code does (only OMD's test scripts `versions.js`, `create-project.js` and `delete-activity.js` do; in the platform, the Versions tab `viz_versions.js`, `save_project_change.js` and the schema's autoValues). So it is breaking in the contract more than in practice. A migration copies the existing versions out. It could be done first, on its own, as 0.4.

**Behaviour changes that are not API:** coalesced versions and debounced stats change what the Versions tab and the edits chart show (fewer versions; the same count of edits).

## 7. What changes in each product

- **OpenMetaDesign.** Declare `activities`, `flows`, `contradictions` as items. Rewrite the activity methods on the item functions: `editActivity` → `updateItem` with the changed fields only; `editActivityNewProcess` → `moveItem` plus `updateItem`; `deleteActivity` → `removeItem` plus the flows and contradictions it pulls today (one version: the item functions need a "batch" form, or `removeItem` with `cascade`); `addActivity` → `addItem` with the counter. Keep the `Activities`, `ActivityElements`, `Flows`, `Contradictions` collections in step in the same method (they are what diverged in case 1), or decide that the project document is the only source and drop the copies (a bigger change: discussions, autocomplete and contradiction levels read them). Modals: `editSession` instead of globals and reactive `value=`. Timeline: keep the zoom, `this.autorun`, depend only on the drawn fields. `editActivityLocation` becomes an `updateItem` of the activity's `location` field.
- **OpenMetaTemplate.** No arrays: nothing to declare. The notes editor uses `editSession` and saves `{ notes: { from, to } }` (a platform `updateFields(userId, projectId, { notes: { from, to } })`, the same compare-and-set for top-level fields, which `editProjectField` would also use). It is the minimal example of the rules for the contract.
- **OpenActivitySystems** (being ported; everything in the project document). It gains the most, and the timing matters: write it on the item functions from the start, rather than porting OMD's read-copy-rewrite pattern. Declare every array; prefer flat arrays with a `parent` id to arrays inside arrays (no `arrayFilters` needed, simpler moves); keep long histories out of the document (with 5.3, versions no longer weigh on it). Until the item API exists, it should at least use positional `$set` on one item, never `$set` of a whole array built from a copy.

## 8. Tests to add (`tests/`, two sessions)

`tests/realtime-audit.js` is the starting point. It records and does not judge. Turned into checks (`ALL PASS`), with the product's own cases in its `tests/app/`:
- `realtime-items.js`: different items at once (0 lost in N rounds), same field at once (exactly one `conflict`), stale save of another field (merged), update of a deleted item (`not-found`, no version), delete vs edit (no ghost: the project and the product's collections agree), two adds (distinct numbers, counter +2), move vs edit.
- `realtime-versions.js`: each version holds only its own change and its author; coalescing (20 quick saves → 1 version, 20 `EditStats`); bytes received per edit by a reader stay flat as versions grow.
- `realtime-ui.js`: a modal keeps the user's typing when someone saves the same field, and shows the banner; Save disabled when deleted; D3 transform unchanged after a remote edit (for products with a `zoomSelector` in their `suite.json`); offline save replayed as a conflict, not an overwrite.
- `presence.js`: B appears on A's page within a second, "editing" shows on the item and in the modal, B disappears when their context closes (within the heartbeat), and a stranger can't subscribe to the presence of a project they can't read.

`permissions.js` and `visibility.js` gain the new functions and the presence publication.

## 9. Decisions for you

1. Conflict policy: **per-field compare-and-set** (recommended) or per-item revision.
2. Versions out of the project document (0.4, breaking) now, before OpenActivitySystems settles, or later.
3. OMD's copies of its items (`Activities`, `ActivityElements`...): keep them in step, or make the project document the only source.
4. Coalescing window (60 s proposed), and whether coalescing applies across fields of one item.
5. Presence: a collection (works with several containers, recommended) or server memory (simpler, one container only).
6. Co-typing of long texts (CRDT): later, or not at all.

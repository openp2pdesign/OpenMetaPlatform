# Real-time collaboration: what happens today, and a proposal

Branch `realtime-audit`, 8 December 2026, platform 0.3 (`f67c3ec`), OpenMetaDesign `69724cf`, OpenMetaTemplate `85c6501`. No code was changed: this is an audit and a proposal. The audit script is `tests/realtime-audit.js`.

**Update, branch `realtime-core` (9 December 2026, platform 0.4):** the decisions of section 9 were taken (section 10) and the safety net is built (section 11); what OpenMetaDesign and OpenActivitySystems must change is in section 12. Sections 1 to 8 are the audit of 0.3, kept as it was: the "before".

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

## 10. Decisions (the author, 9 December 2026)

1. **No hard locks.** Several users may edit the same item, even the same modal, at the same time.
2. **Presence is a visible warning only**: each user has a colour; the field a user is editing (focused, or changed and not saved) gets an outline in that colour and a label "X is editing this now"; the markers go when the user leaves the field, closes the modal, or their heartbeat expires (changed on 11 December 2026, section 14.8: only the field the user is in, one per form, per session; a field changed and not saved loses its marker when the user leaves it; refined on 12 December 2026, section 14.8: the field left keeps its marker while the user is in the chat dock, and lingers 10 s after any other blur; another field, closing the form or the page remove it at once). Presence data (user, project, item id, field, heartbeat) in a collection with expiry, visible only to the project's readers.
3. **The chat is always available**, also with a modal open: a right-hand dock titled with where the chat is ("Whole project", "Activity: <title>", "Field: <name>"), tabs "Whole project" and "This item" with unread counts, reusing the platform's rooms; it follows what is open but never switches while the user is typing (it offers the switch). Two variants for a modal, for the author to choose: (A) the chat as a column inside the modal, (B) the dock above the backdrop with the modal's focus trap relaxed (A chosen on 9 December 2026: section 13.4). Mobile: a chat button opening the dock as a drawer.
4. **Safety net: per-field check** (section 5.2, recommended option): each save sends, per field, the value it started from and the new one; applied only if the server value still equals the start; different items or fields never conflict; the same field returns a conflict that the UI shows with both values and a choice; a deleted item returns not-found. Forms copy their values when they open, are never overwritten while the user types, and fields the user is not editing update live from others.
5. **Item operations** `addItem`, `updateItem`, `removeItem`, `moveItem` in the platform API, with permission checks, atomic, one version built from the operation. Products declare their item arrays as `items` in `defineProduct`.
6. **Versions out of the project document now** (0.4, breaking; no production data). Repeated edits of the same field by one user within 60 s merge into one history entry (one constant, same field only).
7. **OpenMetaDesign keeps its copy collections** (`Activities`, `ActivityElements`, `Flows`, `Contradictions`), kept in step inside the same operation by a hook.
8. **Co-typing of long texts (Yjs): later, not now.**
9. No UI or behaviour change except what this needs; new UI (outlines and labels, conflict message, "who is here", chat dock) minimal, plain Bootstrap 5, approved by the author with screenshots before it ships.

## 11. What was built (platform 0.4, branch `realtime-core`)

### Spike: collection2 4.2.2 and array filters

Ran on a fresh database (Meteor 3.6.2's `mongod`, one-node replica set), OpenMetaDesign's schema attached, `Projects.updateAsync` from `meteor shell` with the username and user id in `extendAutoValueContext`:

| Update | Result |
|---|---|
| `$set: { 'processes.$[p].activities.$[a].title': ... }`, `arrayFilters: [{ 'p.id' }, { 'a.id' }]` | **works**: validated (a number, a title over 100 characters, an unknown field are refused, naming `processes.$[p].activities.$[a].title`), autoValues applied |
| the same with the compare-and-set in the array filter (`{ 'a.id': id, 'a.title': from }`), `from` stale | **nothing written, but the update reports 1 document**: a stale `from` can't be told from success |
| the compare-and-set in the selector: `processes: { $elemMatch: { activities: { $elemMatch: { id, description: from } } } }` | **works**: 0 documents when `from` is stale |
| `$push` into `processes.$[p].activities` (also with `$each`) | **refused** by collection2: `processes.$.0 is not allowed by the schema` |
| `$push` into `processes.$.activities`, selector `'processes.id'` | works, the item validated |
| `$pull` from `processes.$[].activities` | works |
| `$pull` from `processes` (OMD's processes, whose `id` is an autoValue `Random.id()`) | **pulls nothing**: collection2 runs the autoValue on the `$pull` condition (found by `tests/realtime-items.js`) |

The API shape follows (`app/server/lib/items.js`): updates `$set` through array filters, with the per-field condition in the selector (`$elemMatch`); adds `$push` with the positional `$` (one level of nesting at most); removals `$pull` on the raw collection (a pull needs no validation), with `lastUpdated*` set by hand; a move is one aggregation-pipeline update on the raw collection (no classic modifier can take an item out of one array and put it into another in one write), its changed values validated against the item's schema first. Writes on the raw collection are not seen by Meteor's write fence: with oplog tailing (`meteor run`, a replica set) clients see them at once; without it (the production compose file runs a standalone MongoDB, so Meteor polls) the version and `users[]` writes that follow through collection2 make Meteor poll again, so they are seen at the same moment as the rest of the operation.

### Versions

- `ProjectVersions` (`app/lib/collections/project_versions.js`): one document per version, `projectId`, `number`, `id`, `updatedAt`, `updatedAtBy`, `updatedAtByID`, `edits`, and either `diff` (an `editProject` change, as before) or an operation entry (`op`, `kind`, `itemId`, `parentId`, `fields: { f: { from, to } }`, `item`, `from`, `to`). Numbers come from an atomic `$inc` of the project's `versionsCount`; unique index `(projectId, number)`.
- Coalescing (`COALESCE_MS` = 60 s, `app/server/lib/versions.js`): an update of one field by the same user, of the same item and field as the project's last version, within 60 s, changes that version's `to` instead of adding one. `EditStats` still counts every save. If another user's version is numbered in the few milliseconds between reading the last version and merging, the merge still holds only this user's change of this field (the history stays right; only the order is off by one).
- Publication `projectVersions(projectId)` through `publishProjectDocuments` (readers only, following changes of access). The Versions tab subscribes when the page opens and shows the history as it was then (as before: it was a snapshot); the JSON tab shows the project with its versions under `versions`, as before.
- Migration (`app/server/migrations/versions_collection.js`), at every start, idempotent: each project's `versions` array is copied into the collection (upsert by `projectId` + `number`), `versionsCount` set to the highest number, and the array removed only if it is unchanged. **Development databases** are migrated at their first start on 0.4; afterwards 0.3 can't read their history (and its schema requires `versions`): keep a backup if you need to go back. Ran on a 0.3-shaped project: 3 versions moved, the field removed, the count kept.

### Item operations and the per-field check

`app/server/lib/items.js`, exported by `api.js` and registered as methods of the same names (`app/server/item_methods.js`): see the contract, section 3. Each operation checks the editor and the product's `canEditItem`, writes with one update, runs the product's `itemChanged`, records one version and the statistics. Returns `{ status: 'ok' | 'conflict' | 'not-found' }`; a conflict carries `{ from, to, current, by, at }` per field (who saved the current value, from the versions, waiting up to half a second for a save at the same moment to record its version). Only the fields whose stored value still equals `from` are written: in one save, some fields may be applied and others come back as conflicts.

Not atomic across collections: the project write, the product's copy writes and the version are separate writes (no transactions: production MongoDB is standalone). A failing `itemChanged` leaves the project changed without a version; the error reaches the caller.

`updateProjectFields` is the same check for the project's own fields. The platform's field editor (`EditHtml`, title, description...) called `editProjectField` (last write wins) until stage B, which moved it to `updateProjectFields` with the form rules (section 13.2).

### Results: the audit's cases, before (0.3) and now (0.4)

`tests/realtime-items.js` (a check: `ALL PASS`), the same two sessions as the audit, through the item operations. Ran on OpenMetaDesign (port 3300) and the template (port 3400, project fields only), fresh databases.

| # | Case | Before (0.3, section 4) | Now (0.4) |
|---|---|---|---|
| 1 | Different items of one array at once | activities: one edit lost in 8/10 and 9/10 rounds; the `Activities` copy disagreed | 0 lost in 10 rounds, activities and flows; the copy agrees |
| 2 | Different fields of one item (at once, from a stale form) | the stale modal overwrote the other's title; flows lost A's title | both kept |
| 2 | Same field at once | last arrival wins, nobody told | exactly one saved, the other a `conflict` with both values and who saved, every round |
| 3 | Save into an item deleted meanwhile | "Activity successfully edited", an empty version | `not-found`, no version, gone from the copies too |
| 3 | Delete while another item is edited | a ghost activity in 1/10 rounds | none in 10 rounds |
| 4 | Two adds at once | both numbered 16, counter +1 | two numbers, counter +2, copies and elements made |
| 7 | 20 quick saves of one field | 20 versions | 1 version (first `from`, last `to`, `edits` 20), 20 edits counted; another field, user, or a user in between: new versions; after 61 s: a new version |
| V | Overlapping edits in the history | one version with both changes, or two identical ones | two versions, each with only its own change and author |
| 8 | Offline replay | A's stale copy overwrote B's title | the queued save conflicts on B's field, its other field is saved |
| — | Move to another process while the other edits | (no move operation) | moved once, the edit kept, the copies follow |
| — | Permissions | | a user not invited and an anonymous user get `not-authorized` on every operation |

The template's notes editor is ported (`tplEditNotes(projectId, { from, to })`, `updateProjectFields` with `fields: ['notes']`): the editor takes a copy when it opens, is not changed by others' saves, and shows a conflict with their text, who saved it, and two buttons ("Save mine instead", "Take theirs into the box"); its `tests/app/notes.js` checks it with two browsers.

(25 December 2026, branch `ui-shell`: the template has a list of notes instead, `items` edited in the shell's Details tab with `formSession`; `tplEditNotes` and its modal are gone. PRODUCT-CONTRACT.md, section 4.)

## 12. What OpenMetaDesign and OpenActivitySystems must change

### OpenMetaDesign (next step, after review)

Done on its `realtime-core` branch: `"platform": "0.4"`, `items` (`processes`, `activities` in processes with the counter `activitiesCount`, `flows`, `contradictions`), `prepareItem` (a new activity's elements get ids) and `itemChanged` (its copies in step, writing only the changed fields), its test scripts read `ProjectVersions`. Its UI and methods are untouched. Still to do:

1. **Methods → item operations.** `addActivity` → `addItem('activities', item, { parentId })` (the number comes from the counter: drop the `afterVersion` that `$set`s `activitiesCount`); `editActivity` → `updateItem` with only the changed fields and their `from`; `editActivityNewProcess` → `moveItem` with `fields: { processId, processTitle }`; `editActivityLocation` → `updateItem` of `location`; `deleteActivity` → `removeItem` plus the flows and contradictions that reference the activity (today one method and one version: either a `cascade` option in `removeItem` that pulls the referencing items in the same operation and records them in one version, or several operations); flows and contradictions: `addItem`/`updateItem`/`removeItem` (the contradiction's `level` is computed by `contradictionLevel`: in `prepareItem`, and again when `firstNode`/`secondNode` change).
2. **The copy collections stay**, written only by `itemChanged`; `contradictionLevel` and `discussionTarget` keep reading them. Documents written before `fix/data-bugs` may still differ from the project.
3. **Modals → form rules**: copy on open (not module globals), no reactive `value=`, `{ from, to }` for changed fields only, conflict message, "B is editing" outlines: `formSession` (section 13.2) does all of it once the modals' inputs carry `data-field` and save through `updateItem`.
4. **Timeline**: done in stage B (section 13.5): `redrawFrom` (no leak), only the drawn fields, the zoom kept. The map view (`viz_locations.js`): done in stage C (section 14.3).
5. Its test scripts: `methods-trace.js` traces will change with the methods (one op version instead of a diff); `delete-activity.js` and `versions.js` move to the item operations.

### OpenActivitySystems (being ported; all its data in the project document)

1. Write it on the item operations from the start: declare every array as `items`, prefer flat arrays with a parent id field to arrays inside arrays (no array filters needed, `moveItem` within one array), never `$set` a whole array built from a copy.
2. Use `updateProjectFields` (with `fields` for its own top-level fields, from its own methods) for single fields of the project.
3. Forms follow the rules (copy, `{ from, to }`, conflicts); views redraw by keyed joins and keep zoom; the presence and the chat dock come from the platform (stage B).
4. `"platform": "0.4"`; nothing in it may read `project.versions`.

## 13. Stage B: presence, forms, the chat dock, redraws (branch `realtime-core`, 9 December 2026)

Additive within 0.4: nothing changes for a product that uses none of it, except the chat dock, which every project page now has. The new UI is waiting for the author's approval (screenshots, section 13.6).

### 13.1 Presence

- `ProjectPresence` (`app/lib/collections/project_presence.js`, `app/server/presence.js`): one document per connection and project page, `{ projectId, userId, username, connectionId, editing: [{ itemId, field }], seenAt }`, written by the server only. The page subscribes to `projectPresence(projectId)` (readers only: a stranger receives nothing and is not recorded); the subscription records the user and removes them when it stops (page closed, connection closed: Meteor notices a closed browser at the DDP heartbeat, about 15 s). The method `presenceBeat(projectId, editing)` is the heartbeat (every 10 s, and at once when the fields being edited change); only an editor can say they are editing. A presence whose last heartbeat is older than 30 s is swept (every 5 s); a TTL index (120 s) catches what a stopped server left. A heartbeat that finds its presence swept (a laptop that slept) makes the page subscribe again.
- Client (`app/client/lib/presence.js`): `trackPresence` (the project page), `setEditing`, `editorsOf`, `whoIsHere`, `userColor` (nine Bootstrap 600/700 shades, readable with white text; two users may share one: the label names them), `presenceMarkers`.
- UI: "Here now:" under "Participants", one badge per user in their colour (the user marked "you"); on a field someone else is editing (focused, or changed and not saved; since 14.8 only the field they are in), a 2px outline in their colour and a badge under it, "X is editing this now" (one per editor). The markers go when they leave the field unchanged, save, close the form, or their heartbeat expires.

### 13.2 Forms

`formSession` (`app/client/lib/form_session.js`, contract section 4): the rules of 5.5 and 10.4 as one helper. Inputs carry `data-field`; the helper copies the values when the form opens, never overwrites a field being edited (focused, or changed), updates the others live, shows a value saved meanwhile under the field with "Use theirs" / "Keep mine", saves only the changed fields with their `from`, shows a conflict with their value, who saved it and yours, "Save mine instead" / "Take theirs", and disables Save when the item is deleted. It reports the fields being edited to presence and draws the others' markers.

The platform's field editor (`EditHtml`: title, description, release, licence and the product's fields) uses it: no more `value=` bound to the project, it saves with `updateProjectFields` (the per-field check) instead of `editProjectField` (last write wins), and it closes only when the save succeeded (before, it closed at once and reported errors afterwards). `editProjectField` stays, for compatibility.

### 13.3 The chat dock

How the rooms are named today (read in the code): a room is `<projectId>-<element>` (`server/lib/room_id.js`); the field editor uses `<projectId>-<field>`, OpenMetaDesign's activity, flow and contradiction modals `<projectId>-<item id>`, each modal setting `Session 'discussionToShow'` when it opens; `updateDiscussion` records a `Discussions` document at the first message, named by the product's `discussionTarget` or the capitalised field. There was no room for the whole project.

The dock (`app/client/lib/chat_dock.js`, `app/client/templates/chat_dock/`) reuses all of it: the whole project's room is `<projectId>-project` (recorded as the discussion "Whole project"; `project` is reserved, and was already refused as an item kind), and "This item" is the room the open modal put in `discussionToShow`. The title bar says where the chat is: "Whole project", "Field: title", "Activity: <title>" (the item kind's new optional `name`, and its `label`). Unread counts are simple-chat's: the room's last 50 messages (simple-chat's page: a larger subscription would put more messages in the room's own window and break its "Load more") from others that the user hasn't viewed (`viewedBy`); the room shown is marked as viewed while the dock is visible. The dock follows the open modal; while the message box has text it does not switch: it says "Switch the chat to Field: description? [Switch] [Stay here]" and keeps the text. Below `lg`, a "Chat" button (with the total of unread messages) opens it as Bootstrap's offcanvas drawer. Its shape (full height under the navbar, a border on the inner side, `--omp-dock-width`) is the one a left navigation sidebar would have.

The Modal helper (`client/lib/modal.js`) tells the dock when a modal opens and closes, and clears `discussionToShow` when the last modal closes (so that a modal without a room, such as the invitations, doesn't inherit the last one's).

### 13.4 With a modal open: the chat as a column of the modal

The author chose variant A on 9 December 2026 (the comparison is kept below). The dock is rendered into the open modal's `.modal-dialog`, as a column beside its content (below `lg`: under it); the page's dock says "The chat is in the open window". Variant B (the page's dock above the backdrop, the modal's focus trap off), the `?chat=A|B` switch and its `localStorage` key `omp.chatVariant` were removed (a stored key is ignored). `tests/chat-dock.js` checks that the form and the chat can both be typed in, that Tab stays inside the modal, and that `?chat=B` changes nothing.

The comparison the choice was made on:

| | A: the chat as a column inside the modal | B: the page's dock above the backdrop, focus trap off |
|---|---|---|
| What it looks like | the modal gets wider (its width + 340 px): content on the left, the chat on the right; the page's dock says "The chat is in the open window" | the modal stays as it was, shifted left of the dock; the dock stays where it always is, not dimmed |
| Focus and keyboard | the modal's focus trap stays: Tab cycles through the form and the chat, Escape closes the modal (and the chat column with it); a screen reader stays inside the modal (`aria-modal`), which contains the chat | the trap is off (`focus: false`), so the user can click into either; Tab leaves the modal for the rest of the page too; Escape typed in the dock does nothing, typed in the modal closes it |
| Accessibility | correct: everything the user can reach is inside the dialog | the dock is outside an `aria-modal` dialog: screen readers treat it as inert, and keyboard users can tab out of the dialog into the dimmed page. Fixing it means making the dock part of the dialog semantics, which is variant A |
| What is typed | the dock is rendered again inside the modal: the text being typed moves with it (checked) | the same dock: nothing moves |
| Small screens | the chat goes under the modal's content (60% of the height), the modal scrolls: long forms get longer | the "Chat" button stays above the backdrop and opens the drawer over the modal (the drawer covers the modal on a phone) |
| Code | the modal's dialog becomes a flex row (`.omp-modal-with-chat`); Bootstrap's `.modal-dialog` ignores clicks (`pointer-events: none`), so the column sets `pointer-events: auto` | z-index above the modal, the modal narrower by the dock's width, one Modal option |

### 13.5 Redraws, and OpenMetaDesign's timeline

`redrawFrom` and `zoomKeeper` (`app/client/lib/redraw.js`, contract section 4): the view draws in the template's own autorun (it stops with the page), only when the data it draws changes (`EJSON.equals`), and what the user did to the view (zoom, pan, selection) is kept across redraws.

OpenMetaDesign's timeline (`ui/projects/viz_visualization`, its `realtime-core` branch) was redrawn by a `Tracker.autorun` that never stopped: each visit of a project page (client-side routing) added one more, each of them redrawing on every change of the project; and every redraw applied the initial transform, so a remote edit reset the user's zoom and pan (the audit's finding). It now draws through `redrawFrom`: its data are the project's `processes`, `flows`, `contradictions`, `separators` and the activity elements the contradictions join (before, it read the whole project, so a version, a `lastUpdatedAt` or any field redrew it), and `zoomKeeper` keeps the zoom. Not changed in stage B (seen, reported only; the first two fixed in stage C, section 14.3): the map view (`viz_locations.js`) has the same `Tracker.autorun` pattern; the timeline adds a `resize` listener (which only logs) at every visit; the timeline sets its initial transform on `#sectionsSVG` while the zoom listens on the `svg`, so the first gesture starts from the identity, not from the margin (as before).

The activity methods, modals and the rest of OpenMetaDesign are not ported to the item operations yet (section 12): after the author's review. (Done in stage C: section 14.)

### 13.6 Tests and screenshots

`tests/presence.js`, `tests/chat-dock.js`, `tests/redraw.js` (platform, any product) and OpenMetaDesign's `tests/app/timeline-redraw.js`, all in `tests/checkpoint.sh` (with `tests/realtime-items.js`). Screenshots in `tests/traces/screenshots/`: `presence-who.png`, `presence-marker.png`, `form-remote.png`, `form-conflict.png`, `dock-page.png`, `dock-unread.png`, `dock-offer.png`, `dock-modal.png`, `dock-mobile.png`, `dock-mobile-open.png`, `dock-mobile-modal.png` (until variant A was chosen: `dock-variant-a.png`, `dock-variant-b.png`, `dock-mobile-variant-a.png`, `dock-mobile-variant-b.png`), `timeline-zoom-before.png`, `timeline-zoom-after.png`.

### 13.6a Presence markers: where they appear, and how to see them

**Where.** A marker is drawn by the form, on its own fields: a form that uses `formSession` (or `presenceMarkers`) tells the others which of its fields the user is in (since 14.8: one, focused or clicked, or just left: while in the chat dock, and for 10 s otherwise; before, also every field changed and not saved), and outlines the fields that others are editing in the same item. Until stage C, the only such form was the platform's field editor (`EditHtml`: the pencil next to the project's title, release and description, and OpenMetaDesign's community and designers). OpenMetaDesign's activity, flow and contradiction modals did not use it: they reported nothing and drew nothing. **That is why two users editing the same activity saw no marker.** The "Here now" list (under Participants) did work there: it only needs the project page. Since stage C (section 14) those modals use `formSession` too.

Also needed for a marker: both users have the same project page open; the one editing is an editor of the project (owner, invited, admin: a reader's editing is not reported); the other has **the same form open on the same item** (the marker is on the field of their copy of the form, not on the page).

**How to see it** (two browsers, or one normal and one private window):

1. Log in as two users of the same project, A and B (e.g. the owner and an invited user), and open the project page in both. Under Participants, "Here now:" shows both, each in their colour (the own badge says "you").
2. Both open the same form: the pencil next to the project's title (or, since stage C, the same activity's edit tab, the same flow's or contradiction's edit tab, the same activity's location tab).
3. B clicks into a field (or starts typing). In A's form that field gets a 2 px outline in B's colour, and under it a badge in the same colour, "B is editing this now". Two editors of one field: two badges; the outline in the first one's colour.
4. The marker moves at once when B goes to another field, and goes at once when B saves (the form closes), closes the form or reloads the page. While B is in the chat dock it stays. After any other blur (a click outside, another tab or window, changed or not) it stays 10 s, then goes; if B comes back to the field within the 10 s it stays (since 12 December 2026, section 14.8). Within about 30 s if B's browser is closed or asleep (the heartbeat). With two windows on one screen: clicking into A's window takes the focus from B's, so B's marker goes 10 s later (section 14.8).

Screenshots: `presence-marker.png` (the field editor); since stage C `omd-presence-*.png` (OpenMetaDesign's modals).

### 13.7 Whole suite, and comparison with platform 0.3 (9 December 2026)

Run: `tests/checkpoint.sh stageb --against master` with OpenMetaDesign (`realtime-core`) in the slot, and `tests/checkpoint.sh master` on platform 0.3 (`master`) with OpenMetaDesign `master`, each on its own copy of the same database (a 0.3 database seeded through the 0.3 app: `tester1` first, three users, a project with two activities and five versions in the document; 0.4 moved them to `projectVersions` at startup). The template: `tests/checkpoint.sh stageb --against move-new` (stage A's run, on another database).

Every check passes on both products except `settings` ("admin receives a secret field"), which fails in the same way on 0.3 (not caused by this branch; to look at separately). On 0.3 `discussion-attach.js` failed once because its MongoDB port was derived from the app's (3501); it passes on 0.4.

Differences from 0.3, all intended:
- `methods.json`: the project no longer has `versions` (stage A: they are in `projectVersions`); with the ids renumbered, nothing else differs.
- `page.json`: two new templates, `ChatDock` and `PresenceList`. `brand.json`: the new `chat_*`, `form_*` and `presence_*` texts (en, es), nothing else.
- `routes.json`: more visible text on `/admin` and on the project page (the dock and "Here now"); same routes, no errors.
- `chat.json`: messages in the description's room are marked as viewed by B (the dock shows that room while B's modal is open, and marks what it shows); simple-chat's `join` record of B for that room (the dock subscribes); the trace's last messages shift by one because of it. Counts, "Load more" and the modal's chat window are as on 0.3.
- Template's `chat.json`: the same, and dates (the reference was recorded a day earlier).

Found and fixed by the suite: the dock subscribed to the last 100 messages of each room, so the room's own chat window (which shows every message of its room it has) showed 100 instead of its page of 50 and kept "Load more"; it now uses simple-chat's limit. `chat-trace.js` looks in the modal's own chat window, not in the dock's column of the same modal (variant A).

## 14. Stage C: OpenMetaDesign on the item operations and the form helper (branch `realtime-core`, 10 December 2026)

### 14.1 What changed

Platform (additive within 0.4):
- `updateItem` takes paths into an object field of the item: `time.start`, `subject.description`, `location.street` (up to three names, no `$` nor index; a field and a path inside it can't be changed together). Two parts of one object never conflict. Versions record a path with `/` (`time/start`); a conflict comes back under the path as sent.
- `prepareChanges(kind, itemId, changes, { projectId, userId, item })`, a server hook: it sees an update before it is written, may refuse a field, check values, add fields.
- `itemChanged` may return `{ fields }`: fields of the item it derived and wrote itself, added to the operation's version.
- `removeItem`'s `with` (server only, added after the first run of stage C, 14.7): the items removed with the item, in the same update and the same version (`cascade`).
- `formSession`: select2 selects followed (changes, focus; markers on the visible box), widgets (`dateTimeWidget(picker, element)` for the date pickers, in `api.js`), number inputs read as numbers, a custom `save`.

OpenMetaDesign (its `realtime-core` branch):
- Its methods keep their names and arguments and go through `addItem`, `updateItem`, `removeItem`, `moveItem`. Those that take a whole item save only the fields that differ, from the stored values. `deleteActivity` is one removal with a cascade (14.7): the activity and each flow and contradiction that joins it in one update, one version, as on 0.3 (at first it was one removal per item, one version each). The methods return the operation's result instead of nothing.
- The activity edit and location tabs, the flow and contradiction edit tabs use `formSession`. The activity's process is a move (`moveActivity`, from the process title the form showed); the location tab geocodes first (`editActivityLocationFields`). The flow and contradiction edit tabs now show the stored elements (before: always the first option, which a save wrote back).
- Hooks: `prepareItem` (element ids, process, a flow's activities and a contradiction's elements checked, the level computed), `prepareChanges` (an activity's process, number, element ids and titles and a contradiction's level are not writable; new flow activities and contradiction elements must be in the project), `itemChanged` (the copy collections).

### 14.2 A contradiction's level, two users at once

Found by the new cases of `tests/realtime-items.js`: `prepareChanges` computed the level from the new element and the other element as stored before the write. When A changed the first element and B the second at the same moment, each stored the level of a pair that never existed: 9 rounds of 10 ended with a wrong level. Now `prepareChanges` only checks the elements; `itemChanged` settles the level from the contradiction as stored after the write (a conditional write, read again if the contradiction changed meanwhile), writes it to the copy, and returns it, so that it is in the same version as the element (10 rounds of 10 right).

### 14.3 The map view and the timeline's resize listener

The map's markers were drawn by a `Tracker.autorun` that never stopped and never cleared them: each change of an activity added every marker again (on the old code, three markers for one activity after one title change), every visited project page's map went on adding them, and each visit added a tab handler that was never removed. They now draw through `redrawFrom` (only when places, numbers or titles change): each draw replaces the markers; the view is fitted to them the first time and kept when someone else's edit arrives; the tab handler and the map go with the page.

The timeline's `resize` listener (added at every visit, it only logged the size) is one listener per page, removed with it, and the container's size is part of what `redrawFrom` watches: a resize redraws the timeline once, its zoom kept (before, a resize redrew nothing). OpenMetaDesign's `tests/app/timeline-redraw.js` checks both.

Seen, not changed: the timeline's data are the whole `processes`, so a change of an activity's place redraws it too (once).

### 14.4 The settings check

"admin receives a secret field" failed on every run whose database had no secret stored (OpenMetaDesign's `GoogleMapsAPIkey` is set by hand on the Admin page; a fresh database has none) and passed on every run that had one (the runs `fix-omd2` and `move-new`). The code was right; the test expected a field that didn't exist. `tests/settings.js` now stores the missing secret fields for its checks and removes them at the end.

### 14.5 The modals' screenshots: the border pixels

`modal-shots.js` photographs `.modal-content`. The chat column (variant A) is beside it in `.modal-dialog`, not in the picture, and there is no new wrapper. But the dialog is a flex row that stretches `.modal-content` to the column's minimum height (24rem): a shorter modal is 384 px tall. Bootstrap's `.modal-content` has a translucent border (`--bs-border-color-translucent`) over `background-clip: padding-box`. Its border pixels therefore show the dimmed page behind the modal, and that page differs with the data and the layout (the differing pixels repeated every 54 px, the height of the page's table rows). Two runs of the same code differed in those pixels too, wherever the page behind differed. `modal-shots.js` now hides the page behind the modal (the backdrop stays) while it photographs `.modal-content`. Then two runs of the same code are identical except the delete tab, which shows the item's id. The old code (platform 0a62c72, OpenMetaDesign 3d484e7) and the new one differ only where the port meant them to: the flow and contradiction edit tabs show the stored second element. A run on a database with other flows draws the flow's view tab differently: its line's thickness was scaled by the weights of every flow the client has, other projects' included (seen then; fixed in 14.7). Images: `tests/traces/screenshots/modal-pixels/`.

### 14.6 Whole suite, and comparison with platform 0.3 (10 December 2026)

A new 0.3 database was seeded through the 0.3 app (platform `master`, OpenMetaDesign `master`): `tester1` first, two more users, a project with two activities and five versions in the document. Two fresh copies: one for `tests/checkpoint.sh master03` on 0.3 (0.3's own scripts), one for `tests/checkpoint.sh stagec --against master03` on this branch with OpenMetaDesign `realtime-core`. The template: `tests/checkpoint.sh stagec` on a new database (`tester1` registered first).

- OpenMetaDesign, 0.4: every check passes (`settings` too). Two checks first failed on 0.3's expectations: `delete-activity.js` (three versions instead of one) and `activity-elements.js` (the methods' results). Both tests were updated, and both pass when run again alone.
- OpenMetaDesign, 0.3: `settings` fails (no secret stored: 14.4), `discussion-attach.js` fails (its MongoDB port derived from the app's, fixed on this branch). All else passes.
- Template: every check passes; `chat.json` differs from stage B's run (`stageb-chat`) only in the dates of the trace's messages (relative to the day).

Differences from 0.3 (OpenMetaDesign), all intended:
- `methods.json`: the methods return the operation's result instead of nothing; the project has no `versions` (stage A). `versionsCount`, `editstats` and the stats' count were 16 instead of 15 (deleting an activity with a flow was two removals); since 14.7, 15, as on 0.3. On 0.3 the versions of an activity's new title and of its move held only `lastUpdatedAt`; 0.4 records the changed fields.
- `page.json`: the templates `ChatDock` and `PresenceList`. `brand.json`: the `chat_*`, `form_*` and `presence_*` texts (en, es).
- `routes.json`: more text on `/admin` (the users table: the 0.4 suite registers more users before `routes.js` runs) and on the project page (the dock, "Here now").
- `chat.json`: as in stage B (13.7): the dock marks the messages it shows as viewed by B, simple-chat records B's join, and the trace's last messages shift by one.
- `modal-shots.json`: new (no reference on 0.3).

### 14.7 Follow-ups (11 December 2026)

**Deleting an activity is one version again.** On 0.3 `deleteActivity` was one `editProject`: one version (a diff holding the activity, its flows and contradictions) and one edit counted. The port (14.1) made it one `removeItem` per item: an activity with a flow and a contradiction made three versions and three edits, and the history no longer said that the flow went because the activity did. Now `removeItem` takes `with`, the dependent items (server only: the `removeItem` method takes no options, so a client can't name items to remove with another). The item and its dependents are pulled in one `findOneAndUpdate`, and the document as it was before the update says what was removed: a dependent removed or changed by someone else at the same moment is recorded as it was when this update took it, or left out if it was already gone. `itemChanged` runs for each removed item, then ONE version: `{ op: 'remove', kind, itemId, item, cascade: [{ kind, itemId, parentId, item }] }`. The Versions tab shows the `cascade`. Removing one item (a flow, a contradiction, `deleteActivityButNotFlowsContradictions`) is unchanged: one item, one version. `tests/realtime-items.js` checks it (one version, the two dependents in its cascade, one edit counted, gone from the project and the copies; a flow edited while its activity is deleted: gone everywhere, recorded as it was removed; a `with` sent to the method is ignored), and OpenMetaDesign's `delete-activity.js` expects one version and one edit again.

Seen, not changed: the dependents are chosen by the product from the project as it is before the removal, so a flow added to the activity in the milliseconds between that read and the removal stays, joined to an activity that is gone (as with the per-item removals before, and on 0.3 between the read and the write of `editProject`).

**The flow view's line.** Its thickness is scaled by the weights of the flows of the flow's own project only (14.5: it was every flow the client had, and an admin has every project's). OpenMetaDesign's `tests/app/flow-weight.js` checks it: with another project's flow of weight 100 in the browser, a project's flows of weights 1 and 3 are drawn 5 and 20 thick (on the old query, 5 and 5.3).

**Whole suite (11 December 2026).** Each product on a new, empty database (its own `mongod`, a one-node replica set, `tester1` signed up first), `tests/checkpoint.sh followups --against stagec`; `bin/check-product` on both. Every check passes, OpenMetaDesign's `flow-weight.js` included. Traces that differ from `stagec`: `methods.json` as intended (each removal's result has `removed`; `versionsCount`, `editstats` and the stats' count 15 instead of 16, as on 0.3); `chat.json` only in the dates relative to the day (both products); `routes.json` (OpenMetaDesign) only in the length of the text of `/projects/list`, `/me` and `/admin`: `stagec` ran on a copy of a seeded 0.3 database (14.6), this run on an empty one (fewer projects and users). The same as `stagec`: both products' `security.json` and `security2.json`, the template's `routes.json`, OpenMetaDesign's `page.json`, `brand.json` and `modal-shots.json`.

### 14.8 Presence: one field per form, per session (11 December 2026, branch `presence-fix`)

**Reported.** In manual tests with two windows, OpenMetaDesign's activity modal showed in one window no marker of the other user, and in the other window the same user in two fields at once (Subject and Tools); `modal-presence.js` passed.

**Causes** (found by OpenMetaDesign's new `tests/app/presence-focus.js`, which failed 7 of its 15 checks on `master`):
1. A form reported every field "being edited": the one focused **and every field changed and not saved** (decision 10.2 as written). Typing in Subject and going to Tools showed both; a changed field kept its marker after a click outside, a tab switch or a date picked then another field.
2. `editorsOf` left out the user, not the session: another window of the same account never showed the first one's marker.
3. A page reloaded (or closed) with a field focused left its marker until the server noticed the closed connection (its heartbeat) or the presence expired (30 s).
4. Not a bug: clicking into one window takes the focus from the other (the browser blurs its field), so B's marker in A's window goes when the person testing clicks into A's. That is the rule ("removed on blur", another window included); look without clicking, or use two screens.

**The rule now** (the author, 11 December 2026; refined on 12 December 2026, below: the chat dock and a 10 s linger): a session has at most one active field per open form, the one it is in; the marker goes on blur (another field, a click outside, another tab or window), when the form closes, the page goes, and when the heartbeat expires; presence is per session (connection), shown for other sessions, the same user's too, and never for one's own. A field changed and not saved is still never overwritten by others' saves (section 5.5): that is not presence.

**Fix** (`client/lib/form_session.js`, `client/lib/presence.js`; nothing on the server, no UI change): the form keeps one active field (focus anywhere in the document, a click on a widget such as a date picker, which has nothing to focus, the select2 dropdown counting as its field, `window` blur) and reports only it; `editorsOf` leaves out the presence of this connection (`Meteor.connection._lastSessionId`, the server's `connection.id`); `trackPresence` sends `presenceBeat(projectId, [])` on `pagehide`. `whoIsHere` is unchanged (one badge per user).

**Checked and not failing on `master`**: going quickly from one field to another without typing; a click outside an unchanged field; closing the modal; two users in both directions; the presence swept, then a field (the page subscribes again and reports at once); a slow connection (every message 1.5 s late, in order: never two fields at once). A heartbeat arriving after its clear can't happen in Meteor (one connection's methods run in order); injected, it is repaired by the next heartbeat (10 s), as before.

**Tests.** `presence-focus.js` (new, in OpenMetaDesign's `suite.json`): the cases above with users A, B and B (a second window of B's account); a real tab switch (Chrome's focus emulation off). `tests/presence.js`: "marker stays while B has an unsaved change" is now "marker goes when B leaves a field B changed and did not save". `modal-presence.js`: the select2 cases click into the select2 (box, then dropdown) instead of setting its value without focus.

**Whole suite (11–12 December 2026).** Each product on a new, empty database (its own `mongod`, a one-node replica set, `tester1` signed up first), `tests/checkpoint.sh presencefix --against followups`; `bin/check-product` on both. Every check passes on both products (`presence`, `modal-presence.js`, `presence-focus.js` included). Traces that differ from `followups`: `chat.json` (both) only in the dates relative to the day; the template's `routes.json` in its page titles (`□□□OpenMetaTemplate`: the template's example mark of `9dc74e3`, newer than `followups`). The rest the same.

**Refined: the chat dock, and a 10 s linger (the author, 12 December 2026, branch `presence-fix`).** It refines the one-active-field rule above; one active field per form, per session, is unchanged.

- Reported: the marker went as soon as the user clicked outside the field, also into the chat dock to talk about it, and at once on a tab or window switch.
- The rule: while the focus is in the chat dock of the same page (the page's dock, or the modal's chat column), the marker of the field the user left stays. After any other blur (a click elsewhere, another tab or window, Alt-Tab, also from the chat dock) it lingers 10 s (`PRESENCE_LINGER_MS`, `lib/collections/project_presence.js`), then goes; coming back to the same field within that time keeps it. Moving to another field (of this form or another) removes the old marker at once. Closing the form, a reload and closing the page still remove it at once (the empty heartbeat on `pagehide` stays). Never overwriting what the user is typing, and the per-field check, are unchanged: what counts as being edited is still the field focused (or changed), not the one lingering. No UI change, nothing on the server.
- Reproduced first (a script with the cases of the request, on OpenMetaDesign's activity modal, on `263b4a6`, the code before the fix): B in Title then typing in the chat: A showed nothing at 2 s (FAIL); another tab: nothing at 5 s, gone at 5.0 s (FAIL: the 5 s is how long the script waited, the marker was already gone); a click outside then back into Title at 3 s: nothing at 3 s (FAIL); from Title to Tools, then through the chat to Subject: only the new field, within 0.1 s (PASS); closing the modal: gone at once (PASS). The reload case passed in two runs of three (below).
- Cause: `formSession` (`client/lib/form_session.js`) had only one state, the focused field, and set it to none on any focus or click outside the form and on `window` blur; the report followed it at once.
- Fix (the client only, `formSession`): the focused field stays what it was (it decides what is being edited); a second state, the field left (`lingering`), is reported to presence when no field is focused. Where the focus or the click went decides: into the chat dock (`.omp-chat-dock`), it stays with no timer; into another `[data-field]` (or a select2 box that replaces one), it ends at once; anywhere else, and on `window` blur, a 10 s `Meteor.setTimeout` starts (not restarted by a second blur), and its end reports nothing. Focus back in a field clears the timer. **Cleanup:** the timer belongs to the form; the form's `onViewDestroyed` (the modal closed, the page left) clears it and the field left, then reports nothing (`setEditing(key, [])`), as before; a timer can't outlive its form.
- Tests: OpenMetaDesign's `presence-focus.js`, (b) a click outside and another tab now check that the marker is there at 5 s and gone between 9 and 12.5 s, closing the modal that it goes within 2 s; new (g): typing in the chat keeps it (2 s and 12 s), another tab from the chat starts the 10 s, back into the field at 3 s keeps it (3, 7, 14 s), a click outside or the chat then another field shows only the new one within 2 s; (c) waits for the linger before B2's field; (f) "out of order" closes the modal instead of clicking outside (a click outside now clears after the late beat). `modal-presence.js` waits up to 14 s for the two markers that go when B leaves. `tests/presence.js` (the field editor): "lingers 10 s when B leaves the field" (unchanged, and changed), "stays while B is in the chat dock (12 s)", "stays when B comes back within 10 s", "goes at once when B closes the editor".
- Seen, not changed: a reload's empty heartbeat (`pagehide`) sometimes does not reach the server. In probes of ten reloads each (OpenMetaDesign, 12 December 2026), the marker stayed after the reload in 2 of 8 and 2 of 10 through `meteor run`'s proxy, 0 of 10 straight to the app; and with the code before this change as well (1 of 3 runs of the script). The server learns that the old connection closed only at the DDP heartbeat (its presence documents stay 15 to 30 s, also straight to the app: section 13.1), so when the beat is lost the marker stays that long. Probably (not verified) because a message sent on the WebSocket during `pagehide` is not guaranteed to leave before the page goes; `navigator.sendBeacon` to an HTTP endpoint would be, but it would need its own authentication (with the client-generated session id of `TODO.md`, for instance). `presence-focus.js` (e) passed in its runs here (2 ms).

**Whole suite (12 December 2026).** Each product on a new, empty database (its own `mongod`, a one-node replica set, `tester1` signed up first): OpenMetaDesign in this checkout on port 3400, the template (`bin/use-product --copy`, its `ea294db`) in a detached worktree of the fix's commit on port 3500; `tests/checkpoint.sh presencefix2 --against presencefix`; `bin/check-product` on both (passed). OpenMetaDesign: CHECKPOINT OK, every trace the same as `presencefix` (`chat.json` included). The template: every check passes (`presence` included); `routes.json` differs from `presencefix` only in the page titles, `---OpenMetaTemplate` instead of `□□□OpenMetaTemplate` (the template's own `ea294db`, "Change brand to ---", newer than `presencefix`); the rest the same.

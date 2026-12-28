# The actions of a project (format 0.1)

The platform can give a list of the **actions** of a project: who or what did what, on what, and when. A program can read it, for example to draw a network of the collaboration. This page describes the format.

The list is built again each time someone asks for it, from what the platform already keeps: the versions, the discussions and the records of the invitations. No second copy is stored.

## How to get it

A Meteor method, for the project's **owner** and **admins** only. Everyone else gets `not-authorized`.

```js
Meteor.call('exportProjectActions', projectId, callback);                      // with codes
Meteor.call('exportProjectActions', projectId, { people: 'full' }, callback);  // with ids and usernames
```

There is no web address (HTTP API) and no page for it yet. The networks made from this list are for everybody who can read the project: see [NETWORKS.md](NETWORKS.md).

- **With codes** (the default): each person has a code in place of the id, and there are no usernames.
- **Full**: the real ids, and a `people` list with each person's id and username. There are no e-mails. A deleted account stays in the list with `"username": null`.

## An example

Anna makes a project, invites Ben and Carla, and they work on it. Ben deletes an activity, and the platform deletes the flow that was joined to it:

```json
{
  "format": "openmeta-actions", "formatVersion": "0.1", "source": "OpenMetaPlatform", "project": "garden",
  "generatedAt": "2026-03-07T00:00:00.000Z", "pseudonyms": false,
  "people": [{"id": "anna", "username": "anna"}, {"id": "ben", "username": "ben"}],
  "actions": [
    {"id": "a01", "date": "2026-03-02T09:00:00.000Z", "project": "garden", "actor": {"kind": "person", "id": "anna"}, "verb": "created", "object": {"kind": "project", "id": "garden"}, "about": null, "replyTo": null, "mentions": [], "causedBy": null},
    {"id": "a01:start", "date": "2026-03-02T09:00:00.000Z", "project": "garden", "actor": {"kind": "system", "id": "platform"}, "verb": "edited", "object": {"kind": "project", "id": "garden"}, "about": null, "replyTo": null, "mentions": [], "causedBy": "a01", "fields": ["title", "description", "processes"], "saves": 1},
    {"id": "a02", "date": "2026-03-02T09:05:00.000Z", "project": "garden", "actor": {"kind": "person", "id": "anna"}, "verb": "invited", "object": {"kind": "person", "id": "ben"}, "about": null, "replyTo": null, "mentions": [], "causedBy": null},
    {"id": "a08", "date": "2026-03-04T16:00:00.000Z", "project": "garden", "actor": {"kind": "person", "id": "anna"}, "verb": "commented", "object": {"kind": "discussion", "id": "dis1"}, "about": {"kind": "activity", "id": "act1"}, "replyTo": null, "mentions": ["ben"], "causedBy": null},
    {"id": "a11", "date": "2026-03-06T11:00:00.000Z", "project": "garden", "actor": {"kind": "person", "id": "ben"}, "verb": "deleted", "object": {"kind": "activity", "id": "act2"}, "about": null, "replyTo": null, "mentions": [], "causedBy": null},
    {"id": "a11:deleted:flo1", "date": "2026-03-06T11:00:00.000Z", "project": "garden", "actor": {"kind": "system", "id": "platform"}, "verb": "deleted", "object": {"kind": "flow", "id": "flo1"}, "about": null, "replyTo": null, "mentions": [], "causedBy": "a11"}
  ]
}
```

The ids are short here so that the example is easy to read. The whole story, with 12 actions, is in `tests/fixtures/actions-example.json` and `actions-example-codes.json`. In them the ids are simpler still (`a12`), `a09` is a reply, and the starting content is not there.

## The file

| Key | What |
|---|---|
| `format`, `formatVersion` | `openmeta-actions`, `0.1` |
| `source` | `OpenMetaPlatform` |
| `project` | the project's id |
| `generatedAt` | when the list was made (UTC) |
| `pseudonyms` | `true` with codes, `false` in the full list |
| `people` | only in the full list: `[{ id, username }]`, the people in the actions, the owner, and whoever is or was in the project |
| `actions` | the oldest first; a cause comes before its effect |

## An action

| Key | What |
|---|---|
| `id` | made from the id of the version, of the message or of the invitation. It does not change from one export to the next |
| `date` | UTC |
| `project` | the project's id |
| `actor` | who or what did it: `{ kind: 'person', id }`, or `{ kind: 'system', id }` for what happened automatically (`platform`, or a name the product gives, such as `google-geocoding`) |
| `verb` | `created`, `edited`, `moved`, `deleted`, `commented`, `invited`, `removed` |
| `object` | what it was done to: `{ kind, id }`. The kind is `project`, `person` (invited or removed), `discussion` (commented) or a kind of the product (`activity`, `flow`...) |
| `about` | only for `commented`: what the discussion is about. An item `{ kind, id }`, also if it was deleted later; a field of the project `{ kind: 'field', id: 'description' }`; the whole project `{ kind: 'project', id }`; `null` if the platform does not know |
| `replyTo` | the id of the message it answers. Always `null` today: the chat has no replies |
| `mentions` | the people named in a message with `@username`: their ids or codes, each once |
| `causedBy` | the id of the action that made this one happen, or `null` |
| `fields` | only for `edited`: the names of the fields, never their values |
| `saves` | only for `edited`: how many times it was saved. Quick saves of one field by one person are one action |

What is **never** in the list: texts, titles, e-mails, addresses, coordinates, the values of the fields, who has seen a message, when someone left a room.

## Rules to know

- **The last minute is left out.** A version changed in the last 60 seconds is not in the list, because it can still merge with the next save. Messages and invitations are there at once.
- **An edit with several saves has one date**: the last save's.
- **One message is one action.** Mentions are looked for only among the usernames of the project's people, the longest name first; capital letters don't matter. `@ben` is not found in `@benjamin` nor in an e-mail address.
- **A new project** gives two actions: the person creates it, and the platform writes the starting content (one `edited`, with the names of the fields).
- **A move** is one action, without fields. An activity's number, and the process written in it, are part of `created` or `moved`.

## Automatic actions

What a person did not do by hand has the actor `system`, and `causedBy` says which action of a person made it happen:

- items deleted together with another one (`platform`);
- the starting content of a project (`platform`);
- the fields the product declares as automatic. For OpenMetaDesign: a contradiction's level (`platform`), and the place found for an address (`google-geocoding`).

If a version has **only** automatic fields, nothing in it could have caused them, so it counts as the person's edit. An example: coordinates written directly, without an address.

A product declares its automatic fields, and the names of its kinds, with the optional key `actions` of `defineProduct` ([PRODUCT-CONTRACT.md](PRODUCT-CONTRACT.md), section 3).

## The codes

A code is `P` and 16 characters, made from the project's id and the person's id with a secret (HMAC-SHA256). The same person has the same code in every export of one project, and a different code in another project. Nobody can calculate the id from the code without the secret.

The server makes the secret the first time it is needed, and keeps it in its own collection, `serverSecrets`. It is never published, returned or logged. It is part of the database's backup: if it is lost, all the codes change.

**The codes hide the names, but the list is not anonymous.** The ids of the items and the dates are real. Someone who can open the project can compare them with what they see in the app, and find who a code is. Someone who has both a full list and one with codes can match them. Think of this before you share a file.

## What cannot be rebuilt

- **Invitations from before the records existed** (before contract 0.5): nobody wrote down who invited whom, or when. Those people are in `people`, but there is no `invited` action.
- **Versions stored as a `diff`** (every version from before platform 0.4, and the changes made with `editProject`). A diff gives an item's place in a list, not its id. What can be read safely:
  - the project's fields that changed;
  - the items added and deleted;
  - any other change inside a list of items: "the project was edited, field `flows`". Which item it was, which of its fields, and whether it was moved are lost.
  - If items were added or deleted in the same version, other changes in that list are lost.
  - A diff that cannot be read is an edit of the project with no fields.
- **Automatic changes from before 0.4**: items deleted together with another one look like the person's own actions, and levels and coordinates are inside "the project was edited".

## In the code

`app/server/lib/actions.js` builds the list. Messages, replies and mentions are read only in `app/server/lib/action_messages.js` (`readMessages`): when discussions save replies and mentions as ids, only that file changes. `project_invitations.js` keeps the records of the invitations, `action_codes.js` makes the codes. The test is `tests/actions.js`.

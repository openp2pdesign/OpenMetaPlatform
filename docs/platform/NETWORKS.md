# The networks of a project

The app can calculate the **network of the people** of a project, and its measures. There are two networks, and they are never measured together:

- **discussions**: who answers whom, and who mentions whom. It has a direction;
- **changes**: who changes the work of whom. It has no direction.

The [analysis service](../../analysis/README.md) does the calculation, from the project's [list of actions](ACTIONS.md) with codes in place of the people. Its README explains the edges and the measures. This page describes the two Meteor methods that the browser can call. **There is no page and no button for them yet.** They are not part of the [product contract](PRODUCT-CONTRACT.md).

| Method | Who | What |
|---|---|---|
| `projectNetwork(projectId, options)` | everybody who can read the project: its owner, the invited people, the admins | the network and its measures. The same for everybody |
| `similarToMe(projectId, options)` | the same people, each only about themselves | how similar the others are to the person who asks |

Neither of them ever gives the list of actions: that is only for the owner and the admins ([ACTIONS.md](ACTIONS.md)).

## projectNetwork

```js
Meteor.call('projectNetwork', projectId, {
    networks: ['discussions'],
    measures: ['degree', 'community'],
    periods: [{ from: '2026-03-01', to: '2026-03-31' }]
}, callback);
```

All the options can be left out:

| Option | Default | What |
|---|---|---|
| `networks` | both | a list with `discussions`, `changes`, or both |
| `measures` | all | a list with one or more of `degree`, `in_degree`, `out_degree`, `betweenness`, `pagerank`, `closeness`, `eigenvector`, `community`. Changes have no `in_degree` and `out_degree` |
| `resolution` | 1 | from 0.1 to 10. A higher number gives larger communities |
| `periods` | one, everything | 1 to 60 periods, `{ from, to }`, with days as `2026-03-31`. Both days count, in UTC. `from` or `to` can be left out |
| `edges` | `true` | `false`: the answer has no `edges`, for when the browser already has them |

Ask only for what is on the screen: with many periods and all the measures the answer can be 10 MB.

### The answer

```json
{
  "people": [{ "id": "anna", "username": "anna" }, { "id": "ben", "username": null }],
  "nodes": [{ "id": "anna" }, { "id": "ben" }],
  "edges": [{ "id": "answered/a09/person:anna", "source": "ben", "target": "anna", "directed": true,
              "network": "discussions", "interaction": "replied to", "date": "2026-03-04T16:20:00Z" }],
  "measures": {
    "discussions": {
      "periods": [{ "from": "2026-03-01", "to": "2026-03-31", "parts": 1,
                    "people": { "anna": { "degree": 1, "community": 1 }, "ben": { "degree": 1, "community": 1 } } }],
      "highest": { "degree": 1 } } },
  "actionsSign": "3f9ac01b2e77d410",
  "calculatedAt": "2026-03-07T10:00:00.000Z",
  "old": false,
  "made_with": { "platform_analysis": "0.40", "igraph": "1.0.0", "networkx": "3.7" },
  "cite": "10.5281/zenodo.598290"
}
```

The ids are short here so that the example is easy to read.

- `people`: the people of the nodes, with their id and username, and nothing else. A deleted account stays, with `"username": null`. Someone who is in no action is not there: for example, a person who was invited before the platform recorded the invitations, and who did nothing.
- `nodes`, `edges`, `measures`, `made_with`, `cite`: as in the service's answer ([README](../../analysis/README.md#requests)), with the real ids in place of the codes, also inside the ids of the edges.
- `actionsSign`: 16 characters that change when the project's list of actions changes.
- `calculatedAt`: when the result was calculated, in UTC.
- `old`: `true` when the project has changed since then, but the service did not answer. Say it on the screen, with `calculatedAt`.

**When are the edges of the browser old?** Keep `actionsSign` with the edges. If an answer with `edges: false` has another `actionsSign`, or another `made_with`, ask again with the edges. This makes no new calculation. The edges also depend on `networks`: keep them for each choice.

## similarToMe

```js
Meteor.call('similarToMe', projectId, { network: 'changes', period: { from: '2026-03-01', to: '2026-03-31' } }, callback);
```

`network` is needed, `period` can be left out. There is no option for a person: everyone can ask only about themselves.

```json
{ "people": { "ben": 0.333, "carla": 0 }, "made_with": {}, "cite": "10.5281/zenodo.598290" }
```

The numbers go from 0 to 1 (Jaccard: how many of the people they are linked to are the same). The answer is only `{ "people": {} }` for who is not logged in, is not in the network, or has no edges in it. It is never kept.

## Errors

| `error.error` | When |
|---|---|
| `not-authorized` | this person cannot read the project (`projectNetwork`: or is not logged in), or there is no such project |
| `not-found` | there is no such project (only admins get this one) |
| `invalid-options` | an unknown option or a wrong value. `error.reason` says which |
| `too-many-requests` | more than 30 calls in a minute, for one person and one method |
| `no-network` | there is no answer from the service, and no older result. `error.details.why` says the reason |

`error.details.why` is one of:

| `why` | When | What to say |
|---|---|---|
| `not-there` | the service is off, stopped or without an address, or its answer is wrong | the networks are not available now |
| `too-long` | the calculation takes too long, or many people are waiting | try again later |
| `too-large` | the project's list of actions is larger than the service accepts (10 MB) | it will not work later either |

If there is an older result for the same options, `projectNetwork` gives that one, with `"old": true`, and no error.

## Good to know

- **An edit counts after a minute.** Versions of the last 60 seconds are not in the list of actions, so the network changes a minute later. Messages and invitations count at once.
- **Mentions follow the usernames of today.** The platform finds a mention by looking for the username in the text. If Ben becomes Benny, an old "@ben" is no longer a mention, and its edge goes away. If another person later takes the username "ben", the old mentions go to that person. Both will end when mentions are saved as ids.
- **How long it can take.** The app waits 65 seconds for the service, a little more than the service's own limit. Each person has one calculation at a time: the next one waits up to 60 seconds for its turn. The other methods of the same person never wait.

## The kept results

The collection `networkResults`, on the server only: never published, and the client can't write in it.

- One document for each project and options, with the service's answer as it came, **with codes**, compressed. Ids and usernames are put back at each request, so they are always those of now.
- It is good while the list of actions is the same: the document has its hash (SHA-256, without `generatedAt`). A new result takes the place of the old one.
- The last 10 used, for each project. A result larger than 15 MB when compressed is not kept, and still gets its answer.
- If the service has a new version (`made_with`), the project's older results are removed with the first new one.
- `deleteProject` removes them.
- Two people who ask the same at the same moment cause one calculation.

You can empty the collection at any time: the app calculates again.

## In the code

In `app/server/`: `network_methods.js` has the two methods and the limit of calls. In `lib/`: `network_options.js` checks the options, `analysis_service.js` asks the service and gives the errors (`ANALYSIS_URL` is its address), `network_answers.js` puts the ids back, `network_results.js` keeps the results, `calculation_turns.js` decides whose turn it is. The test is `tests/networks.js`.

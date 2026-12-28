# The analysis service

A small Python service that the app's server can ask for the network of the people of a project, and its measures. It receives the actions of one project ([openmeta-actions](../docs/platform/ACTIONS.md), with codes in place of people). It stores nothing, and its log has only the path, the status and the time of each request.

- The edges come from [platform_analysis](https://github.com/openp2pdesign/platform_analysis), version 0.40, from [PyPI](https://pypi.org/project/platform_analysis/0.40/).
- The measures come from [igraph](https://igraph.org) and [NetworkX](https://networkx.org).

The service has no rules for edges and no algorithms of its own. Licence: AGPL-3.0, as the platform.

## Start it

On a server, Docker Compose starts it with the app: see the [README of the platform](../README.md#the-analysis-service).

### Start it for `meteor run`

When the app runs without Docker, start only this service, from the root of the repo. Ctrl-C stops it:

```
docker build -t openmeta-analysis analysis
docker run --rm -p 127.0.0.1:8000:8000 --read-only --cap-drop ALL \
    --security-opt no-new-privileges --memory 768m --memory-swap 768m \
    --pids-limit 100 --cpus 1 openmeta-analysis
```

It is then at `http://127.0.0.1:8000`, for this computer only. Say it to the app when you start it, in `app/`:

```
ANALYSIS_URL=http://127.0.0.1:8000 meteor run
```

Without `ANALYSIS_URL` the app works, and says that the networks are not available.

Try the service with `curl http://127.0.0.1:8000/health`. The limits are those of `docker-compose.yml`. Docker Compose is not good for this: there the service is only on an internal network, and Docker opens no port from an internal network.

### What it needs

It has no login: only the app's server should reach it, never the internet. It downloads nothing when it starts, and it writes no files: it needs no volume and no `/tmp`.

| Variable | Default | What |
|---|---|---|
| `ANALYSIS_MAX_REQUEST_MB` | 10 | size of a request |
| `ANALYSIS_MAX_PERIODS` | 400 | periods in a request |
| `ANALYSIS_MAX_SECONDS` | 60 | time for a request, with the time it waits for its turn. After it, the answer is 503 |
| `ANALYSIS_MAX_CALCULATIONS` | 1 | calculations at the same time. The others wait their turn |

## Requests

**`GET /health`** answers `{"status": "ok"}`.

**`POST /v1/network`**

```json
{ "actions": { "format": "openmeta-actions", "...": "..." }, "networks": ["discussions", "changes"],
  "measures": ["degree", "in_degree", "out_degree", "betweenness", "pagerank", "closeness", "eigenvector", "community"],
  "resolution": 1.0, "periods": [{ "from": "2026-03-01", "to": "2026-03-31" }], "edges": true }
```

Only `actions` is required. Without `periods` there is one period, everything, with `null` as its days. A period can also have only `from` or only `to`. Both days count, in UTC. With `"edges": false` the answer has no `edges`.

Without `measures`, all of them. Only what is asked is calculated, and `people` and `highest` have only that: ask only for what is on the screen, above all with many periods. Changes have no `in_degree` and `out_degree`: there they are left out, without an error.

```json
{ "version": "1", "nodes": [{ "id": "P7f31c0" }],
  "edges": [{ "id": "answered/a09/person:P7f31c0", "source": "Pb20e94", "target": "P7f31c0", "directed": true,
              "network": "discussions", "interaction": "replied to", "date": "2026-03-04T16:20:00Z" }],
  "measures": {
    "discussions": {
      "periods": [{ "from": "2026-03-01", "to": "2026-03-31", "parts": 1,
                    "people": { "P7f31c0": { "degree": 2, "in_degree": 1, "out_degree": 1, "betweenness": 0, "pagerank": 0.5,
                                             "closeness": 1, "eigenvector": 0.707, "community": 1 } } }],
      "highest": { "degree": 2, "in_degree": 1, "out_degree": 1, "betweenness": 0, "pagerank": 0.5, "closeness": 1, "eigenvector": 0.707 } },
    "changes": { "periods": [], "highest": {} } },
  "made_with": { "platform_analysis": "0.40", "igraph": "1.0.0", "networkx": "3.7" },
  "cite": "10.5281/zenodo.598290" }
```

- `nodes`: everybody in the actions, who acts, is mentioned, is invited or removed.
- `edges`: those of the chosen networks, for every date, without those to oneself. For changes, `source` is who acted.
- `parts`: the number of separate parts, among the people who have edges.
- `highest`: the highest value over all the periods. Not for `community`.
- `cite`: the DOI of platform_analysis, for all its versions, to cite it in a publication.

**`POST /v1/similar`** says how similar the others are to a person, in one network and one period (`period` can be left out):

```json
{ "actions": {}, "network": "changes", "period": { "from": "2026-03-01", "to": "2026-03-31" }, "person": "P7f31c0" }
```
```json
{ "version": "1", "network": "changes", "person": "P7f31c0", "from": "2026-03-01", "to": "2026-03-31",
  "people": { "Pb20e94": 0.333 }, "made_with": {}, "cite": "10.5281/zenodo.598290" }
```

`people` has the others who have edges. It is empty if this person has none.

**Errors** are `{"error": "a sentence"}`: 400 (not JSON), 413 (too large), 422 (something in it is wrong), 503 (too long, or not enough memory), 500 (an error of the service). They never repeat what is in the request, because it could be an id or a code: at most they say the number of the wrong action.

## The measures

Discussions (`replied to`, `mentioned`) are directed. Changes (`changed`, `deleted with it`) are not. **The two are never measured together.** In changes everything is without direction, and the degree is the number of different people. The edges are calculated on the whole history, then cut by date.

| Measure | With | In discussions |
|---|---|---|
| Degree | networkx | in-degree plus out-degree |
| In-degree, out-degree: how many different people | networkx | directed; not in changes |
| Betweenness, 0 to 1 | igraph | directed |
| PageRank | igraph | directed |
| Closeness: how near the others are to this person | networkx | directed |
| Eigenvector | networkx, `max_iter=10000` | without direction |
| Communities (Louvain) | igraph | without direction |
| Similarity (Jaccard) | igraph | without direction |

- Only communities count how many edges there are between two people. For the rest, one or many is the same.
- The eigenvector is about 0 outside the strongest separate part.
- `resolution` is Gephi's: higher gives larger communities. igraph's is the inverse.
- Community 1 is the largest. The seed is fixed: the same input gives the same result.
- People without edges in a period have 0 in the degrees and `null` for the rest.

## The code

| File | What |
|---|---|
| `analysis_service/web.py` | requests and limits. Each calculation is a process of its own, so it can be stopped and `/health` always answers |
| `analysis_service/calculate.py` | that process |
| `analysis_service/reading.py` | the only place that reads the actions, with `load_openmeta_actions` of platform_analysis |
| `analysis_service/network.py` | nodes, edges, measures |

`requirements.txt` has the exact version of every package. To change the version of platform_analysis, change it there: `made_with` says the version that is installed.

## Tests

From this folder, with Python 3.13:

```
python3.13 -m venv .venv && . .venv/bin/activate
pip install --no-deps -r requirements.txt -r requirements-test.txt -r requirements-compare.txt
python -m pytest
```

`requirements-compare.txt` (scipy, numpy) is only to compare PageRank and eigenvector with networkx. Without it those tests are skipped.

In the image, also from this folder. Only the tests need `/tmp`:

```
docker build -t openmeta-analysis-test --target test .
docker run --rm --read-only --tmpfs /tmp --network none -v "$PWD/tests:/service/tests:ro" \
    -v "$PWD/../tests/fixtures:/fixtures:ro" -e FIXTURES=/fixtures openmeta-analysis-test
```

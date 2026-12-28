# OpenMetaPlatform

OpenMetaPlatform is a web platform for apps where people design projects together. It gives every app the same base: accounts and roles (the first user who registers becomes admin), a list of projects, who may edit each project (its owner and the users invited to it), discussions, a version history of every change with its statistics, a chat per project, an Admin page, the layout and translations.

What a project *is*, how it is edited and shown, and the app's name and look come from a **product**: a folder of Blaze templates, collections and methods that the platform loads from its **product slot**, `app/imports/product/`. This repo ships the slot empty. Products live in their own repos: see [Products](#products). [OpenMetaTemplate](https://github.com/openp2pdesign/OpenMetaTemplate), a minimal product (projects with notes), is the starting point for a new one, and the **default product**: the one used when you don't name another.

**Doctoral students** building a product: start with [docs/students/](docs/students/README.md) (quickstart, protocol, brief, porting guide, checklist, running your own server).

Built with Meteor 3.6.2, Blaze and Bootstrap 5.3.9. Licence: AGPL-3.0 (`LICENSE`). Each product keeps its own licence, which must be compatible with the AGPL-3.0, as the two are served together.

## Requirements

- [Meteor](https://docs.meteor.com/about/install.html) 3.6.2 (the version is in `app/.meteor/release`). Meteor brings its own Node.js, 26.13.1 (`meteor node -v` in `app/`).
- git, and for production Docker with Docker Compose.

## Run it with a product

Clone the platform with its submodule (the chat package `cesarve:simple-chat`, in `app/packages/simple-chat`), put a product in the slot, install and start:

```
git clone --recurse-submodules https://github.com/openp2pdesign/OpenMetaPlatform.git
cd OpenMetaPlatform
bin/use-product https://github.com/openp2pdesign/OpenMetaDesign.git
cd app
meteor npm install
meteor run
```

Open [http://localhost:3000/](http://localhost:3000/) and sign up: the first account gets the admin role.

`bin/use-product` (run `bin/use-product --help` for everything):

| Command | What it does |
|---|---|
| `bin/use-product` | the default product: `PRODUCT_REPO` at `PRODUCT_REF` if set, or else OpenMetaTemplate at `main` |
| `bin/use-product <git URL>` | clones the product into the slot (its default branch) |
| `bin/use-product --ref <branch, tag or commit> <git URL>` | clones it at that ref |
| `bin/use-product <folder>` | a local product: a git repo is cloned, any other folder copied (`--copy` copies a git repo's files too) |
| `bin/use-product --force <product>` | replaces the product in the slot; refuses if that would lose work (uncommitted or unpushed changes, or a copied product edited since) |

It checks the product (its files, the platform version it is written for, its template prefix), reports its licence, and copies its `public/` folder to `app/public/product/` (served at `/product/...`). A cloned product keeps its own `.git` in the slot, so you can work on it there and push it from there: git ignores everything in the slot except its placeholder files, so the product never shows in the platform's `git status`.

If the app was already installed, run `bin/use-product` with `meteor run` stopped: Meteor rebuilds as soon as the slot changes. If the product has npm dependencies of its own (its `package.json` and lockfile), `bin/use-product` and `meteor npm install` install them in the slot (see the contract).

If `app/packages/simple-chat` is empty (a clone without `--recurse-submodules`): `git submodule update --init`.

### Troubleshooting: a blank page and "jQuery not found"

If the app builds but the page stays blank, with `jQuery not found` (or `meteorInstall is not defined`) in the browser console, some npm packages in `app/node_modules` are links to a folder that no longer exists. `meteor npm install` then stops with `check-node-modules: npm packages with links to folders that no longer exist`. The cause seen so far: `meteor test-packages` run from a package folder inside the app (such as `app/packages/simple-chat`), which links packages of the app (`jquery`, `@babel/runtime`, `meteor-node-stubs`) into its temporary test app and then deletes it. `npm install` does not repair them. Stop `meteor run` and reinstall from scratch:

```
cd app
meteor npm ci
```

Run a package's tests in a separate clone of the package, not inside the app.

## Production with Docker Compose

`docker-compose.yml` runs what a server needs: Nginx Proxy Manager (the only service published on the host: ports 80 and 443, and its admin UI on port 81 for the host only), the app (built from `app/Dockerfile`: the Meteor 3.6.2 bundle on `node:26.13.1-trixie-slim`), its MongoDB (`mongo/`, `mongo:7.0.48`) and the [analysis service](#the-analysis-service) (`analysis/`). Optional files add LimeSurvey with MariaDB (`docker-compose.limesurvey.yml`) and Portainer (`docker-compose.portainer.yml`); `docker-compose.local.yml` publishes the app on `127.0.0.1:3000` for a test without the proxy.

The product is chosen when the image is built:

1. `PRODUCT_REPO` set (in `.env`, or in the environment): that git URL is cloned into the slot, at `PRODUCT_REF` (a branch, tag or commit; default `main`).
2. Otherwise, the product already in `app/imports/product/` (put there by `bin/use-product`): this is how to build a local product that is not on a git server.
3. Otherwise, the default product, OpenMetaTemplate at `main`.

The build log says which one it used (`Product: ...`), and fails with a clear message if the product can't be fetched, lacks a required file or is written for another platform version.

```
git clone --recurse-submodules https://github.com/openp2pdesign/OpenMetaPlatform.git
cd OpenMetaPlatform
cp .env.example .env      # fill in the required values; e.g. PRODUCT_REPO=https://github.com/openp2pdesign/OpenMetaDesign.git and PRODUCT_REF=master
docker compose up -d --build
```

`.env` is git-ignored: never commit it. `.env.example` marks each variable required or optional. `APP_NAME` (default `openmetaplatform`) starts the names of the Compose project, the containers, images and volumes: a server that ran OpenMetaDesign before the split keeps its containers and data with `APP_NAME=openmetadesign`. Choose the compose files once with `COMPOSE_FILE` in `.env` (separated by `:`), for example `COMPOSE_FILE=docker-compose.yml:docker-compose.limesurvey.yml`.

Then, in Nginx Proxy Manager (reach its admin UI with `ssh -L 8181:127.0.0.1:81 user@your-server`, then [http://localhost:8181](http://localhost:8181)), add a *Proxy Host* for the app's domain (the one in `METEOR_ROOT_URL`) forwarding to `http://<APP_NAME>-meteor:3000` with **Websockets Support on**, and a Let's Encrypt certificate. With LimeSurvey: `http://<APP_NAME>-limesurvey:8080`; with Portainer: `https://<APP_NAME>-portainer:9443`.

### The analysis service

A small service, in Python, that calculates the network of the people of a project (who answers whom, who changes the work of whom) and its measures, such as the degree or the communities. It is on in every installation, and you don't have to set anything. The app's server already asks it for the networks and keeps the last results ([docs/platform/NETWORKS.md](docs/platform/NETWORKS.md)), but **there is no page for it yet**: this comes in a later version.

- **It receives codes, never names.** The app sends it the list of the actions of one project, with a code in place of each person.
- **It stores nothing.** It has no database and no volume, so there is nothing to back up. The app keeps the last results in its own database, also with codes. Its log has only the address, the result and the time of each request.
- **Nobody can reach it from outside**: it is only on the internal network of Docker, where the app finds it at `http://analysis:8000` (`ANALYSIS_URL`, already in `docker-compose.yml`). It can't reach the internet. It has no login, so never add a port or a proxy host for it.
- **Memory:** about 40 MB when it does nothing, about 100 MB for a project with 500 people and 3,000 actions, and never more than 768 MB. If a calculation needs more, it stops without a result, and the rest of the server is not touched. `ANALYSIS_MEMORY` in `.env` changes the limit: not less than `256m`, because with too little the service stops and starts again all the time. The image takes about 270 MB of disk.
- **Processor:** never more than 1, so that long calculations do not slow down the app. `ANALYSIS_CPUS` in `.env` changes it.
- **One calculation at a time.** The others wait their turn. The wait counts in the 60 seconds that each request has: after that, the service answers with an error (503), and the app can ask again. `ANALYSIS_MAX_CALCULATIONS` and `ANALYSIS_MAX_SECONDS` in `.env` change this. The app never waits more than 65 seconds for an answer, so more than 60 seconds is of no use.
- **The app works without it**, also when it is slow, stopped or broken.

To see if it works:

```
docker compose ps analysis           # STATUS should say (healthy), after about 30 seconds
docker compose logs analysis
docker compose exec meteor node -e "fetch('http://analysis:8000/health').then(r => r.text()).then(console.log)"
```

The last command asks from inside the app, and should print `{"status":"ok"}`.

To switch it off, for example on a small server, write this in `.env`, then run `docker compose up -d`:

```
ANALYSIS_ENABLED=0
```

This removes its container. `ANALYSIS_ENABLED=1`, or no line, switches it on again. When it is off, `docker compose up -d --build` still builds its image, which takes disk space but no memory.

When you run the app with `meteor run`, without Docker Compose, start the service with one command, and the app with `ANALYSIS_URL=http://127.0.0.1:8000 meteor run`: see [analysis/README.md](analysis/README.md#start-it-for-meteor-run). Without `ANALYSIS_URL` the app works, without networks.

### Backups and updates

Back up MongoDB, the volumes and `.env`:

```
docker exec ${APP_NAME:-openmetaplatform}-mongo-meteor sh -c 'mongodump --username "$MONGO_INITDB_ROOT_USERNAME" --password "$MONGO_INITDB_ROOT_PASSWORD" --authenticationDatabase admin --db "$MONGO_DB_NAME" --archive --gzip' > mongo-$(date +%F).archive.gz
```

(`mongorestore ... --archive --gzip --drop` with `docker exec -i` restores it.) To update: `git pull`, `git submodule update --init`, then `docker compose up -d --build` (with `PRODUCT_REF` set to the product's new release, if you pin one). MongoDB must move one major version at a time. After `meteor update --release <version>` in `app/`, set `NODE_VERSION` at the top of `app/Dockerfile` to `meteor node -v`.

## Write a product

Start from [OpenMetaTemplate](https://github.com/openp2pdesign/OpenMetaTemplate): copy it into a new repo, change `name`, `title` and `prefix` in `product.json` (its README says how), and run it with `bin/use-product <your repo or folder>`.

A product is a folder (not a Meteor package) with:

- `product.json`: `name`, `title`, `description`, `version`, `platform` (the platform API version it is written for: this is platform `0.5`), `prefix` (every template's name starts with it) and `license`;
- three entry files, `both.js`, `server.js` and `client.js`, each ending with `export default defineProduct({...})`: its project fields, collections, methods and publications, the project page's tabs and visualization, its brand (name, title, description, logos, and an optional mark shown before the name, such as OpenMetaDesign's `÷÷÷`);
- optionally `tokens.json`, its design tokens (colours, fonts and their files, display name and logos, in the W3C Design Tokens format; without it the platform looks like plain Bootstrap, with the platform's fonts: IBM Plex Sans, IBM Plex Mono, Dosis for the brand), `package.json` and `package-lock.json` (its own npm packages, installed in the slot; the platform's are peer dependencies), `i18n/` (its texts), `public/` (served at `/product/...`), and anything else (a `README.md`, a `LICENSE`).

Product code reaches the platform only through `app/imports/platform/api.js`, and changes a project only with `editProject` (which checks who may edit it and records the version).

Check the product in the slot without starting the app with `bin/check-product`: the platform's startup checks on its declarations, its CSS rules, its text keys and its views' addresses, then the product's own tests (`tests/**/*.test.js`, with Node's test runner).

## Products

The products approved for this list (the same as [`docs/products.json`](docs/products.json)). A listing is optional: it merges no code into the platform and hosts nothing; each product runs on its own maintainer's server. Only the maintainer approves and adds entries, after a proposal by issue or pull request ([docs/students/PROTOCOL.md](docs/students/PROTOCOL.md#5-listing-optional)).

| Product | Mark | What it is | Contract | Maintainer | Status |
|---|---|---|---|---|---|
| [OpenMetaDesign](https://github.com/openp2pdesign/OpenMetaDesign) | `÷÷÷` | The collaborative design of collaborative design processes (activities, flows, contradictions, a timeline and a map). The platform was extracted from it. AGPL-3.0. | 0.5 | Massimo Menichinelli | maintained |
| [OpenMetaTemplate](https://github.com/openp2pdesign/OpenMetaTemplate) | `---` | A minimal product (projects with notes), the starting point for a new one, and the default product. MIT. | 0.5 | Massimo Menichinelli | maintained |

## Documentation

- [docs/students/](docs/students/README.md): for doctoral students building a product.
- [docs/platform/PRODUCT-CONTRACT.md](docs/platform/PRODUCT-CONTRACT.md): what a product must provide, and what the platform gives it (platform 0.5).
- [CHANGELOG.md](CHANGELOG.md): the contract versions and what changed.
- [docs/platform/TODO.md](docs/platform/TODO.md): what is left.
- [docs/platform/BOUNDARY-MAP.md](docs/platform/BOUNDARY-MAP.md): how the platform was cut out of OpenMetaDesign.
- [app/imports/product/README-SLOT.md](app/imports/product/README-SLOT.md): the slot.

## Citation

See `CITATION.cff`, or the DOI (Zenodo, concept DOI [10.5281/zenodo.25486809](https://doi.org/10.5281/zenodo.25486809), which always points to the latest release). The platform comes from OpenMetaDesign ([doi:10.5281/zenodo.2530359](https://doi.org/10.5281/zenodo.2530359)), the software of Massimo Menichinelli's doctoral research.

## Licence

[AGPL-3.0](LICENSE).

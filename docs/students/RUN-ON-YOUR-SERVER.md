# Run it on your own server

**Mandatory reading before you put your product online.** This is the standard route: the platform's Docker Compose stack, with your product built into the image. It is the route the maintainer supports. The details are in the platform's [README](../../README.md#production-with-docker-compose) and in `.env.example`; this page puts them in order.

You run the server: its updates, its backups, its security, and the data of everyone who uses it. Ask your institution's IT where research data may be kept (some institutions require their own servers, or a server in the EU) before you rent one.

## What you need

- A Linux server (a VM with 2 CPUs, 4 GB of RAM and 40 GB of disk is enough to start) with Docker and Docker Compose, and SSH access.
- A domain name (e.g. `mytool.example.org`) pointing at the server, for the HTTPS certificate.
- Your product in a git repo the server can clone without a password (public, on GitHub, GitLab...), with a **tag** for the release you deploy (`v0.1.0`). A private repo: use the local route (below).
- An SMTP account for password-reset emails (optional, but users will forget passwords).

## 1. The stack

`docker-compose.yml`, the base file, runs what every instance needs:

| Service | What | Reached |
|---|---|---|
| `nginx-proxy-manager` | reverse proxy and Let's Encrypt certificates | ports 80, 443 (public); its admin UI on port 81, from the server only |
| `meteor` | the platform with your product, built from `app/Dockerfile` | only through the proxy |
| `mongo` | MongoDB, the database | only from the app |
| `analysis` | calculates the network of the people of a project, and its measures | only from inside Docker |

**The analysis service** is on by default, and you don't have to set anything. It calculates the network of the people of a project. The app can already ask it, but there is no page for it yet: this comes in a later version. It receives codes, never names, and it stores nothing: this can be useful for your ethics approval. The app keeps the last results in its own database, with codes, and removes them with the project. It uses about 40 MB of memory when it does nothing, and never more than 768 MB and 1 processor. It does one calculation at a time: the others wait their turn, and the wait counts in the 60 seconds of each request. The app also works without it: on a small server, write `ANALYSIS_ENABLED=0` in `.env`. The [README](../../README.md#the-analysis-service) says more, and how to see if it works.

Optional files, added to the base one:

| File | Adds | Needs |
|---|---|---|
| `docker-compose.limesurvey.yml` | LimeSurvey and its MariaDB, for questionnaires | the `LIMESURVEY_*` variables, and a proxy host for its URL |
| `docker-compose.portainer.yml` | Portainer, a web UI for Docker | nothing; it controls every container on the server: strong password, and only if you need it |
| `docker-compose.local.yml` | the app on `127.0.0.1:3000`, without the proxy | a local test only, never on a server |

Choose the files once, in `.env`: `COMPOSE_FILE=docker-compose.yml` (the default), or `COMPOSE_FILE=docker-compose.yml:docker-compose.limesurvey.yml`. Then every `docker compose` command uses the same files.

## 2. `.env`

On the server:

```
git clone --recurse-submodules https://github.com/openp2pdesign/OpenMetaPlatform.git
cd OpenMetaPlatform
cp .env.example .env
chmod 600 .env
```

This is the platform's `master` branch. Once the platform has releases of its own (see its [CHANGELOG](../../CHANGELOG.md); the old `v1.x` tags are OpenMetaDesign's, from before the split), check out the one your product is written for: `git checkout <tag>`.

Fill in `.env`. `.env.example` marks each variable required or optional; `docker compose` refuses to start without the required ones.

| Variable | Required | Value |
|---|---|---|
| `PRODUCT_REPO` | yes, for you | your product's git URL |
| `PRODUCT_REF` | yes, for you | the tag you deploy (`v0.1.0`); a branch works but changes under you |
| `METEOR_ROOT_URL` | yes | `https://mytool.example.org`, the public URL |
| `MONGO_ROOT_USERNAME`, `MONGO_ROOT_PASSWORD` | yes | MongoDB's admin |
| `MONGO_DB_NAME`, `MONGO_APP_USERNAME`, `MONGO_APP_PASSWORD` | yes | the app's database and user |
| `MAIL_URL` | no | `smtps://user:pass@smtp.example.org:465`; empty: emails only go to the app's log |
| `APP_NAME` | no | starts the names of containers, images and volumes (default `openmetaplatform`); e.g. `mytool` |
| `COMPOSE_FILE` | no | see above |
| `ANALYSIS_ENABLED` | no | `0` switches the analysis service off (default `1`, on) |
| `ANALYSIS_MEMORY` | no | the most memory the analysis service can use (default `768m`) |
| `ANALYSIS_CPUS` | no | the most processors the analysis service can use (default `1`) |
| `LIMESURVEY_*` | only with LimeSurvey | see `.env.example`; generate the two encryption keys once and **never change them** |

Passwords: letters and digits only (they go into a URL), long and random: `openssl rand -hex 24`. Keep a copy of `.env` in your password manager: without it, you can't restore your backups.

The product is chosen when the image is built:
1. `PRODUCT_REPO` set: cloned at `PRODUCT_REF`. **The standard route.**
2. `PRODUCT_REPO` empty: the product in `app/imports/product/` (put there with `bin/use-product`, which needs Node.js or Meteor on the server). The local route: for a private repo, or a test.
3. Neither: OpenMetaTemplate.

## 3. Start it

```
docker compose up -d --build
docker compose logs -f meteor     # Ctrl-C to stop reading the log
```

The build log says which product it used (`Product: ...`) and stops with a clear message if the product can't be fetched or is written for another platform version.

Then the proxy, once: open an SSH tunnel to its admin UI, `ssh -L 8181:127.0.0.1:81 you@your-server`, go to <http://localhost:8181>, change its default login, and add a *Proxy Host*: your domain → `http://<APP_NAME>-meteor:3000`, **Websockets Support on**, with a Let's Encrypt certificate (SSL tab: Force SSL). With LimeSurvey or Portainer, one proxy host each (see the [README](../../README.md#production-with-docker-compose)).

Open your domain and **sign up at once**: the first account becomes admin. On the Admin page, fill in the terms of service and the privacy notice (your ethics approval tells you what they must say), and your product's settings.

## 4. Update

Your product (a new tag):

```
# in .env: PRODUCT_REF=v0.2.0
docker compose up -d --build
```

The platform (a new release): read its [CHANGELOG](../../CHANGELOG.md) first. A new contract version needs your product updated first.

```
git pull                       # or: git fetch --tags && git checkout <new tag>
git submodule update --init
docker compose up -d --build
```

Back up before every update. Docker images (`mongo`, the proxy) are pinned in the compose files and change with the platform's releases. MongoDB moves only one major version at a time.

## 5. Back up

What to keep: the MongoDB database (everything users made), `.env`, and the proxy's volumes (its certificates and settings: these can be redone by hand).

The database, while the stack runs:

```
docker exec ${APP_NAME:-openmetaplatform}-mongo-meteor sh -c 'mongodump --username "$MONGO_INITDB_ROOT_USERNAME" --password "$MONGO_INITDB_ROOT_PASSWORD" --authenticationDatabase admin --db "$MONGO_DB_NAME" --archive --gzip' > mongo-$(date +%F).archive.gz
```

Restore it (into a running stack; `--drop` replaces what is there):

```
docker exec -i ${APP_NAME:-openmetaplatform}-mongo-meteor sh -c 'mongorestore --username "$MONGO_INITDB_ROOT_USERNAME" --password "$MONGO_INITDB_ROOT_PASSWORD" --authenticationDatabase admin --archive --gzip --drop' < mongo-2026-12-08.archive.gz
```

(`${APP_NAME:-openmetaplatform}`: type your `APP_NAME`, or `export APP_NAME=mytool` first; the shell doesn't read `.env`.)

Or the whole volume, with the stack stopped (`docker compose down`; the volume is `<APP_NAME>_mongo`):

```
docker run --rm -v ${APP_NAME:-openmetaplatform}_mongo:/data:ro -v "$PWD":/backup busybox tar czf /backup/mongo-volume-$(date +%F).tar.gz -C /data .
```

- Run the dump every day (cron), and copy it **off the server**, encrypted if it holds personal data.
- Try a restore once, on another machine, before you need it.
- Keep backups only as long as your data management plan allows.
- `docker compose down -v` **deletes the volumes**, your database with them. Never add `-v` on a server.

## What never goes into git

Not in the platform repo, not in your product's repo, not in a fork:

- `.env`, and anything else with a password, key or token (the Google API key, SMTP credentials, LimeSurvey's encryption keys).
- Database dumps and volume archives.
- Participants' data, exports of it, screenshots that show it.
- The server's SSH keys and addresses you'd rather not publish.

`.env` is in the platform's `.gitignore`; your product's own secrets go into settings (`secret: true`, set on the Admin page), never into its code. If a secret was committed: change it at once (removing the commit doesn't make it secret again).

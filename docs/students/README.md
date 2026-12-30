# OpenMetaPlatform for doctoral students

You are building a **product**: an app that runs on OpenMetaPlatform. The platform gives you accounts, projects, permissions, discussions, versions, statistics, a chat per project, an Admin page and the layout. Your product says what a project *is* in your domain, how people edit it and how it is drawn.

You run your own instance, on your own server. Nothing is hosted for you.

These pages assume you can code (JavaScript, git, a terminal). You don't need to know Meteor yet.

| Page | What it is for |
|---|---|
| This page | From zero to your own product running on your laptop |
| [PROTOCOL.md](PROTOCOL.md) | The six steps, who does what, and the licence |
| [BRIEF-TEMPLATE.md](BRIEF-TEMPLATE.md) | Step 1: a one-page description of your product |
| [PORTING-GUIDE.md](PORTING-GUIDE.md) | Step 3: from a prototype to a product |
| [CHECKLIST.md](CHECKLIST.md) | Step 4: what to check before you call it done |
| [RUN-ON-YOUR-SERVER.md](RUN-ON-YOUR-SERVER.md) | Step 6: run it in production (**read it before you put anything online**) |

The reference is the [product contract](../platform/PRODUCT-CONTRACT.md). These pages don't repeat it: they link to it.

## Quickstart

### 1. What you need

- [Meteor](https://docs.meteor.com/about/install.html) 3.6.2. Meteor brings its own Node.js and npm: you don't need to install Node.js. `bin/use-product` uses the `node` on your `PATH` if there is one (any current LTS), or else Meteor's (it says so: `using Meteor's Node.js`).
- git.
- Docker with Docker Compose, only to build the production image (step 7 below) and to run it on a server.
- macOS or Linux. On Windows, use WSL 2.

### 2. Get the platform

Put the platform and your product next to each other, in one folder:

```
mkdir openmeta && cd openmeta
git clone --recurse-submodules https://github.com/openp2pdesign/OpenMetaPlatform.git
```

`--recurse-submodules` also fetches the chat package (`app/packages/simple-chat`). If you forgot it: `git -C OpenMetaPlatform submodule update --init`.

### 3. Start your product from the template

[OpenMetaTemplate](https://github.com/openp2pdesign/OpenMetaTemplate) is a minimal product: projects with notes. Copy it as your own repo:

```
git clone https://github.com/openp2pdesign/OpenMetaTemplate.git my-product
cd my-product
git remote rename origin template
```

When you have an empty repo of your own (on GitHub, GitLab, your university's server), connect it: `git remote add origin <your repo URL>` and `git push -u origin main`.

### 4. Give it your name

Edit these files in `my-product/` (the template's [README](https://github.com/openp2pdesign/OpenMetaTemplate#make-it-yours) explains each one):

- `product.json`: `name` (lowercase, no spaces, e.g. `mytool`), `title` (e.g. `My Tool`), `description`, `version` (start at `0.1.0`).
- `brand.js`: the same `name`, `title` and `description`. Replace the example `mark` (`'---'`) with your own (by convention one symbol repeated three times, attached to the name: `'✦✦✦'`), or delete that line.
- `public/logo-small.svg` and `public/logo-large.svg`: the navbar logo and the favicon. They are images of the template's name ("OT", "OpenMetaTemplate"): draw your own (or edit the text in the SVG files). `brand.js`'s `headTags` has the browser's theme colour.
- `LICENSE` and `product.json`'s `license`: see the licence section of [PROTOCOL.md](PROTOCOL.md#licence).

Then choose your own **prefix**, a short capitalised word (e.g. `Myt`; not `Omp`, the platform's), and replace the template's `Tpl` and `tpl` everywhere:

```
perl -pi -e 's/\bTpl/Myt/g; s/\btpl/myt/g' $(git ls-files)
grep -rn 'Tpl\|tpl' --exclude-dir=.git .    # should find nothing
```

This renames the templates (`TplNotesTab` → `MytNotesTab`), your own CSS classes (`tpl-notes` → `myt-notes`; Tailwind's and daisyUI's stay `omp:...`), the i18n keys, the project's field and the setting, and sets `"prefix": "Myt"` in `product.json`. Commit:

```
git add -A
git commit -m "My Tool: name, brand and prefix"
cd ..
```

### 5. Put it in the platform's slot and run it

```
cd OpenMetaPlatform
bin/use-product ../my-product
cd app
meteor npm install
meteor run
```

`bin/use-product` checks your product and clones it into the platform's product slot, `app/imports/product/`. The first `meteor npm install` and `meteor run` take several minutes.

Open <http://localhost:3000/>, sign up (the first account becomes admin). Create a project: **My projects** in the navbar, then the **+** button. It opens on its Overview, with the title ready to edit. Go to the Notes in the sidebar: add one with **New note**, and select it to edit it in the panel on the right (on a small screen, the panel opens over the page). The browser tab's title is your mark and title (e.g. `✦✦✦My Tool`). Stop the app with Ctrl-C.

### 6. Check it

From `OpenMetaPlatform/`, with `meteor run` stopped or running:

```
bin/check-product
```

It runs the platform's startup checks on your product without starting the app, then your product's own tests (`tests/**/*.test.js`, if any). It must end with `check-product: passed`. What it can't check needs the app running: the platform's `tests/checkpoint.sh` ([tests/README.md](../../tests/README.md)) and [CHECKLIST.md](CHECKLIST.md).

### 7. Build the production image (optional now)

From `OpenMetaPlatform/`, with Docker running:

```
cp .env.example .env
docker compose build meteor
```

With `PRODUCT_REPO` empty in `.env` (as it is in `.env.example`), the image is built with the product in the slot: yours. The build log says `Product: the one in app/imports/product`. The values in `.env.example` are placeholders: change them before you run anything on a server ([RUN-ON-YOUR-SERVER.md](RUN-ON-YOUR-SERVER.md)).

## Working on your product

The slot `app/imports/product/` holds a git clone of your product. The platform's git ignores it.

- **Your product has a remote** (step 3): use its URL, `bin/use-product <your repo URL>` (`--force` replaces the product in the slot). Then edit the product **in the slot**, and commit and push from there: `git -C app/imports/product commit ...`, `git -C app/imports/product push`. Meteor reloads as you save.
- **Only a local folder**: edit it in `my-product/`, commit, stop `meteor run`, and load it again with `bin/use-product --force ../my-product`. (git refuses to push from the slot into a folder that has the same branch checked out.)
- After changing a file in your product's `public/`: `meteor npm run copy-product-public` in `app/`.
- Never change the platform's files for your product. If your product needs something the platform doesn't give, say so in your brief or open an issue on the platform.

## If something goes wrong

- `use-product: the slot app/imports/product already holds a product`: add `--force` (it refuses if that would lose work).
- `use-product: needs Node.js ... or Meteor ... on the PATH`: neither `node` nor `meteor` is on your `PATH`. Install Meteor (step 1), open a new terminal, and check with `meteor --version`.
- `use-product: no \`node\` on the PATH, and \`meteor node\` did not run`: Meteor is on your `PATH` but doesn't work. Run `meteor --version` to see why (the first run downloads Meteor's tools: let it finish), or install Node.js.
- `use-product: bad product.json`: `product.json` is not valid JSON, or lacks `name`, `platform` or `prefix`; the lines above it say why.
- The app doesn't build, "cannot resolve /imports/product/...": the slot is empty, run `bin/use-product`.
- A blank page with `jQuery not found`: see the platform [README](../../README.md#troubleshooting-a-blank-page-and-jquery-not-found).
- `app/packages/simple-chat` is empty: `git submodule update --init`.

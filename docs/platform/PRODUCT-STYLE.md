# Product style and dependencies: design (platform 0.3)

Status: **proposal, not implemented**. Branch `product-style`. Goal: no product look and no product npm dependency in the platform.

What is the product's today, in the platform (read in the code, December 2026):

| Where | What | Used for |
|---|---|---|
| `client/stylesheets/main.css` | `@import` of Google Fonts Dosis 300/700 and Fira Sans 300/400/500; `font-family: 'Fira Sans'` (navbar, body bits); navbar link colours `#337ab7` / `#23527c`; `--bs-body-font-size: 14px` | every page |
| `client/templates/projects/viz/viz.css` | `#f57f2a` (field edit buttons, tab icon backgrounds), `#ee471a` (their hover), `Fira Sans` (tooltips, labels), `#6aedc7` / `#39c2c9` (legend of edits / comments; the chart's lines themselves are Bootstrap's primary and success) | project page, stats chart legend |
| `client/templates/modals/project/edit_html/edit_html.css` | `#f57f2a` | field editor |
| `client/templates/home/home.css` | `Dosis` 300, `#7c7c7c` | generic home page |
| `client/templates/login/login.css` | Bootstrap 3 blues `#337ab7`, `#2e6da4`, `#286090` | login button |
| `app/package.json` | `d3`, `leaflet`, `node-geocoder` | OMD only |

So OpenMetaTemplate today is shown in OMD's orange, with OMD's fonts loaded from Google.

## 1. Design tokens

### The file

`tokens.json` at the product's root, optional, in the **W3C Design Tokens Community Group format** (`$type`, `$value`; the format Style Dictionary, Tokens Studio and Terrazzo read), so the project website can read it as is. A fixed vocabulary: the platform knows these names, and an unknown one is an error at startup (like `defineProduct`'s checks), so a typo doesn't silently fall back to a default.

```json
{
  "color": {
    "primary":       { "$type": "color", "$value": "#f57f2a", "$description": "buttons, edit buttons, tab icons" },
    "primary-hover": { "$type": "color", "$value": "#ee471a" },
    "on-primary":    { "$type": "color", "$value": "#ffffff", "$description": "text and icons on primary" },
    "link":          { "$type": "color", "$value": "#337ab7" },
    "link-hover":    { "$type": "color", "$value": "#23527c" },
    "muted":         { "$type": "color", "$value": "#7c7c7c" },
    "chart-1":       { "$type": "color", "$value": "#6aedc7", "$description": "edits, in the stats chart" },
    "chart-2":       { "$type": "color", "$value": "#39c2c9", "$description": "comments, in the stats chart" }
  },
  "font": {
    "body":    { "$type": "fontFamily", "$value": ["Fira Sans", "sans-serif"] },
    "heading": { "$type": "fontFamily", "$value": ["Dosis", "sans-serif"] },
    "size-base": { "$type": "dimension", "$value": "14px" }
  },
  "space": {
    "unit":   { "$type": "dimension", "$value": "8px" },
    "radius": { "$type": "dimension", "$value": "4px" }
  },
  "$extensions": {
    "org.openmetadesign.fonts": [
      { "family": "Dosis", "weight": 300, "src": "/product/fonts/dosis-300.woff2" },
      { "family": "Dosis", "weight": 700, "src": "/product/fonts/dosis-700.woff2" },
      { "family": "Fira Sans", "weight": 400, "src": "/product/fonts/fira-sans-400.woff2" }
    ]
  }
}
```

- Font files: DTCG has no font-face type, hence the `$extensions` entry (its key is ours, as the format asks). Recommended: the files in the product's `public/fonts/` (served at `/product/fonts/`), so no page asks Google for anything; Dosis and Fira Sans are under the OFL, which allows that.
- The values above are OMD's current ones, so OMD looks the same after the move.

### How the platform uses it

- The product passes it in its declaration, like the brand: `both.js` does `import tokens from './tokens.json'` and `defineProduct({ brand, tokens, ... })`. One source (the website reads the same file from the repo), checked at startup with the rest of the declaration, no copy step, nothing generated in git.
- `server/brand.js` (already adding the brand's head tags through `dynamicHead`) adds a `<style id="product-tokens">` with `:root { --omp-color-primary: ...; ... }` and the `@font-face` rules. Checked on the running app: `dynamicHead` comes **after** Meteor's merged stylesheet, so these `:root` values override the platform's defaults at equal specificity.
- Platform defaults: a new `client/stylesheets/tokens.css` sets every `--omp-*` variable to Bootstrap 5's look (primary `#0d6efd`, Bootstrap's system font stack, 16px... to be decided: see question 3), and maps them onto Bootstrap where Bootstrap reads CSS variables at run time: `--bs-link-color`, `--bs-link-hover-color`, `--bs-body-font-family`, `--bs-body-font-size`, `--bs-border-radius`, and `.btn-primary { --bs-btn-bg: var(--omp-color-primary); ... }` (Bootstrap 5.3 compiles the button colours from Sass, so they must be set per component).
- The platform's CSS above uses only the variables (`fill: var(--omp-color-primary)`), never a product's value. The Google Fonts `@import`s go.
- The stats chart (ECharts) already takes its line colours from CSS variables at run time (`--bs-primary`, `--bs-success`...). Today its legend (`viz.css`: `#6aedc7`, `#39c2c9`) doesn't match its lines (blue and green): with `chart-1`/`chart-2`, the chart and its legend would read the same two variables.
- Spacing: Bootstrap's spacing utilities (`.mt-3`...) are compiled from Sass, so a token can't change them at run time. `space.unit` and `space.radius` drive only the platform's own CSS (page margins, the field buttons) and Bootstrap's `--bs-border-radius`.

### The product's own stylesheet

Already in the contract: a product imports its CSS from `client.js` (OMD: `ui/brand.css` and the CSS of each template), and it comes after the platform's. No `product.css` convention is needed on top; the contract will say "for colours and fonts use the tokens; for anything else, your CSS, using `var(--omp-*)` where it can".

### No tokens

OpenMetaTemplate has no `tokens.json` and stays without one: it gets the platform defaults (Bootstrap's blue and system fonts, no request to Google). That changes how the template looks (orange today) and has to be checked on the template at implementation time (`notes.js`, `routes.js`, screenshots).

## 2. A product's npm dependencies

Today they are in the platform's `app/package.json` (OMD: `d3`, `leaflet`, `node-geocoder`). OMD also imports `moment`, `pnotify` and `deep-diff`, which the platform uses too; the template imports no npm package.

| Option | How | Lockfile | Docker | Reproducible | Risk |
|---|---|---|---|---|---|
| A. As today | product deps in the platform's `package.json` | platform's, grows with every product | one `npm ci` layer | yes | every image carries every product's server packages; adding a product is a platform commit |
| B. `dependencies` in `product.json`, installed by `bin/use-product` / Dockerfile with `npm install --no-save` | not locked | an extra install after the product step | **no** (ranges resolved at build time) | `meteor npm ci` removes them again; `--save` instead churns the platform's lock on every slot change |
| C. **The product's own `package.json` + `package-lock.json`**, installed in the slot (`app/imports/product/node_modules`) | the product's, in its repo; the platform's never changes with the slot | `npm ci` in the slot after the product is in place | yes (two locks) | duplicate copies of shared libraries; Meteor bundling of a nested `node_modules` |
| D. npm workspaces (`"workspaces": ["imports/product"]`) | one lock at the platform's root, including the product's packages | one install | yes, but per platform commit | the platform's lock changes whenever the slot changes, and is committed in the platform repo |

**Recommendation: C**, with these rules:

- `dependencies`: only the product's own packages (OMD: `d3`, `leaflet`, `node-geocoder`).
- `peerDependencies`: the packages it uses from the platform (OMD: `moment`, `pnotify`, `deep-diff`), never installed in the slot: `npm ci --omit=peer --omit=dev`. A second copy of a shared library breaks things (a second `jquery` has no select2 or Bootstrap plugins; a second `moment` has no locale set by the platform).
- The platform's `scripts/install-product-deps.js` (run by `postinstall`, `bin/use-product` and the Dockerfile, like `copy-product-public.js`): if the product has a `package.json`, it needs a `package-lock.json` (refused otherwise), runs `npm ci --omit=peer --omit=dev` in the slot, then fails if a package in the slot's `node_modules` is also a direct dependency of the platform (a shared library declared as a dependency instead of a peer).
- `bin/use-product --force` removes the slot's `node_modules` with the rest; the root `.gitignore` already ignores everything in the slot.
- Docker: one more `RUN` after the product step. Caching: the platform's `npm ci` layer stays cached across products; the product's layer reruns when the product changes (it is fetched in the same step anyway).
- Audits: `npm audit` in each repo (the platform's no longer sees the product's packages).

Checked (spike, in a scratch copy of the platform with the template and a dummy package, not committed): a package in `imports/product/node_modules/` is resolved by Meteor 3.6.2 in development, on the client and on the server; `meteor build --server-only` puts it in the bundle (`programs/server/npm/imports/product/node_modules/...`) and in the client bundle. Not checked: running the built bundle, and a package with a native build in the slot (none of OMD's has one).

Fallback if that fails: A (as today), with `product.json` listing the product's packages so that `bin/use-product` can warn when they are missing.

## 3. Contract 0.3

Yes, this is **platform 0.3**: removing `d3`, `leaflet` and `node-geocoder` from the platform's `package.json` breaks a 0.2 OMD (it would no longer build). The rest is additive: `tokens` in `defineProduct`, the product's `package.json`, and from `project-visibility` `publishProjectDocuments`, `canReadProject`, `discussionTarget(attachedTo, projectId)` and the rule that a product's publications go through `publishProjectDocuments`. `bin/use-product` and the Dockerfile compare `platform` exactly, so both products need `"platform": "0.3"`.

OpenMetaDesign:
1. `tokens.json` with the values above; `both.js` passes it to `defineProduct`.
2. Its fonts in `public/fonts/` (or kept on Google Fonts through `brand.headTags`: question 2).
3. `package.json` + `package-lock.json`: `d3` ^7.9, `leaflet` ^1.9.4, `node-geocoder` ^4.4.1; peers `moment`, `pnotify`, `deep-diff`.
4. `product.json`: `"platform": "0.3"`; README and CLAUDE.md.

OpenMetaTemplate:
1. `product.json`: `"platform": "0.3"`. No tokens, no `package.json`.
2. Check it unstyled: `notes.js`, `routes.js`, `assets.js`, and screenshots of the home, project and login pages.

## 4. Open questions

1. The token vocabulary: are these names (and the `--omp-` prefix) right? Anything the website needs that the platform doesn't (e.g. a logo colour, a dark variant)?
2. OMD's fonts: self-host them in OMD's `public/` (no request to Google, needs the font files, OFL) or keep Google Fonts through `brand.headTags`?
3. Platform defaults with no tokens: plain Bootstrap 5 (16px, system fonts, `#0d6efd`), or the platform's current sizes (14px base)?
4. Dependencies: C (recommended) or A? If C: the first implementation step would be OMD's real packages in the slot, built and run with Docker; A is the fallback.
5. Platform 0.3 bundles the visibility change (`project-visibility`) and this one: release them together?
6. Where the website reads the tokens: from each product's repo (raw file at a tag), or from a running instance (the platform could also serve them at `/product/tokens.json`)?

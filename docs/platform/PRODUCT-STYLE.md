# Product style and dependencies (since platform 0.3)

Status: **implemented** on branch `product-style` (platform, OpenMetaDesign and OpenMetaTemplate), December 2026. Goal: no product look and no product npm dependency in the platform. The rules are in `PRODUCT-CONTRACT.md` (sections 5, 10 and 13); this file keeps the reasons.

## What was the product's, in the platform

| Where | What | Now |
|---|---|---|
| `client/stylesheets/main.css` | `@import` of Google Fonts Dosis 300/700 and Fira Sans 300/400/500; `font-family: 'Fira Sans'` (body, notifications); navbar links `#337ab7` / `#23527c`; `--bs-body-font-size: 14px` | `--omp-font-body`, `--omp-color-navbar-link*`, `--omp-font-size-base`; no request to Google |
| `client/templates/projects/viz/viz.css` | `#f57f2a`, `#ee471a` (field buttons, tab icons), `#fff` on them, `Fira Sans` (SVG, tooltips), `#6aedc7` / `#39c2c9` (legend of the edits chart) | `--omp-color-accent`, `-accent-hover`, `-on-accent`, `--omp-font-body`, `--omp-color-chart-1`, `-chart-2` |
| `client/templates/modals/project/edit_html/edit_html.css` | `#f57f2a` (`.icon-background`, everywhere), `#fff` | `--omp-color-accent`, `-on-accent` |
| `client/templates/home/home.css` | the tagline in `Dosis` 300, `#7c7c7c` | `--omp-font-display` (`--omp-font-body` since `font-plex`, section 5), `--omp-color-muted` |
| `client/templates/login/login.css` | Bootstrap 3 blues `#337ab7`, `#2e6da4`, `#286090` on the account forms' buttons | `--omp-color-form-button`, `-border`, `-hover`; since the new look the file is gone, and the forms have the platform's main button |
| `app/package.json` | `d3`, `leaflet`, `node-geocoder` | OpenMetaDesign's own `package.json` |

Left in the platform's CSS (layout, not look): the navbar brand's `max-height: 52px` and the Bootstrap 3 classes kept for `useraccounts`.

## 1. Design tokens

Decisions (December 2026):

- `tokens.json` at the product's root, in the W3C Design Tokens Community Group format, so that the project website reads the same file from each product's repo at build time. It has the colours, the font families, the font files, the logo paths and the product's display name.
- Each token is a CSS variable `--omp-<group>-<name>`.
- Without tokens: plain Bootstrap 5, 16px (OpenMetaTemplate has none), with the platform's default fonts (section 5, since 2026-12-12; before: Bootstrap's system fonts).
- OpenMetaDesign gets its colours, fonts and 14px base through its own tokens, with its fonts self-hosted in its `public/fonts/` (no Google Fonts).

Why the vocabulary is what it is: each token stands for exactly one value the platform's CSS used to hard-code, applied to exactly the same rules, so that OpenMetaDesign looks the same after the move. A broader token (say `color.link` mapped to `--bs-link-color`, or `color.primary` to every `.btn-primary`) would have changed OMD's other links and buttons, which were Bootstrap's own. A product that wants those changed does it in its own CSS. The design's earlier `space.unit` and `space.radius` were dropped: nothing in the platform used them.

How it works:

- `both.js` does `import tokens from './tokens.json'` and passes it to `defineProduct`; `lib/tokens.js` checks it at startup (unknown token, wrong `$type`, malformed value: the app stops, naming the token) and checks that its display name and logos are the brand's.
- `server/brand.js` adds `<style id="omp-tokens">` to the head: the `@font-face` rules of `$extensions["org.openmetadesign"].fonts`, then `:root { --omp-...: ...; }`. The head's dynamic part comes after Meteor's merged stylesheet, so these override the defaults of `client/stylesheets/tokens.css` at equal specificity.
- Values are checked against strict patterns (hex colours, `px`/`rem` dimensions, font names of letters, digits, spaces, `-` and `_`, `/product/...` font URLs, CSS unicode ranges), since they end up in a `<style>`.
- Colours: both the format's object (`colorSpace`, `components`, `hex`; OMD uses it) and a hex string are accepted.
- The edits chart (ECharts) still takes its lines from `--bs-primary` and `--bs-success`. Its legend uses `chart-1` and `chart-2`: by default the same colours as the lines; OMD keeps its own (`#6aedc7`, `#39c2c9`), which never matched its lines, so that nothing changes.

OpenMetaDesign's fonts: the 27 WOFF2 files that Google Fonts served for the two CSS URLs the platform imported (Dosis v34 in 3 subsets × 2 weights, Fira Sans v18 in 7 subsets × 3 weights), with Google's `unicode-range` for each, so the browser picks the same file for the same character. Licence: OFL 1.1, the texts next to the files.

## 2. A product's npm dependencies

Decision: option C of the proposal, as recommended. Each product has its own `package.json` and `package-lock.json`. Packages the platform already has are peer dependencies.

| Option | How | Why not |
|---|---|---|
| A. As before | product deps in the platform's `package.json` | every image carries every product's packages; adding a product is a platform commit |
| B. `dependencies` in `product.json`, `npm install --no-save` | not locked | not reproducible |
| **C. The product's own `package.json` + lockfile, installed in the slot** | `npm ci --omit=peer --omit=dev` in `app/imports/product/` | chosen |
| D. npm workspaces | one lock at the platform's root | the platform's lock changes with the slot |

- `app/scripts/install-product-deps.js` is run by `postinstall`, `bin/use-product` and the Dockerfile (after the product step). It refuses a `package.json` without a lockfile, a dependency the platform also has, a peer the platform hasn't, and a product package that brings one of the platform's into the slot.
- `bin/use-product` excludes the slot's `node_modules/` from the product's git status and from a copied product's checksum; the Dockerfile's `.dockerignore` keeps a local one out of the image.
- OpenMetaDesign: `d3` ^7.9, `leaflet` ^1.9.4, `node-geocoder` ^4.4.1; peers `moment`, `pnotify`, `deep-diff`. Its lockfile resolves the 45 packages to the versions the platform's lockfile had.

## 3. Contract 0.3

Platform 0.3 bundles `project-visibility` (who reads a project) and this branch. Removing `d3`, `leaflet` and `node-geocoder` from the platform's `package.json` breaks a 0.2 OMD, so this is a new minor version; the rest is additive. Both products declare `"platform": "0.3"`.

## 4. What was checked

See the branch's report for the details. In short:

- OpenMetaDesign before and after: screenshots of 21 pages and modals compared pixel by pixel; the fonts loaded and every page's computed body font and size are the same; Google Fonts is no longer requested.
- The template with no tokens.
- The checkpoint.
- Docker builds of both products from local paths.

## 5. Fonts: IBM Plex, Dosis for the brand (2026-12-12)

Decided by the author on 2026-12-12 (branch `font-plex`, platform, OpenMetaDesign and OpenMetaTemplate):

- **Fonts belong to the product's tokens** (`font.body`, `font.display`, `font.mono`, and the files in `$extensions["org.openmetadesign"].fonts`). The platform's defaults (`client/stylesheets/tokens.css`) are what a product without font tokens gets.
- **The new default**, the same in the platform and in OpenMetaDesign's tokens: **IBM Plex Sans** for all text (body, headings, the UI), **IBM Plex Mono** for monospace text in the UI (`code`, `pre`, `kbd`: the JSON tab, the versions' diffs), **Dosis only for the branding**: the brand name with its mark (`.brand-name`: the navbar brand when it is text, the generic home page's heading, OpenMetaDesign's home heading and its name in the about and help texts). Nothing else uses Dosis: the home page's tagline, in Dosis 300 before, is in the body font (weight 300). Space Grotesk, which the project website uses for its headings, is not used. Fira Sans, OpenMetaDesign's body font since its first version, is gone.
- **The brand's markup** follows the website: `<span class="brand-name"><span class="brand-mark">MARK</span>Name</span>`, `.brand-mark { display: inline-block; min-width: 1.4em; }`, so that marks of different symbols take about the same room. Plain strings (the page's `<title>`, alt texts, the tests) stay `MARK + Name`, with no space.
- **The marks, aligned with the website** (the same day): OpenMetaDesign `÷÷÷` (unchanged), OpenMetaPlatform `+++` (`platform.json`; `■■■` before), OpenMetaTemplate `---` (its `brand.js` since `ea294db`; `□□□` before, still written in its comment, its checklist, `docs/products.json`, the README's products table, the contract and the student docs). The page titles: `÷÷÷Open Meta Design`, `---OpenMetaTemplate`; the platform's mark is not in the app (only the website reads `platform.json`).
- **New token `font.mono`**: monospace text had no token (the platform's `pre` said `monospace`, Bootstrap's `code` its own stack); it also sets `--bs-font-monospace`. `font.display` keeps its name; its use is narrowed to the brand. No colour, size or spacing token changed.
- **Heavier headings** (the author's visual check, the same day): new tokens `font.h1-weight` (700, IBM Plex Sans Bold) and `font.heading-weight` (600, SemiBold, `h2` to `h6`), `$type` `fontWeight`, instead of Bootstrap's 500 for all six; one rule in `client/stylesheets/main.css`. Both files exist (the platform's and OpenMetaDesign's), and a product that gives its body font's files must have a file of each heading weight (checked at startup), so that no bold is synthesised. Rules with their own weight keep it (the chat dock's title, 600; the brand, 700).
- **The brand** is one rule on `.brand-name` and `.brand-mark`: the brand token, weight 700 (the only Dosis file), `font-synthesis: none`, so that no heading, `strong` or product class changes it.
- **Files**, self-hosted as WOFF2, no npm dependency: IBM Plex Sans 300, 400, 400 italic, 500, 600, 700 and IBM Plex Mono 400, 700 from IBM's official releases on GitHub (`@ibm/plex-sans@1.3.6`, `@ibm/plex-mono@2.5.0`, the `complete` WOFF2 files, unchanged, one per weight, no `unicode-range`); Dosis 700 as OpenMetaDesign already self-hosted it (Google Fonts' files, three subsets). The weights are the ones the CSS uses (Bootstrap's headings 500, bold 700, the chat dock 600, the tagline 300, `em` in italic). The platform's copies are in `app/public/fonts/` (served at `/fonts/`, `@font-face` in `client/stylesheets/fonts.css`); OpenMetaDesign's in its `public/fonts/`, declared in its `tokens.json` (the website reads them from there). Licences (SIL OFL 1.1) next to the files.

## 6. The shell's style (December 2026)

Decided by the author on branch `ui-shell`, for products with `"layout": "shell"`. The contract (section 4, "The shell") has the variables with their values, and what a product must not change; this section keeps the reasons.

- **One style for every product.** On the project page, the text, greys, lines, sizes and weights are the platform's (`--omp-shell-*`, in `app/imports/platform/look/look.css`), not tokens: a product is recognised by its name, mark, logo, fonts and theme colours, and works like the others. `look.css` has every value of the platform's new pages, so that the look changes in one place; it is in the CSS of every product, `shell.css` only of those that use the shell.
- **Editing and discussing have a colour each**, the same in every product: `#ec7014` and `#d03a50`. They are not tokens either, so that orange always means "edit" and red always "discuss", also in the Overview's chart: edits in the first, comments in the second (on the pages without the shell the chart keeps `--bs-primary` and `--bs-success`, section 1). White text on the edit colour is 3.05:1, below WCAG's 4.5:1: the author's decision.
- **The variables go through the libraries' own.** The shell gives its values to daisyUI's variables (`--color-base-content`, `--color-base-200`, `--color-base-300`, `--size-field`) and Bootstrap's (`--bs-body-color`, `--bs-secondary-color`, `--bs-border-color`). A view written with either takes the style with no CSS of its own: use `omp:text-base-content`, `omp:bg-base-200`, `omp:border-base-300`, `omp:font-semibold`, `omp:btn`, or Bootstrap's classes. A `var(--omp-shell-...)` is for a drawing (D3, SVG) or the rare rule no class covers.
- **What stays the product's**: the theme's `primary` and other colours, the fonts (`font.body`, `font.mono`, `font.display` for the brand), and everything inside its views.
- **Sizes**: 13px text and 30px controls with a mouse, 14px and 44px on a phone and wherever there is touch (fields 16px, so that Safari doesn't zoom). A view that uses the classes follows; one with fixed sizes doesn't.
- **Longer languages**: labels of views in about ten letters (the tablet's rail is 84px wide); a question's three buttons have less padding, so that "Guardar, Descartar, Quedarse" stay in one row on a phone.

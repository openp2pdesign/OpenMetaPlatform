# UI themes: from a product's tokens to its daisyUI theme

Each product has one daisyUI theme, made at build time from its `tokens.json` (contract, section 5). No theme is shared by all products, and none is written by hand in the platform. Only the shell (`"layout": "shell"`; contract, section 4) uses daisyUI classes: for the other products, the theme only sets CSS variables that nothing reads.

- **Made by** `app/scripts/ui-theme.js` (the mapping below), called by `app/scripts/build-ui-css.js`, which writes the theme into `client/lib/ui/ui.gen.css` as `[data-theme="<name>"] { ... }`.
- **Named** after the product: `theme` in `product.json` if it is there, or else its `prefix` in lowercase (`Omd` → `omd`, `Tpl` → `tpl`). Lowercase letters, digits and `-`. The rule is in `app/lib/theme_name.js`, used by both the build and the app. It is not the class prefix, which is the same for all products (below).
- **Selected** by `data-theme` on `<html>`, which the server writes in every page from the product in the slot (`app/server/brand.js`). There is no default theme: without the attribute the variables are not set.
- **Checked** by `meteor npm run check-ui-css`: every product has a theme and no two have the same name. It looks at the product in the slot, the product folders next to the platform's, and any folder given as an argument (`node scripts/check-ui-css.js <folder>...`).

In `meteor run`, a change to `tokens.json` restarts the server, which makes the theme again.

## The class prefix and the reset area

Every Tailwind and daisyUI class starts with `omp:`, in the platform's templates and in every product's (`omp:btn`, `omp:flex`): only the theme is the product's. Tailwind's reset applies inside an element with the class `omp-ui`, and nowhere else.

- **One prefix**, because there is one product in the slot and one build: the platform and the product share each component's CSS, and a template moves from one product to another without changes. A product's own CSS classes, templates, methods and i18n keys keep the product's prefix (`tpl-notes`, `TplNotesTab`).
- **`Omp` is reserved** (in any case): a product can't have it as `prefix`. Checked at startup, by `bin/use-product`, `bin/check-product` and the build (`app/lib/product_prefix.js`).
- **The files read** for class names are listed once, in `app/scripts/ui-sources.js`, for the build and the check: the product's `.html` and `.js` (not `node_modules`, `tests`, `public`) and the platform's `client/`; for a product with `"layout": "shell"`, also the shell (`app/imports/platform/shell/`), whose `shell.css` is added to the generated CSS. The others' CSS has nothing of it.
- **Shared with the product**: a daisyUI class that a product redefines in its `ui/tailwind.css` changes in the platform's templates too.
- **Variables**: Tailwind writes its own with the prefix (`--omp-spacing`, `--omp-font-sans`), the same `--omp-` as the platform's tokens. One name is both, `--omp-font-mono`: the platform's wins (it is in no cascade layer), and both come from `font.mono`. `check-ui-css` refuses any other.

## The mapping

"Missing token" is the token a product would need to set the variable. The platform doesn't have these: the names are proposals, and `lib/tokens.js` refuses them today. The defaults are the values of the platform's look (`var(--omp-...)`: `app/imports/platform/look/look.css`), and Bootstrap 5's for the others.

| Variable | Token | Missing token | Platform default | OMD | Template |
|---|---|---|---|---|---|
| `--color-base-100` | | `surface.base-100` | `#ffffff` | default | default |
| `--color-base-200` | | `surface.base-200` | `--omp-shell-surface` | default | default |
| `--color-base-300` | | `surface.base-300` | `--omp-shell-lines` | default | default |
| `--color-base-content` | | `surface.base-content` | `--omp-shell-ink` | default | default |
| `--color-primary` | `color.accent` | | `--omp-look-accent` | `#f57f2a` | default |
| `--color-primary-content` | `color.on-accent` | | `#ffffff`, or by contrast | `#ffffff` | default |
| `--color-secondary` | `color.muted` | | `#6c757d` | `#7c7c7c` | default |
| `--color-secondary-content` | | `color.on-muted` | `#ffffff`, or by contrast | `#000000` (contrast) | default |
| `--color-accent` | `color.chart-2` | | `#198754` | `#39c2c9` | default |
| `--color-accent-content` | | `color.on-chart-2` | `#000000`, or by contrast | `#000000` (contrast) | default |
| `--color-neutral` | | `surface.neutral` | `#212529` | default | default |
| `--color-neutral-content` | | `surface.on-neutral` | `#ffffff` | default | default |
| `--color-info` | | `status.info` | `#0dcaf0` | default | default |
| `--color-info-content` | | `status.on-info` | `#000000` | default | default |
| `--color-success` | | `status.success` | `#198754` | default | default |
| `--color-success-content` | | `status.on-success` | `#000000` | default | default |
| `--color-warning` | | `status.warning` | `#ffc107` | default | default |
| `--color-warning-content` | | `status.on-warning` | `#000000` | default | default |
| `--color-error` | | `status.error` | `#dc3545` | default | default |
| `--color-error-content` | | `status.on-error` | `#ffffff` | default | default |
| `--radius-box` (cards, modals) | | `radius.box` | `--omp-look-radius-box` | default | default |
| `--radius-field` (buttons, inputs) | | `radius.field` | `--omp-look-radius` | default | default |
| `--radius-selector` (badges, checkboxes) | | `radius.selector` | `--omp-look-radius` | default | default |
| `--size-field` (height of buttons, inputs) | | `size.field` | `0.25rem` | default | default |
| `--size-selector` (size of badges, checkboxes) | | `size.selector` | `0.25rem` | default | default |
| `--border` | | `border.width` | `1px` | default | default |
| `--depth` | | `effect.depth` | `0` | default | default |
| `--noise` | | `effect.noise` | `0` | default | default |
| `--font-sans` (Tailwind's) | `font.body` | | `"IBM Plex Sans"`, then system fonts | `"IBM Plex Sans", sans-serif` | default |
| `--font-mono` (Tailwind's) | `font.mono` | | `"IBM Plex Mono"`, then system fonts | `"IBM Plex Mono", monospace` | default |
| `--spacing` (Tailwind's: `p-4`, `gap-2`) | | `size.spacing` | `0.25rem`, Tailwind's own; not written by the build | default | default |

- **By contrast**: when the colour underneath is the product's and there is no token for the text on it, the text is black or white, whichever has the higher WCAG contrast.
- **In the new pages** (`.omp-look`: the project page of the shell, the projects) `look/parts.css` sets `--size-field`, the text sizes and the weights (contract, section 4); the colours and corners come from the theme's defaults. The product's `primary` and other colours stay.
- **Fonts and spacing** are not daisyUI theme variables. The fonts are in Tailwind's `@theme`, with the build's prefix (`--omp-font-sans`), so they belong to the build of the product in the slot rather than to `data-theme`.
- **`color-scheme`** is `normal`, its value without a theme. `<html>` passes it on to the whole page, Bootstrap's part included. Set it to `light` or `dark` only with a decision about dark mode.

## Tokens not used

| Token | Why |
|---|---|
| `color.accent-hover`, `color.form-button-hover` | daisyUI computes its hover colours from the colour itself |
| `color.navbar-link`, `-hover`, `-active` | daisyUI has no variable for links or the navbar |
| `color.form-button`, `-border` | nothing uses them since the new look: the account forms have the `primary` button |
| `color.chart-1` | the chart's legend; `chart-2` already gives `--color-accent` |
| `font.display` | only for the brand (`.brand-name`), which has its own rule |
| `font.h1-weight`, `font.heading-weight` | daisyUI has no heading styles |
| `font.size-base` | daisyUI's sizes are in `rem`, from `<html>` (16px); this token is on `<body>` (OMD: 14px) |

## To decide before pages use it

- `--color-secondary` and `--color-accent` come from the UI spike: `muted` (a text colour) and `chart-2` (a chart colour) are the nearest tokens, not tokens made for this.
- OMD's `--color-primary-content` is white on `#f57f2a`, as its tokens say: a contrast of 2.6:1, below WCAG's 4.5:1 for text.
- Which of the missing tokens the platform should have.

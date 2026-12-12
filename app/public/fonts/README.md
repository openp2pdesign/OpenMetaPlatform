# Fonts

The platform's default fonts (`client/stylesheets/fonts.css`, the defaults of the font tokens in
`client/stylesheets/tokens.css`), served at `/fonts/`. A product with its own font tokens and files
(`tokens.json`, `docs/platform/PRODUCT-CONTRACT.md`, section 5) replaces them. Default set by the
author on 2026-12-12.

| Font | Files | Where it is used | Source |
|---|---|---|---|
| IBM Plex Sans 300, 400, 400 italic, 500, 600, 700 | `IBMPlexSans-Light`, `-Regular`, `-Italic`, `-Medium`, `-SemiBold`, `-Bold` `.woff2` | all text: body, headings, the UI (`font.body`) | IBM's official release `@ibm/plex-sans@1.3.6` (github.com/IBM/plex, `ibm-plex-sans.zip`, `fonts/complete/woff2/`), unchanged |
| IBM Plex Mono 400, 700 | `IBMPlexMono-Regular`, `-Bold` `.woff2` | monospace text: `code`, `pre`, `kbd` (the JSON and versions tabs) (`font.mono`) | IBM's official release `@ibm/plex-mono@2.5.0` (github.com/IBM/plex, `ibm-plex-mono.zip`, `fonts/complete/woff2/`), unchanged |
| Dosis 700 | `dosis-700-latin`, `-latin-ext`, `-vietnamese` `.woff2` | only the brand: the name with its mark (`.brand-name`) (`font.display`) | the files OpenMetaDesign self-hosts (its `public/fonts/`): served by Google Fonts in December 2026 (Dosis v34), one per subset, with Google's `unicode-range` |

The weights are the ones the platform's and the products' CSS use (Bootstrap's headings 500, bold 700,
the chat dock 600, the home tagline 300, `em` in italic).

Licence: SIL Open Font License 1.1, see `OFL-IBMPlexSans.txt`, `OFL-IBMPlexMono.txt` (IBM's
`LICENSE.txt` of each release) and `OFL-Dosis.txt`. "Plex" is a Reserved Font Name: the files are
served as IBM released them.

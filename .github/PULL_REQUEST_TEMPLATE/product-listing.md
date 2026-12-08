<!--
A pull request that lists a product: it adds one entry to docs/products.json
and one row to the README's "Products" table, and changes nothing else.
Open it with ?template=product-listing.md at the end of the compare page's URL.
Listing is optional, merges no code and hosts nothing (docs/students/PROTOCOL.md,
step 5). Only the maintainer approves and merges.
-->

**Product:** <name>, <repo URL> at <ref>, contract <version>, licence <SPDX id>

**What it is** (one or two sentences):

- [ ] `node docs/check-products.mjs` passes
- [ ] This PR changes only `docs/products.json` and the README's Products table

## Checklist (docs/students/CHECKLIST.md)

For each item: *ran* (how) or *read* (in the code only).

- [ ] 1. **Contract version**: `product.json`'s `platform` is the platform's current version.
- [ ] 2. **Tests**: `bin/check-product` passes with the product at `<ref>` in the slot; the product's pure logic has tests; the app runs with no errors.
- [ ] 3. **Permissions and visibility**: tried as owner, invited user, user not invited, logged out, admin. Every write goes through `editProject`; every publication through `publishProjectDocuments`; lookups by `_id` and `projectId`.
- [ ] 4. **Brand mark and tokens**: own name, title, description and mark (not the template's); the mark shows in the product's fonts; `tokens.json` matches `brand.js`.
- [ ] 5. **Fonts and licences**: fonts self-hosted with their licences; `license` and `LICENSE`; third-party files listed with their licences.
- [ ] 6. **No secrets, no `.env`**: none in the repo or its history; no participants' data.
- [ ] 7. **Docker build**: `docker compose build meteor` with `PRODUCT_REPO`/`PRODUCT_REF` set to this entry.
- [ ] 8. **Docs**: README (what, platform version, how to run, licences, citation), BRIEF.md, CHANGELOG.md, a tag matching `version`.

```
(bin/check-product output)
```

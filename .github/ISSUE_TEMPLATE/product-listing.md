---
name: Product listing
about: Propose your product for the list of approved products (optional; merges no code, hosts nothing)
title: "Listing: <your product's name>"
labels: listing
---

<!-- See docs/students/PROTOCOL.md, step 5. Only the maintainer approves and adds entries. -->

**The entry** (the fields of `docs/products.json`)

- name:
- repo (public https git URL):
- ref (the tag you checked, e.g. v0.1.0):
- contract (platform version in product.json, e.g. 0.3):
- maintainer (you):
- status (maintained):
- mark (as in brand.js, or none):

**What it is** (one or two sentences, from your brief):

**Licence** (product.json's `license`):

**Checks** (docs/students/CHECKLIST.md): for each, say whether you *ran* it or only *read* the code.

- [ ] 1. Contract version
- [ ] 2. Tests: `bin/check-product` passes (paste its last lines below)
- [ ] 3. Permissions and visibility (owner, invited, not invited, logged out, admin)
- [ ] 4. Brand mark and tokens
- [ ] 5. Fonts and licences
- [ ] 6. No secrets, no `.env`
- [ ] 7. Docker build
- [ ] 8. Docs

```
(bin/check-product output)
```

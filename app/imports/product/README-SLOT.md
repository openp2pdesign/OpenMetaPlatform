# The product slot

This folder is where a **product** goes: the app that runs on OpenMetaPlatform (its branding, what a project is, and how it is edited). The platform repo ships it empty: only this file and `.gitkeep` belong to the platform, and git ignores everything else in it (see `.gitignore` at the repo root), so a product cloned here stays out of the platform's history.

Put a product here with `bin/use-product` from the repo root:

```
bin/use-product                                   # the default product, OpenMetaTemplate (PRODUCT_REPO / PRODUCT_REF to change it)
bin/use-product https://github.com/openp2pdesign/OpenMetaDesign.git
bin/use-product --ref v1.0 <git URL>              # a branch, tag or commit
bin/use-product ../MyProduct                      # a local folder (a git repo is cloned, anything else copied)
```

A git product is cloned in place: its own `.git` lives here, so you can work on the product and commit and push it from this folder (`git -C app/imports/product ...`). `bin/use-product --force <other>` replaces it, but refuses if that would lose work.

The Docker image does the same at build time (`PRODUCT_REPO`, `PRODUCT_REF`): see the README.

This file is named `README-SLOT.md`, not `README.md`, so that it never collides with the product's own `README.md`.

What a product must contain: `docs/platform/PRODUCT-CONTRACT.md`.

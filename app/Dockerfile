# syntax=docker/dockerfile:1
#
# OpenMetaPlatform (Meteor 3) production image, with one product in
# imports/product/. Build from the repo root with the simple-chat submodule
# checked out:
#   git submodule update --init
#   docker compose build meteor
#
# Which product (see the README):
# - PRODUCT_REPO set (a git URL; PRODUCT_REF a branch, tag or commit, default
#   main): cloned into imports/product/ at build time.
# - Otherwise, the product already in app/imports/product/ (bin/use-product).
# - Otherwise (an empty slot), the default product, OpenMetaTemplate.
#
# Node version: the one Meteor bundles (`meteor node -v` in app/). Update it
# together with .meteor/release.
ARG NODE_VERSION=26.13.1

# --- 1. Build the Meteor bundle ----------------------------------------------
# Meteor is installed here at the release named in .meteor/release (there is
# no geoffreybooth/meteor-base image for every release). It runs natively on
# amd64 and arm64.
FROM node:${NODE_VERSION}-trixie AS build

ENV METEOR_ALLOW_SUPERUSER=1 \
    PATH=/root/.meteor:$PATH
WORKDIR /opt/src

COPY .meteor/release .meteor/release
RUN curl -fsSL "https://install.meteor.com/?release=$(cut -d@ -f2 .meteor/release)" | sh

# scripts/ holds the postinstall scripts (they copy the vendored CSS and the
# product's public files, and install the product's npm dependencies: none
# yet, the product comes later)
COPY package.json package-lock.json ./
COPY scripts scripts
RUN meteor npm ci

COPY . .

# The product (see the top of this file)
ARG PRODUCT_REPO=
ARG PRODUCT_REF=
ARG DEFAULT_PRODUCT_REPO=https://github.com/openp2pdesign/OpenMetaTemplate.git
RUN set -e; \
    if [ -z "$PRODUCT_REPO" ] && [ -f imports/product/product.json ]; then \
      echo "Product: the one in app/imports/product (PRODUCT_REPO is not set)"; \
    else \
      repo="${PRODUCT_REPO:-$DEFAULT_PRODUCT_REPO}"; ref="${PRODUCT_REF:-main}"; \
      [ -n "$PRODUCT_REPO" ] || echo "Product: app/imports/product is empty and PRODUCT_REPO is not set: using the default product"; \
      echo "Product: $repo at $ref"; \
      find imports/product -mindepth 1 -maxdepth 1 ! -name .gitkeep ! -name README-SLOT.md -exec rm -rf {} +; \
      git init -q /tmp/product; \
      git -C /tmp/product fetch -q --depth 1 "$repo" "$ref" || { \
        echo "ERROR: could not fetch $ref from $repo (PRODUCT_REPO, PRODUCT_REF)." >&2; exit 1; }; \
      git -C /tmp/product checkout -q FETCH_HEAD; \
      rm -rf /tmp/product/.git; \
      cp -a /tmp/product/. imports/product/; \
      rm -rf /tmp/product; \
    fi; \
    for f in product.json both.js server.js client.js; do \
      test -f "imports/product/$f" || { echo "ERROR: the product has no $f (docs/platform/PRODUCT-CONTRACT.md)." >&2; exit 1; }; \
    done; \
    node -e ' \
      const p = require("./imports/product/product.json"); \
      const api = require("fs").readFileSync("imports/platform/api.js", "utf8"); \
      const v = (api.match(/^export const platformVersion = .([^\x27]*)./m) || [])[1]; \
      if (String(p.platform) !== v) { console.error("ERROR: the product " + p.name + " is written for platform " + p.platform + ", this is platform " + v + "."); process.exit(1); } \
      console.log("Product: " + p.name + " " + p.version + " (platform " + v + ", licence " + (p.license || "not given") + ")");'
# The product's own npm dependencies, from its package-lock.json, in
# imports/product/node_modules (none if it has no package.json; a local
# node_modules of the slot is not copied, .dockerignore)
RUN meteor npm run install-product-deps
# The CSS copies are not in git, and COPY . . may bring stale local ones over
# the postinstall's: copy them again from node_modules
RUN meteor npm run copy-css
# The product's public files (imports/product/public/) to public/product/,
# served at /product/... (not in git either)
RUN meteor npm run copy-product-public
# The UI CSS (Tailwind + daisyUI) for the product in the slot: the tools are devDependencies, here in the build
# stage only (meteor build leaves devDependencies out of the bundle, so the runtime image has none of them)
RUN meteor npm run build-ui-css
RUN test -f packages/simple-chat/package.js || { \
      echo "ERROR: app/packages/simple-chat is empty. Run 'git submodule update --init' first." >&2; \
      exit 1; }
RUN meteor build --directory /opt/bundle --server-only

# The server's own npm dependencies, installed with the image's Node (the
# same version as the runtime). The app's npm packages (bcrypt included) are
# already in programs/server/npm, built on this same platform.
WORKDIR /opt/bundle/bundle/programs/server
RUN npm install --omit=dev \
 && npm cache clean --force

# --- 2. Runtime ----------------------------------------------------------------
FROM node:${NODE_VERSION}-trixie-slim

ENV NODE_ENV=production \
    PORT=3000

COPY --from=build --chown=node:node /opt/bundle/bundle /opt/bundle

USER node
WORKDIR /opt/bundle
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
  CMD node -e "require('http').get('http://127.0.0.1:'+(process.env.PORT||3000)+'/', r => process.exit(r.statusCode < 500 ? 0 : 1)).on('error', () => process.exit(1))"

CMD ["node", "main.js"]

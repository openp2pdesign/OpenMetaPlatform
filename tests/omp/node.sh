# Sourced by tests/run and tests/checkpoint.sh: Node.js is the `node` on the
# PATH, or else Meteor's (as bin/use-product does).
if ! command -v node > /dev/null 2>&1; then
  command -v meteor > /dev/null 2>&1 || { echo "tests: needs Node.js or Meteor on the PATH" >&2; exit 1; }
  meteor_bin="$(meteor node -e 'console.log(require("path").dirname(process.execPath))')" && [ -x "$meteor_bin/node" ] || \
    { echo "tests: no node on the PATH, and \`meteor node\` did not run" >&2; exit 1; }
  PATH="$meteor_bin:$PATH"; export PATH
fi

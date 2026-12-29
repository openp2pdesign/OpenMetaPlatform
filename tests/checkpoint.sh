#!/usr/bin/env bash
# Runs every test script against the running app, the platform's and then the
# product's, and compares the traces with a reference run:
#
#   tests/checkpoint.sh <label> [--against <reference label>]
#
# Results in tests/traces/<product>/<label>/ (<product>: product.json's name;
# tests/traces/ is not in git). Two kinds of scripts:
# - checks: they print PASS/FAIL per check and end with "ALL PASS";
# - traces: they record what they see (a JSON file, or their output), which is
#   compared with the same file of the reference run, tests/traces/<product>/
#   <reference>/ (default: baseline). Without a reference run, or when <label>
#   is the reference, the traces are only recorded: take the reference first,
#   on the code before your change (tests/checkpoint.sh baseline), then run it
#   again after the change with another label.
# Platform scripts: the vendored CSS files exist (APP), accounts.js, profile.js, admin.js, permissions.js,
# visibility.js, settings.js, assets.js, actions.js, networks.js (the app must
# run with ANALYSIS_URL: see tests/README.md), realtime-items.js, presence.js,
# chat-dock.js, redraw.js, projects-list.js (checks), and for a product with "layout": "shell" the
# shell's: shell.js, shell-edit.js, shell-notice.js, shell-leave.js,
# shell-dialog.js, shell-pages.js, shell-header.js (checks); chat-trace.js, security.js,
# security2.js, routes.js (traces). Then the product's own scripts, listed in its tests/app/suite.json
# (see tests/README.md).
# chat-trace.js needs two more users, CHAT_B (default chatuserb) and CHAT_C
# (default chatuserc): signed up if they don't exist.
# Prints one line per script, then "CHECKPOINT OK" or "CHECKPOINT FAILED" (and
# exits with 1). The app must run (BASE, default http://localhost:3000, with
# the dev user ADMIN_USER / PASSWORD, default tester1 / Passw0rd!x: see
# tests/omp/helpers.js). SERVER_LOG (meteor run's output file) is passed on to
# the scripts that read it.
set -uo pipefail

usage() { sed -n '2,30p' "$0" | sed 's/^# \{0,1\}//'; exit 2; }
label=""; ref="baseline"
while [ $# -gt 0 ]; do
  case "$1" in
    --against) [ $# -ge 2 ] || usage; ref="$2"; shift ;;
    -h|--help) usage ;;
    -*) echo "checkpoint: unknown option $1" >&2; usage ;;
    *) [ -z "$label" ] || usage; label="$1" ;;
  esac
  shift
done
[ -n "$label" ] || usage
case "$label$ref" in */*|*..*) echo "checkpoint: a label is a plain name" >&2; exit 2 ;; esac

tests="$(cd "$(dirname "$0")" && pwd)"
. "$tests/omp/node.sh"
export NODE_PATH="$tests/node_modules:$tests${NODE_PATH:+:$NODE_PATH}"
[ -d "$tests/node_modules/playwright-core" ] || { echo "checkpoint: no tests/node_modules: run \`meteor npm ci\` in tests/ first" >&2; exit 1; }
APP="$(node "$tests/omp/env.js" app)"; PRODUCT_DIR="$(node "$tests/omp/env.js" productDir)"; BASE="$(node "$tests/omp/env.js" base)"
product="$(node -p "require('$PRODUCT_DIR/product.json').name" 2>/dev/null)" || { echo "checkpoint: no product in $PRODUCT_DIR" >&2; exit 1; }
curl -s -o /dev/null "$BASE/" || { echo "checkpoint: the app does not answer at $BASE: start it first" >&2; exit 1; }
L="$tests/traces/$product/$label"; R="$tests/traces/$product/$ref"
mkdir -p "$L"
compare=1; if [ "$label" = "$ref" ] || [ ! -d "$R" ]; then compare=0; fi
echo "checkpoint: $product at $BASE (app: $APP); results in tests/traces/$product/$label/"
if [ $compare = 1 ]; then echo "checkpoint: traces compared with tests/traces/$product/$ref/"; else echo "checkpoint: traces recorded only (no reference run tests/traces/$product/$ref/)"; fi

fail=0
result() { if [ "$2" = ok ]; then echo "OK    $1"; else echo "FAIL  $1 $3"; fail=1; fi; }
# A check: its output's last line is ALL PASS
check() { # name, output file
  if [ "$(tail -1 "$2")" = "ALL PASS" ]; then result "$1" ok; else result "$1" no "($(tail -1 "$2" | cut -c1-100))"; fi
}
# A trace: the same as the reference's (after a normalisation)
trace() { # name, file name in the run's folder, normalisation (cat, norm or chat_dates)
  if [ ! -s "$L/$2" ]; then result "$1" no "(no trace $2: see $L/$1.txt)"
  elif [ $compare = 0 ]; then result "$1 (recorded)" ok
  elif [ ! -f "$R/$2" ]; then result "$1 (recorded: the reference has no $2)" ok
  elif diff -q <($3 "$R/$2") <($3 "$L/$2") > /dev/null; then result "$1 (same as $ref)" ok
  else result "$1" no "(differs: diff tests/traces/$product/$ref/$2 tests/traces/$product/$label/$2)"; fi
}
# Ids, login tokens and times change from run to run
norm() { sed -E 's/"(id|token|tokenExpires)\\":\\"[^\\]*\\"/\1/g; s/[A-Za-z0-9]{17}/<id>/g' "$1" | grep -v '"sub adminUsers": "ready'; }
# The chat's dates depend on the day of the run: replaced where they are right
chat_dates() { node "$tests/omp/chat-dates.js" "$1"; }
# timeout(1), if there is one (GNU coreutils; on macOS: brew install coreutils)
if command -v timeout > /dev/null; then limit() { timeout "$@"; }; elif command -v gtimeout > /dev/null; then limit() { gtimeout "$@"; }; else limit() { shift; "$@"; }; fi
run() { # timeout in seconds, script, arguments... (output in $L/<script name>.txt)
  local t="$1" s="$2"; shift 2
  limit "$t" node "$s" "$@" > "$L/$(basename "$s" .js).txt" 2>&1
}

# The platform
for f in client/lib/bootstrap/bootstrap.css client/lib/select2/select2.css client/lib/datetimepicker/tempus-dominus.css; do
  if [ -s "$APP/$f" ]; then result "vendored CSS $f" ok; else result "vendored CSS $f" no "(missing: cd app && meteor npm run copy-css)"; fi
done
for t in accounts profile admin permissions visibility settings assets actions networks; do
  run 600 "$tests/$t.js" "$L/$t.json"; check "$t" "$L/$t.txt"
done
# Real-time collaboration (platform 0.4): the item operations, presence and the
# form rules, the chat dock, the redraw helper
for t in realtime-items presence chat-dock redraw projects-list; do
  run 600 "$tests/$t.js" "$L/$t.json"; check "$t" "$L/$t.txt"
done
# The shell, for a product that uses it (its chat and presence: chat-dock.js and
# presence.js above run shell-chat-dock.js and shell-presence.js by themselves)
if [ "$(node -p "require('$PRODUCT_DIR/product.json').layout || ''")" = shell ]; then
  for t in shell shell-edit shell-notice shell-leave shell-dialog shell-pages shell-header; do
    run 600 "$tests/$t.js" "$L/$t.json"; check "$t" "$L/$t.txt"
  done
else
  echo "--    $product does not use the shell: no shell scripts"
fi
chat_b="${CHAT_B:-chatuserb}"; chat_c="${CHAT_C:-chatuserc}"
node "$tests/omp/ensure-users.js" "$chat_b" "$chat_c" > "$L/ensure-users.txt" 2>&1 || result "chat-trace users" no "(see $L/ensure-users.txt)"
run 400 "$tests/chat-trace.js" "$chat_b" "$L/chat.json" "$chat_c"; trace chat-trace chat.json chat_dates
for t in security security2; do
  run 300 "$tests/$t.js"; trace "$t" "$t.txt" norm
done
run 200 "$tests/routes.js" "$L/routes.json"; trace routes routes.json cat

# The product's scripts (tests/app/suite.json in the product)
suite="$PRODUCT_DIR/tests/app/suite.json"
if [ -f "$suite" ] && ! node -e 'JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"))' "$suite" 2> /dev/null; then
  result "$product tests/app/suite.json" no "(not valid JSON)"
elif [ -f "$suite" ]; then
  while IFS=$'\t' read -r script out timeout_s; do
    [ -n "$script" ] || continue
    if [ ! -f "$PRODUCT_DIR/tests/app/$script" ]; then result "$product $script" no "(listed in suite.json, not in tests/app/)"; continue; fi
    if [ "$out" = "-" ]; then
      run "$timeout_s" "$PRODUCT_DIR/tests/app/$script"; check "$product $script" "$L/$(basename "$script" .js).txt"
    else
      run "$timeout_s" "$PRODUCT_DIR/tests/app/$script" "$L/$out"; trace "$product $script" "$out" cat
    fi
  done < <(node -e '
    const s = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"));
    for (const e of s.scripts || []) console.log([e.run, e.trace || "-", e.timeout || 300].join("\t"));' "$suite")
else
  echo "--    $product has no tests/app/suite.json: no product scripts"
fi

if [ $fail = 0 ]; then echo "CHECKPOINT OK"; else echo "CHECKPOINT FAILED"; exit 1; fi

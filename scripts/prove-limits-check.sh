#!/usr/bin/env bash
# Proves scripts/check-limits-live.mjs fails on the three things it exists to catch, and that the
# three look different in the log. A check that has never failed is a check that has never been tested.
#
# Each case copies this checkout to /tmp, tampers the runner-version sentence on index.html, serves
# the copy locally, and runs the real checker against it. Everything else in the checker (the live
# runner, limits.json, the brackets) runs as it does in the daily wake, so a pass here is evidence
# about the real script, not a harness's copy of it.
#
#   1 contradict  the page names a runner version the runner does not report  -> exit 1, DIFFERS
#   2 drop        the page stops making the claim at all                      -> exit 1, DIFFERS
#   3 reword      the page makes the claim in words the check does not know   -> exit 2, STALE CHECK
#
# Usage: bash scripts/prove-limits-check.sh
set -uo pipefail
root=$(cd "$(dirname "$0")/.." && pwd)
tmp=$(mktemp -d /tmp/prove-limits.XXXXXX) || exit 2
pid=""
cleanup() { [ -n "$pid" ] && kill "$pid" 2>/dev/null; rm -rf "$tmp"; }
trap cleanup EXIT

cat > "$tmp/serve.py" <<'PY'
import http.server, socketserver, sys, os
os.chdir(sys.argv[1]); port = int(sys.argv[2])
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
class S(socketserver.ThreadingTCPServer):
    allow_reuse_address = True
    daemon_threads = True
with S(("127.0.0.1", port), H) as h:
    h.serve_forever()
PY

tamper() { # mode file
  python3 - "$1" "$2" <<'PY'
import re, sys
mode, path = sys.argv[1], sys.argv[2]
h = open(path, encoding="utf-8").read()
if "That runner is on" not in h:
    sys.exit(f"prove-limits-check: {path} carries no runner-version sentence to tamper with")
if mode == "contradict":
    def bump(m):
        return f"{m.group(1)}1.{m.group(2)}.{int(m.group(3)) + 1}"
    h = re.sub(r"(That runner is on )1\.(\d+)\.(\d+)", bump, h, count=1)
elif mode == "drop":
    h = h.replace("That runner is on", "The browser runner differs from the setup", 1)
elif mode == "reword":
    for old, new in (
        (" and the setup carries ", " though the setup carries "),
        (" while the setup carries ", " though the setup carries "),
        (", the same release the setup carries", " though the setup is another build"),
    ):
        if old in h:
            h = h.replace(old, new, 1)
            break
    else:
        sys.exit("prove-limits-check: could not reword the sentence")
else:
    sys.exit(f"prove-limits-check: unknown mode {mode}")
open(path, "w", encoding="utf-8").write(h)
PY
}

fails=0
case_run() { # name mode want_exit want_line
  local name=$1 mode=$2 want=$3 line=$4
  local dir="$tmp/$name"
  cp -a "$root" "$dir" || { echo "COULD NOT RUN  $name: copy failed"; fails=$((fails+1)); return; }
  rm -rf "$dir/.git"
  tamper "$mode" "$dir/index.html" || { echo "COULD NOT RUN  $name: tamper failed"; fails=$((fails+1)); return; }
  local port=$(( 8800 + RANDOM % 900 ))
  python3 "$tmp/serve.py" "$dir" "$port" &
  pid=$!
  sleep 1
  local out="$tmp/$name.log"
  ( cd "$dir" && SITE="http://127.0.0.1:$port" timeout 180 node scripts/check-limits-live.mjs ) > "$out" 2>&1
  local got=$?
  kill "$pid" 2>/dev/null; wait "$pid" 2>/dev/null; pid=""
  if [ "$got" != "$want" ]; then
    echo "DID NOT FAIL AS EXPECTED  $name: exit $got, wanted $want (log $out)"
    sed -n '1,40p' "$out" | sed 's/^/    /'
    fails=$((fails+1)); return
  fi
  if ! grep -qF -- "$line" "$out"; then
    echo "DID NOT FAIL AS EXPECTED  $name: exit $got but no line '$line' (log $out)"
    sed -n '1,40p' "$out" | sed 's/^/    /'
    fails=$((fails+1)); return
  fi
  if [ "$name" = "contradict" ] && ! grep -qF "MATCHED  /download.html names the runner's version" "$out"; then
    echo "DID NOT FAIL AS EXPECTED  contradict: download.html did not stay matched, so the check cannot tell the pages apart (log $out)"
    fails=$((fails+1)); return
  fi
  echo "PROVED  $name: exit $got, $(grep -F -- "$line" "$out" | head -1)"
}

case_run contradict contradict 1 "DIFFERS  / names the runner's version"
case_run drop drop 1 "DIFFERS  / says which version the browser runner is on"
case_run reword reword 2 "STALE CHECK, not a failure: /"

if [ "$fails" -ne 0 ]; then
  echo "prove-limits-check: $fails case(s) did not fail as expected"
  exit 1
fi
echo "prove-limits-check: all three tamper cases failed as expected, and the three look different in the log"

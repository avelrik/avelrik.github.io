#!/usr/bin/env bash
# Proves scripts/check-source-report.mjs fails on the three things it was built for, and
# passes on the one thing it is supposed to pass.
#
# The report is what CI reads instead of the release tree, so every way a report can lie
# about which release was checked has to fail: a report generated for another version, a
# report describing a different tarball, and no report at all. Each case copies this
# checkout to /tmp, writes the report it wants, and runs the real checker.
#
#   1 pass       a report for 1.3.99, matching the record, all checks passed  -> exit 0
#   2 version    the same report naming 1.3.98                               -> exit 1
#   3 sha256     the same report with a different archive hash                -> exit 1
#   4 missing    no report at all                                             -> exit 1
#   5 failed     a report whose model check says fail                         -> exit 1
#
# Usage: bash scripts/prove-source-report.sh
set -uo pipefail
root=$(cd "$(dirname "$0")/.." && pwd)
tmp=$(mktemp -d /tmp/prove-source-report.XXXXXX) || exit 2
trap 'rm -rf "$tmp"' EXIT

fails=0

# The report a truthful prepublish run would write if all three checks passed, built from
# this checkout's own version and record rather than typed here.
write_report() { # dir version sha result-for-models
  node - "$@" <<'JS'
const fs = require('fs'), path = require('path');
const [dir, version, sha, models] = process.argv.slice(2);
const line = fs.readFileSync(path.join(dir, 'source-archive.txt'), 'utf8').split('\n')
  .find((l) => l.trim() && !l.startsWith('#') && l.trim().split(/\s+/)[0] === version);
if (!line) { console.error('prove-source-report: no record line for ' + version); process.exit(2); }
const [v, name, bytes] = line.trim().split(/\s+/);
const report = {
  version,
  archive: { name, file: name.replace('.tar.gz', '-local.tgz'), bytes: Number(bytes), sha256: sha },
  generated_at: '2026-12-20T00:00:00.000Z',
  generated_by: 'prove-source-report.sh',
  checks: [
    { name: 'docs', result: 'pass', detail: 'doc check passed' },
    { name: 'builtins-against-compiler', result: 'pass', detail: 'built-in count check passed' },
    { name: 'models', result: models, detail: models === 'pass' ? 'model count check passed' : 'the artifact carries no lib/models/variants.txt' },
  ],
};
fs.writeFileSync(path.join(dir, 'source-report.json'), JSON.stringify(report, null, 2) + '\n');
JS
}

case_run() { # name expect_exit expect_line setup-fn
  local name=$1 want=$2 line=$3 setup=$4
  local dir="$tmp/$name"
  cp -a "$root" "$dir" || { echo "COULD NOT RUN  $name: copy failed"; fails=$((fails+1)); return; }
  rm -rf "$dir/.git"
  "$setup" "$dir" || { echo "COULD NOT RUN  $name: setup failed"; fails=$((fails+1)); return; }
  local out="$tmp/$name.log"
  ( cd "$dir" && node scripts/check-source-report.mjs ) > "$out" 2>&1
  local got=$?
  if [ "$got" != "$want" ]; then
    echo "DID NOT FAIL AS EXPECTED  $name: exit $got, wanted $want"
    sed -n '1,20p' "$out" | sed 's/^/    /'
    fails=$((fails+1)); return
  fi
  if [ -n "$line" ] && ! grep -qF -- "$line" "$out"; then
    echo "DID NOT FAIL AS EXPECTED  $name: exit $got but no line '$line'"
    sed -n '1,20p' "$out" | sed 's/^/    /'
    fails=$((fails+1)); return
  fi
  echo "PROVED  $name: exit $got${line:+, $(grep -F -- "$line" "$out" | head -1)}"
}

sha=$(awk '!/^#/ && NF {print $4; exit}' "$root/source-archive.txt")
ver=$(cat "$root/site-version.txt")

setup_pass()   { write_report "$1" "$ver" "$sha" pass; }
setup_version(){ write_report "$1" "$ver" "$sha" pass; node -e "const f=process.argv[1],j=require(f);j.version='1.3.98';require('fs').writeFileSync(f,JSON.stringify(j,null,2))" "$1/source-report.json"; }
setup_sha()    { write_report "$1" "$ver" "$sha" pass; node -e "const f=process.argv[1],j=require(f);j.archive.sha256='0'.repeat(64);require('fs').writeFileSync(f,JSON.stringify(j,null,2))" "$1/source-report.json"; }
setup_missing(){ rm -f "$1/source-report.json"; }
setup_failed() { write_report "$1" "$ver" "$sha" fail; }

case_run pass   0 "source-report.json covers $ver" setup_pass
case_run version 1 "the report names this release" setup_version
case_run sha    1 "the report's sha256" setup_sha
case_run missing 1 "the source report exists" setup_missing
case_run failed 1 "the report covers models" setup_failed

if [ "$fails" -ne 0 ]; then
  echo "prove-source-report: $fails case(s) did not behave as expected"
  exit 1
fi
echo "prove-source-report: the report check passes a truthful report and fails a stale version, a wrong sha256, a missing report and a failed check"

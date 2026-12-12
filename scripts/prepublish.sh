#!/bin/sh
# prepublish.sh - the gate the site line runs before it pushes.
#
# There is no CI here on purpose: the push token cannot write .github/workflows, and a
# workflow that cannot go green is worse than none. The site line is the only thing that
# pushes this repo, so a gate that runs before the push is equivalent to one that runs
# after it, and it can see the local tree.
#
#   sh scripts/prepublish.sh
#
# Exit 0 means: the pages carry the record's filenames and numbers, the built-ins table
# matches the measured facts, the facts match the archive the site actually publishes,
# and every claim check passes. Exit 2 means a check could not run, which is not a pass.
set -eu

echo '== the pages against the record'
node scripts/stamp-pages.mjs --check

echo '== the built-ins table and the counts'
node scripts/gen-builtins.mjs --check

echo '== the claims'
node scripts/check-claims.mjs

echo '== the numbers audit, including the behaviour sentences'
node scripts/audit-numbers.mjs > /tmp/audit-numbers.txt || { cat /tmp/audit-numbers.txt; exit 1; }
tail -4 /tmp/audit-numbers.txt

echo '== the facts against the archive the site publishes'
# The facts describe the language release this site publishes, so they are checked
# against the archive site-version.txt names. It used to read limits.json's
# runner_version, which is the same number only while the runner is on the site's
# release: on 10 December the site moved to 1.3.40 and the runner stayed on 1.3.37.
V=$(tr -d '\r\n' < site-version.txt)
# The archive is not published. The site stopped serving it on 12 December 2026 at the
# owner's instruction, so the tree these checks need comes from a copy kept outside the
# repo: AVELRIK_ARCHIVE, or ~/archives/avelrik-<version>.tar.gz. A missing copy is exit 2,
# which is not a pass: the checks that need the tree have not run.
ARCHIVE=${AVELRIK_ARCHIVE:-$HOME/archives/avelrik-$V.tar.gz}
ARCHIVE_TMP=
if [ ! -f "$ARCHIVE" ]; then
  # The durable copy is committed encrypted at .github/private/, because this repo is
  # public and the archive is the language. The key is in the vault and is handed to a
  # script as a file path, never committed and never printed. No key is exit 2, not a
  # pass: the checks that need the tree have not run.
  ENC=$(cd "$(dirname "$0")/.." && pwd)/.github/private/avelrik-$V.tar.gz.enc
  if [ -f "$ENC" ] && [ -n "${AVELRIK_ARCHIVE_KEY_FILE:-}" ] && [ -f "${AVELRIK_ARCHIVE_KEY_FILE:-}" ]; then
    ARCHIVE_TMP=$(mktemp -d)
    if openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -in "$ENC" -out "$ARCHIVE_TMP/avelrik-$V.tar.gz" -pass "file:$AVELRIK_ARCHIVE_KEY_FILE" 2>/dev/null; then
      ARCHIVE="$ARCHIVE_TMP/avelrik-$V.tar.gz"
      echo "prepublish: no archive on this machine; decrypted the committed copy .github/private/avelrik-$V.tar.gz.enc"
    else
      echo "prepublish: the committed copy for $V did not decrypt with the key at AVELRIK_ARCHIVE_KEY_FILE. The release-tree checks have not run."
      rm -rf "$ARCHIVE_TMP"
      exit 2
    fi
  fi
fi
if [ ! -f "$ARCHIVE" ]; then
  echo "prepublish: no archive for $V at $ARCHIVE, and the site does not publish one."
  echo "prepublish: either put the tarball there (or set AVELRIK_ARCHIVE), or set AVELRIK_ARCHIVE_KEY_FILE to the vault key file so the committed copy .github/private/avelrik-$V.tar.gz.enc can be decrypted; the release-tree checks have not run."
  exit 2
fi
export AVELRIK_ARCHIVE="$ARCHIVE"
TMP=$(mktemp -d)
cp "$ARCHIVE" "$TMP/avelrik-$V.tar.gz"
tar -xzf "$TMP/avelrik-$V.tar.gz" -C "$TMP"
DIR=$(dirname "$(find "$TMP" -maxdepth 2 -name package.json | head -1)")
node scripts/gen-builtins.mjs --verify-source "$DIR"

echo '== the sitemap against the pages and their last changes'
node scripts/gen-sitemap.mjs --check

echo '== the front page news line against the changelog'
# The front page carried "1.2.0 added four modules" while selling 1.3.54: twenty releases of drift
# in the one paragraph a returning visitor reads first. It is written from the changelog's newest
# heading now, and this fails if the page does not carry it.
node scripts/gen-news.mjs --check

echo '== no object literal in scripts/ sets the same key twice'
# check-claims.mjs carried four "index.html" entries and two "download.html" entries in one map, and
# a JavaScript object keeps the last, so five of those allowances had never applied to anything.
# Nothing in the world would have reported it.
node scripts/check-dup-keys.mjs

echo '== the Android update channel against the bundle it serves'
# The app installs a bundle only when the manifest's version is newer than the one it carries, and
# refuses a bundle whose inner version differs from the manifest's. Both numbers are read out of the
# served file here, with the app's own envelope, instead of being trusted from two hand-written places.
node scripts/check-lang-manifest.mjs

echo '== the launcher patch against the release the site publishes'
# The patch lives here and edits a file inside the language release, so nothing in
# the language's own suite can see it go stale. This is the check that costs
# nothing and runs before the push instead of seven minutes into a Windows build.
node scripts/check-launcher-patch.mjs "$DIR"

echo '== the 3D pages against the release the site publishes'
# A 3D page that names a method the language does not have is the most expensive
# kind of wrong page: somebody writes the line, the compiler refuses it, and the
# conclusion is that the language is broken rather than the page. The names come
# from the tree this site publishes, not from the work tree.
AVELRIK_TREE="$DIR" node scripts/check-3d-methods.mjs

echo '== the targets the pages claim against the targets the compiler has'
# "One source file becomes a program for your own machine, a page that runs in any browser, or a
# standalone Windows .exe" is the sentence a stranger decides on, and nothing compared it with the
# compiler: a wrong word in it passed the whole gate on 12 December 2026.
node scripts/check-targets.mjs "$DIR"

echo '== the three built-in lists agree with the release SPEC.md'
# SPEC.md in the tarball, docs/spec.html and docs/builtins.html each list the built-ins
# every target has. A name in one and not another is a user who calls it and loses an
# hour, in either direction, and nothing else on this site compares them.
node scripts/check-docs.mjs "$DIR/docs/SPEC.md" docs/spec.html docs/builtins.html

echo '== the model pack against the release the site publishes'
# Two pages describe a library the published release does not carry, and they say it is
# being rebuilt. That sentence was checked by nothing: a release that shipped lib/models
# again would leave them saying it is gone, and a release that dropped it would leave
# them offering it. Both directions are compared here.
node scripts/check-model-pack.mjs "$DIR"
rm -rf "$TMP"

echo '== the Windows setup against the archive it claims'
sh scripts/check-setup-payload.sh

[ -z "$ARCHIVE_TMP" ] || rm -rf "$ARCHIVE_TMP"
echo 'prepublish: all checks passed'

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
# Exit 0 means every check that could run passed. Two kinds of check live here: the ones
# that read this repo (pages, record, claims, sitemap, news, the Android channel) and the
# ones that compare the repo against the language release's tree. The second kind needs
# the archive, and the archive's key is a vault tap that can be outstanding for a day.
#
# On 13 December 2026 the archive was missing and this script exited 2 on every push, so
# a documentation commit could not pass the gate at all. A gate that can never pass is
# not a gate, it is a wall, and walls get climbed - which is exactly what happened: the
# commit was pushed around the script. It now degrades honestly instead: it runs every
# check that does not need the tree, names every check it skipped and why, and exits 0
# with a line that says in capital letters that the release tree was not checked. Set
# AVELRIK_REQUIRE_ARCHIVE=1 when the push is a release, and a missing tree is exit 2.
set -eu

echo '== the pages against the record'
node scripts/stamp-pages.mjs --check

echo '== the built-ins table and the counts'
node scripts/gen-builtins.mjs --check

echo '== the claims'
node scripts/check-claims.mjs

echo '== the targets the build page offers against the targets the service builds'
# The quoted-control rule that used to live in check-claims compared build.html with a
# generator that was never written; CHECKS.md records its retirement on 13 December 2026.
# This asks the service the page posts to instead, and exits 2 rather than passing when
# the service cannot be asked.
node scripts/check-build-targets.mjs

echo '== the numbers audit, including the behaviour sentences'
node scripts/audit-numbers.mjs > /tmp/audit-numbers.txt || { cat /tmp/audit-numbers.txt; exit 1; }
tail -4 /tmp/audit-numbers.txt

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

echo '== the compiler bundle stays withdrawn'
# On 9 December 2026 the owner withdrew the source tarball and the compiler bundle. The checks that
# enforced it read pages and the record, and every one passed while download/lang.enc sat in the
# directory none of them looked at. This one looks at the files and at the pages that would link them.
node scripts/check-withdrawn-bundle.mjs

# ---- the checks that need the release tree ----------------------------------------
# The facts describe the language release this site publishes, so they are checked
# against the archive site-version.txt names. It used to read limits.json's
# runner_version, which is the same number only while the runner is on the site's
# release: on 10 December the site moved to 1.3.40 and the runner stayed on 1.3.37.
V=$(tr -d '\r\n' < site-version.txt)
# The archive is not published. The site stopped serving it on 12 December 2026 at the
# owner's instruction, so the tree these checks need comes from a copy kept outside the
# repo: AVELRIK_ARCHIVE, or ~/archives/avelrik-<version>.tar.gz, or the committed
# encrypted copy at .github/private/ with the key handed in as a file path.
ARCHIVE=${AVELRIK_ARCHIVE:-$HOME/archives/avelrik-$V.tar.gz}
ARCHIVE_TMP=
ARCHIVE_NOTE=
if [ ! -f "$ARCHIVE" ]; then
  ENC=$(cd "$(dirname "$0")/.." && pwd)/.github/private/avelrik-$V.tar.gz.enc
  if [ -f "$ENC" ] && [ -n "${AVELRIK_ARCHIVE_KEY_FILE:-}" ] && [ -f "${AVELRIK_ARCHIVE_KEY_FILE:-}" ]; then
    ARCHIVE_TMP=$(mktemp -d)
    if openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -in "$ENC" -out "$ARCHIVE_TMP/avelrik-$V.tar.gz" -pass "file:$AVELRIK_ARCHIVE_KEY_FILE" 2>/dev/null; then
      ARCHIVE="$ARCHIVE_TMP/avelrik-$V.tar.gz"
      ARCHIVE_NOTE="no archive on this machine; decrypted the committed copy .github/private/avelrik-$V.tar.gz.enc"
      echo "prepublish: $ARCHIVE_NOTE"
    else
      # A key that was handed in and did not decrypt is a failure, not an absence: the
      # copy is there and the key is wrong, and pretending the tree is simply missing
      # would hide a broken key.
      echo "prepublish: the committed copy for $V did not decrypt with the key at AVELRIK_ARCHIVE_KEY_FILE. The release-tree checks have not run."
      rm -rf "$ARCHIVE_TMP"
      exit 2
    fi
  fi
fi

if [ ! -f "$ARCHIVE" ]; then
  echo
  echo 'prepublish: NO RELEASE TREE, so the checks that compare the pages with the release did not run.'
  echo "prepublish:   looked for $ARCHIVE, and for .github/private/avelrik-$V.tar.gz.enc with a key at AVELRIK_ARCHIVE_KEY_FILE."
  echo "prepublish:   neither was usable: the archive is not on this machine and the key is a vault tap that has not landed."
  echo 'prepublish:   SKIPPED, each of these needs the tree:'
  echo 'prepublish:     gen-builtins --verify-source'
  echo 'prepublish:     check-tree-version'
  echo 'prepublish:     check-launcher-patch'
  echo 'prepublish:     check-3d-methods'
  echo 'prepublish:     check-targets'
  echo 'prepublish:     check-docs'
  echo 'prepublish:     check-model-pack'
  echo 'prepublish:     check-setup-payload'
  echo 'prepublish:   every check above that does not need the tree passed.'
  if [ -n "${AVELRIK_REQUIRE_ARCHIVE:-}" ]; then
    echo 'prepublish: AVELRIK_REQUIRE_ARCHIVE is set, so a release push will not proceed without the tree. NOT PASSED.'
    exit 2
  fi
  echo 'prepublish: PASSED WITHOUT THE RELEASE TREE - eight checks did not run, and a release must not be pushed this way.'
  exit 0
fi

export AVELRIK_ARCHIVE="$ARCHIVE"
TMP=$(mktemp -d)
cp "$ARCHIVE" "$TMP/avelrik-$V.tar.gz"
tar -xzf "$TMP/avelrik-$V.tar.gz" -C "$TMP"
DIR=$(dirname "$(find "$TMP" -maxdepth 2 -name package.json | head -1)")
node scripts/gen-builtins.mjs --verify-source "$DIR"

echo '== the release states one version everywhere it states one'
# 1.3.61 was cut with package.json and --version saying 1.3.61 while the library,
# the README, the limits document and the expected output all still said 1.3.58, and
# the suite stayed green because the row that checks that output compares it with a
# file carrying the same stale string. A tree whose own strings disagree is not a
# release, so this runs against the unpacked tree before anything is built from it.
node scripts/check-tree-version.mjs "$DIR"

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
# Two pages describe a library the release carries, or say it is being rebuilt. That
# sentence was checked by nothing: a release that shipped lib/models again would leave
# them saying it is gone, and a release that dropped it would leave them offering it.
# Both directions are compared here.
node scripts/check-model-pack.mjs "$DIR"
rm -rf "$TMP"

echo '== the Windows setup against the archive it claims'
sh scripts/check-setup-payload.sh

echo '== the source report CI reads instead of the tree'
# The doc check, the built-in count against the compiler and the model count all need the
# release tree, and CI has none: the archive is committed encrypted because this repo is
# public. So the three are written down here, from the same unpacked release this gate just
# checked, and CI verifies the record: that it exists, names this release, describes the
# archive the release record names, and says every check passed. A report that records a
# failure fails the build - it is a record of a run, not a claim that the run went well.
node scripts/make-source-report.mjs --tree "$DIR" --archive "$ARCHIVE"

[ -z "$ARCHIVE_TMP" ] || rm -rf "$ARCHIVE_TMP"
echo 'prepublish: all checks passed, including the ones that need the release tree'

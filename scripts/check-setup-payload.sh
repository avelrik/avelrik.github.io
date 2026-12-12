#!/bin/sh
# check-setup-payload.sh - the Windows setup must be built from the archive the site
# publishes for the language version it claims.
#
# This is the check that would have caught the fault the release drill exists for: a
# setup that installs one release while the pages, the runner and the archive are on
# another. It does not trust a build log or a note. It downloads both files the site
# serves, opens the setup WITHOUT running it, and compares every file it carries with
# the archive, byte for byte.
#
#   sh scripts/check-setup-payload.sh          # the version limits.json names
#   sh scripts/check-setup-payload.sh 1.3.36   # a specific version, before the pages move
#
# exit 0  every file in the archive is in the setup, with the same bytes
# exit 1  a file differs, is missing, or the setup carries a file the archive does not
# exit 2  the check could not run (no 7z, no network, no release line) - not a pass
set -eu

# The version to check: the one the site currently claims, or one named on the command line
# so a release can prove a setup the pages do not point at yet, before anything moves.
# The setup this site publishes is its own release, so the default is site-version.txt.
# It used to be limits.json's runner_version, the same number only while the runner is
# on the site's release: on 10 December the site moved to 1.3.40 and the runner stayed
# on 1.3.37, and this check then proved 1.3.37's setup instead of the one on the page.
V=${1:-$(tr -d '\r\n' < site-version.txt)}
line=$(awk -v v="$V" '$1==v && !/^#/ {print; exit}' release-assets.txt)
[ -n "$line" ] || { echo "check-setup-payload: release-assets.txt has no line for $V"; exit 2; }
setup=$(echo "$line" | awk '{print $5}')
archive=$(echo "$line" | awk '{print $2}')
[ "$setup" = "-" ] && { echo "check-setup-payload: release $V publishes no setup"; exit 2; }
[ "$archive" = "-" ] && archive="avelrik-$V.tar.gz"

command -v 7z >/dev/null 2>&1 || { echo "check-setup-payload: 7z is not here, so the setup cannot be opened"; exit 2; }
command -v curl >/dev/null 2>&1 || { echo "check-setup-payload: curl is not here"; exit 2; }

TMP=$(mktemp -d) || exit 2
trap 'rm -rf "$TMP"' EXIT
echo "check-setup-payload: $setup against $archive"
curl -fsSL -o "$TMP/$setup" "https://avelrik.github.io/download/$setup" || { echo "check-setup-payload: could not fetch $setup"; exit 2; }
# The archive is no longer served (12 December 2026): the site publishes the setup, not the
# source. The comparison still runs against a local copy kept outside the repo.
ARCHIVE=${AVELRIK_ARCHIVE:-$HOME/archives/avelrik-$V.tar.gz}
[ -f "$ARCHIVE" ] || { echo "check-setup-payload: no archive for $V at $ARCHIVE, and the site no longer publishes one"; exit 2; }
cp "$ARCHIVE" "$TMP/$archive"
mkdir -p "$TMP/setup" "$TMP/tree"
( cd "$TMP/setup" && 7z x -y "../$setup" > /dev/null ) || { echo "check-setup-payload: 7z could not open the setup"; exit 2; }
tar -xzf "$TMP/$archive" -C "$TMP/tree" --strip-components=1 || { echo "check-setup-payload: could not unpack $archive"; exit 2; }

# The setup carries the archive's tree plus the two files that make it runnable on a
# machine with no Node, and an uninstaller. Everything else must match the archive.
# The archive may carry a symbolic link. A Windows installer cannot store one, so the
# setup carries the bytes of the file the link points at, under the link's own name.
# Both sides are therefore hashed by the bytes that end up on disk after an install:
# sha256sum follows a link and reads the file behind it. A link that does not resolve
# is a fault in the archive itself, and this check says so instead of skipping it.
links=$(cd "$TMP/tree" && find . -type l | sort)
nlinks=0
if [ -n "$links" ]; then
  for l in $links; do
    if [ ! -f "$TMP/tree/$l" ]; then
      echo "check-setup-payload: FAILED - $archive carries the link $l, which points at nothing"
      exit 1
    fi
    nlinks=$((nlinks + 1))
    echo "carried as its target's bytes: ${l#./} -> $(readlink "$TMP/tree/$l")"
  done
fi
( cd "$TMP/tree"  && find . \( -type f -o -type l \) | sort | xargs -d'\n' sha256sum ) | sed 's|  \./|  |' > "$TMP/tree.sha"
( cd "$TMP/setup" && find . \( -type f -o -type l \) ! -name uninstall.exe ! -path './$PLUGINSDIR/*' | sort | xargs -d'\n' sha256sum ) | sed 's|  \./|  |' > "$TMP/setup.sha"

n=$(wc -l < "$TMP/tree.sha")
diffs=$(awk 'NR==FNR { want[$2]=$1; next } { if (!($2 in want)) { print "extra in the setup: " $2; next } if (want[$2] != $1) print "differs: " $2; seen[$2]=1 } END { for (f in want) if (!(f in seen)) print "missing from the setup: " f }' "$TMP/tree.sha" "$TMP/setup.sha")
# The setup is allowed to add exactly two files at its root: the Node runtime and the
# launcher that calls it. That is what makes it runnable on a machine with no Node, and
# it is the only difference a payload may have from the archive.
added=$(printf '%s\n' "$diffs" | grep -E '^extra in the setup: (\./)?(node\.exe|avelrik\.cmd|toolchain/|LICENSES/)' || true)
printf '%s\n' "$added" | while IFS= read -r l; do [ -n "$l" ] && echo "added by the setup, as designed: ${l#extra in the setup: }"; done
diffs=$(printf '%s\n' "$diffs" | grep -vE '^extra in the setup: (\./)?(node\.exe|avelrik\.cmd|toolchain/|LICENSES/)' || true)

# bin/avelrik.js is the one archive file the setup changes on purpose: the launcher patch
# teaches it to look for the compiler inside the install before the machine's PATH. The
# patch is applied here to the archive's own copy and the result must be byte-identical to
# the file in the setup, so a difference is proved rather than excused. If patch is missing
# the difference stands and the check fails, which is the honest outcome.
if printf '%s\n' "$diffs" | grep -qx 'differs: bin/avelrik.js'; then
  REPO=$(pwd)
  if [ -f windows/avelrik-launcher.patch ] && command -v patch >/dev/null 2>&1; then
    mkdir -p "$TMP/patched/bin"
    cp "$TMP/tree/bin/avelrik.js" "$TMP/patched/bin/avelrik.js"
    if ( cd "$TMP/patched" && patch -p1 --silent < "$REPO/windows/avelrik-launcher.patch" ) >/dev/null 2>&1; then
      a=$(sha256sum "$TMP/patched/bin/avelrik.js" | cut -d' ' -f1)
      b=$(sha256sum "$TMP/setup/bin/avelrik.js" | cut -d' ' -f1)
      if [ "$a" = "$b" ]; then
        echo "differs by the launcher patch, as designed: bin/avelrik.js"
        diffs=$(printf '%s\n' "$diffs" | grep -vx 'differs: bin/avelrik.js' || true)
      else
        echo "check-setup-payload: the setup's bin/avelrik.js is not the archive's copy with windows/avelrik-launcher.patch applied"
      fi
    fi
  fi
fi
if [ -n "$(printf '%s' "$diffs")" ]; then
  printf '%s\n' "$diffs" | head -40
  echo "check-setup-payload: FAILED - the setup is not the archive it claims to be"
  exit 1
fi
echo "check-setup-payload: $n files in the archive, all present in the setup with the same bytes ($nlinks of them links, carried as their target's bytes)"

# The setup also carries a C toolchain and the licence texts, which the archive does not
# have. Allowing them by prefix would let any tree through, so the toolchain is held to the
# numbers the proven cut has: file count, header count, byte total, and a digest that sorts
# file hashes rather than paths, so no shell locale can move it. A setup that carries a
# different compiler, or a truncated one, fails here.
if [ -d "$TMP/setup/toolchain/mingw64" ]; then TC="$TMP/setup/toolchain/mingw64"; else TC="$TMP/setup/toolchain"; fi
[ -d "$TC" ] || { echo "check-setup-payload: FAILED - the setup carries no toolchain"; exit 1; }
tcfiles=$(cd "$TC" && find . -type f | wc -l | tr -d ' ')
tcbytes=$(cd "$TC" && find . -type f -printf '%s\n' | awk '{s+=$1} END {print s}')
tcdigest=$(cd "$TC" && find . -type f -print0 | xargs -0 sha256sum | awk '{print $1}' | LC_ALL=C sort | sha256sum | cut -d' ' -f1)
tcheaders=$(find "$TC/x86_64-w64-mingw32/include" -type f 2>/dev/null | wc -l | tr -d ' ')
echo "toolchain in the setup: $tcfiles files, $tcheaders headers, $tcbytes bytes"
echo "toolchain digest, paths ignored: $tcdigest"
[ "$tcfiles" = "1297" ] || { echo "check-setup-payload: FAILED - expected 1297 toolchain files, found $tcfiles"; exit 1; }
[ "$tcheaders" = "186" ] || { echo "check-setup-payload: FAILED - expected 186 headers, found $tcheaders"; exit 1; }
[ "$tcbytes" = "137117445" ] || { echo "check-setup-payload: FAILED - expected 137117445 toolchain bytes, found $tcbytes"; exit 1; }
[ "$tcdigest" = "10e669476d023cff1fbdf205763c408100f459609dee1afd200d3e6b6ab6a207" ] \
  || { echo "check-setup-payload: FAILED - the toolchain is not the proven cut: $tcdigest"; exit 1; }

# The licence texts and the written offer of source are what GPLv3 redistribution needs
# beside the binaries, so their absence is a fault in the setup, not a missing extra.
for f in COPYING3.txt COPYING3.LIB.txt COPYING.RUNTIME.txt mingw-w64-COPYING.txt NOTICE.txt SOURCES.txt; do
  [ -f "$TMP/setup/LICENSES/$f" ] || { echo "check-setup-payload: FAILED - LICENSES/$f is not in the setup"; exit 1; }
done
grep -q 'WRITTEN OFFER OF SOURCE' "$TMP/setup/LICENSES/NOTICE.txt" \
  || { echo "check-setup-payload: FAILED - NOTICE.txt carries no written offer of source"; exit 1; }
echo "check-setup-payload: LICENSES carries the six licence texts and the written offer of source"

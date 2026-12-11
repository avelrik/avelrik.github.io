#!/bin/sh
# push.sh - the only way this line pushes.
#
#   sh scripts/push.sh 'https://x-access-token:...@github.com/avelrik/avelrik.github.io.git'
#
# Why this exists: prepublish was run as `sh scripts/prepublish.sh | grep ...` and the
# pipe handed the exit status to grep, so a failing gate read as success and a stale
# sitemap went out. A rule in a document does not survive that; a script that refuses
# to push without a passing gate does. The gate is run here, its own exit status is
# read directly with nothing between it and this test, and the push happens only on 0.
#
# The remote URL is an argument rather than something this script fetches, because the
# credential is pulled from the vault per push and deleted after it, and a token in a
# script or a config file is a token that lives longer than it should.
set -eu
cd "$(dirname "$0")/.."

if [ "$#" -lt 1 ]; then
  echo "push.sh: give the remote URL as the first argument" >&2
  exit 2
fi
remote="$1"; shift

status=0
sh scripts/prepublish.sh || status=$?
if [ "$status" -ne 0 ]; then
  echo "push.sh: NOT pushing: prepublish exited $status" >&2
  exit "$status"
fi

git push "$remote" HEAD:main "$@"
echo "push.sh: pushed, prepublish passed"

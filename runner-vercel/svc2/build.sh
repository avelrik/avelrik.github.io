#!/bin/sh
# Build the runner bundle that gets deployed.
#
# The version is read out of the compiler itself and written into version.txt,
# never typed by hand. A typed constant is how the runner once answered 1.2.3
# while serving something else, and /health says the number comes from the
# bundle, so it has to actually come from the bundle.
set -e
cd "$(dirname "$0")"

# The compiler core is whichever compiler-core-*.js is present (the wrapper in
# compiler.js only requires it), so read the version from the core and fail if
# more than one core file is lying around, which is how a stale version ships.
CORES=$(ls compiler-core-*.js 2>/dev/null | wc -l)
if [ "$CORES" -ne 1 ]; then
  echo "build: expected exactly one compiler-core-*.js, found $CORES, refusing to build" >&2
  exit 1
fi
CORE=$(ls compiler-core-*.js)
V=$(sed -n -E 's/.*LIB_VERSION: str = \\"([^"\\]+)\\".*/\1/p' "$CORE" | head -1)
if [ -z "$V" ]; then
  echo "build: could not read LIB_VERSION out of $CORE, refusing to build" >&2
  exit 1
fi
printf '%s\n' "$V" > version.txt
echo "build: compiler says $V"

./node_modules/.bin/esbuild worker.mjs --bundle --platform=node --format=cjs --outfile=dist/worker.js
cp dist/worker.js worker-src.txt
./node_modules/.bin/esbuild run.mjs --bundle --platform=node --format=cjs --outfile=dist/run.cjs --loader:.txt=text
cp dist/run.cjs /tmp/proto/vercel/api/run.cjs

# The order above is the whole point: worker.mjs -> worker-src.txt -> run.mjs. Run it
# backwards and the bundle carries the previous worker and deploys cleanly, so the
# build checks its own output rather than trusting the script it just ran.
node check-bundle-order.mjs --bundle dist/run.cjs || {
  echo "build: the bundle does not carry the worker in the tree, refusing to call this built" >&2
  exit 1
}

echo "build: done, version.txt=$(cat version.txt), run.cjs $(wc -c < /tmp/proto/vercel/api/run.cjs) bytes"

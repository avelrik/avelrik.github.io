#!/bin/sh
# Build the compiler bundle the runner serves, from a release tarball.
#
#   ./make-compiler.sh /tmp/avk1319/avelrik-1.3.19 /tmp/compiler-1.3.19.js
#
# Two local patches, both reported upstream, both idempotent:
#  1. scripts/bundle-compiler.js embeds lib/*.avk but not lib/models/, so a
#     bundled compiler cannot answer `use models(wolf)` at all: it throws
#     "the model catalog is missing lib/models/families.txt". The catalog is
#     data under lib/models (families.txt, variants.txt and one file per
#     family), and the compiler reads it through the same in-memory fs, so it
#     has to travel too.
#  2. The compiler source has two `const en` declarations in one scope
#     (src/emit_c.js), which esbuild refuses to bundle.
set -e
ROOT=${1:?usage: make-compiler.sh <tarball root> <output.js>}
OUT=${2:?usage: make-compiler.sh <tarball root> <output.js>}

TMP=$(mktemp -d)
# the bundler finds the tree from its own directory, so the patched copy has to
# live in the tarball's scripts/ rather than in a temp dir
PATCHED="$ROOT/scripts/.bundle-compiler.patched.js"
trap 'rm -rf "$TMP"; rm -f "$PATCHED"' EXIT
cp "$ROOT/scripts/bundle-compiler.js" "$PATCHED"

python3 - "$PATCHED" <<'PY'
import sys
p = sys.argv[1]
s = open(p).read()
anchor = "const SHIM = `"
assert s.count(anchor) == 1, "bundle-compiler.js has moved: no SHIM anchor"
add = '''// The model catalog is data under lib/models: families.txt, variants.txt and
// one file per family. `use models(<name>)` reads them through the same
// in-memory fs, so a bundle without them cannot build any model at all.
const MODELS_DIR = path.join(LIB_DIR, 'models');
if (fs.existsSync(MODELS_DIR)) {
  for (const f of fs.readdirSync(MODELS_DIR).sort()) {
    const p = path.join(MODELS_DIR, f);
    if (!fs.statSync(p).isFile()) continue;
    if (!/\\.(avk|txt)$/.test(f)) continue;
    LIB_FILES['lib/models/' + f] = fs.readFileSync(p, 'utf8');
  }
}

'''
if "LIB_FILES['lib/models/'" not in s:
    s = s.replace(anchor, add + anchor, 1)
open(p, 'w').write(s)
print("models patch: " + ("applied" if "LIB_FILES['lib/models/'" in s else "MISSING"))
PY

node "$PATCHED" -o "$TMP/compiler.js" > "$TMP/bundle.log" 2>&1 || { tail -20 "$TMP/bundle.log"; exit 1; }

python3 - "$TMP/compiler.js" "$OUT" <<'PY'
import sys
src, out = sys.argv[1], sys.argv[2]
s = open(src).read()
n = s.count("const en = `e${used.size}`")
s = s.replace("const en = `e${used.size}`", "let en = `e${used.size}`")
open(out, "w").write(s)
print("const en patch: %d sites" % n)
PY

V=$(sed -n -E 's/.*LIB_VERSION: str = \\"([^"\\]+)\\".*/\1/p' "$OUT" | head -1)
echo "built $OUT: $(wc -c < "$OUT") bytes, LIB_VERSION $V"

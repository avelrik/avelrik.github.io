// baseline.mjs - compile every example with one compiler bundle and record what
// came out, so a new compiler can be diffed against the old one instead of
// trusted. A program whose output moves between two compilers was being
// miscompiled by one of them, and that is a finding, not a regression.
//
//   node baseline.mjs <compiler.js> <out.json> [targets]
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, writeFileSync, statSync } from "node:fs";
import { join } from "node:path";

const [, , compilerPath, outPath, targetsArg] = process.argv;
if (!compilerPath || !outPath) {
  console.error("usage: node baseline.mjs <compiler.js> <out.json> [js,c,wasm]");
  process.exit(2);
}
const targets = (targetsArg || "js").split(",");
const require = createRequire(import.meta.url);
const { compile } = require(compilerPath);

const roots = process.argv.slice(5);
const dirs = roots.length ? roots : [];
const files = [];
const walk = (dir, depth = 0) => {
  if (depth > 3) return;
  let names = [];
  try { names = readdirSync(dir); } catch (e) { return; }
  for (const n of names.sort()) {
    const p = join(dir, n);
    let st;
    try { st = statSync(p); } catch (e) { continue; }
    if (st.isDirectory()) walk(p, depth + 1);
    else if (n.endsWith(".avk")) files.push(p);
  }
};
for (const d of dirs) walk(d);

const out = { compiler: compilerPath, targets, programs: {} };
let ok = 0, failed = 0;
for (const f of files) {
  const src = readFileSync(f, "utf8");
  const rec = { bytes: src.length, outputs: {} };
  for (const t of targets) {
    try {
      const text = String(compile(src, t, {}));
      rec.outputs[t] = { ok: true, bytes: text.length, sha256: createHash("sha256").update(text, "utf8").digest("hex") };
      ok++;
    } catch (e) {
      const msg = String((e && e.message) || e).split("\n")[0].slice(0, 160);
      rec.outputs[t] = { ok: false, error: msg };
      failed++;
    }
  }
  out.programs[f] = rec;
}
out.summary = { programs: files.length, compiles_ok: ok, compiles_failed: failed };
writeFileSync(outPath, JSON.stringify(out, null, 1));
console.log(`${files.length} programs, ${ok} compiles ok, ${failed} failed -> ${outPath}`);

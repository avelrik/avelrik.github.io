#!/usr/bin/env node
// The targets the site claims, against the targets the compiler has.
//
// "One source file becomes a program for your own machine, a page that runs in any browser, or a
// standalone Windows .exe" is the most load-bearing sentence on this site: it is what a stranger
// decides on. Nothing compared it with the compiler. On 12 December 2026 a wrong word in that
// description (WebAssembly text for WebAssembly binary) passed the whole gate, which is how this
// file exists.
//
//   node scripts/check-targets.mjs <path to the avelrik-<version> tree>
//
// Fails in both directions: a target a page names that the compiler does not accept, and a target
// the compiler accepts that no page names. Exit 2 when it cannot run: no tree, or no usage line.
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";

const tree = process.argv[2];
if (!tree) {
  console.error("check-targets: give the path to the unpacked release tree");
  process.exit(2);
}

let cli;
try {
  cli = readFileSync(path.join(tree, "bin", "avelrik.js"), "utf8");
} catch (e) {
  console.error(`check-targets: cannot read ${tree}/bin/avelrik.js (${e.message}), so the compiler's target list was not read`);
  process.exit(2);
}

// The usage line is the compiler's own statement of what it accepts: --target c|js|web|native|wasm|windows|android
const usage = cli.match(/--target ([a-z|]+)/);
if (!usage) {
  console.error("check-targets: bin/avelrik.js has no '--target a|b|c' usage line, so the compiler's target list was not read");
  process.exit(2);
}
const compilerTargets = new Set(usage[1].split("|").filter(Boolean));
let bad = 0;

// Every --target word on the pages that describe what the language builds.
const PAGES = ["index.html", "docs/features.html", "docs/cli.html", "for-ai.txt", "llms.txt"];
const claimed = new Map(); // target -> first place it was seen
for (const page of PAGES) {
  let text;
  try { text = readFileSync(page, "utf8"); } catch { continue; }
  for (const m of text.matchAll(/--target ([a-z]+)/g)) {
    if (!claimed.has(m[1])) claimed.set(m[1], page);
  }
}

// The wasm row's word about the format is derivable, at the level of the format rather than the name.
// emit_wasm.js returns text (WAT) and bin/avelrik.js runs runtime/wat2wasm.js over it, so the build
// writes a .wasm binary assembled from text. A page that says "binary" while that step exists is
// wrong about what the compiler does, and a page that says "assembled" when the step is gone is
// wrong the other way.
const featuresText = readFileSync("docs/features.html", "utf8");
const wasmRow = (featuresText.match(/WASM backend:[^\n]*/) || [""])[0];
const assembles = /wat2wasm/.test(cli) && existsSync(path.join(tree, "runtime", "wat2wasm.js"));
if (assembles) {
  if (!/emits WebAssembly text/.test(wasmRow)) {
    console.error(`  FORMAT  docs/features.html's WASM row must say it emits text, because bin/avelrik.js assembles it with runtime/wat2wasm.js: ${wasmRow.slice(0, 90)}`);
    bad++;
  }
  if (!/assembled/.test(wasmRow)) {
    console.error("  FORMAT  docs/features.html's WASM row must say the text is assembled, because this build assembles it");
    bad++;
  }
} else if (/assembled|emits WebAssembly text/.test(wasmRow)) {
  console.error("  FORMAT  docs/features.html says the wasm output is text that gets assembled, and this build has no runtime/wat2wasm.js step");
  bad++;
}


for (const [target, where] of claimed) {
  if (!compilerTargets.has(target)) {
    console.error(`  INVENTS ${where} names --target ${target}, and the compiler accepts ${[...compilerTargets].join(", ")}`);
    bad++;
  }
}
for (const target of compilerTargets) {
  if (!claimed.has(target)) {
    console.error(`  MISSING no page names --target ${target}, which this release's compiler accepts`);
    bad++;
  }
}
if (!bad) {
  console.log(`check-targets: the pages and the compiler agree on ${[...compilerTargets].sort().join(", ")} (${claimed.size} named on the pages)`);
}
process.exit(bad ? 1 : 0);

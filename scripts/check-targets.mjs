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
import { readFileSync } from "node:fs";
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

let bad = 0;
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

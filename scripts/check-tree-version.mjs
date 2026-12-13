#!/usr/bin/env node
// check-tree-version.mjs - every place a release states its own version has to
// state the same one.
//
//   node scripts/check-tree-version.mjs <unpacked tree>   exit 0 agree, 1 disagree, 2 could not run
//
// Why this exists: 1.3.61 was cut with package.json and bin/avelrik.js saying
// 1.3.61 while lib/model.avk, README.md, docs/LIMITS.md and
// tests/programs/lib_version.out still said 1.3.58. So `avelrik --version`
// printed one number and a program printing the library version printed
// another, and the suite stayed green: the row that checks that output compares
// it against a .out file carrying the same stale string, so the two agreed with
// each other and not with the release.
//
// A tree is the thing a person downloads, so this runs against the unpacked
// tree, not against the pages. Six places, because six is what a release has:
// package.json, the compiler's --version, the library's LIB_VERSION, the README
// status line, the limits document's title and the expected output of the
// program that prints the library version.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const tree = process.argv[2];
if (!tree) {
  console.error("usage: check-tree-version.mjs <unpacked tree>");
  process.exit(2);
}
const at = (p) => path.join(tree, p);

function read(rel) {
  try {
    return fs.readFileSync(at(rel), "utf8");
  } catch (e) {
    console.error(`check-tree-version: could not run, cannot read ${rel}: ${e.message}`);
    process.exit(2);
  }
}

function grab(rel, re, what) {
  const m = read(rel).match(re);
  if (!m) {
    console.error(`check-tree-version: could not run, ${rel} does not carry ${what} (looked for ${re})`);
    process.exit(2);
  }
  return m[1];
}

const pkg = JSON.parse(read("package.json")).version;
if (!/^\d+\.\d+\.\d+$/.test(pkg || "")) {
  console.error(`check-tree-version: could not run, package.json has no plain version (${JSON.stringify(pkg)})`);
  process.exit(2);
}

let compiler;
try {
  compiler = execFileSync("node", [at("bin/avelrik.js"), "--version"], {
    encoding: "utf8",
    timeout: 60000,
    stdio: ["ignore", "pipe", "pipe"],
  }).trim().split("\n")[0].trim();
} catch (e) {
  console.error(`check-tree-version: could not run, bin/avelrik.js --version failed: ${(e.stderr || e.message).toString().trim().split("\n")[0]}`);
  process.exit(2);
}

const found = [
  ["package.json", pkg],
  ["bin/avelrik.js --version", compiler],
  ["lib/model.avk LIB_VERSION", grab("lib/model.avk", /let LIB_VERSION: str = "([^"]+)"/, "LIB_VERSION")],
  ["README.md status line", grab("README.md", /Status: \*\*v(\d+\.\d+\.\d+)/, "a Status: **v<version>** line")],
  ["docs/LIMITS.md title", grab("docs/LIMITS.md", /^#\s*Limits of v([0-9][0-9.]*)/m, "a '# Limits of v<version>' title")],
  ["tests/programs/lib_version.out", grab("tests/programs/lib_version.out", /^avelrik model ([0-9][0-9.]*)\s*$/m, "an 'avelrik model <version>' line")],
];

const bad = found.filter(([, v]) => v !== pkg);
for (const [where, v] of found) {
  console.log(`  ${v === pkg ? "ok     " : "MISMATCH"} ${where}: ${v}`);
}
if (bad.length) {
  console.error(`check-tree-version: ${bad.length} of ${found.length} places disagree with package.json ${pkg}: ${bad.map(([w]) => w).join(", ")}`);
  console.error("check-tree-version: a tree whose own version strings disagree is not a release; re-cut it.");
  process.exit(1);
}
console.log(`check-tree-version: all ${found.length} places say ${pkg}`);

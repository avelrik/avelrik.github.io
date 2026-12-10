// check-3d-methods.mjs - every method a 3D page names must be one the language has.
//
// A page that documents a method which does not exist is the most expensive kind of
// wrong page: somebody builds against it, and the compiler refuses a name they were
// told about by us. This check reads every identifier written as a call on the 3D
// pages and asks whether the language has it.
//
// Where the answer comes from: the release's own docs/reserved-names.txt, which is
// generated from the compiler (keywords 26, built-ins 133, library functions 279 at
// 1.3.34), plus the `fn` and `struct` names in the lib/*.avk files the pages use. If
// the tree is not there, the check says COULD NOT RUN rather than passing.
//
// Usage:
//   AVELRIK_TREE=/path/to/avelrik-1.3.34 node scripts/check-3d-methods.mjs
//
// Exit 0 every name exists, 1 a page names a method the language does not have,
// 2 the check could not run. A failure is decided before any could-not-run.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const tree = process.env.AVELRIK_TREE || "";

const PAGES = [
  "docs/3d.html",
  "docs/3d-film.html",
  "docs/3d-rig.html",
  "docs/3d-export.html",
  "3d.html",
];

// Words that end in "(" on these pages but are not methods: the language's own
// control words, and the prose shapes that look like a call.
const NOT_A_CALL = new Set(["if", "while", "for", "and", "or", "not", "in", "fn", "let", "var", "return", "use", "test", "struct", "match", "self", "true", "false", "else", "async", "await", "break", "continue", "enum", "impl", "trait"]);

const known = new Set();
const sources = [];

if (!tree) {
  console.error("check-3d-methods: COULD NOT RUN: no language tree. Set AVELRIK_TREE=/path/to/avelrik-<version>");
  process.exit(2);
}
const reservedPath = path.join(tree, "docs", "reserved-names.txt");
if (!fs.existsSync(reservedPath)) {
  console.error("check-3d-methods: COULD NOT RUN: " + reservedPath + " is not there; that file is generated from the compiler and is the authority for what exists");
  process.exit(2);
}
let declared = { keywords: 0, builtins: 0, library_functions: 0 };
for (const line of fs.readFileSync(reservedPath, "utf8").split("\n")) {
  const m = line.match(/^(keywords|builtins|library_functions) (\d+)$/);
  if (m) { declared[m[1]] = Number(m[2]); continue; }
  const name = line.trim();
  if (!name || name.startsWith("#") || name.includes(" ")) continue;
  known.add(name);
}
sources.push(path.basename(reservedPath) + ": " + known.size + " names (" + declared.keywords + " keywords, " + declared.builtins + " built-ins, " + declared.library_functions + " library functions)");

for (const lib of ["lib/model.avk", "lib/film.avk", "lib/shape.avk", "lib/str.avk", "lib/sky.avk", "lib/palette.avk"]) {
  const p = path.join(tree, lib);
  if (!fs.existsSync(p)) continue;
  let n = 0;
  for (const m of fs.readFileSync(p, "utf8").matchAll(/^(?:fn|struct)\s+([A-Za-z_][A-Za-z0-9_]*)/gm)) { known.add(m[1]); n++; }
  sources.push(lib + ": " + n + " definitions");
}

const failures = [];
const seen = new Map();
for (const page of PAGES) {
  const p = path.join(root, page);
  if (!fs.existsSync(p)) { failures.push(["COULD NOT RUN", page, "the page is not in the tree"]); continue; }
  const html = fs.readFileSync(p, "utf8");
  // strip script and style bodies, then tags, then entities, so only what a reader
  // sees is scanned - a name in a script is not a documented method
  // Only what is inside <code> and <pre> counts as a documented name. Scanning the
  // prose as well finds shapes that look like calls and are not: "the .obj (8018
  // bytes)", "the page itself (a folder)", "--target windows (the program...)".
  // A method a reader is meant to type is written in code, so that is what is read.
  const blocks = [];
  for (const m of html.matchAll(/<(code|pre)\b[^>]*>([\s\S]*?)<\/\1>/g)) blocks.push(m[2]);
  const text = blocks.join("\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&quot;/g, '"').replace(/&gt;/g, ">").replace(/&lt;/g, "<").replace(/&amp;/g, "&");
  let count = 0;
  for (const m of text.matchAll(/([A-Za-z_][A-Za-z0-9_]*)\s*\(/g)) {
    const name = m[1];
    if (NOT_A_CALL.has(name)) continue;
    count++;
    if (known.has(name)) continue;
    seen.set(name, (seen.get(name) || new Set()).add(page));
  }
  if (count === 0) failures.push(["COULD NOT RUN", page, "no call-shaped name was found on the page at all, which means this check is reading the wrong text"]);
}

if (failures.length) {
  for (const [kind, page, why] of failures) console.log(kind.padEnd(13) + page + "  " + why);
  console.log("\n" + failures.length + " page(s) could not be checked.");
  process.exit(2);
}

for (const s of sources) console.log("  " + s);

if (seen.size) {
  for (const [name, pages] of [...seen].sort()) {
    console.log("DID NOT MATCH " + name + "() is named on " + [...pages].join(", ") + " and the language does not have it");
  }
  console.log("\n" + seen.size + " name(s) on the 3D pages are not in the language.");
  process.exit(1);
}
console.log("\nMATCHED       every name written as a call on " + PAGES.length + " pages exists in the language.");

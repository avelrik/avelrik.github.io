#!/usr/bin/env node
// Two rules that look like rules and are not.
//
// A JavaScript object literal with the same key twice keeps the last one, silently: check-claims.mjs
// carried four separate "index.html" entries in its allowed-version map, so three of them, including
// the allowance for the version in the structured data, had never applied to anything. A YAML mapping
// with the same key twice does the same, and a workflow that grows a second "steps:" still looks fine
// in review.
//
//   node scripts/check-dup-keys.mjs
//
// Exit 1 on any duplicate, 2 when it cannot run (a file will not parse, or acorn is missing).
import { readFileSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
let acorn;
try {
  acorn = require("acorn");
} catch {
  console.error("check-dup-keys: acorn is not installed, so nothing was parsed: npm install --no-save acorn");
  process.exit(2);
}

const walk = (node, visit, parent = null, key = null) => {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) return node.forEach((n) => walk(n, visit, parent, key));
  if (typeof node.type === "string") visit(node, parent, key);
  for (const [k, v] of Object.entries(node)) {
    if (k === "loc" || k === "range") continue;
    walk(v, visit, node, k);
  }
};

let problems = 0, files = 0;
const sources = [
  ...readdirSync("scripts").filter((f) => f.endsWith(".mjs")).map((f) => `scripts/${f}`),
  ...readdirSync(".").filter((f) => f.endsWith(".mjs")).map((f) => f),
];

for (const file of sources) {
  const text = readFileSync(file, "utf8");
  let ast;
  try {
    ast = acorn.parse(text, { ecmaVersion: "latest", sourceType: "module", locations: true });
  } catch (e) {
    console.error(`check-dup-keys: ${file} does not parse (${e.message}), so its objects were not read`);
    problems++;
    continue;
  }
  files++;
  walk(ast, (node) => {
    if (node.type !== "ObjectExpression") return;
    const seen = new Map();
    for (const p of node.properties) {
      if (p.type !== "Property" || p.computed) continue;
      const name = p.key.type === "Identifier" ? p.key.name : p.key.type === "Literal" ? String(p.key.value) : null;
      if (name === null) continue;
      if (seen.has(name)) {
        console.error(`DUPLICATE KEY  ${file}:${p.loc.start.line}  "${name}" was already set at line ${seen.get(name)} in the same object; only the last one takes effect`);
        problems++;
      } else seen.set(name, p.loc.start.line);
    }
  });
}
console.log(`check-dup-keys: parsed ${files} file(s), ${problems} duplicate key(s)`);
process.exit(problems ? 1 : 0);

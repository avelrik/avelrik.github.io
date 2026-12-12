// check-model-pack.mjs - the pages that describe the model library, against the release.
//
//   node scripts/check-model-pack.mjs /path/to/avelrik-<version>     check
//
// models.html and shelf.html are generated from lib/models by gen-shelf.mjs, and the
// release that is published today does not carry lib/models at all: the pack is being
// rebuilt. Both pages say so, and that sentence is the only thing standing between a
// visitor and a catalogue the release cannot deliver.
//
// Nothing checked that sentence. A release that shipped lib/models again would leave two
// pages saying the library is being rebuilt, and a release that dropped it would leave
// them offering it, with no gate noticing either. So the tree and the pages are compared
// here in both directions: if the tree has the pack, the pages must be its generated
// output and gen-shelf --check must agree with it; if the tree has no pack, both pages
// must say it is being rebuilt.
//
// exit 0  the pages and the tree agree
// exit 1  they disagree
// exit 2  the check could not run (no tree, no pages) - not a pass
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const tree = process.argv[2];
if (!tree || !fs.existsSync(tree)) {
  console.error("check-model-pack: no tree to compare against (pass the unpacked archive)");
  process.exit(2);
}
const PAGES = ["models.html", "shelf.html"];
for (const p of PAGES) {
  if (!fs.existsSync(path.join(root, p))) {
    console.error(`check-model-pack: ${p} is missing from the repo`);
    process.exit(2);
  }
}
const hasPack = fs.existsSync(path.join(tree, "lib", "models"));
const saysRebuilt = (p) => /being rebuilt/i.test(fs.readFileSync(path.join(root, p), "utf8"));
let bad = 0;

if (hasPack) {
  for (const p of PAGES) {
    if (saysRebuilt(p)) {
      console.error(`MISMATCH  ${p} says the model library is being rebuilt, and ${path.basename(tree)}/lib/models is there`);
      bad++;
    }
  }
  const models = path.join(tree, "lib", "models");
  try {
    execFileSync("node", [path.join(root, "scripts", "gen-shelf.mjs"), models, "--check"], { stdio: "pipe" });
    console.log(`MATCHED   ${path.basename(tree)} carries lib/models and the two pages are its generated output`);
  } catch (e) {
    console.error(`MISMATCH  the pages are not what gen-shelf writes from ${models}:\n${(e.stdout || "").toString().trim()}`);
    bad++;
  }
} else {
  for (const p of PAGES) {
    if (!saysRebuilt(p)) {
      console.error(`MISMATCH  ${path.basename(tree)} has no lib/models and ${p} does not say the library is being rebuilt`);
      bad++;
    }
  }
  if (!bad) console.log(`MATCHED   ${path.basename(tree)} has no lib/models and both pages say the library is being rebuilt`);
}
process.exit(bad ? 1 : 0);

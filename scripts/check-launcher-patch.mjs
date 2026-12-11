// check-launcher-patch.mjs - windows/avelrik-launcher.patch must still apply to
// the release the site publishes.
//
// Why this exists: the patch lives in this repo and edits bin/avelrik.js inside
// the language release. Nothing in the language's own suite can see it, so when
// a release changed the lines the patch's context was written against, the patch
// stopped applying and the only thing that noticed was the Windows setup build,
// seven minutes in, on a runner. That is a dependency between two repos that
// fails silently and only at release time. This turns it into a check that runs
// before the push, against the archive the site is about to serve.
//
//   node scripts/check-launcher-patch.mjs /path/to/unpacked/avelrik-<version>
//
// Exit 0 it applies and the result is what the setup expects; 1 it does not
// apply, or it applies and the semantics are missing; 2 the check could not run.
// git apply's own output is printed on failure: it names the hunk and quotes the
// line it was looking for, which is what the next person needs at a bad moment.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const tree = process.argv[2] || process.env.AVELRIK_TREE || "";
if (!tree) {
  console.error("check-launcher-patch: COULD NOT RUN: pass the unpacked release tree, or set AVELRIK_TREE");
  process.exit(2);
}
const src = path.join(tree, "bin", "avelrik.js");
const patch = path.join(root, "windows", "avelrik-launcher.patch");
for (const [what, p] of [["bin/avelrik.js", src], ["windows/avelrik-launcher.patch", patch]]) {
  if (!fs.existsSync(p)) { console.error(`check-launcher-patch: COULD NOT RUN: ${what} is not at ${p}`); process.exit(2); }
}

// Before anything else: a tree that already carries the launcher is not a tree
// this patch can be applied to, and the failure downstream of that is the
// confusing one. Somebody applying the patch twice, or building from a payload
// that was already patched, gets told what is actually true.
const already = fs.readFileSync(src, "utf8");
for (const needle of ["BUNDLED_CC", "javascript backend, because no C compiler was found"]) {
  if (already.includes(needle)) {
    console.error("check-launcher-patch: FAILED: this tree already has the launcher patch applied");
    console.error(`  bin/avelrik.js in ${path.basename(tree)} already contains ${JSON.stringify(needle)}, so it is not the release's own file.`);
    console.error("  Take the patch from a pristine unpacked tarball, not from a payload that has been patched once already.");
    process.exit(1);
  }
}

const started = process.hrtime.bigint();
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "launcher-patch-"));
let out = "";
try {
  // A git repo, because that is where the workflow applies it: inside a repo,
  // git apply reads the patch header, and a patch carrying its own "diff --git"
  // and index lines is skipped as already applied instead of failing. A check
  // that applies the patch outside a repo cannot see that, and this check exists
  // because that exact difference cost a release.
  execFileSync("git", ["init", "-q", "."], { cwd: tmp, stdio: ["ignore", "pipe", "pipe"] });
  fs.mkdirSync(path.join(tmp, "bin"));
  fs.copyFileSync(src, path.join(tmp, "bin", "avelrik.js"));
  try {
    out = execFileSync("git", ["-c", "core.autocrlf=false", "apply", "--verbose", path.relative(tmp, patch) || patch],
      { cwd: tmp, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  } catch (e) {
    console.error("check-launcher-patch: FAILED: windows/avelrik-launcher.patch does not apply to bin/avelrik.js in this release.");
    console.error("The patch's context was written against an older bin/avelrik.js. Re-cut the hunk that failed against this file,");
    console.error("keeping the same change, then prove it by applying the new patch to a pristine copy and comparing the result with the file you built by hand.");
    process.stderr.write((e.stdout || "") + (e.stderr || ""));
    process.exit(1);
  }
  const patched = fs.readFileSync(path.join(tmp, "bin", "avelrik.js"), "utf8");
  const before = fs.readFileSync(src, "utf8");
  if (/Skipped patch/.test(out) || patched === before) {
    console.error("check-launcher-patch: FAILED: git apply skipped the patch and changed nothing.");
    console.error("A patch that carries its own 'diff --git' or 'index' header is treated as already applied inside a repo.");
    console.error("Keep the plain '--- a/...' and '+++ b/...' header the patch has always had.");
    process.stderr.write(out);
    process.exit(1);
  }
  // the three things the setup depends on, named so a re-cut that loses one fails here
  const wanted = [
    ["BUNDLED_CC", "the compiler in the install is looked for first"],
    ["function findCC()", "one place decides which compiler is used"],
    ["javascript backend, because no C compiler was found", "a run that falls back to JavaScript says so"],
    ["native build via ", "a run that builds natively says which compiler it used"],
  ];
  const missing = wanted.filter(([needle]) => !patched.includes(needle));
  if (missing.length) {
    console.error("check-launcher-patch: FAILED: the patch applied but the result is missing what the setup promises:");
    for (const [needle, why] of missing) console.error(`  ${needle} - ${why}`);
    process.exit(1);
  }
  // and it has to still be a file node will load
  try { execFileSync(process.execPath, ["--check", path.join(tmp, "bin", "avelrik.js")], { stdio: ["ignore", "pipe", "pipe"] }); }
  catch (e) { console.error("check-launcher-patch: FAILED: the patched bin/avelrik.js is not valid JavaScript"); process.stderr.write((e.stderr || "")); process.exit(1); }
  const ms = Number(process.hrtime.bigint() - started) / 1e6;
  console.log(`MATCHED       windows/avelrik-launcher.patch applies to ${path.basename(tree)}/bin/avelrik.js, and the result carries the compiler lookup and the backend line (${ms.toFixed(0)} ms)`);
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}

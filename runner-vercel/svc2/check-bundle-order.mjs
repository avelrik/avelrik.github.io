#!/usr/bin/env node
// check-bundle-order.mjs - the deployed bundle carries the worker that is in the tree.
//
//   node svc2/check-bundle-order.mjs [--bundle dist/run.cjs]
//
// run.mjs imports worker-src.txt through esbuild's text loader, and worker-src.txt is
// itself a build of worker.mjs. So the order is worker.mjs -> worker-src.txt -> run.mjs,
// and nothing in the build enforces it: esbuild run.mjs alone and the bundle ships the
// PREVIOUS worker, deploys cleanly, answers /health, and quietly runs the old canvas.
// That failure looks like a successful deploy, so it is checked rather than remembered.
//
//   1. worker-src.txt is not older than worker.mjs  (edited the worker, never rebuilt)
//   2. the bundle embeds worker-src.txt byte for byte  (rebuilt in the wrong order)
//
// Exit 0 both hold, 1 one failed, 2 the check could not run.

import { createHash } from "node:crypto";
import { readFileSync, statSync, existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const argOf = (k, d) => { const i = args.indexOf("--" + k); return i >= 0 && args[i + 1] ? args[i + 1] : d; };
const bundlePath = resolve(argOf("bundle", join(here, "dist/run.cjs")));
const workerPath = join(here, "worker.mjs");
const srcPath = join(here, "worker-src.txt");

const sha = (b) => createHash("sha256").update(b).digest("hex");
let failed = 0;
const report = [];

if (!existsSync(workerPath) || !existsSync(srcPath)) {
  console.error("check-bundle-order: worker.mjs or worker-src.txt is missing; nothing to check");
  process.exit(2);
}
if (!existsSync(bundlePath)) {
  console.error("check-bundle-order: no bundle at " + bundlePath + " - build it first (svc2/build.sh), then check it");
  process.exit(2);
}

const wMt = statSync(workerPath).mtimeMs, sMt = statSync(srcPath).mtimeMs;
if (wMt > sMt) {
  failed++;
  report.push("FAIL stale: worker.mjs is newer than worker-src.txt by " + Math.round((wMt - sMt) / 1000) + "s, so the bundle carries an older worker");
} else {
  report.push("ok   fresh: worker-src.txt is not older than worker.mjs");
}

const srcText = readFileSync(srcPath, "utf8");
const want = sha(Buffer.from(srcText, "utf8"));
const bundle = readFileSync(bundlePath, "utf8");
let found = null, candidates = 0;
const re = /module\.exports = ("(?:[^"\\]|\\.)*")/g;
let m;
while ((m = re.exec(bundle)) !== null) {
  let decoded;
  try { decoded = JSON.parse(m[1]); } catch { continue; }
  if (typeof decoded !== "string" || decoded.length < 1000) continue;
  candidates++;
  if (sha(Buffer.from(decoded, "utf8")) === want) { found = decoded.length; break; }
}
if (found === null) {
  failed++;
  report.push("FAIL embed: no module.exports string in " + bundlePath + " hashes to worker-src.txt (" + candidates + " large literals examined, wanted sha256 " + want.slice(0, 12) + ")");
} else {
  report.push("ok   embed: the bundle carries worker-src.txt exactly, " + found + " bytes, sha256 " + want.slice(0, 12));
}

for (const line of report) console.log(line);
console.log(failed === 0 ? "check-bundle-order: the bundle carries the worker in the tree" : "check-bundle-order: FAILED, do not deploy this bundle");
process.exit(failed === 0 ? 0 : 1);

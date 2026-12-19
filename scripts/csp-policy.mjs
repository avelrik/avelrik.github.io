#!/usr/bin/env node
// csp-policy.mjs - put the site's Content-Security-Policy in every page, and check it.
//
//   node scripts/csp-policy.mjs --report     write the Report-Only tag everywhere
//   node scripts/csp-policy.mjs --enforce    write the enforcing tag everywhere
//   node scripts/csp-policy.mjs --check      exit 1 if a page is missing it or differs
//
// GitHub Pages cannot set response headers, so the policy goes in a meta tag, which
// means every page needs its own copy - a static site with several hand-written pages
// is exactly where one page gets missed. This script is the reason none can be.
//
// The policy is derived from what the site actually loads, listed here so the next
// person can check the list rather than trust it:
//   scripts   none external: every <script> on the site is inline
//   styles    /style.css, plus the inline <style> blocks in play.html and lab.html
//   images    local files, and the PNG the playground receives as data:image/png
//   media     the local films on index.html, 3d.html and film.html
//   connect   the run service, the counters host the pages beacon to, and the lab's two API hosts
//   nothing else: no frames, no objects, no fonts from anywhere, no forms
const POLICY = [
  "default-src 'none'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "media-src 'self'",
  "font-src 'self'",
  "connect-src 'self' https://avelrik-counters.kodeai.workers.dev https://avelrik-run.vercel.app https://avelrik-lab-api.kodeai.workers.dev https://avelrik-lab.netlify.app",
  "form-action 'none'",
  "base-uri 'none'",
  "object-src 'none'",
  "frame-src 'none'",
  "worker-src 'none'",
  "manifest-src 'self'",
].join("; ");

import { readdirSync, readFileSync, writeFileSync, statSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const mode = process.argv.includes("--enforce") ? "enforce" : process.argv.includes("--report") ? "report" : null;
const check = process.argv.includes("--check");
if (!mode && !check) {
  console.error("usage: node scripts/csp-policy.mjs --report | --enforce | --check");
  process.exit(2);
}

const skip = new Set(["node_modules", ".git", "runner-vercel"]);
function pages(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) { if (!skip.has(name)) pages(p, out); continue; }
    if (name.endsWith(".html")) out.push(p);
  }
  return out;
}

const tagFor = (m) =>
  '<meta http-equiv="Content-Security-Policy' + (m === "report" ? "-Report-Only" : "") +
  '" content="' + POLICY + '">';

const files = pages(root).sort();
let bad = 0, skipped = 0, firstTag = null, firstMode = null;
for (const file of files) {
  const rel = file.slice(root.length + 1);
  const html = readFileSync(file, "utf8");
  const existing = /<meta http-equiv="Content-Security-Policy(?:-Report-Only)?"[^>]*>/.exec(html);
  if (check) {
    // the invariant is not "this exact tag" but "every page carries a policy, and they
    // are all the same one" - so a site half switched from report to enforce is a fail
    if (!/<meta charset|<head[^>]*>/i.test(html)) { console.log("NOTE     " + rel + " (no <head>: a stub or a fragment, not a page)"); continue; }
    if (!existing) { bad++; console.log("MISSING  " + rel); continue; }
    if (firstTag === null) { firstTag = existing[0]; firstMode = /Report-Only/.test(existing[0]) ? "report" : "enforce"; }
    else if (existing[0] !== firstTag) { bad++; console.log("DIFFERS  " + rel); }
    continue;
  }
  const tag = tagFor(mode);
  let next;
  if (existing) next = html.replace(existing[0], tag);
  else {
    // straight after the charset declaration, which every page has and which has to
    // stay inside the first 1024 bytes for the browser to honour it
    const m = /<meta charset="[^"]*">\s*\n?/.exec(html) || /<head[^>]*>\s*\n?/i.exec(html);
    if (!m) { skipped++; console.log("SKIP     " + rel + " (a fragment, not a page: left alone)"); continue; }
    next = html.slice(0, m.index + m[0].length) + tag + "\n" + html.slice(m.index + m[0].length);
  }
  if (next !== html) writeFileSync(file, next);
}
if (mode) console.log("csp-policy: " + mode + " tag written into " + (files.length - skipped) + " pages, " + skipped + " fragments skipped" + (bad ? ", " + bad + " FAILED" : ""));
if (check) console.log(bad === 0 ? "csp-policy: every page carries the same policy (" + firstMode + ")" : "csp-policy: " + bad + " of " + files.length + " pages do not carry it");
process.exit(bad === 0 ? 0 : 1);

#!/usr/bin/env node
// check-build-targets.mjs - every target build.html offers has to be a target
// the run service will actually build.
//
//   node scripts/check-build-targets.mjs [page]     exit 0 accepted, 1 refused, 2 could not run
//
// Why this exists: until 13 December 2026 check-claims compared build.html's
// radio values against the page_build() quoted in built-with/site-generator.txt,
// on the belief that the quote was the generator that produced the page. No such
// generator was ever written: build.html has always been hand-written, and the
// quote was a snapshot of a program that did not exist. The control passed for
// months because the two lists happened to agree, and went red the moment the
// page gained "windows" and "android" at 12:07 on 13 December. A control whose
// source is imaginary is not a control, so it was retired and this replaces it
// against something real: the service the page posts to.
//
// The service answers with two lists, and both are read live rather than typed
// here:
//   - /health limits.targets, the targets /compile and /run accept;
//   - the build queue's own refusal, "target must be one of ...", which is the
//     only place the queue states what it builds. The probe is a rejected
//     request: it enqueues nothing.
// A page target is accepted if it is in either list. "png" is the one name that
// has to be mapped: the page builds it with /run, whose target is called "page".
// That mapping is written down here, with its reason, because it is the only
// place the page's vocabulary and the service's differ.
import fs from "node:fs";
import path from "node:path";

const RUNNER = "https://avelrik-run.vercel.app";
const page = process.argv[2] || "build.html";
const MAP = { png: { to: "page", why: "the page builds the picture with /run, whose target is called page" } };

function die(msg) {
  console.error(`check-build-targets: could not run, ${msg}`);
  process.exit(2);
}

let html;
try {
  html = fs.readFileSync(path.resolve(page), "utf8");
} catch (e) {
  die(`cannot read ${page}: ${e.message}`);
}
const offered = [...html.matchAll(/name="build-target" value="([^"]+)"/g)].map((m) => m[1]);
// A target can be on the page and not offered: the two that need a build machine are disabled while
// that machine cannot be reached (14 December). Disabled is not absent, so it is printed: a target that
// comes back to life, or one that goes quiet without anyone deciding, shows up in this line either way.
const disabled = [...html.matchAll(/name="build-target" value="([^"]+)"[^>]*\bdisabled\b/g)].map((m) => m[1]);
if (!offered.length) die(`${page} offers no name="build-target" values, so there is nothing to compare`);

async function getJson(url, init) {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), 20000);
  try {
    const r = await fetch(url, { ...init, signal: ac.signal });
    const text = await r.text();
    try {
      return { status: r.status, body: JSON.parse(text) };
    } catch {
      return { status: r.status, body: null, text };
    }
  } finally {
    clearTimeout(t);
  }
}

let health;
try {
  health = await getJson(`${RUNNER}/health`);
} catch (e) {
  die(`the run service's /health did not answer: ${e.message}`);
}
const compileTargets = health.body?.limits?.targets;
if (!Array.isArray(compileTargets) || !compileTargets.length) {
  die(`/health did not list limits.targets (got ${JSON.stringify(health.body?.limits?.targets)})`);
}

// The queue states its targets only when it refuses one. This is a request it
// rejects, so nothing is built and nothing is queued.
let buildTargets;
try {
  const probe = await getJson(`${RUNNER}/build`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ code: "print(1)", target: "__avelrik_check_probe__" }),
  });
  const msg = probe.body?.error || probe.text || "";
  const m = msg.match(/target must be one of ([^"]+)/i);
  if (!m) die(`the build queue no longer states its targets in a refusal (it said: ${JSON.stringify(msg).slice(0, 160)})`);
  buildTargets = m[1].split(",").map((s) => s.trim()).filter(Boolean);
} catch (e) {
  die(`the build queue's /build did not answer: ${e.message}`);
}

const accepted = new Set([...compileTargets, ...buildTargets]);
const refused = [];
for (const t of offered) {
  const mapped = MAP[t];
  const name = mapped ? mapped.to : t;
  const ok = accepted.has(name);
  const where = ok ? (compileTargets.includes(name) ? "/compile, /run" : "/build queue") : "neither";
  console.log(`  ${ok ? "ok      " : "REFUSED "} ${t.padEnd(8)} -> ${name.padEnd(6)} ${where}${mapped ? ` (${mapped.why})` : ""}`);
  if (!ok) refused.push(t);
}
console.log(`check-build-targets: ${disabled.length ? `${disabled.join(", ")} on the page but disabled (not offered)` : "every target on the page is offered"}`);
console.log(`check-build-targets: the page offers ${offered.length}; the service builds ${compileTargets.join(", ")} on /compile and /run, and ${buildTargets.join(", ")} on the build queue`);
if (refused.length) {
  console.error(`check-build-targets: the page offers ${refused.join(", ")}, which the service will not build. Fix the page or the service, not this check.`);
  process.exit(1);
}
console.log(`check-build-targets: every target ${page} offers is one the service accepts`);

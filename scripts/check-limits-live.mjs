// check-limits-live.mjs - the limits on api.html, against the runner that serves them.
//
//   node scripts/check-limits-live.mjs            check and print one line per probe
//   RUNNER=https://... node scripts/check-limits-live.mjs   point it somewhere else
//
// limits.json is a dated hand probe: the largest value the runner accepted and the
// smallest it refused, one program on each side, measured on 10 December 2026. api.html
// and for-ai.txt carry those numbers and a visitor reads them as what the runner does
// now. A release cannot make them wrong; the runner can, and then the site publishes a
// stale limit as fact with nothing noticing.
//
// So this compares rather than re-measures. It asks /health what the service says its
// limits are, then runs the same brackets limits.json records, and it FAILS on any
// difference. It never writes limits.json: a changed limit is a decision for a person,
// who has to say whether the service really moved or had a bad day.
//
// exit 0  every declared limit and every measured bracket matches limits.json
// exit 1  something differs, and the difference is printed
// exit 2  the runner could not be reached, or /health did not answer ok - not a pass
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const limits = JSON.parse(fs.readFileSync(path.join(root, "limits.json"), "utf8"));
const runner = (process.env.RUNNER || limits.runner).replace(/\/+$/, "");
// The site whose front page names the runner version. SITE exists so the comparison can be shown
// failing without editing the live page: point it at a copy that says a different number.
const site = (process.env.SITE || "https://avelrik.github.io").replace(/\/+$/, "");
const L = limits.limits;

let differs = 0;
const ok = (what, detail) => console.log(`MATCHED  ${what}${detail ? ": " + detail : ""}`);
const bad = (what, detail) => { differs++; console.log(`DIFFERS  ${what}: ${detail}`); };

async function run(code) {
  const res = await fetch(`${runner}/run`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ code, format: "json" }),
    signal: AbortSignal.timeout(120000),
  });
  let body = {};
  try { body = await res.json(); } catch {}
  return { status: res.status, body };
}

// 1. the runner is up, and what it declares is what the pages publish
let health;
try {
  const res = await fetch(`${runner}/health`, { signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`/health answered HTTP ${res.status}`);
  health = await res.json();
} catch (e) {
  console.error(`check-limits-live: cannot reach ${runner}: ${e.message}`);
  process.exit(2);
}
if (health.status !== "ok") {
  console.error(`check-limits-live: ${runner}/health reports status ${JSON.stringify(health.status)}`);
  process.exit(2);
}
ok("the runner answers /health", `${health.service} ${health.service_version}, engine ${health.avelrik}`);

// The pages are read as they are served, and Pages takes a minute or two to serve a push. Without this
// wait the check compares the runner against the PREVIOUS deploy: on 14 December a push that corrected
// two pages went red at 06:51:40Z while this same check run by hand passed at 06:52:37Z against the same
// URL, and the run's issue said it could not run because the served pages still carried the old
// sentence. So: wait until what is served is what is checked out, then compare. PAGES_WAIT_SECONDS=0
// turns the wait off, for a site that is not built from this checkout.
const pagesWait = Number(process.env.PAGES_WAIT_SECONDS ?? 300);
const sha = (text) => crypto.createHash("sha256").update(text, "utf8").digest("hex");
for (const file of ["index.html", "examples.html", "download.html", "site-version.txt"]) {
  let local = null;
  try {
    local = fs.readFileSync(path.join(root, file), "utf8");
  } catch {
    console.error(`check-limits-live: ${file} is not in this checkout, so the served copy cannot be compared with it`);
    process.exit(2);
  }
  const deadline = Date.now() + pagesWait * 1000;
  let served = null;
  for (;;) {
    try {
      const res = await fetch(`${site}/${file}`, { signal: AbortSignal.timeout(20000) });
      served = res.ok ? await res.text() : null;
    } catch {
      served = null;
    }
    if (served !== null && sha(served) === sha(local)) break;
    if (Date.now() >= deadline) {
      console.error(
        `check-limits-live: ${site}/${file} still does not serve this checkout's copy after ${pagesWait}s, ` +
          `so the comparison would read the previous deploy and is not run`
      );
      process.exit(2);
    }
    await new Promise((r) => setTimeout(r, 5000));
  }
}
ok("the pages served are the pages in this checkout", `${site} matches index.html, examples.html and site-version.txt`);

// The front page tells a visitor which version the browser runner is on, so nobody believes he is
// running the release the setup carries when he is not. That number is a live fact about a separate
// deploy, so it is compared here instead of trusted: the runner moving without the page moving is a
// page that lies about which compiler a visitor's program runs on.
// Every page that tells a visitor which compiler the browser runner is on. One sentence, the same
// words, compared against /health on each page that carries it, so the day the runner moves every
// page that has to change is named in one line.
const live = String(health.avelrik || "").split("+")[0];
// The sentence comes in two forms, and both are true statements about a different day:
//   "That runner is on 1.X.Y, the same release the setup carries"  - when they are the same
//   "That runner is on 1.X.Y while the setup carries 1.Z.W"        - when they are not
// Both are compared, number by number, against /health and site-version.txt. A third form
// this check does not know is STALE, not a failure: the page may be right and the check
// behind it, and the two must not look the same in the log.
const SAME = /That runner is on (1\.\d+\.\d+), the same release the setup carries/;
const GAP = /That runner is on (1\.\d+\.\d+) (?:while|and) the setup carries (1\.\d+\.\d+)/;
const claims = [];
const stale = [];
for (const page of ["/", "/examples.html", "/download.html"]) {
  let text = "";
  try {
    text = await (await fetch(`${site}${page}`, { signal: AbortSignal.timeout(20000) })).text();
  } catch (e) {
    console.error(`check-limits-live: cannot read ${site}${page} to compare the runner version it names: ${e.message}`);
    process.exit(2);
  }
  const same = SAME.exec(text);
  const gap = GAP.exec(text);
  if (same) {
    claims.push({ page, runner: same[1], setup: same[1], same: true });
  } else if (gap) {
    claims.push({ page, runner: gap[1], setup: gap[2], same: false });
  } else if (/That runner is on/.test(text)) {
    // the page still makes the claim, in words this check does not know
    stale.push(page);
  } else {
    bad(`${page} says which version the browser runner is on`,
      `the page carries no sentence saying which compiler a visitor's program runs on: that claim is what this check exists to compare`);
  }
}

// site-version.txt is the other half of the claim: what the setup carries.
let setupVersion = "";
try {
  setupVersion = (await (await fetch(`${site}/site-version.txt`, { signal: AbortSignal.timeout(20000) })).text()).trim();
} catch (e) {
  console.error(`check-limits-live: cannot read ${site}/site-version.txt to compare the setup with the runner: ${e.message}`);
  process.exit(2);
}
if (!setupVersion) {
  console.error(`check-limits-live: ${site}/site-version.txt is empty, so the setup-versus-runner sentence cannot be checked`);
  process.exit(2);
}

for (const c of claims) {
  c.runner === live
    ? ok(`${c.page} names the runner's version`, `the page says ${c.runner}, /health says ${live}`)
    : bad(`${c.page} names the runner's version`, `the page says ${c.runner}, /health says ${live}: the page is behind the runner, or the runner moved and the page did not`);
  c.setup === setupVersion
    ? ok(`${c.page} names the setup's version`, `the page says ${c.setup}, site-version.txt says ${setupVersion}`)
    : bad(`${c.page} names the setup's version`, `the page says ${c.setup}, site-version.txt says ${setupVersion}: the release moved and the sentence did not`);
  if (c.same && live !== setupVersion) {
    bad(`${c.page} says the runner and the setup are the same release`,
      `the setup carries ${setupVersion}, the runner is on ${live}: rewrite that sentence to name the gap`);
  }
  if (!c.same && live === setupVersion) {
    bad(`${c.page} names a gap that is not there`,
      `the page says the runner is on ${c.runner} while the setup carries ${c.setup}, and both are ${live}: rewrite that sentence`);
  }
}

if (stale.length) {
  console.error(
    `check-limits-live: STALE CHECK, not a failure: ${stale.join(", ")} carries a runner-version sentence in words this check does not know, ` +
    "so it cannot compare the numbers in it. Update the SAME and GAP patterns in scripts/check-limits-live.mjs. Nothing here says the page is wrong."
  );
  process.exit(2);
}
if (claims.length === 0) {
  console.error("check-limits-live: no page carries a runner-version sentence in either known form, so the runner-versus-setup comparison cannot run");
  process.exit(2);
}

const declared = health.limits || {};
const same = (name, mine, theirs) => (mine === theirs ? ok(`${name} declared`) : bad(`${name} declared`, `limits.json says ${mine}, /health says ${theirs}`));
same("source_bytes", L.source_bytes.value, declared.source_bytes);
same("run_ms", L.run_ms.value, declared.run_ms);
same("stdout_bytes", L.stdout_bytes.value, declared.stdout_bytes);
same("body_bytes", L.body_bytes.value, declared.body_bytes);
same("memory_mb", L.memory_mb.value, Math.round((declared.memory_bytes || 0) / (1024 * 1024)));
const declaredCanvas = String(declared.canvas || "").replace(/,/g, "");
if (declaredCanvas && !declaredCanvas.includes(String(L.canvas_pixels.value))) {
  bad("canvas_pixels declared", `/health says "${declared.canvas}", limits.json says ${L.canvas_pixels.value} pixels`);
} else if (declaredCanvas) {
  ok("canvas_pixels declared", declared.canvas);
}

// 2. the brackets, one program on each side, exactly as limits.json records them
try {
  const pad = (n) => "print(1)\n" + "#".repeat(n - "print(1)\n".length);
  const a = await run(pad(L.source_bytes.accepted));
  const r = await run(pad(L.source_bytes.refused));
  if (a.status === 200 && a.body.ok && String(a.body.stdout).trim() === "1") ok("source_bytes accepted side", `${L.source_bytes.accepted} bytes ran`);
  else bad("source_bytes accepted side", `${L.source_bytes.accepted} bytes did not run: HTTP ${a.status} ${a.body.error || ""}`);
  if (r.status === 400 && (r.body.error || "").includes(L.source_bytes.refusal)) ok("source_bytes refused side", `${L.source_bytes.refused} bytes refused with the recorded message`);
  else bad("source_bytes refused side", `${L.source_bytes.refused} bytes: HTTP ${r.status} ${r.body.error || "no error"}`);

  const build = (n) => `var s: str = "x"\nwhile len(s) < 65536 { s = s + s }\nprint(substr(s, 0, ${n - 1}))\n`;
  const sa = await run(build(L.stdout_bytes.value));
  const sr = await run(build(L.stdout_bytes.value + 1));
  if (sa.status === 200 && (sa.body.stdout || "").length === L.stdout_bytes.value) ok("stdout_bytes accepted side", `${L.stdout_bytes.value} bytes printed`);
  else bad("stdout_bytes accepted side", `expected ${L.stdout_bytes.value} bytes, got ${(sa.body.stdout || "").length} (HTTP ${sa.status})`);
  if ((sr.body.error || "").includes(L.stdout_bytes.refusal)) ok("stdout_bytes refused side", `${L.stdout_bytes.value + 1} bytes refused with the recorded message`);
  else bad("stdout_bytes refused side", `${L.stdout_bytes.value + 1} bytes: ${sr.body.error || "no error"}`);

  const draw = (w, h) => `canvas(${w}, ${h})\nfill("red")\nrect(0.0, 0.0, 10.0, 10.0)\n`;
  const ca = await run(draw(1600, 1250));
  const cr = await run(draw(1600, 1251));
  if (ca.status === 200 && ca.body.ok) ok("canvas accepted side", "1600x1250 drew");
  else bad("canvas accepted side", `1600x1250: HTTP ${ca.status} ${ca.body.error || ""}`);
  if ((cr.body.error || "").includes("over the limit: at most 1600x1600 and 2000000 pixels")) ok("canvas refused side", "1600x1251 refused with the recorded message");
  else bad("canvas refused side", `1600x1251: ${cr.body.error || "no error"}`);

  const grow = (n) => `var a: [int] = []\nvar i: int = 0\nwhile i < ${n} { push(a, i)\ni = i + 1 }\nprint(len(a))\n`;
  const ma = await run(grow(L.memory_mb.survived_ints));
  const mr = await run(grow(L.memory_mb.died_ints));
  if (ma.status === 200 && String(ma.body.stdout).trim() === String(L.memory_mb.survived_ints)) ok("memory accepted side", `${L.memory_mb.survived_ints} ints survived`);
  else bad("memory accepted side", `${L.memory_mb.survived_ints} ints: HTTP ${ma.status} ${ma.body.error || ma.body.stdout || ""}`);
  if ((mr.body.error || "").includes("out of memory") && (mr.body.error || "").includes(`${L.memory_mb.value} MB`)) ok("memory refused side", `${L.memory_mb.died_ints} ints died with the recorded message`);
  else bad("memory refused side", `${L.memory_mb.died_ints} ints: ${mr.body.error || "no error"}`);

  // The accepted side of body_bytes cannot be probed: the source cap binds first, which is
  // what limits.json's own note says. Only the refused side is a bracket here.
  const base = JSON.stringify({ code: "print(1)\n", format: "json" });
  const body = JSON.stringify({ code: "print(1)\n" + "#".repeat(L.body_bytes.refused - base.length), format: "json" });
  const res = await fetch(`${runner}/run`, { method: "POST", headers: { "Content-Type": "application/json" }, body, signal: AbortSignal.timeout(30000) });
  let br = {}; try { br = await res.json(); } catch {}
  if (body.length === L.body_bytes.refused && res.status === 400 && (br.error || "").includes(L.body_bytes.refusal)) ok("body_bytes refused side", `${body.length} bytes refused with the recorded message`);
  else bad("body_bytes refused side", `sent ${body.length} bytes, HTTP ${res.status}, ${br.error || "no error"}`);
} catch (e) {
  console.error(`check-limits-live: a probe could not complete: ${e.message}`);
  process.exit(2);
}

// 3. the sentence the playground quotes from the runner. It is a claim about what the
// runner answers, written in the page's own words, and nothing compared the two: the
// message can be reworded by the service and the page would keep quoting the old one.
try {
  const page = fs.readFileSync(path.join(root, "playground.html"), "utf8");
  const m = /does not: the runner's backend answers <code>([^<]+)<\/code>/.exec(page);
  if (!m) {
    bad("the playground's record() sentence", "playground.html no longer carries the sentence this probe checks");
  } else {
    const quoted = m[1];
    const res = await run("record(4)\n");
    const said = String(res.body.error || "").replace(/^program\.avk: line \d+: /, "");
    if (said === quoted) ok("the playground's record() sentence", `the runner still answers "${quoted}"`);
    else bad("the playground's record() sentence", `the page quotes "${quoted}" and the runner answers "${said}"`);
  }
} catch (e) {
  console.error(`check-limits-live: the playground probe could not complete: ${e.message}`);
  process.exit(2);
}

console.log(differs
  ? `check-limits-live: ${differs} difference(s) from limits.json. Do not edit limits.json to match: decide first whether the service really moved.`
  : "check-limits-live: every declared limit and every measured bracket matches limits.json");
process.exit(differs ? 1 : 0);

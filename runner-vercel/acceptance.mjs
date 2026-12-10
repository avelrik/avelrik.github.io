// The acceptance set for a deploy of the runner service, as a check rather than a list
// someone reads while tired.
//
//   node acceptance.mjs --base https://avelrik-run.vercel.app --version 1.3.31
//
// Three verdicts, and they are not interchangeable:
//   PASS      the response was read and it was right
//   FAIL      the response was read and it was wrong
//   NOT RUN   the check could not be performed, with the reason
//
// Exit 1 if anything FAILed, even when something else could not run. Exit 2 if
// nothing failed but something could not run. Exit 0 only when every check passed.
//
// Why the HTTP status is not evidence: the live 1.3.20 service answers 200 with
// {"ok":false} for a program that does not compile. A check that reads the status
// code alone calls a broken compiler healthy. Every program check below reads the
// body.

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf("--" + name);
  return i === -1 ? fallback : args[i + 1];
};
const BASE = (opt("base", "https://avelrik-run.vercel.app")).replace(/\/+$/, "");
const WANT = opt("version", null);
// A preview deployment is behind Vercel Authentication, so its URL answers 401 to a
// plain request. Pass --bypass <secret> to add the project's automation bypass to each
// request. The secret is never stored here: it is read from the command line or from
// the environment at the moment of the run.
const BYPASS = opt("bypass", process.env.VERCEL_AUTOMATION_BYPASS_SECRET || null);
// The public service is reachable because the project's Vercel Authentication is set to
// all_except_custom_domains. If that ever changes to cover every domain, every run link
// on the site starts returning a login page while the service itself stays healthy and
// every other check here keeps passing. This one request is the only thing that notices.
const PROD = (opt("prod", "https://avelrik-run.vercel.app")).replace(/\/+$/, "");

const results = [];
const record = (name, verdict, detail) => {
  results.push({ name, verdict, detail });
  console.log(`${verdict.padEnd(7)} ${name}${detail ? " — " + detail : ""}`);
};

async function get(path, init) {
  let url = BASE + path;
  if (BYPASS) url += (path.includes("?") ? "&" : "?") + "x-vercel-protection-bypass=" + encodeURIComponent(BYPASS);
  const res = await fetch(url, { redirect: "manual", ...init });
  const text = await res.text();
  return { status: res.status, headers: res.headers, text };
}

function json(text) {
  try { return JSON.parse(text); } catch { return null; }
}

// /health, and the version it reports
async function checkHealth() {
  let r;
  try { r = await get("/health"); } catch (e) { return record("health", "NOT RUN", "request failed: " + e.message); }
  const body = json(r.text);
  if (!body) return record("health", "FAIL", "body is not JSON: " + r.text.slice(0, 120));
  if (!WANT) return record("health", "NOT RUN", `service reports ${body.version}, no --version given to compare`);
  if (body.version !== WANT) return record("health", "FAIL", `service reports ${body.version}, expected ${WANT}`);
  record("health", "PASS", `version ${body.version}`);
}

// A compile failure: ok:false, and the error carries the program name and a line.
async function checkCompileError() {
  let r;
  try {
    r = await get("/run", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code: "print(nope)" }) });
  } catch (e) { return record("compile error carries name and line", "NOT RUN", "request failed: " + e.message); }
  const body = json(r.text);
  if (!body) return record("compile error carries name and line", "FAIL", "body is not JSON: " + r.text.slice(0, 120));
  // The status is asserted as part of the contract, not because 200 is right. A
  // compile failure should be a 4xx one day; until it is, this pins the current
  // behaviour so that a change to it is noticed rather than silently absorbed by
  // checks that only read the body. When it does change, change this line and the
  // note in SERVICE-CONTRACT.md in the same commit.
  if (r.status !== 200) {
    return record("compile error carries name and line", "FAIL",
      `status ${r.status}; this service answers 200 for a compile failure, so either the status changed or something upstream is failing. Body was ${r.text.slice(0, 160)}`);
  }
  if (body.ok !== false) return record("compile error carries name and line", "FAIL", `ok is ${JSON.stringify(body.ok)}, expected false; a program that does not compile must not report success`);
  const err = String(body.error || "");
  const names = (err.match(/program\.avk/g) || []).length;
  const hasLine = /\bline \d+/.test(err);
  if (names !== 1 || !hasLine) {
    const nameVerdict = names === 0 ? "MISSING" : names === 1 ? "present once" : `present ${names} times, which is one too many`;
    return record("compile error carries name and line", "FAIL",
      `error is ${JSON.stringify(err)}; program.avk ${nameVerdict}, line number ${hasLine ? "present" : "MISSING"} (HTTP ${r.status} is not evidence either way)`);
  }
  record("compile error carries name and line", "PASS", JSON.stringify(err));
}

// A runtime failure: same shape of requirement, and only meaningful if the program
// actually reaches the runtime.
async function checkRuntimeError() {
  // Probed against the live 1.3.20 service on 10 Dec 2026: this program reaches the
  // runtime error and answers "runtime error at line 2: index 5 out of range (length 3)".
  // The earlier probe here, print(xs[5]) inside a main(), ran cleanly and so tested
  // nothing, which is why it is written down.
  const code = "let a: [int] = [1, 2, 3]\nprint(str(a[5]))";
  let r;
  try {
    r = await get("/run", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code }) });
  } catch (e) { return record("runtime error carries name and line", "NOT RUN", "request failed: " + e.message); }
  const body = json(r.text);
  if (!body) return record("runtime error carries name and line", "FAIL", "body is not JSON: " + r.text.slice(0, 120));
  if (body.ok === true) return record("runtime error carries name and line", "NOT RUN", "the probe program ran without error, so nothing was tested; the probe needs a program that fails at run time");
  const err = String(body.error || "");
  const names = (err.match(/program\.avk/g) || []).length;
  const hasLine = /\bline \d+/.test(err);
  if (names !== 1 || !hasLine) {
    const nameVerdict = names === 0 ? "MISSING" : names === 1 ? "present once" : `present ${names} times, which is one too many`;
    return record("runtime error carries name and line", "FAIL",
      `error is ${JSON.stringify(err)}; program.avk ${nameVerdict}, line number ${hasLine ? "present" : "MISSING"}`);
  }
  record("runtime error carries name and line", "PASS", JSON.stringify(err));
}

// The routes that must still answer. A route that answers with JSON is alive; what it
// says is not this check's business.
async function checkRoute(name, path, wantStatus) {
  let r;
  try { r = await get(path); } catch (e) { return record(name, "NOT RUN", "request failed: " + e.message); }
  if (r.status !== wantStatus) return record(name, "FAIL", `status ${r.status}, expected ${wantStatus}`);
  record(name, "PASS", `status ${r.status}, ${r.text.length} bytes`);
}

// A plain request to the public service, with no bypass and no credentials, must return
// the health payload. A 401, a 302 to a login, or an HTML body all mean the site's run
// links are broken for visitors.
async function checkPubliclyReachable() {
  let res;
  try {
    res = await fetch(PROD + "/health", { redirect: "manual" });
  } catch (e) {
    return record("public service answers without authentication", "NOT RUN", "request failed: " + e.message);
  }
  const text = await res.text();
  if (res.status === 401 || res.status === 403) {
    return record("public service answers without authentication", "FAIL",
      `${PROD}/health answered ${res.status}: the public service is now behind authentication, and every run link on the site will show a login page`);
  }
  if (res.status >= 300 && res.status < 400) {
    return record("public service answers without authentication", "FAIL",
      `${PROD}/health answered ${res.status} to ${res.headers.get("location") || "nowhere"}: the public service is redirecting, which it should never do`);
  }
  if (res.status !== 200) return record("public service answers without authentication", "FAIL", `${PROD}/health answered ${res.status}`);
  const body = json(text);
  if (!body || typeof body.version !== "string") {
    return record("public service answers without authentication", "FAIL",
      `${PROD}/health answered 200 but not with the health payload: ${text.slice(0, 120)}`);
  }
  record("public service answers without authentication", "PASS", `${PROD}/health answered 200, version ${body.version}, with no credentials`);
}

async function checkDownload() {
  let r;
  try { r = await get("/download/setup"); } catch (e) { return record("download/setup redirects", "NOT RUN", "request failed: " + e.message); }
  if (r.status !== 302) return record("download/setup redirects", "FAIL", `status ${r.status}, expected 302`);
  const loc = r.headers.get("location") || "";
  if (!loc) return record("download/setup redirects", "FAIL", "302 with no location header");
  record("download/setup redirects", "PASS", loc);
}

// /save must refuse an empty body with the field it wants, which proves the route is
// wired and not a 404.
async function checkSave() {
  let r;
  try { r = await get("/save", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" }); } catch (e) { return record("save answers with its own error", "NOT RUN", "request failed: " + e.message); }
  const body = json(r.text);
  if (!body) return record("save answers with its own error", "FAIL", "body is not JSON: " + r.text.slice(0, 120));
  if (body.ok !== false || !/field named code/.test(String(body.error || ""))) {
    return record("save answers with its own error", "FAIL", `expected ok:false and an error naming the code field, got ${r.text.slice(0, 160)}`);
  }
  record("save answers with its own error", "PASS");
}

console.log(`base ${BASE}${WANT ? ", expecting " + WANT : ""}\n`);
await checkHealth();
await checkCompileError();
await checkRuntimeError();
await checkRoute("/users answers", "/users?format=json", 200);
await checkRoute("/stats answers", "/stats?format=json", 200);
await checkRoute("/errors answers", "/errors?format=json", 200);
await checkSave();
await checkPubliclyReachable();
await checkDownload();

const failed = results.filter((r) => r.verdict === "FAIL");
const notRun = results.filter((r) => r.verdict === "NOT RUN");
console.log(`\n${results.length - failed.length - notRun.length} passed, ${failed.length} failed, ${notRun.length} not run`);
if (failed.length) {
  console.log("VERDICT: FAIL");
  process.exit(1);
}
if (notRun.length) {
  console.log("VERDICT: NOT RUN — " + notRun.map((r) => r.name + " (" + r.detail + ")").join("; "));
  process.exit(2);
}
console.log("VERDICT: PASS");

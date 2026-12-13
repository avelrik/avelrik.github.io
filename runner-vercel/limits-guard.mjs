#!/usr/bin/env node
// Avelrik run service: the limits guard.
//
// Every check below asserts the exact refusal the service must give. A generic
// failure does not pass: if a check gets a 500, a timeout, an empty body or a
// different message, it fails and says what it got. That is the point - a guard
// that accepts any error cannot tell a removed limit from a broken service.
//
// No secrets, no dependencies, nothing written anywhere. Run it from anywhere:
//
//   node avelrik-limits-guard.mjs
//   node avelrik-limits-guard.mjs --base https://avelrik-run.vercel.app
//
// Exit code 0 means every limit refused what it should refuse. Exit code 1 means
// at least one did not, and the line that failed says which.

const args = process.argv.slice(2);
const baseArg = args.indexOf("--base");
const BASE = (baseArg >= 0 ? args[baseArg + 1] : "https://avelrik-run.vercel.app").replace(/\/+$/, "");

let failures = 0;
let passes = 0;

function ok(name, detail) {
  passes++;
  console.log("PASS  " + name + (detail ? "  (" + detail + ")" : ""));
}
function bad(name, got) {
  failures++;
  console.log("FAIL  " + name + "\n      got: " + got);
}
function head(s) {
  return String(s === undefined ? "" : s).replace(/\s+/g, " ").slice(0, 220);
}

// every check gets the same shape: run it, then say whether the answer is the
// refusal we expect, and print what came back when it is not
async function check(name, expectStatus, expectText, run) {
  let res;
  try {
    res = await run();
  } catch (e) {
    bad(name, "request threw: " + head(e && e.message));
    return null;
  }
  const bodyText = res.text;
  let parsed = null;
  try {
    parsed = JSON.parse(bodyText);
  } catch (e) {
    /* not JSON is a failure unless the check wants text */
  }
  const errText = parsed && typeof parsed.error === "string" ? parsed.error : bodyText;
  const problems = [];
  if (expectStatus !== null && res.status !== expectStatus) problems.push("status " + res.status + " not " + expectStatus);
  if (expectText && !String(errText).includes(expectText)) problems.push("message does not contain " + JSON.stringify(expectText));
  if (problems.length) {
    bad(name, problems.join("; ") + " | status " + res.status + " | " + head(errText));
  } else {
    ok(name, "status " + res.status + ", " + head(errText));
  }
  return parsed;
}

async function post(path, body, ms) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), ms || 60000);
  try {
    const r = await fetch(BASE + path, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: typeof body === "string" ? body : JSON.stringify(body),
      signal: ctl.signal,
    });
    return { status: r.status, text: await r.text() };
  } finally {
    clearTimeout(timer);
  }
}

async function get(path) {
  const r = await fetch(BASE + path);
  return { status: r.status, text: await r.text() };
}

async function main() {
  console.log("Avelrik limits guard against " + BASE + "\n");

  // the declared numbers, read from the service itself, so a changed limit shows
  // up here rather than only in a document
  let limits = null;
  await check("/health answers and declares the limits", 200, '"limits"', async () => {
    const r = await get("/health");
    try {
      limits = JSON.parse(r.text).limits || null;
    } catch (e) {
      /* the check below reports the body */
    }
    return r;
  });
  if (limits) {
    const want = { source_bytes: 65536, run_ms: 30000, body_bytes: 262144, files: 8, file_bytes: 8388608 };
    const wrong = Object.entries(want).filter(([k, v]) => limits[k] !== v);
    if (wrong.length) bad("declared limits are the ones this guard tests", wrong.map(([k, v]) => k + " is " + limits[k] + " not " + v).join(", "));
    else ok("declared limits are the ones this guard tests", Object.keys(want).join(", "));
  }

  // 1. request body cap
  const big = JSON.stringify({ code: "print(1)\n", target: "page", pad: "x".repeat(300000) });
  await check("request body over 262144 bytes is refused", 400, "the request body is over 262144 bytes", () => post("/run", big, 30000));

  // 2. source cap
  let src = "# pad\n";
  for (let i = 0; i < 8000; i++) src += "print(" + i + ")\n";
  await check("program over 65536 bytes is refused", 400, "the limit is 65536 bytes of source", () =>
    post("/run", { code: src, target: "page" }, 40000)
  );

  // 3. canvas cap
  await check("canvas over 1600x1600 is refused", 200, "canvas 2000x2000 is over the limit: at most 1600x1600 and 2000000 pixels", () =>
    post("/run", { code: "canvas(2000,2000)\nclear()\n", target: "page" }, 40000)
  );

  // 4. file cap: the runner keeps 8 files, and says so by number
  let save = "use model\n\nfor i in 1..131 {\n  clear_frame(16, 16, 0, 0, 0)\n  save_frame(\"f\" + str(i) + \".png\")\n}\n";
  const files = await check("saving more than 8 files is refused", 200, "tried to save more than 8 files", () =>
    post("/run", { code: save, target: "page" }, 60000)
  );
  if (files) {
    const n = Array.isArray(files.files) ? files.files.length : -1;
    if (n === 8) ok("exactly 8 files came back with the refusal", n + " files");
    else bad("exactly 8 files came back with the refusal", n + " files");
  }

  // 5. wall-clock cap. This one takes the full 30 seconds on purpose: a limit
  // that only shows up under a real long run is worth the wait.
  const t0 = Date.now();
  await check("a program that never ends is stopped at 30000 ms", 200, "time limit reached: the program was still running after 30000 ms", () =>
    post("/run", { code: "var i: int = 0\nwhile true {\n  i = i + 1\n}\n", target: "page" }, 75000)
  );
  const secs = Math.round((Date.now() - t0) / 1000);
  if (secs >= 25 && secs <= 45) ok("the stop happened at the wall clock, not earlier", secs + " s");
  else bad("the stop happened at the wall clock, not earlier", secs + " s");

  // 6. the host boundary: what a program can ask the machine for. Every file,
  // media and AI call is refused on this backend, which is the boundary a
  // stranger's program actually meets.
  await check("a file read is refused on this backend", 200, "'file_read' is native-only", () =>
    post("/run", { code: 'print(file_read("http://example.com/x"))\n', target: "page" }, 40000)
  );
  await check("an AI host call is refused on this backend", 200, "ai_image (media/file call) is not supported by the wasm backend yet", () =>
    post("/run", { code: 'use model\n\nvar ok: bool = ai_image("a red cube", "http://example.com/out.png")\nprint(str(ok))\n', target: "page" }, 60000)
  );

  // 7. the kill switch: nobody without the token can throw it, and the switch
  // reports its own state. Flipping it is not this guard's business - it takes a
  // live service down - so this checks the refusal and the reported state.
  await check("the kill switch refuses a caller without the token", 401, "the control token is wrong", () =>
    post("/control", { off: true, reason: "limits guard probe" }, 30000)
  );
  const health = await get("/health");
  let off = null;
  try {
    off = JSON.parse(health.text).off;
  } catch (e) {
    /* reported below */
  }
  if (off && off.on === false) ok("the switch reports itself as on (service running)", "off.on false");
  else bad("the switch reports itself as on (service running)", JSON.stringify(off));

  console.log("\n" + passes + " passed, " + failures + " failed");
  if (failures) {
    console.log("A limit that does not refuse what it should is a limit that is not there.");
    process.exit(1);
  }
  console.log("Every limit refused what it should. This is the state to quote.");
}

main().catch((e) => {
  console.error("the guard itself broke: " + (e && e.stack ? e.stack : e));
  process.exit(1);
});

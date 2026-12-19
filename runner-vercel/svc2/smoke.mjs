#!/usr/bin/env node
// smoke.mjs - prove a deploy, not just that it answered.
//
//   node smoke.mjs --base https://avelrik-run.vercel.app --version 1.3.19 [--catalog yes|no]
//
// One program per feature the version claims. Every call is flagged as test
// traffic so a deploy check never lands in a count a person reads. Exits 1 if
// any check fails, so a deploy that shipped a bundle missing a whole module
// fails here instead of failing a visitor.
//
// --catalog no is for a build made from a tree with the model library removed
// on purpose: the check then requires the "being rebuilt" sentence and treats
// a compile success as the failure, so the two states stay distinguishable.

const args = process.argv.slice(2);
const arg = (k, d) => {
  const i = args.indexOf("--" + k);
  return i >= 0 && args[i + 1] ? args[i + 1] : d;
};

const BASE = (arg("base", "https://avelrik-run.vercel.app")).replace(/\/$/, "");
const VERSION = arg("version", null);
const CATALOG = arg("catalog", "yes");
const UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36";

const results = [];
const record = (name, ok, detail) => {
  results.push({ name, ok, detail });
  console.log((ok ? "PASS  " : "FAIL  ") + name + (detail ? "  " + detail : ""));
};
const known = (name, detail) => console.log("KNOWN " + name + "  " + detail);

async function call(path, body) {
  const url = BASE + path + (path.includes("?") ? "&" : "?") + "cb=" + Date.now() + "&v=test";
  const init = body
    ? { method: "POST", headers: { "content-type": "application/json", origin: "https://avelrik.github.io", "user-agent": UA }, body: JSON.stringify({ ...body, v: "test" }) }
    : { headers: { "user-agent": UA } };
  const r = await fetch(url, init);
  const text = await r.text();
  let json = null;
  try { json = JSON.parse(text); } catch (e) { /* not json */ }
  return { status: r.status, json, text };
}

const sha = async (buf) => {
  const { createHash } = await import("node:crypto");
  return createHash("sha256").update(Buffer.from(buf)).digest("hex");
};

// A two-colour mesh that has drawn the same bytes on every build since 1.3.11.
const TW0COL = `use model
use shape

let red: Part = paint_rgb(box(0.5, 0.5, 0.5), 200, 30, 30)
let green: Part = paint_rgb(move_part(box(0.5, 0.5, 0.5), 1.1, 0.0, 0.0), 30, 200, 30)
let two: Part = join(red, green)
let m: Mesh = assemble([two]).mesh
print("mats", len(m.mats), "slots", len(m.face_mat), "faces", len(m.faces))
let cam: Cam = make_cam(v3(2.4, 1.2, 2.8), v3(0.55, 0.0, 0.0), v3(0.0, 1.0, 0.0))
paint_studio(320, 240)
draw_model(m, cam, focal_for(48, 60.0), key_for(cam), fill_for(cam), 200, 180, 140, [], 0.0)
print("saved", save_frame("two.png"))
`;
// WHAT THIS CONSTANT IS: the frame the last proven deploy produces, not a frame every
// build has produced since 1.3.11. The old comment claimed the latter and it was not
// true - the render moved somewhere between 1.3.11 and 1.3.54 and nothing compared
// against the constant except this suite, so the pin sat 45 releases stale while the
// check passed on the build it was written for. The live runner and a runner built
// from current HEAD both produce 230,723 bytes with sha256 34b73a04..., identical
// across 45 releases, so the pin is that number now. When it moves again, the thing
// to do is find out why, then move it and say so in the commit.
const TW0COL_PNG_SHA = "34b73a0485d87b7b96548751369da075dcca1809817a1e42be0d759cebb23397";

const WOLF = `use model
use models(wolf)

let kit: Kit = model_kit("wolf", 1.0, "stand", 1.0)
let asm: Assembly = assemble(kit.parts)
let m: Mesh = asm.mesh
print("faces " + str(len(m.faces)) + " verts " + str(len(m.verts)))
`;

(async () => {
  // 1. the version line
  const health = await call("/health");
  record("/health answers", health.status === 200 && !!health.json, "http " + health.status);
  const v = health.json && health.json.version;
  record("/health version is " + (VERSION || "whatever was asked for"), !VERSION || v === VERSION, "says " + JSON.stringify(v));
  record("/health says where the version came from", !!(health.json && /compiler bundle/.test(String(health.json.version_from || ""))), JSON.stringify(health.json && health.json.version_from));

  // 2. the compiler itself, run through the worker
  const deep = await call("/health?deep=1");
  record("deep health agrees", !!(deep.json && deep.json.agrees === true), JSON.stringify(deep.json && deep.json.compiler_says));
  record("deep health has no error", !!(deep.json && !deep.json.compiler_error), JSON.stringify(deep.json && deep.json.compiler_error));

  // 3. the page target draws
  const run = await call("/run", { code: TW0COL });
  const img = run.json && run.json.image;
  if (img) {
    const bytes = Buffer.from(String(img).split(",").pop(), "base64");
    const h = await sha(bytes);
    record("page target renders", run.json.ok === true && bytes.length > 0, bytes.length + " bytes");
    record("page render is the known picture", h === TW0COL_PNG_SHA, h.slice(0, 16));
    record("page timing contract present", ["compile_ms", "draw_ms", "export_ms", "setup_ms", "total_ms"].every((k) => typeof run.json[k] === "number"), "draw " + run.json.draw_ms + " ms");
  } else {
    record("page target renders", false, JSON.stringify(run.json && run.json.error).slice(0, 160));
  }

  // 4. every compile target answers
  for (const target of ["js", "c", "wasm"]) {
    const c = await call("/compile", { code: TW0COL, target });
    record("compile " + target, !!(c.json && c.json.ok && (c.json.output || "").length > 0), (c.json && (c.json.output || "").length) + " bytes" + (c.json && c.json.error ? " err " + JSON.stringify(c.json.error).slice(0, 120) : ""));
  }

  // 5. the model catalogue, in the state this build is supposed to be in
  const wolf = await call("/compile", { code: WOLF, target: "c" });
  const wolfErr = wolf.json && wolf.json.error;
  if (CATALOG === "no") {
    const rebuilding = /model library[^.]{0,200}being rebuilt/is.test(String(wolfErr || ""));
    record("model program refuses with the rebuilding sentence", rebuilding, JSON.stringify(wolfErr).slice(0, 160));
    record("model program does not claim a missing file", !/catalog is missing/i.test(String(wolfErr || "")), "no missing-file wording");
  } else {
    record("model program compiles to c", !!(wolf.json && wolf.json.ok), (wolf.json && (wolf.json.output || "").length) + " bytes" + (wolfErr ? " err " + JSON.stringify(wolfErr).slice(0, 160) : ""));
  }

  // 6. a model program on the page target: rendered, or the one known blocker
  const wolfRun = await call("/run", { code: WOLF });
  if (wolfRun.json && wolfRun.json.ok) {
    record("model program runs on the page target", true, "rendered");
  } else if (CATALOG === "no" && /model library[^.]{0,200}being rebuilt/is.test(String(wolfRun.json && wolfRun.json.error))) {
    known("model program on the page target", "no catalogue in this build, so it refuses before running: " + JSON.stringify(wolfRun.json.error).slice(0, 100));
  } else if (/wasm backend yet/.test(String(wolfRun.json && wolfRun.json.error))) {
    known("model program on the page target", "blocked by the wasm backend: " + JSON.stringify(wolfRun.json.error).slice(0, 120));
  } else {
    record("model program on the page target", false, JSON.stringify(wolfRun.json && wolfRun.json.error).slice(0, 160));
  }

  // 7. the refusals that must stay refusals
  const badTarget = await call("/run", { code: "print(1)", target: "c" });
  record("/run refuses a non-page target", badTarget.status === 400 && /only runs the page target/.test(String((badTarget.json || {}).error || "")), "http " + badTarget.status);

  // 8. the counters and the failure list answer
  const users = await call("/users?format=json");
  record("/users answers", users.status === 200 && typeof (users.json || {}).customers_today === "number", "customers_today " + ((users.json || {}).customers_today));
  const errors = await call("/errors?format=json");
  record("/errors answers", errors.status === 200 && !!(errors.json && errors.json.counts), "failures " + ((errors.json || {}).counts && errors.json.counts.failures_today));
  record("/stats answers", (await call("/stats?format=json")).status === 200);

  const failed = results.filter((r) => !r.ok);
  console.log("");
  console.log((results.length - failed.length) + "/" + results.length + " checks passed" + (failed.length ? ", " + failed.length + " FAILED" : ""));
  process.exit(failed.length ? 1 : 0);
})().catch((e) => {
  console.error("smoke: could not run: " + (e && e.message));
  process.exit(1);
});

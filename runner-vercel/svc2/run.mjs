// Avelrik run service: POST /run, POST /save, GET /run/<id>, GET /health.
//
// A program is compiled to WebAssembly and run inside this isolate's worker
// thread. It never becomes a process: the module's only outside contact is the
// set of functions the host hands it (print, alloc, canvas). No network, no
// filesystem, no clock beyond Date.now, no imports of its own.
import { Worker } from "node:worker_threads";
import workerSource from "./worker-src.txt";

// the compiler reads lib/ and runtime/ from here; the worker thread inherits it
if (!process.env.AVELRIK_HOME) process.env.AVELRIK_HOME = __dirname;
import path from "node:path";
import crypto from "node:crypto";
import zlib from "node:zlib";
import { putText, getText, putBytes, getBytes, listText, storeName, storeError, storeLast, storeSelftest } from "./store.mjs";

const SERVICE_VERSION = "1.0.0";
import VERSION_TEXT from "./version.txt";
// The version the runner reports is read out of the compiler bundle it actually
// loads, not typed here. A number in a constant is how a service ends up telling
// people 1.2.3 while running something else.
const AVELRIK_VERSION = String(VERSION_TEXT || "").trim() || "unknown";


const LIMITS = {
  source_bytes: 64 * 1024,
  run_ms: Number(process.env.AVELRIK_RUN_MS || 8000),
  // compile_ms stays the default ceiling so nothing that reads it has to change
  compile_ms: 15000,
  // A C compile of a 2,000-face model took 14,988 ms on this host against a
  // 15,000 ms ceiling: that is not a limit, it is a coincidence waiting to run
  // out. The ceiling is what a legitimate heavy program may take; it is set on
  // the heaviest thing the library ships rather than on the last measurement.
  compile_ms_by_target: {
    page: 15000,
    js: 15000,
    wasm: 30000,
    c: Number(process.env.AVELRIK_COMPILE_C_MS || 60000),
  },
  // ---------------------------------------------------------------- the rule
  // Every limit in this block either cites the measurement that produced it, or
  // says it is a guess. measured_on says which host and which compiler produced
  // the numbers; it does not make the numbers right.
  //
  // A cap with no measurement behind it is a bug waiting for a user to find it.
  // That is not a theory: image_bytes and file_bytes sat at 3 MB and 4 MB because
  // a comment in api/index.js claimed a 4.5 MB response ceiling, and both were
  // refusing pictures this host serves whole (a 5,469,333 byte PNG downloads
  // intact; a 7.3 MB JSON response comes back entire). The ceiling had never been
  // measured. The same shape has bitten this project three times in one evening:
  // a hostname remembered instead of listed, a version typed instead of read, and
  // a megapixel figure generalised from one program.
  //
  // So when a number here changes: write down what you ran, on which host, and
  // what came back, next to the number. If you could not measure it, write that
  // it is a guess and why it is set where it is.
  // The guard is a different thing from the ceiling. The ceiling says how long
  // heavy work may take; the guard says the request still has to end with an
  // answer. It stops a compiler that keeps producing text, which no timeout on
  // a program run would ever catch.
  compile_output_bytes: Number(process.env.AVELRIK_COMPILE_OUTPUT_BYTES || 8 * 1024 * 1024),
  request_guard_ms: Number(process.env.AVELRIK_GUARD_MS || 90000),
  targets: ["page", "js", "c", "wasm"],
  stdout_bytes: 64 * 1024,
  memory_bytes: 1024 * 1024 * 1024,
  // measured on this runner, not estimated, and not generalised from one program:
  // a bare clear and a lit mesh are different allocations at the same size, so the
  // numbers below are the worked examples, and the budget line is the rule.
  memory_guide: "One program gets 1024 MB for the whole run, geometry included: the mesh counts against the budget before a single pixel is painted, and a frame costs more the more is in it. Measured on this runner: a bare clear_frame at every canvas size the runner allows, 800x800 in 0.65 s, 1200x1200 in 1.5 s, 1600x1600 in 2.2 s. A lit mesh is the expensive case: one full paint of the horse program from built-with at 1350x1350 fits, in 2.4 s, and writes the same .obj at every size, but that program's twelve-frame preview set runs out of memory on its third big frame. A picture comes back inline up to 8 MB, and a saved file is served up to 8 MB.",
  memory_note: "the budget is 1024 MB for the whole run, geometry included, and a frame costs more the more is in it. On this runner a bare clear fits at every canvas size allowed, and one full paint of the horse at 1350 fits, but a twelve-frame set of big previews does not. Paint fewer or smaller frames, or send less geometry.",
  // which host and which compiler measured the numbers in this block: a limits
  // page that does not say so teaches the wrong lesson twice
  measured_on: {
    host: "Vercel serverless, Hobby Fluid compute, 2 GB function",
    compiler: AVELRIK_VERSION,
    measured: "2026-12-09",
  },
  frames: 120,
  canvas: "1600x1600 and 2,000,000 pixels",
  image_bytes: Number(process.env.AVELRIK_IMAGE_BYTES || 4 * 1024 * 1024),
  requests_per_minute_per_ip: 30,
  requests_per_minute_per_ip_get: 120,
  requests_per_minute_per_instance: 240,
  body_bytes: Number(process.env.AVELRIK_BODY_BYTES || 256 * 1024),
  // files a program saved: served from here, once, briefly, and not above this
  files: 8,
  // the host serves a function response of up to 4.5 MB; a 5.4 MB picture was
  // being refused by our own cap before the host ever saw it, so the cap sits
  // just under what the host allows and the host is tested, not assumed
  file_bytes: 8 * 1024 * 1024,
  file_ttl_ms: 15 * 60 * 1000,
};

// the same GET routes on paths without "run" in them, for a tool whose policy
// blocks that segment. Additions only: every existing link keeps working.
const RUN_PATHS = new Set(["/run", "/p", "/img", "/api", "/r", "/.netlify/functions/run"]);
// /build and /b are the old name for /compile, kept so nothing that already
// learned the old URL breaks
const COMPILE_PATHS = new Set(["/compile", "/build", "/b"]);
const ID_PATH = /^\/(?:run|p|img|api|r)\/([0-9a-zA-Z]+?)(\.png|\.json|\.txt)?$/;

// the page is on GitHub Pages and this API is somewhere else, so the browser
// has to be told that exactly one origin may call it
const ALLOWED_ORIGIN = "https://avelrik.github.io";
const CORS = {
  "access-control-allow-origin": ALLOWED_ORIGIN,
  "access-control-allow-methods": "POST, OPTIONS",
  "access-control-allow-headers": "content-type",
  "access-control-max-age": "86400",
  vary: "origin",
};

// ---------------------------------------------------------------- responses
function json(status, obj) {
  return {
    statusCode: status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...CORS },
    body: JSON.stringify(obj),
  };
}

function text(status, body) {
  return {
    statusCode: status,
    headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store", ...CORS },
    body,
  };
}

function pngResponse(bytes) {
  return {
    statusCode: 200,
    headers: {
      "content-type": "image/png",
      "cache-control": "public, max-age=31536000, immutable",
      "content-length": String(bytes.length),
      ...CORS,
    },
    body: Buffer.from(bytes).toString("base64"),
    isBase64Encoded: true,
  };
}

// ---------------------------------------------------------------- rate limit
const buckets = new Map();
let instanceBucket = { n: 0, reset: 0 };

function clientIp(event) {
  const h = event.headers || {};
  const xff = h["x-forwarded-for"] || h["X-Forwarded-For"];
  if (xff) return String(xff).split(",")[0].trim();
  return (event.requestContext && event.requestContext.identity && event.requestContext.identity.sourceIp) || "unknown";
}

function rateLimited(ip) {
  const now = Date.now();
  if (now > instanceBucket.reset) instanceBucket = { n: 0, reset: now + 60000 };
  if (++instanceBucket.n > LIMITS.requests_per_minute_per_instance) {
    return "this server is handling too many runs right now; try again in a minute";
  }
  let b = buckets.get(ip);
  if (!b || now > b.reset) {
    b = { n: 0, reset: now + 60000 };
    buckets.set(ip, b);
    if (buckets.size > 5000) {
      for (const [k, v] of buckets) if (now > v.reset) buckets.delete(k);
    }
  }
  if (++b.n > LIMITS.requests_per_minute_per_ip) {
    return "rate limit: at most " + LIMITS.requests_per_minute_per_ip + " requests a minute from one address";
  }
  return null;
}

// ---------------------------------------------------------------- the runner
let worker = null;
let nextId = 0;
let chain = Promise.resolve();
const pending = new Map();

function spawn() {
  const w = new Worker(workerSource, {
    eval: true,
    resourceLimits: { maxOldGenerationSizeMb: 384, maxYoungGenerationSizeMb: 32, stackSizeMb: 4 },
  });
  w.on("message", (m) => {
    const p = pending.get(m.id);
    if (!p) return;
    pending.delete(m.id);
    clearTimeout(p.timer);
    p.resolve(m);
  });
  const failOwn = (e) => {
    for (const [id, p] of pending) {
      if (p.w !== w) continue;
      clearTimeout(p.timer);
      pending.delete(id);
      p.reject(e);
    }
    if (worker === w) worker = null;
  };
  w.on("error", failOwn);
  w.on("exit", () => failOwn(new Error("the runner stopped")));
  w.unref();
  return w;
}

function ensure() {
  if (!worker) worker = spawn();
  return worker;
}

function onWorker(payload, maxMs, onStart) {
  return new Promise((resolve, reject) => {
    const w = ensure();
    if (onStart) onStart();
    const id = ++nextId;
    const timer = setTimeout(() => {
      pending.delete(id);
      if (worker === w) worker = null;
      w.terminate().catch(() => {});
      reject(
        Object.assign(new Error("time limit reached: the program was still running after " + maxMs + " ms, so it was stopped"), {
          timedOut: true,
        })
      );
    }, maxMs + 1500);
    pending.set(id, { resolve, reject, timer, w });
    w.postMessage({ id, ...payload, maxMs });
  });
}

// one job at a time per instance
function inLine(payload, maxMs, onStart) {
  const job = chain.then(
    () => onWorker(payload, maxMs, onStart),
    () => onWorker(payload, maxMs, onStart)
  );
  chain = job.then(
    () => {},
    () => {}
  );
  return job;
}

function runJob(code, maxMs = LIMITS.run_ms) {
  return inLine({ kind: "run", code }, maxMs);
}

// compile only: the same compiler, no run, the program's own output text back
function compileJob(code, target) {
  const ceiling = LIMITS.compile_ms_by_target[target] || LIMITS.compile_ms;
  // one compile at a time per instance, so a request can spend its first seconds
  // waiting for the one in front of it. That wait is not the compiler's fault and
  // must never be reported as one.
  const queuedAt = Date.now();
  let startedAt = null;
  const job = inLine({ kind: "compile", code, target }, ceiling, () => { startedAt = Date.now(); });
  let guard = null;
  const stop = new Promise((resolve) => {
    guard = setTimeout(() => {
      if (worker) { worker.terminate().catch(() => {}); worker = null; }
      const waited = Math.round((Date.now() - queuedAt) / 1000);
      resolve({
        output: "",
        error: startedAt
          ? "the compiler was stopped after " + Math.round(LIMITS.request_guard_ms / 1000) + " s without finishing: this program is too heavy for the hosted runner. The command line has no such limit."
          : "this request waited " + waited + " s behind other compiles and had not started when the " + Math.round(LIMITS.request_guard_ms / 1000) + " s limit ran out: the runner is busy, not broken. Nothing was compiled; try again in a moment.",
        compileMs: 0,
      });
    }, LIMITS.request_guard_ms);
  });
  const done = Promise.race([job, stop]).finally(() => { if (guard) clearTimeout(guard); });
  // how long it stood in line, said out loud, because a person who waits should
  // be able to see that they waited rather than think the compiler is slow
  return done.then((r) => ({ ...r, queueMs: (startedAt || Date.now()) - queuedAt }));
}

// ---------------------------------------------------------------- helpers
function readBody(event) {
  const raw = event.body ? (event.isBase64Encoded ? Buffer.from(event.body, "base64").toString("utf8") : event.body) : "";
  return raw;
}

function badRequest(what) {
  return json(400, { ok: false, image: null, stdout: "", error: what, width: 0, height: 0, compile_ms: 0 });
}

function checkCode(code) {
  if (typeof code !== "string") return "the request needs a JSON body with a string field named code";
  if (!code.trim()) return "code is empty";
  const bytes = Buffer.byteLength(code, "utf8");
  if (bytes > LIMITS.source_bytes) {
    return "the program is " + bytes + " bytes; the limit is " + LIMITS.source_bytes + " bytes of source";
  }
  return null;
}

function result(result) {
  let error = result.error ? honestError(result.error) : null;
  if (error && /out of memory/i.test(String(error))) {
    error = String(error) + " What that means here: " + LIMITS.memory_note;
  }
  let image = null;
  if (result.png && result.png.length) {
    if (result.png.length > LIMITS.image_bytes) {
      return { ok: false, image: null, stdout: result.stdout || "", error: "the picture is " + result.png.length + " bytes, over the " + LIMITS.image_bytes + " byte limit; draw smaller", width: result.width || 0, height: result.height || 0, compile_ms: result.compileMs || 0 };
    }
    image = Buffer.from(result.png).toString("base64");
  }
  return {
    ok: !error,
    image,
    stdout: result.stdout || "",
    // A warning is the compiler telling the writer something the program does not do.
    // The CLI has always printed these; a host that only compiles dropped them, so a
    // visitor who wrote `fn main` got an empty result box and no explanation. Present
    // only when there is one, so an older client sees exactly the shape it saw before.
    ...(Array.isArray(result.warnings) && result.warnings.length ? { warnings: result.warnings } : {}),
    error,
    width: result.width || 0,
    height: result.height || 0,
    ...(typeof result.compileMs === "number" ? { compile_ms: result.compileMs } : {}),
    ...(typeof result.drawMs === "number" ? { draw_ms: result.drawMs } : {}),
    ...(typeof result.exportMs === "number" ? { export_ms: result.exportMs } : {}),
    ...(typeof result.setupMs === "number" ? { setup_ms: result.setupMs } : {}),
    ...(typeof result.totalMs === "number" ? { total_ms: result.totalMs } : {}),
    ...(typeof result.exit_code === "number" ? { exit_code: result.exit_code } : {}),
    ...(result.mesh ? { mesh: result.mesh } : {}),
    ...(result.colors ? { colors: result.colors } : {}),

  };
}

function describe(result, id) {
  const lines = [];
  if (result.error) lines.push(result.error);
  else lines.push("ok: the program ran");
  if (Array.isArray(result.warnings) && result.warnings.length) {
    lines.push("");
    for (const w of result.warnings) lines.push("warning: " + String(w.msg || w) + (w.line ? " (line " + w.line + ")" : ""));
  }
  if (result.stdout) {
    lines.push("");
    lines.push("stdout:");
    lines.push(result.stdout.replace(/\n$/, ""));
  } else if (!result.error) {
    lines.push("(it printed nothing)");
  }
  if (id) lines.push("", "picture: /run/" + id + ".png");
  return lines.join("\n") + "\n";
}

function originOf(event) {
  const h = event.headers || {};
  const host = h.host || h.Host || "avelrik-run.netlify.app";
  const proto = h["x-forwarded-proto"] || (/^(localhost|127\.)/.test(host) ? "http" : "https");
  return proto + "://" + host;
}

// ---------------------------------------------------------------- routes
// A program can write files, and a person may want them. Each one is kept under
// a random token for fifteen minutes and served from here: no listing, no
// guessing, nothing that outlives the run it came from. Too big is refused out
// loud in the response rather than truncated into a file that looks broken.
async function publishFiles(list) {
  const out = [];
  for (let i = 0; i < list.length; i++) {
    const f = list[i] || {};
    const size = f.size || (f.bytes ? f.bytes.length : 0);
    const entry = { name: f.name || "file", bytes: size, kind: f.kind || "file" };
    if (i >= LIMITS.files) {
      entry.refused = "at most " + LIMITS.files + " saved files per run are served";
      await logFileEvent("refused", { name: entry.name, bytes: size, why: "more files than the cap" });
      out.push(entry);
      continue;
    }
    if (!f.bytes || !size) {
      entry.refused = "the runner did not receive any bytes for this file";
      out.push(entry);
      continue;
    }
    if (size > LIMITS.file_bytes) {
      entry.refused = "the file is " + size + " bytes; saved files are served up to " + LIMITS.file_bytes + " bytes";
      await logFileEvent("refused", { name: entry.name, bytes: size, why: "over the size cap" });
      out.push(entry);
      continue;
    }
    try {
      const token = crypto.randomBytes(12).toString("hex");
      const at = Date.now();
      const rec = { name: String(f.name || "file"), at, exp: at + LIMITS.file_ttl_ms, b64: Buffer.from(f.bytes).toString("base64") };
      await putText("file:" + token, JSON.stringify(rec));
      entry.url = "/files/" + token;
      entry.expires_at = new Date(rec.exp).toISOString();
    } catch (e) {
      entry.refused = "the runner could not keep this file: " + String(e.message || e);
    }
    out.push(entry);
  }
  return out;
}

async function logFileEvent(kind, extra) {
  const rec = { kind, at: new Date().toISOString(), ...(extra || {}) };
  try { await putText(recordKey("fev:", rec.at), JSON.stringify(rec)); } catch (e) { /* a lost counter is not a lost file */ }
}

async function handleFile(event, token) {
  if (!/^[0-9a-f]{16,32}$/.test(token)) return json(404, { error: "no such file" });
  let rec = null;
  try {
    const raw = await getText("file:" + token);
    rec = raw ? JSON.parse(raw) : null;
  } catch (e) {
    return json(500, { error: "the store could not be read: " + String(e.message || e) });
  }
  if (!rec) {
    await logFileEvent("unknown");
    return json(404, { error: "no such file; a saved file link lasts 15 minutes after the run" });
  }
  if (Date.now() > rec.exp) {
    await logFileEvent("expired", { age_ms: Date.now() - rec.exp, name: rec.name });
    return json(410, { error: "this file link expired: saved files are kept for 15 minutes. Run the program again for a fresh one." });
  }
  await logFileEvent("served", { name: rec.name, bytes: Buffer.byteLength(rec.b64, "base64") });
  const bytes = Buffer.from(rec.b64, "base64");
  const name = String(rec.name).replace(/["\\\r\n]/g, "");
  return {
    statusCode: 200,
    headers: {
      ...CORS,
      "content-type": "application/octet-stream",
      "content-disposition": 'attachment; filename="' + name + '"',
      "content-length": String(bytes.length),
      "cache-control": "no-store",
    },
    body: bytes,
    isBase64Encoded: false,
  };
}

// /run runs a page program and returns the frame it drew. It has never built
// another target, and until now a caller asking for one got a picture back with
// nothing to say it had been answered the wrong question. A wrong answer that
// looks like success is worse than a refusal, so say which endpoint does that.
function wrongRunTarget(asked) {
  return (
    "run only runs the page target: it compiles the program, runs it and returns the frame it drew. " +
    "For " + JSON.stringify(String(asked)) + " you want the text the compiler produced, so send the same program to POST /compile with " +
    '"target": "' + String(asked) + '" instead. Nothing was run.'
  );
}

async function handleRun(event, body, query) {
  let data;
  try {
    data = JSON.parse(body || "{}");
  } catch (e) {
    return badRequest("the body is not JSON: " + String(e.message || e));
  }
  if (data && data.target !== undefined && data.target !== null && String(data.target) !== "page") {
    return json(400, {
      ok: false,
      image: null,
      stdout: "",
      width: 0,
      height: 0,
      compile_ms: 0,
      error: wrongRunTarget(data.target),
    });
  }
  const problem = checkCode(data && data.code);
  if (problem) return badRequest(problem);
  let res;
  try {
    res = await runJob(data.code);
  } catch (e) {
    const failed = { ok: false, image: null, stdout: "", error: String(e.message || e), width: 0, height: 0, compile_ms: 0 };
    await recordRun(event, query, data, { kind: "run", ok: false, compiled: false, error: failed.error });
    return json(200, failed);
  }
  const out = result(res);
  if (res.files && res.files.length) out.files = await publishFiles(res.files);
  await recordRun(event, query, data, {
    kind: "run",
    ok: out.ok,
    // a compile error is the difference between "tried it" and "got it working"
    compiled: !/^line \d+:/.test(String(out.error || "")),
    target: "page",
    error: out.error,
    ms: {
      ...(typeof out.compile_ms === "number" ? { compile_ms: out.compile_ms } : {}),
      ...(typeof out.draw_ms === "number" ? { draw_ms: out.draw_ms } : {}),
      ...(typeof out.export_ms === "number" ? { export_ms: out.export_ms } : {}),
      ...(typeof out.setup_ms === "number" ? { setup_ms: out.setup_ms } : {}),
      ...(typeof out.total_ms === "number" ? { total_ms: out.total_ms } : {}),
    },
  });
  return json(200, out);
}

async function handleSave(event, body, query) {
  let data;
  try {
    data = JSON.parse(body || "{}");
  } catch (e) {
    return badRequest("the body is not JSON: " + String(e.message || e));
  }
  const problem = checkCode(data && data.code);
  if (problem) return badRequest(problem);
  const id = crypto.randomBytes(5).toString("hex");
  let res;
  try {
    res = await runJob(data.code);
  } catch (e) {
    res = { stdout: "", error: String(e.message || e), png: null };
  }
  try {
    await putText("code:" + id, data.code);
    if (res.png && res.png.length) await putBytes("png:" + id, res.png);
    await putText("meta:" + id, JSON.stringify({ stdout: res.stdout || "", error: res.error || null, width: res.width || 0, height: res.height || 0 }));
  } catch (e) {
    return json(500, { id: null, url: null, stdout: res.stdout || "", error: "the program ran but could not be saved: " + String(e.message || e) });
  }
  const out = result(res);
  await recordRun(event, query, data, { kind: "save", ok: out.ok, compiled: !/^line \d+:/.test(String(out.error || "")), error: out.error, ms: {} });
  return json(200, {
    id,
    url: originOf(event) + "/run/" + id,
    png_url: originOf(event) + "/run/" + id + ".png",
    stdout: out.stdout,
    error: out.error,
    ...(out.width ? { width: out.width, height: out.height } : {}),
  });
}

async function handleById(event, id, query) {
  if (!/^[0-9a-f]{4,32}$/.test(id)) return json(404, { error: "no program with that id", image: null, stdout: "" });
  let code = null;
  try {
    code = await getText("code:" + id);
  } catch (e) {
    return json(500, { error: "the store could not be read: " + String(e.message || e) });
  }
  if (code === null || code === undefined) {
    return json(404, { error: "no program with that id", image: null, stdout: "" });
  }
  let res = null;
  try {
    const cached = await getBytes("png:" + id);
    if (cached && cached.length) {
      let meta = {};
      try { meta = JSON.parse((await getText("meta:" + id)) || "{}"); } catch (e) { meta = {}; }
      res = { png: cached, stdout: meta.stdout || "", error: meta.error || null, width: meta.width, height: meta.height };
    }
  } catch (e) {
    res = null;
  }
  if (!res) {
    try {
      res = await runJob(code);
      if (res.png && res.png.length) {
        try { await putBytes("png:" + id, res.png); } catch (e) { /* the picture is still returned */ }
      }
    } catch (e) {
      res = { stdout: "", error: String(e.message || e), png: null };
    }
  }
  const wantText = query.get("text") === "1" || query.get("format") === "text";
  const wantJson = query.get("format") === "json";
  const out = result(res);
  if (wantText) return text(200, describe(out, id));
  if (wantJson) return json(200, { id, ...out });
  if (out.image) return pngResponse(Buffer.from(out.image, "base64"));
  if (out.error) {
    return json(200, {
      id,
      image: null,
      stdout: out.stdout,
      error: out.error,
      hint: "add ?text=1 for a plain-text report, or ?format=json for this JSON",
    });
  }
  return json(200, { id, image: null, stdout: out.stdout, error: null, hint: "the program drew nothing: call canvas(w, h) to make a picture" });
}

// a person iterating by hand opens the same link over and over: the GET side
// gets a wider limit than the POST side, which is the one that costs a run
const getBucket = new Map();
function rateLimitedGet(ip) {
  const now = Date.now();
  let b = getBucket.get(ip);
  if (!b || now > b.reset) { b = { n: 0, reset: now + 60000 }; getBucket.set(ip, b); }
  if (++b.n > LIMITS.requests_per_minute_per_ip_get) {
    return "rate limit: at most " + LIMITS.requests_per_minute_per_ip_get + " link opens a minute from one address";
  }
  if (getBucket.size > 5000) getBucket.clear();
  return null;
}

// ---------------------------------------------------------------- a program in a URL
// A tool that can only GET needs the program in the query string. Two shapes
// are accepted and told apart by their own characters, never by a failed
// decode: a program always has a space, a newline or a bracket, and base64url
// never does. So a plain program is used as it is, and a base64url one is
// decoded.
const PRINTABLE = /^[\x09\x0a\x0d\x20-\x7e\u0080-\uffff]*$/;

function decodeCode(raw) {
  if (!raw) return { error: "?code= is empty" };
  // the playground's Share link: "z:" then the program as deflate-raw bytes in
  // base64url. A browser makes this with CompressionStream, so it needs no tool.
  if (/^z:/i.test(raw)) {
    const payload = raw.slice(2).trim();
    try {
      const packed = Buffer.from(payload.replace(/-/g, "+").replace(/_/g, "/"), "base64");
      const code = zlib.inflateRawSync(packed, { maxOutputLength: LIMITS.source_bytes * 8 }).toString("utf8");
      if (!code.trim()) return { error: "the z: payload decompressed to nothing" };
      return { code, encoding: "deflate-base64url" };
    } catch (e) {
      return { error: "the z: payload could not be decompressed: " + String((e && e.message) || e) };
    }
  }
  const b64ish = /^[A-Za-z0-9_-]+={0,2}$/.test(raw) && raw.length > 32 && raw.length % 4 !== 1;
  if (b64ish) {
    try {
      const decoded = Buffer.from(raw.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8");
      if (decoded && PRINTABLE.test(decoded) && /[\s;(){}]/.test(decoded)) return { code: decoded, encoding: "base64url" };
    } catch (e) { /* not base64 after all: it was the source itself */ }
  }
  return { code: raw, encoding: "urlencoded" };
}

// a private address is not something this service fetches: ?src= is for a
// program the person published somewhere, not for probing the host's network
function privateHost(host) {
  const h = host.toLowerCase().replace(/^\[|\]$/g, "");
  if (h === "localhost" || h.endsWith(".localhost") || h === "::1" || h === "0.0.0.0") return true;
  if (/^127\./.test(h) || /^10\./.test(h) || /^192\.168\./.test(h) || /^169\.254\./.test(h)) return true;
  if (/^172\.(1[6-9]|2[0-9]|3[01])\./.test(h)) return true;
  if (/^(fc|fd|fe80)/.test(h.replace(/:/g, ""))) return true;
  return false;
}

async function fetchSource(raw) {
  let u;
  try { u = new URL(String(raw)); } catch (e) { return { error: "?src= needs a full http(s) URL to a .avk file" }; }
  if (u.protocol !== "http:" && u.protocol !== "https:") return { error: "?src= only fetches http and https URLs, not " + u.protocol };
  if (privateHost(u.hostname)) return { error: "?src= will not fetch a private address" };
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), 5000);
  try {
    const r = await fetch(u.toString(), { signal: ac.signal, redirect: "follow", headers: { "user-agent": "avelrik-run" } });
    if (!r.ok) return { error: "?src= got HTTP " + r.status + " from " + u.hostname };
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length > LIMITS.source_bytes) {
      return { error: "the source at that URL is " + buf.length + " bytes; the limit is " + LIMITS.source_bytes + " bytes" };
    }
    const code = buf.toString("utf8");
    if (!code.trim()) return { error: "the file at that URL is empty" };
    return { code };
  } catch (e) {
    return { error: "?src= could not fetch that URL: " + String((e && e.message) || e) };
  } finally {
    clearTimeout(timer);
  }
}

// &format=png hands back the picture itself, so a browser or a link-opening
// tool shows the drawing instead of a JSON body
function asPng(res) {
  let data;
  try { data = JSON.parse(res.body || "{}"); } catch (e) { return res; }
  if (data && data.image) {
    const enc = (res.headers && res.headers["x-source-encoding"]) || null;
    return {
      statusCode: 200,
      headers: { ...CORS, ...(enc ? { "x-source-encoding": enc } : {}), "content-type": "image/png", "cache-control": "no-store" },
      body: data.image,
      isBase64Encoded: true,
    };
  }
  return res;
}

function asText(data) {
  const lines = [];
  lines.push(data && data.error ? "error: " + data.error : "ok: the program ran");
  if (data && data.stdout) lines.push("", "stdout:", String(data.stdout).replace(/\n$/, ""));
  if (data && data.width) lines.push("", "picture: " + data.width + "x" + data.height + " (add &format=png for the image itself)");
  return text(200, lines.join("\n") + "\n");
}

// ---------------------------------------------------------------- POST /compile
// The browser never gets a compiler: it posts source and a target, and gets
// back the text the compiler produced for that target, plus the compiler's own
// message with its line number when it refuses.
const TARGETS = new Set(["page", "js", "c", "wasm"]);

// One message needs translating rather than passing through. A bundle built from
// a tree with the model library removed still carries the compiler, and the
// compiler's own words for that are "the model catalog is missing
// lib/models/families.txt", which reads like a broken file rather than a
// deliberate state. A person should be told which of the two it is.
function honestError(msg) {
  const text = String(msg || "");
  if (/the model catalog is missing/i.test(text)) {
    return "the model library is being rebuilt, so this build does not carry the model catalog: programs that use models(...) will not compile until it is back. Everything else compiles as usual.";
  }
  return msg || null;
}

function compileShape(o) {
  const raw = o.error || null;
  let error = raw ? honestError(raw) : null;
  let output = error ? "" : String(o.output || "");
  if (!error && output.length > LIMITS.compile_output_bytes) {
    error = "the compiler produced " + output.length + " bytes of " + "text for this program, over the " + LIMITS.compile_output_bytes + " byte cap: it is too large for the hosted runner, which is a limit on the size of the answer rather than on its speed. The command line has no such limit.";
    output = "";
  }
  return {
    ok: !error,
    output,
    sha256: output ? crypto.createHash("sha256").update(output, "utf8").digest("hex") : null,
    stdout: o.stdout || "",
    error,
    compile_ms: o.ms || 0,
    ...(typeof o.queueMs === "number" && o.queueMs >= 200 ? { queue_ms: o.queueMs } : {}),
  };
}

async function handleCompile(code, target, event, query, data) {
  const t0 = Date.now();
  const want = String(target || "page");
  if (!TARGETS.has(want)) {
    return json(400, compileShape({ error: "target must be one of " + [...TARGETS].join(", ") + "; got " + JSON.stringify(want), ms: Date.now() - t0 }));
  }
  const problem = checkCode(code);
  if (problem) return json(400, compileShape({ error: problem, ms: Date.now() - t0 }));
  let res;
  try {
    res = await compileJob(code, want);
  } catch (e) {
    const shape = compileShape({ error: String((e && e.message) || e), ms: Date.now() - t0 });
    if (event) await recordRun(event, query, data, { kind: "compile", ok: false, compiled: false, target: want, error: shape.error, ms: { compile_ms: shape.compile_ms } });
    return json(200, shape);
  }
  const shape = compileShape({ output: res.output, error: res.error, ms: res.compileMs || Date.now() - t0, queueMs: res.queueMs });
  if (event) await recordRun(event, query, data, { kind: "compile", ok: shape.ok, compiled: shape.ok, target: want, error: shape.error, ms: { compile_ms: shape.compile_ms } });
  return json(200, shape);
}

// ---------------------------------------------------------------- downloads
// Served from here so every download is a record: who asked, from where, with
// what device. The bytes still come from the release CDN, because a function on
// this plan cannot stream a 40 MB installer; the link, the count and the
// identity are ours.
const DOWNLOADS = {
  setup: {
    file: "AvelrikSetup-1.3.9-773d56ad.exe",
    version: "1.3.9",
    kind: "windows-setup",
    url: "https://github.com/avelrik/avelrik.github.io/releases/download/v1.3.9/AvelrikSetup-1.3.9-773d56ad.exe",
  },
  source: {
    file: "avelrik-1.3.8-29f2a614.tgz",
    version: "1.3.8",
    kind: "source",
    url: "https://github.com/avelrik/avelrik.github.io/releases/download/v1.3.8/avelrik-1.3.8-29f2a614.tgz",
  },
  apk: {
    file: "AvelrikStudio.apk",
    version: "1.3.10",
    kind: "android",
    url: "https://avelrik.github.io/download/AvelrikStudio.apk",
    // 1.4 MB: small enough to serve here, which is how a download is proved
    serve: true,
  },
};

// The Android build is small enough to come through the function, which is what
// lets a download be told apart from a click: a body we finish writing is a
// download that landed, a body the caller drops is a click that went nowhere.
const assetCache = new Map();

async function fetchAsset(url) {
  const hit = assetCache.get(url);
  if (hit && Date.now() - hit.at < 3600000) return hit.bytes;
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), 15000);
  try {
    const r = await fetch(url, { signal: ac.signal, redirect: "follow" });
    if (!r.ok) throw new Error("HTTP " + r.status);
    const bytes = Buffer.from(await r.arrayBuffer());
    if (!bytes.length) throw new Error("empty file");
    assetCache.set(url, { at: Date.now(), bytes });
    return bytes;
  } finally {
    clearTimeout(t);
  }
}

function geoOf(event) {
  const h = event.headers || {};
  const out = {
    // Vercel puts the location on every request; Netlify sends it in x-nf-geo
    country: h["x-vercel-ip-country"] || h["x-country"] || null,
    region: h["x-vercel-ip-country-region"] || null,
    city: h["x-vercel-ip-city"] ? decodeURIComponent(h["x-vercel-ip-city"]) : (h["x-city"] || null),
  };
  const raw = h["x-nf-geo"];
  if (raw) {
    try {
      const g = JSON.parse(Buffer.from(raw, "base64").toString("utf8"));
      out.country = (g.country && (g.country.name || g.country.code)) || out.country;
      out.region = (g.subdivision && (g.subdivision.name || g.subdivision.code)) || null;
      out.city = g.city || out.city;
    } catch (e) { /* the header is a nicety, not the record */ }
  }
  return out;
}

function uaInfo(ua) {
  const s = String(ua || "");
  let os = "unknown", osVersion = null, device = "unknown";
  let m;
  if ((m = /Windows NT (\d+)\.(\d+)/.exec(s))) {
    os = "Windows";
    const nt = Number(m[1]);
    osVersion = nt === 10 ? "10 or 11" : nt === 6 && Number(m[2]) === 3 ? "8.1" : nt === 6 && Number(m[2]) === 1 ? "7" : m[1] + "." + m[2];
  } else if ((m = /Android (\d+(?:\.\d+)?)/.exec(s))) {
    os = "Android"; osVersion = m[1];
  } else if (/iPhone|iPad|iPod/.test(s)) {
    os = "iOS"; m = /OS (\d+)_(\d+)/.exec(s); osVersion = m ? m[1] + "." + m[2] : null;
  } else if (/Mac OS X (\d+)[._](\d+)/.test(s)) {
    os = "macOS"; m = /Mac OS X (\d+)[._](\d+)/.exec(s); osVersion = m[1] + "." + m[2];
  } else if (/Linux/.test(s)) {
    os = "Linux";
  }
  if (/Mobile|Android|iPhone/.test(s) && !/iPad|Tablet/.test(s)) device = "phone";
  else if (/iPad|Tablet/.test(s)) device = "tablet";
  else if (/curl|wget|python|bot|crawler|spider|http/i.test(s)) device = "bot or script";
  else if (s) device = "computer";
  return { os, os_version: osVersion, device };
}

// the page's own host, so "where did this visit come from" is answerable
function hostOf(url) {
  if (!url) return null;
  try { return new URL(String(url)).host.replace(/^www\./, ""); } catch (e) { return null; }
}

function recordKey(prefix, ts) {
  return prefix + ts.replace(/[:.]/g, "-") + ":" + crypto.randomBytes(3).toString("hex");
}

// ---------------------------------------------------------------- real runs
// A run record answers one question the site report cannot: did a person
// actually get a program to compile and draw, and are two runs the same person.
// The visitor id is the page's own random value from its own storage, so it
// survives a reload. Without one, a stable hash of address and user agent is
// the fallback: coarser, never absent.
function visitorOf(event, data, query) {
  const h = event.headers || {};
  const given =
    (data && (data.v || data.visitor)) ||
    (query && (query.get("v") || query.get("visitor"))) ||
    h["x-avelrik-visitor"] ||
    null;
  if (given) return { id: String(given).slice(0, 64), source: "client" };
  const fp = crypto.createHash("sha256").update(String(clientIp(event)) + "|" + String(h["user-agent"] || "")).digest("hex").slice(0, 12);
  return { id: "fp-" + fp, source: "ip+ua" };
}

// The control token is what a monitor holds. Anything that names a machine - an
// address, a raw list of them - is answered only when it is presented, because
// /users is a public page and an address in it is a stranger's address.
function controlOk(event) {
  const tok = process.env.AVELRIK_CONTROL_TOKEN;
  if (!tok) return false;
  const h = (event && event.headers) || {};
  const given = h["x-avelrik-control"] || h["X-Avelrik-Control"] || "";
  return String(given) === String(tok);
}

// A browser always says Mozilla. Anything else, or a run that says it is a test,
// is ours and is recorded but never counted as a person.
function isTestRun(event, data, query) {
  const h = event.headers || {};
  const ua = String(h["user-agent"] || "");
  if (h["x-avelrik-test"] || h["X-Avelrik-Test"]) return true;
  if (data && data.test === true) return true;
  if (query && (query.get("test") === "1" || query.get("v") === "test")) return true;
  if (!/Mozilla\//.test(ua)) return true;
  return false;
}

async function recordRun(event, query, data, info) {
  const ua = (event.headers || {})["user-agent"] || "";
  const geo = geoOf(event);
  const who = visitorOf(event, data, query);
  const rec = {
    ts: new Date().toISOString(),
    kind: info.kind || "run",
    ok: !!info.ok,
    compiled: !!info.compiled,
    target: info.target || null,
    visitor: who.id,
    visitor_source: who.source,
    test: isTestRun(event, data, query),
    ip: clientIp(event),
    country: geo.country,
    region: geo.region,
    city: geo.city,
    user_agent: ua,
    ...uaInfo(ua),
    referrer: (event.headers || {})["referer"] || (event.headers || {})["referrer"] || null,
    ...(info.ms || {}),
    error: info.error ? String(info.error).slice(0, 200) : null,
  };
  try { await putText(recordKey("run:", rec.ts), JSON.stringify(rec)); return true; } catch (e) { return false; }
}

async function handleDownload(event, name, query) {
  const entry = DOWNLOADS[name];
  if (!entry) {
    return json(404, { error: "no file called '" + name + "'", files: Object.keys(DOWNLOADS) });
  }
  const ua = (event.headers || {})["user-agent"] || "";
  const geo = geoOf(event);
  const who = visitorOf(event, null, query);
  const base = {
    file: entry.file,
    version: entry.version,
    kind: entry.kind,
    ip: clientIp(event),
    country: geo.country,
    region: geo.region,
    city: geo.city,
    user_agent: ua,
    ...uaInfo(ua),
    referrer: (event.headers || {})["referer"] || (event.headers || {})["referrer"] || null,
    visitor: who.id,
    visitor_source: who.source,
    // ours: a script, a flagged check, or an explicit test. Never counted.
    test: isTestRun(event, null, query),
    identity: query.get("email") || query.get("name") ? { email: query.get("email") || null, name: query.get("name") || null } : null,
  };

  // served by us, so the end of the body is the proof the file arrived
  if (entry.serve) {
    let bytes = null;
    try { bytes = await fetchAsset(entry.url); } catch (e) { bytes = null; }
    if (bytes) {
      const wantsAck = query.get("ack") === "1";
      const rec = { ts: new Date().toISOString(), ...base, served_by: "runner", bytes: bytes.length };
      return {
        statusCode: 200,
        headers: {
          ...CORS,
          "content-type": "application/vnd.android.package-archive",
          "content-disposition": 'attachment; filename="' + entry.file + '"',
          "content-length": String(bytes.length),
          "cache-control": "no-store",
          "x-download-counted": "on-completion",
        },
        body: bytes,
        isBase64Encoded: false,
        // written in chunks that honour backpressure, so the last chunk only
        // lands once the caller has really taken the bytes
        streamBody: true,
        // the adapter calls this once the body has been written out or dropped
        onComplete: async (info) => {
          // in ack mode the page owns the proof, so this request only claims a click
          const done = { ...rec, ts: new Date().toISOString(), completed: wantsAck ? null : !!(info && info.completed), sent: (info && info.sent) || 0 };
          try { await putText(recordKey("dl:", done.ts), JSON.stringify(done)); } catch (e) { /* a lost record is not a lost download */ }
        },
      };
    }
    // the mirror did not answer: fall back to the redirect, and say so
    const rec = { ts: new Date().toISOString(), ...base, served_by: "redirect", completed: null, note: "the file mirror did not answer, so this click is not a proven download" };
    try { await putText(recordKey("dl:", rec.ts), JSON.stringify(rec)); } catch (e) { /* counted or not, the link still works */ }
    return { statusCode: 302, headers: { ...CORS, location: entry.url, "cache-control": "no-store" }, body: "" };
  }

  // a 40 MB installer cannot come through a function on this plan: the click is
  // ours to count, the transfer is the release CDN's, so completion is unknown
  const rec = { ts: new Date().toISOString(), ...base, served_by: "redirect", completed: null };
  let logged = true;
  try { await putText(recordKey("dl:", rec.ts), JSON.stringify(rec)); } catch (e) { logged = false; }
  if (!entry.url) {
    return json(404, {
      error: "the " + entry.kind + " build is not published yet",
      file: entry.file,
      version: entry.version,
      counted: logged,
      files: Object.keys(DOWNLOADS),
    });
  }
  return {
    statusCode: 302,
    headers: { ...CORS, location: entry.url, "cache-control": "no-store", "x-download-logged": logged ? "yes" : "no" },
    body: "",
  };
}

// The page can prove a download better than we can: it fetches the file itself,
// so it knows the bytes arrived, and says so here. One record per download.
async function handleDownloadAck(event, name, query) {
  const entry = DOWNLOADS[name];
  if (!entry) return json(404, { error: "no file called '" + name + "'" });
  const ua = (event.headers || {})["user-agent"] || "";
  const geo = geoOf(event);
  const who = visitorOf(event, null, query);
  const rec = {
    ts: new Date().toISOString(),
    file: entry.file,
    version: entry.version,
    kind: entry.kind,
    served_by: "client-ack",
    completed: true,
    ip: clientIp(event),
    country: geo.country,
    region: geo.region,
    city: geo.city,
    user_agent: ua,
    ...uaInfo(ua),
    visitor: who.id,
    visitor_source: who.source,
    test: isTestRun(event, null, query),
  };
  try { await putText(recordKey("dl:", rec.ts), JSON.stringify(rec)); } catch (e) { /* the download still happened */ }
  return { statusCode: 204, headers: { ...CORS, "cache-control": "no-store" }, body: "" };
}

// ---------------------------------------------------------------- page views
// The site is static, so the page fires this and ignores the answer: it cannot
// break a page whatever happens here. The visitor id is a random value the page
// keeps in its own storage - first party, no third party, nothing that
// identifies a person, so no banner is needed for it.
async function handlePageView(event, query, body) {
  let data = {};
  if (body) {
    try { data = JSON.parse(body) || {}; } catch (e) { data = {}; }
  }
  const get = (k) => (query.get(k) !== null ? query.get(k) : data[k] !== undefined ? String(data[k]) : null);
  const ua = (event.headers || {})["user-agent"] || "";
  const geo = geoOf(event);
  const ref = get("r") || (event.headers || {})["referer"] || null;
  const rec = {
    ts: new Date().toISOString(),
    kind: "pageview",
    path: get("p") || "/",
    title: get("t") || null,
    referrer: ref,
    referrer_host: hostOf(ref) || (get("rh") || "direct"),
    utm_source: get("utm_source"),
    utm_medium: get("utm_medium"),
    utm_campaign: get("utm_campaign"),
    visitor: get("v") || null,
    ip: clientIp(event),
    country: geo.country,
    region: geo.region,
    city: geo.city,
    user_agent: ua,
    ...uaInfo(ua),
    test: isTestRun(event, data, query),
  };
  try { await putText(recordKey("pv:", rec.ts), JSON.stringify(rec)); } catch (e) { /* a page view is not worth an error */ }
  return { statusCode: 204, headers: { ...CORS, "cache-control": "no-store" }, body: "" };
}

// ---------------------------------------------------------------- the report
// One read for the questions he asks: how many people, from where, on what,
// reading what, and how many took the installer.
// One person is one visitor id. A person who only ever got errors is not a user
// of the runner, so the user count is people with at least one run that came
// back ok. Test traffic - ours, by user agent or by flag - is never a person.
// A label that has run out is not a label. The record stays so the history is
// readable, but nothing is attributed by it, and /users says it has expired so
// a person can renew it rather than wonder why the count moved.
// Labels written before the expiry field existed still have to expire: the
// moment they were made is in the record, so the deadline is computed from it
// rather than left open forever.
function labelExpiry(rec) {
  if (!rec) return null;
  if (rec.expires_at) return rec.expires_at;
  const at = Date.parse(rec.at || "");
  if (!at) return null;
  const hours = rec.label === "test" ? 24 : 24 * 30;
  return new Date(at + hours * 3600000).toISOString();
}

function liveLabel(labels, visitor) {
  const rec = labels.get(visitor);
  if (!rec) return null;
  const until = labelExpiry(rec);
  if (until && Date.parse(until) < Date.now()) return null;
  return rec;
}

function peopleOf(runs, sinceIso, withAddresses) {
  const rows = runs.filter((r) => (!sinceIso || r.ts >= sinceIso) && !r.test);
  const by = new Map();
  for (const r of rows) {
    const k = r.visitor || "?";
    let p = by.get(k);
    if (!p) { p = { visitor: k, via: r.visitor_source || "?", first: r.ts, last: r.ts, runs: 0, ok_runs: 0, failed_runs: 0, compile_errors: 0, country: r.country || null, city: r.city || null, device: r.device || null, os: r.os || null, user_agent: r.user_agent || null }; by.set(k, p); }
    p.runs++;
    if (r.ok) p.ok_runs++; else { p.failed_runs++; if (r.error) { p.last_error = r.error; p.last_error_at = r.ts; } }
    if (r.ok === false && /^line \d+:/.test(String(r.error || ""))) p.compile_errors++;
    if (r.ts < p.first) p.first = r.ts;
    if (r.ts > p.last) p.last = r.ts;
    if (!p.country && r.country) p.country = r.country;
    if (!p.device && r.device) p.device = r.device;
    // how many distinct addresses stand behind this fingerprint: the number that
    // separates one machine from a fleet, and it identifies nobody on its own
    if (r.ip) { if (!p.addr) p.addr = new Set(); p.addr.add(r.ip); }
  }
  const all = [...by.values()].sort((a, b) => (a.last < b.last ? 1 : -1));
  for (const p of all) {
    p.addresses = p.addr ? p.addr.size : 0;
    // the addresses themselves are the one thing here that identifies a machine, so
    // they are only in the payload when the caller presented the control token
    if (withAddresses && p.addr) p.address_list = [...p.addr];
    delete p.addr;
  }
  return {
    people: all.filter((p) => p.ok_runs > 0),
    failed_only: all.filter((p) => p.ok_runs === 0),
    runs: rows.length,
    ok_runs: rows.filter((r) => r.ok).length,
    test_runs: runs.filter((r) => (!sinceIso || r.ts >= sinceIso) && r.test).length,
  };
}

// A visitor id is a fact; who it belongs to is a judgement. The judgement is
// recorded next to the id so a number can always be pointed back at the runs
// behind it: this id, these runs, this is who we think it is.
async function handleLabel(event, query, body) {
  let data = {};
  if (body) { try { data = JSON.parse(body) || {}; } catch (e) { data = {}; } }
  const v = String(data.v || query.get("v") || "").trim();
  const label = String(data.label || query.get("as") || query.get("label") || "").trim();
  const note = data.note || query.get("note") || null;
  const allowed = new Set(["owner", "team", "test", "stranger", "unknown", "crawler"]);
  if (!v) return json(400, { error: "which visitor id?", usage: 'POST /users/label {"v":"<visitor id>","label":"owner|team|test|stranger|unknown|crawler","note":"..."}' });
  if (!allowed.has(label)) return json(400, { error: "label must be one of " + [...allowed].join(", ") });
  // A label is a judgement made at a moment, not a fact forever. A browser we
  // labelled during a test must not quietly absorb its next real failure weeks
  // later, so every label carries the moment it stops applying.
  const at = new Date();
  const hours = Number(data.ttl_hours || query.get("ttl_hours") || (label === "test" ? 24 : 24 * 30));
  const rec = { visitor: v, label, note, at: at.toISOString(), expires_at: new Date(at.getTime() + hours * 3600000).toISOString() };
  try { await putText("who:" + v, JSON.stringify(rec)); } catch (e) { return json(500, { error: "could not save the label: " + String(e.message || e) }); }
  return json(200, { ok: true, ...rec });
}

async function handlePeople(query, event) {
  let runs = [];
  try {
    runs = (await listText("run:")).map((i) => { try { return JSON.parse(i.value); } catch (e) { return null; } }).filter(Boolean);
  } catch (e) { /* no records yet is an answer */ }
  let labels = new Map();
  try {
    labels = new Map((await listText("who:")).map((i) => { try { return JSON.parse(i.value); } catch (e) { return null; } }).filter(Boolean).map((r) => [r.visitor, r]));
  } catch (e) { /* no labels is the same as no judgements yet */ }
  const tag = (p) => {
    const live = liveLabel(labels, p.visitor);
    const any = labels.get(p.visitor) || null;
    return {
      ...p,
      label: live ? live.label : null,
      label_note: live ? live.note || null : null,
      label_expires: live ? labelExpiry(live) : null,
      label_expired: any && !live ? { label: any.label, at: any.at, expires_at: labelExpiry(any) } : null,
    };
  };
  const day = query.get("day") || new Date().toISOString().slice(0, 10);
  const since = day + "T00:00:00.000Z";
  const wantAddresses = query.get("addresses") === "1" && controlOk(event);
  const today = peopleOf(runs, since, wantAddresses);
  const ever = peopleOf(runs, null, false);
  const byDay = {};
  for (const r of runs) { if (r.test) continue; const d = String(r.ts).slice(0, 10); byDay[d] = byDay[d] || { runs: 0, ok_runs: 0, visitors: new Set() }; byDay[d].runs++; if (r.ok) { byDay[d].ok_runs++; byDay[d].visitors.add(r.visitor || "?"); } }
  const days = Object.fromEntries(Object.entries(byDay).sort((a, b) => (a[0] < b[0] ? 1 : -1)).map(([d, v]) => [d, { real_users: v.visitors.size, runs: v.runs, ok_runs: v.ok_runs }]));
  const tagged = today.people.map(tag);
  const count = (pred) => tagged.filter(pred).length;
  // Someone who tried and it broke on them is the most important fact of a day
  // and the easiest one for a customer count to hide: they never appear in it.
  // Counted on its own, never as a customer, and never as ours.
  const triedAndFailed = today.failed_only.map(tag).filter((p) => !p.label || p.label === "stranger");
  const out = {
    generated: new Date().toISOString(),
    day,
    tried_and_failed_today: triedAndFailed.length,
    tried_and_failed_people: triedAndFailed,
    real_users_today: today.people.length,
    // a person with no label is the only kind that can count as a stranger
    unidentified_today: count((p) => !p.label),
    attributed_team_today: count((p) => p.label === "team" || p.label === "test"),
    attributed_owner_today: count((p) => p.label === "owner"),
    marked_stranger_today: count((p) => p.label === "stranger"),
    // A crawler is counted here and NOT as a customer. real_users keeps it, because
    // "a browser whose program ran" is what that number means and deleting people from
    // it silently is the worse failure; the customer number is the one said out loud,
    // and a crawler in it is a lie. Named on its own so the exclusion is auditable
    // rather than a gap somebody has to notice.
    marked_crawler_today: count((p) => p.label === "crawler"),
    // the only people who can count as customers: nobody has said who they are,
    // or somebody has explicitly said they are a stranger
    customers_today: count((p) => !p.label || p.label === "stranger"),
    failed_only_today: today.failed_only.length,
    runs_today: today.runs,
    ok_runs_today: today.ok_runs,
    test_runs_today: today.test_runs,
    real_users_all_time: ever.people.length,
    customers_all_time: ever.people.map(tag).filter((p) => !p.label || p.label === "stranger").length,
    people_today: tagged,
    failed_only_people_today: today.failed_only,
    per_day: days,
  };
  if (query.get("format") === "json") return json(200, out);
  const lines = [
    "Avelrik runner, real users, " + out.generated.slice(0, 16).replace("T", " ") + " UTC",
    "",
    day + ": " + out.real_users_today + " browsers ran a program (" + out.ok_runs_today + " successful runs of " + out.runs_today + " total; " + out.test_runs_today + " test runs excluded)",
    "  unattributed: " + out.unidentified_today + "   ours: " + out.attributed_team_today + "   the owner: " + out.attributed_owner_today + "   marked stranger: " + out.marked_stranger_today + "   crawler (not a customer): " + out.marked_crawler_today,
    "all time: " + out.real_users_all_time + " browsers ran a program, " + out.customers_all_time + " of them unattributed or marked stranger",
    "customers today (the number to say out loud): " + out.customers_today,
    out.tried_and_failed_today ? "tried and only got errors: " + out.tried_and_failed_today + " (not counted as a customer, and it is the number to look at)" : "tried and only got errors: 0",
    "",
  ];
  if (out.people_today.length) {
    lines.push("today, one line per person:");
    for (const p of out.people_today) lines.push("  " + p.visitor + "  via " + p.via + "  " + p.ok_runs + "/" + p.runs + " ok  first " + p.first.slice(11, 19) + "  last " + p.last.slice(11, 19) + "  " + [p.country, p.device, p.os].filter(Boolean).join(" ") + "  [" + (p.label ? p.label + (p.label_note ? ": " + p.label_note : "") : "no attribution") + "]");
  } else {
    lines.push("today, one line per person: none yet");
  }
  if (out.tried_and_failed_people.length) {
    lines.push("", "tried and it broke on them, nobody has said who they are:");
    for (const p of out.tried_and_failed_people) {
      lines.push("  " + p.visitor + "  " + p.failed_runs + " failed, 0 ok  first " + p.first.slice(11, 19) + "  last " + p.last.slice(11, 19) + "  " + [p.country, p.device, p.os].filter(Boolean).join(" "));
      if (p.last_error) lines.push("    last error: " + p.last_error);
    }
  }
  lines.push("", "per day: real users / ok runs / runs");
  for (const [d, v] of Object.entries(days)) lines.push("  " + d + "  " + v.real_users + " / " + v.ok_runs + " / " + v.runs);
  return text(200, lines.join("\n") + "\n");
}

// A failure is a fact; whose failure it is decides whether it is a bug report
// or a check passing. The runner cannot know intent, so it reads two things it
// does keep: the test flag set when the caller says it is a check, and the label
// that says who a visitor is. Everything else is a person's failure and belongs
// in the number a reader would take for a defect.
async function failureReport(query) {
  let runs = [];
  try {
    runs = (await listText("run:")).map((i) => { try { return JSON.parse(i.value); } catch (e) { return null; } }).filter(Boolean);
  } catch (e) { /* no runs is an answer */ }
  let labels = new Map();
  try {
    labels = new Map((await listText("who:")).map((i) => { try { return JSON.parse(i.value); } catch (e) { return null; } }).filter(Boolean).map((r) => [r.visitor, r]));
  } catch (e) { /* no labels is the same as no judgements */ }
  const ours = (r) => {
    const lab = (liveLabel(labels, r.visitor) || {}).label || null;
    return !!r.test || lab === "owner" || lab === "team" || lab === "test";
  };
  const day = query.get("day") || new Date().toISOString().slice(0, 10);
  const limit = Math.max(1, Math.min(200, Number(query.get("limit") || 50)));
  const failed = runs.filter((r) => r.ok === false && String(r.ts).slice(0, 10) === day).sort((a, b) => (a.ts < b.ts ? 1 : -1));
  const rows = failed.slice(0, limit).map((r) => ({
    ts: r.ts,
    kind: r.kind,
    target: r.target || null,
    visitor: r.visitor,
    via: r.visitor_source || null,
    who: (liveLabel(labels, r.visitor) || {}).label || null,
    label_expired: !liveLabel(labels, r.visitor) && !!labels.get(r.visitor),
    ours: ours(r),
    country: r.country || null,
    device: r.device || null,
    os: r.os || null,
    error: r.error || null,
  }));
  return {
    generated: new Date().toISOString(),
    day,
    counts: {
      failures_today: failed.length,
      people_failures_today: failed.filter((r) => !ours(r)).length,
      our_failures_today: failed.filter((r) => ours(r)).length,
    },
    // the strings themselves, newest first, so nobody has to ask an agent for them
    failures: rows,
  };
}

async function handleErrors(query) {
  const report = await failureReport(query);
  if (query.get("format") === "json") return json(200, report);
  const lines = [
    "Avelrik runner, failures, " + report.generated.slice(0, 16).replace("T", " ") + " UTC, " + report.day,
    "",
    "failures today: " + report.counts.failures_today + " (" + report.counts.people_failures_today + " from people, " + report.counts.our_failures_today + " from us)",
    "",
  ];
  if (!report.failures.length) lines.push("none recorded today");
  for (const f of report.failures) {
    lines.push(f.ts.slice(11, 19) + "  " + f.visitor + "  " + (f.target || f.kind) + "  " + (f.ours ? "ours" : "a person") + (f.who ? " (" + f.who + ")" : ""));
    lines.push("  " + (f.error || "(no error text recorded)"));
  }
  return text(200, lines.join("\n") + "\n");
}

async function handleStats(query) {
  let pv = [], dl = [], runs = [], fev = [], who = new Map();
  try {
    who = new Map((await listText("who:")).map((i) => { try { return JSON.parse(i.value); } catch (e) { return null; } }).filter(Boolean).map((r) => [r.visitor, r]));
  } catch (e) { /* no labels is the same as no judgements */ }
  try {
    pv = (await listText("pv:")).map((i) => { try { return JSON.parse(i.value); } catch (e) { return null; } }).filter(Boolean);
    dl = (await listText("dl:")).map((i) => { try { return JSON.parse(i.value); } catch (e) { return null; } }).filter(Boolean);
    runs = (await listText("run:")).map((i) => { try { return JSON.parse(i.value); } catch (e) { return null; } }).filter(Boolean);
    fev = (await listText("fev:")).map((i) => { try { return JSON.parse(i.value); } catch (e) { return null; } }).filter(Boolean);
  } catch (e) { /* an empty report is still a report */ }
  // our own checks are not visits and not downloads
  const excluded = { pageviews: pv.filter((r) => r.test).length, downloads: dl.filter((r) => r.test).length, runs: runs.filter((r) => r.test).length };
  // records written before the test flag existed cannot be defended either way:
  // they are kept, counted apart, and never mixed into a number I have to say out loud
  const unmarked = { downloads: dl.filter((r) => r.test === undefined).length };
  pv = pv.filter((r) => !r.test);
  dl = dl.filter((r) => !r.test && r.test !== undefined);
  const now = new Date();
  const dayKey = (d) => new Date(d).toISOString().slice(0, 10);
  const today = dayKey(now);
  const weekAgo = new Date(now.getTime() - 7 * 86400000).toISOString();
  const inToday = (r) => dayKey(r.ts) === today;
  const inWeek = (r) => r.ts >= weekAgo;
  const uniq = (rows) => new Set(rows.map((r) => r.visitor || r.ip || "?").filter(Boolean)).size;
  const tally = (rows, k) => {
    const m = new Map();
    for (const r of rows) { const v = r[k] || "unknown"; m.set(v, (m.get(v) || 0) + 1); }
    return Object.fromEntries([...m.entries()].sort((a, b) => b[1] - a[1]));
  };
  const perDay = {};
  for (const r of pv) { const d = dayKey(r.ts); perDay[d] = perDay[d] || { views: 0, visitors: new Set(), downloads: 0 }; perDay[d].views++; perDay[d].visitors.add(r.visitor || r.ip || "?"); }
  for (const r of dl) { const d = dayKey(r.ts); perDay[d] = perDay[d] || { views: 0, visitors: new Set(), downloads: 0 }; perDay[d].downloads++; }
  const days = Object.fromEntries(Object.entries(perDay).sort((a, b) => (a[0] < b[0] ? 1 : -1)).map(([d, v]) => [d, { views: v.views, visitors: v.visitors.size, downloads: v.downloads }]));
  const source = (r) => (r.utm_source ? "utm:" + r.utm_source : r.referrer_host || "direct");
  const summary = {
    generated: now.toISOString(),
    today: { pageviews: pv.filter(inToday).length, visitors: uniq(pv.filter(inToday)), downloads: dl.filter(inToday).length },
    week: { pageviews: pv.filter(inWeek).length, visitors: uniq(pv.filter(inWeek)), downloads: dl.filter(inWeek).length },
    all_time: { pageviews: pv.length, visitors: uniq(pv), downloads: dl.length },
    real_users: { today: peopleOf(runs, today + "T00:00:00.000Z").people.length, week: peopleOf(runs, weekAgo).people.length, all_time: peopleOf(runs, null).people.length, runs_today: peopleOf(runs, today + "T00:00:00.000Z").runs },
    pages: tally(pv, "path"),
    sources: tally(pv.map((r) => ({ ...r, referrer_host: source(r) })), "referrer_host"),
    countries: tally(pv, "country"),
    devices: tally(pv, "device"),
    systems: tally(pv, "os"),
    // a click is a request for the file; a completion is a record that says the
    // bytes arrived, either because our own write finished or because the page
    // told us it kept them. One download is one click and at most one completion.
    downloads_by_file: tally(dl.filter((r) => r.served_by !== "client-ack"), "file"),
    downloads_completed_by_file: tally(dl.filter((r) => r.completed === true), "file"),
    excluded_test_records: { ...excluded, unmarked_downloads: unmarked.downloads },
    files: {
      served_today: fev.filter((r) => r.kind === "served" && String(r.at).slice(0, 10) === today).length,
      expired_today: fev.filter((r) => r.kind === "expired" && String(r.at).slice(0, 10) === today).length,
      unknown_today: fev.filter((r) => r.kind === "unknown" && String(r.at).slice(0, 10) === today).length,
      refused_today: fev.filter((r) => r.kind === "refused" && String(r.at).slice(0, 10) === today).length,
      refused_recent: fev.filter((r) => r.kind === "refused").map((r) => ({ name: r.name, bytes: r.bytes, why: r.why })).slice(-20),
    },
    // a failure someone can read as a bug is a person's failure. Ours are kept
    // apart, so a check that is supposed to fail cannot pass for a defect and a
    // real defect cannot hide among our own noise.
    failures: (() => {
      const failedToday = runs.filter((r) => r.ok === false && String(r.ts).slice(0, 10) === today);
      const ours = failedToday.filter((r) => r.test || ["owner", "team", "test"].includes((liveLabel(who, r.visitor) || {}).label));
      return { today: failedToday.length, from_people: failedToday.length - ours.length, from_us: ours.length, detail: "/errors?format=json" };
    })(),
    downloads_by_system: tally(dl, "os"),
    downloads_by_country: tally(dl, "country"),
    per_day: days,
  };
  if (query.get("format") === "json") {
    return json(200, { ...summary, recent_views: pv.slice(-50).reverse(), recent_downloads: dl.slice(-50).reverse(), recent_runs: runs.filter((r) => !r.test).slice(-50).reverse() });
  }
  const list = (o) => (Object.keys(o).length ? Object.entries(o).map(([k, v]) => v + " " + k).join(", ") : "none");
  const noProof = (clicks, done) => {
    const out = {};
    for (const [k, v] of Object.entries(clicks)) {
      const d = (done && done[k]) || 0;
      if (v - d > 0) out[k] = v - d;
    }
    return out;
  };
  const lines = [
    "Avelrik site, " + summary.generated.slice(0, 16).replace("T", " ") + " UTC",
    "",
    "today:    " + summary.today.visitors + " visitors, " + summary.today.pageviews + " page views, " + summary.today.downloads + " downloads",
    "last 7 d: " + summary.week.visitors + " visitors, " + summary.week.pageviews + " page views, " + summary.week.downloads + " downloads",
    "all time: " + summary.all_time.visitors + " visitors, " + summary.all_time.pageviews + " page views, " + summary.all_time.downloads + " downloads",
    "",
    "real users (ran a program and it worked, test traffic excluded):",
    "  today " + summary.real_users.today + " over " + summary.real_users.runs_today + " runs, last 7 d " + summary.real_users.week + ", all time " + summary.real_users.all_time + "   (/users for the list)",
    "",
    "pages:     " + list(summary.pages),
    "sources:   " + list(summary.sources),
    "countries: " + list(summary.countries),
    "devices:   " + list(summary.devices),
    "systems:   " + list(summary.systems),
    "downloads: " + list(summary.downloads_by_file) + "   (clicks)",
    "completed: " + list(summary.downloads_completed_by_file) + "   (the bytes finished arriving)",
    "no proof:  " + list(noProof(summary.downloads_by_file, summary.downloads_completed_by_file)) + "   (started, never confirmed as arrived)",
    "excluded:  " + summary.excluded_test_records.pageviews + " page views, " + summary.excluded_test_records.downloads + " downloads, " + summary.excluded_test_records.runs + " runs from our own checks",
    "unmarked:  " + summary.excluded_test_records.unmarked_downloads + " download records from before the test flag existed, left out of the counts above",
    "",
    "saved files: " + summary.files.served_today + " fetched today, " + summary.files.expired_today + " links expired, " + summary.files.unknown_today + " unknown, " + summary.files.refused_today + " refused at the cap",
    "",
    "per day:",
  ];
  for (const [d, v] of Object.entries(days)) lines.push("  " + d + "  " + v.visitors + " visitors  " + v.views + " views  " + v.downloads + " downloads");
  return text(200, lines.join("\n") + "\n");
}

export async function handler(event) {
  const method = (event.httpMethod || "GET").toUpperCase();
  if (method === "OPTIONS") return { statusCode: 204, headers: CORS, body: "" };

  let url;
  try {
    url = new URL(event.rawUrl || "https://x" + (event.path || "/"));
  } catch (e) {
    url = new URL("https://x/");
  }
  const p = url.pathname.replace(/\/+$/, "") || "/";
  const query = url.searchParams;

// A health check that reports the version it loaded cannot see the failure that
// actually happens: a host missing one import answers 200 with the right version
// and then fails on the first program that needs it. On 10 December that shape
// cost three deploys - /health green, every real run broken. So plain /health
// runs a two-line drawing program and fails when no picture comes back. The
// answer is cached for a minute so a monitor cannot turn it into load, and a
// failure is never cached: the next request after a bad one re-runs it.
let HEALTH_DRAW = { at: 0, ok: false, error: null, bytes: 0, ms: 0 };
async function healthDraw() {
  const now = Date.now();
  if (HEALTH_DRAW.at && now - HEALTH_DRAW.at < 60000) return HEALTH_DRAW;
  const t0 = now;
  const rec = { at: now, ok: false, error: null, bytes: 0, ms: 0 };
  try {
    const r = await runJob('var v: [int] = []\npush(v, 1)\ncanvas(64, 48)\nfill("#1d4ed8")\nrect(4, 4, 20, 12)\nprint(len(v))\n', 15000);
    rec.error = r.error || null;
    rec.bytes = r.png ? r.png.length : 0;
    rec.ok = !r.error && rec.bytes > 0;
  } catch (e) {
    rec.error = String((e && e.message) || e);
  }
  rec.ms = Date.now() - t0;
  HEALTH_DRAW = rec.ok ? rec : { ...rec, at: 0 };
  return rec;
}

  if (p === "/health" || p === "/.netlify/functions/run/health") {
    const health = {
      status: "ok",
      version: AVELRIK_VERSION,
      version_from: "compiler bundle (lib/model.avk LIB_VERSION)",
      // one line to point at when a briefing carries an old URL
      canonical: "https://avelrik-run.vercel.app is the Avelrik run API. Any other host claiming to run Avelrik programs is not ours.",
      service: "avelrik-run",
      service_version: SERVICE_VERSION,
      avelrik: AVELRIK_VERSION,
      engine: "WebAssembly in a V8 isolate",
      limits: LIMITS,
      routes: [
        "POST /run {code, target: \"page\"} -> {ok, image, stdout, error, width, height, compile_ms, files}",
        "GET /files/<token> -> the bytes of one file the program saved, for 15 minutes",
        "POST /compile {code, target: page|js|c|wasm} -> {ok, output, sha256, stdout, error, compile_ms}",
        "POST /save {code} -> {id, url, stdout, error}",
        "GET /run?code=<plain or base64url or z:>[&format=png|&text=1]",
        "GET /run?src=<url of a .avk file>",
        "GET /save?code=...",
        "GET /run/<id>[.png]",
        "GET /p, /img, /api, /r: the same routes",
        "GET /compile?code=...[&target=js] (the same answer, for a tool that can only GET)",
        "GET /download/setup -> the installer, logged",
        "POST|GET /pv -> the page-view beacon",
        "GET /stats[?format=json] -> visitors and downloads",
        "GET /users[?format=json&day=YYYY-MM-DD] -> real users: distinct people whose program ran ok, test traffic excluded",
        "POST /users/label {v, label: owner|team|test|stranger|unknown|crawler, note} -> record who a visitor id belongs to",
        "GET /errors?format=json[&day=YYYY-MM-DD] -> every failure today, with the error string, and whose it is",
        "GET /health",
        "GET /health?deep=1 -> the same, plus the version the compiler itself reports by running it",
      ],
    };
    // the number above is read from the bundle; this asks the compiler itself
    health.store = await storeName();
    health.store_error = storeError();
    health.store_last = storeLast();
    if (query.get("storetest") === "1") health.store_selftest = await storeSelftest();
    const drew = await healthDraw();
    health.draws = { ok: drew.ok, bytes: drew.bytes, ms: drew.ms, error: drew.error };
    if (!drew.ok) {
      health.status = "fail";
      health.failed_on = "a two-line program that draws a 64 by 48 picture did not come back with one, so this runner cannot run programs whatever version it reports";
    }
    if (query.get("deep") === "1") {
      let says = null, derr = null;
      try {
        const r = await runJob("use model\nprint(lib_version())\n", 8000);
        says = String(r.stdout || "").trim();
        derr = r.error || null;
      } catch (e) {
        derr = String((e && e.message) || e);
      }
      health.compiler_says = says;
      health.compiler_error = derr;
      health.agrees = !!says && says.endsWith(" " + AVELRIK_VERSION);
    }
    return json(health.status === "ok" ? 200 : 500, health);
  }

  const ip = clientIp(event);
  const isCompile = COMPILE_PATHS.has(p) || query.get("op") === "compile";
  const isGetOfProgram = method === "GET" && (RUN_PATHS.has(p) || p === "/save" || ID_PATH.test(p));
  const limited = isGetOfProgram ? rateLimitedGet(ip) : rateLimited(ip);
  if (limited) {
    // a caller reading JSON must never get an HTML error page
    return isCompile
      ? json(429, { ok: false, output: "", sha256: null, stdout: "", error: "rate limited", compile_ms: 0, detail: limited })
      : json(429, { ok: false, image: null, stdout: "", error: "rate limited", width: 0, height: 0, compile_ms: 0, detail: limited });
  }

  if (method === "POST" && (p === "/run" || p === "/.netlify/functions/run")) {
    const body = readBody(event);
    if (Buffer.byteLength(body, "utf8") > LIMITS.body_bytes) return badRequest("the request body is over " + LIMITS.body_bytes + " bytes");
    return handleRun(event, body, query);
  }
  if (method === "POST" && p === "/save") {
    const body = readBody(event);
    if (Buffer.byteLength(body, "utf8") > LIMITS.body_bytes) return badRequest("the request body is over " + LIMITS.body_bytes + " bytes");
    return handleSave(event, body, query);
  }
  const m = ID_PATH.exec(p);
  if (method === "GET" && m) {
    if (m[2] === ".json") query.set("format", "json");
    if (m[2] === ".txt") query.set("text", "1");
    return handleById(event, m[1], query);
  }
  // a GET carries the program in the query: the tool that opens these links can
  // only GET, so every POST form has a GET twin with the same body back
  const dl = /^\/(?:download|dl)\/([a-z0-9_-]+)$/.exec(p);
  if ((method === "GET" || method === "POST") && dl) {
    // ?done=1 on its own is the page saying "the file finished arriving"
    if (query.get("done") === "1") return handleDownloadAck(event, dl[1], query);
    if (method === "GET") return handleDownload(event, dl[1], query);
    return json(405, { error: "downloads are a GET", files: Object.keys(DOWNLOADS) });
  }
  const fileGet = /^\/files\/([0-9a-f]{16,32})$/.exec(p);
  if (method === "GET" && fileGet) return handleFile(event, fileGet[1]);
  const dlAck = /^\/(?:download|dl)\/([a-z0-9_-]+)\/(?:ack|done)$/.exec(p);
  if (dlAck) return handleDownloadAck(event, dlAck[1], query);
  if ((method === "GET" || method === "POST") && (p === "/users/label" || p === "/label")) {
    const body = method === "POST" ? readBody(event) : "";
    return handleLabel(event, query, body);
  }
  if (method === "GET" && (p === "/users" || p === "/real" || p === "/people")) return handlePeople(query, event);
  if (method === "GET" && (p === "/downloads" || p === "/stats" || p === "/analytics")) return handleStats(query);
  if (method === "GET" && (p === "/errors" || p === "/fails" || p === "/failures")) return handleErrors(query);
  if ((method === "POST" || method === "GET") && (p === "/pv" || p === "/beacon")) {
    const body = method === "POST" ? readBody(event) : "";
    if (Buffer.byteLength(body, "utf8") > 16 * 1024) return { statusCode: 204, headers: CORS, body: "" };
    return handlePageView(event, query, body);
  }
  if ((isCompile || (p === "/.netlify/functions/run" && method === "POST" && query.get("op") === "compile")) && (method === "POST" || method === "GET")) {
    let code = null, target = query.get("target") || "page", cdata = null;
    if (method === "POST") {
      const body = readBody(event);
      if (Buffer.byteLength(body, "utf8") > LIMITS.body_bytes) {
        return json(413, compileShape({ error: "the request body is over " + LIMITS.body_bytes + " bytes" }));
      }
      let data;
      try { data = JSON.parse(body || "{}") || {}; } catch (e) { return json(400, compileShape({ error: "the body is not JSON: " + String(e.message || e) })); }
      cdata = data;
      code = data.code;
      if (data.target) target = data.target;
    } else if (query.has("code")) {
      const got = decodeCode(query.get("code"));
      if (got.error) return json(400, compileShape({ error: got.error }));
      code = got.code;
    } else {
      return json(400, compileShape({ error: "GET " + p + " needs ?code=<program> (plain, base64url or z:) and an optional &target=" }));
    }
    return handleCompile(code, target, event, query, cdata);
  }

  if (method === "GET" && (RUN_PATHS.has(p) || p === "/save")) {
    const askedTarget = query.get("target");
    if (askedTarget && askedTarget !== "page" && p !== "/save") {
      return json(400, { ok: false, image: null, stdout: "", width: 0, height: 0, compile_ms: 0, error: wrongRunTarget(askedTarget) });
    }
    let code = null, encoding = null;
    if (query.has("src")) {
      const got = await fetchSource(query.get("src"));
      if (got.error) return badRequest(got.error);
      code = got.code;
      encoding = "src";
    } else if (query.has("code")) {
      const got = decodeCode(query.get("code"));
      if (got.error) return badRequest(got.error);
      code = got.code;
      encoding = got.encoding;
    } else {
      return badRequest("GET needs ?code=<program> (plain or base64url) or ?src=<http(s) URL of a .avk file>");
    }
    const body = JSON.stringify({ code });
    if (p === "/save") return handleSave(event, body, query);
    const res = await handleRun(event, body, query);
    try { res.headers = { ...res.headers, "x-source-encoding": encoding }; } catch (e) { /* a header is a nicety */ }
    if (query.get("format") === "png") return asPng(res);
    if (query.get("text") === "1") {
      let data = {};
      try { data = JSON.parse(res.body || "{}"); } catch (e) { data = {}; }
      return asText(data);
    }
    try { res.headers = { ...res.headers, "x-source-encoding": encoding }; } catch (e) { /* a header is a nicety */ }
    return res;
  }
  if (method === "GET" && p === "/") {
    return text(
      200,
      [
        "Avelrik run service",
        "",
        "POST /run    {\"code\": \"...\"}   -> {image (base64 PNG), stdout, error}",
        "POST /save   {\"code\": \"...\"}   -> {id, url, stdout, error}",
        "GET  /run?code=<program>      -> the same JSON; add &format=png for the image itself",
        "GET  /run?src=<url>           -> fetch a .avk file from a URL and run it",
        "GET  /save?code=<program>     -> {id, url, stdout, error}",
        "GET  /run/<id>                -> the picture as image/png (?text=1, ?format=json)",
        "GET  /users                    -> real users today, one line per person",
        "GET  /stats                    -> page views and downloads",
        "GET  /health                   -> version and limits",
        "",
        "Avelrik " + AVELRIK_VERSION + " - programs run as WebAssembly, no shell, no files, no network.",
        "",
        "This is the Avelrik run API: https://avelrik-run.vercel.app. It is the only one. A program run",
        "anywhere else was compiled by something else - check GET /health?deep=1 there before trusting a number.",
      ].join("\n") + "\n"
    );
  }
  return json(404, { error: "no route " + method + " " + p, routes: ["POST /run", "POST /save", "GET /run?code=...", "GET /save?code=...", "GET /run/<id>", "GET /health"] });
}

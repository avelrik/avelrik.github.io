// The runner, in its own thread so a program that never returns can be killed.
import { parentPort } from "node:worker_threads";
import { instantiateBytes, trapMessage } from "./host.mjs";
import { makeGui, LIMITS } from "./gui.mjs";

// the bundle installs a Buffer shim for browsers on the global; Node's own
// Buffer is what wabt and this worker need, so it goes back right after load
const NODE_BUFFER = Buffer;
const { compile } = require("./compiler.js");
globalThis.Buffer = NODE_BUFFER;
const wabtPkg = require("wabt");

// A program that defines scene() -> Mesh can hand its geometry to the page.
// The server appends this epilogue, compiles it with the program, and reads the
// numbers back from stdout. The program's own types do the work, so the runner
// never has to know a struct layout.
function epilogue(colors) {
  return [
    "",
    "# ---- appended by the build service, not part of your program ----",
    "fn __avelrik_build_mesh() {",
    "  let m: Mesh = scene()",
    "  print(\"@@MESH\", len(m.verts), len(m.faces))",
    "  var i: int = 0",
    "  while i < len(m.verts) {",
    "    print(\"V\", fmt(m.verts[i].x, 6), fmt(m.verts[i].y, 6), fmt(m.verts[i].z, 6))",
    "    i = i + 1",
    "  }",
    "  i = 0",
    "  while i < len(m.faces) {",
    "    let f: [int] = m.faces[i]",
    "    print(\"F\", len(f))",
    "    var k: int = 0",
    "    while k < len(f) {",
    "      print(\"I\", f[k])",
    "      k = k + 1",
    "    }",
    "    i = i + 1",
    "  }",
    colors ? "  __avelrik_build_colors()" : "",
    "  print(\"@@END\")",
    "  exit(0)",
    "}",
    colors ? "fn __avelrik_build_colors() {\n  let c: [int] = scene_face_colors()\n  print(\"@@COLORS\", len(c))\n  var j: int = 0\n  while j < len(c) {\n    print(\"C\", c[j])\n    j = j + 1\n  }\n}" : "",
    "",
  ].join("\n");
}

// read the epilogue's numbers back out of what the program printed
function parseMesh(stdout) {
  const lines = String(stdout).split("\n");
  const start = lines.findIndex((l) => l.startsWith("@@MESH"));
  if (start < 0) return { mesh: null, colors: null, text: stdout };
  const head = lines[start].split(/\s+/);
  const nv = Number(head[1]) || 0, nf = Number(head[2]) || 0;
  let at = start + 1;
  const verts = [];
  for (let i = 0; i < nv && at < lines.length; i++, at++) {
    const t = lines[at].split(/\s+/);
    if (t[0] !== "V") break;
    verts.push([Number(t[1]), Number(t[2]), Number(t[3])]);
  }
  const faces = [];
  for (let i = 0; i < nf && at < lines.length; i++) {
    const t = lines[at].split(/\s+/);
    if (t[0] !== "F") break;
    const k = Number(t[1]) || 0;
    at++;
    const f = [];
    for (let j = 0; j < k && at < lines.length; j++, at++) {
      const u = lines[at].split(/\s+/);
      if (u[0] !== "I") break;
      f.push(Number(u[1]));
    }
    faces.push(f);
  }
  let colors = null;
  const cAt = lines.findIndex((l) => l.startsWith("@@COLORS"));
  if (cAt >= 0) {
    const n = Number(lines[cAt].split(/\s+/)[1]) || 0;
    colors = [];
    for (let i = 0; i < n && cAt + 1 + i < lines.length; i++) {
      const t = lines[cAt + 1 + i].split(/\s+/);
      if (t[0] !== "C") break;
      colors.push(Number(t[1]));
    }
  }
  const endAt = lines.findIndex((l) => l === "@@END");
  const rest = lines.slice(0, start).concat(endAt >= 0 ? lines.slice(endAt + 1) : []).join("\n");
  return { mesh: { verts, faces }, colors, text: rest };
}

let wabtReady = null;
function wabt() { if (!wabtReady) wabtReady = wabtPkg(); return wabtReady; }

// a compile error already names its line ("line 2: ..."); anything else keeps
// whatever the compiler said, and the line is pulled out when there is one
// The CLI prefixes a compile or runtime error with the file it came from, and a
// bare "line 1: unknown name 'nope'" says nothing about what it belongs to. The
// release's own runner supplies the name a playground has, program.avk, and the
// rule is the release's: a message that already names an .avk file keeps its own
// name, anything else gets program.avk in front. This mirrors it so the service
// and the release say the same thing about the same failure.
const PROGRAM = "program.avk";
const namedProgram = (m) => /\.avk\b/.test(m) ? m : PROGRAM + ": " + m;

function tidy(e) {
  const m = e && e.message ? String(e.message) : String(e);
  if (/^line \d+:/.test(m)) return namedProgram(m);
  if (/^[A-Za-z0-9_]+\.avk: line \d+:/.test(m)) return m;
  const lm = /\bline (\d+)\b/.exec(m);
  return namedProgram(lm ? "line " + lm[1] + ": " + m : m);
}

function pngSize(bytes) {
  if (!bytes || bytes.length < 24) return null;
  const dv = new DataView(bytes.buffer, bytes.byteOffset || 0, bytes.byteLength);
  if (dv.getUint32(0) !== 0x89504e47) return null;
  return { width: dv.getUint32(16), height: dv.getUint32(20) };
}

async function run(code, maxMs) {
  const t0 = Date.now();
  let bytes, wantMesh = false;
  const src = String(code);
  const withScene = /(^|\n)\s*fn\s+scene\s*\(/.test(src);
  const withColors = /(^|\n)\s*fn\s+scene_face_colors\s*\(/.test(src);
  const body = withScene ? src + epilogue(withColors) : src;
  try {
    const wat = compile(body, "wasm", {});
    const w = await wabt();
    const mod = w.parseWat("program.wat", wat);
    const bin = mod.toBinary({ log: false, write_debug_names: false });
    if (mod.destroy) mod.destroy();
    bytes = new Uint8Array(bin.buffer, bin.byteOffset || 0, bin.byteLength || bin.buffer.byteLength);
  } catch (e) {
    return { stdout: "", error: tidy(e), png: null, compileMs: Date.now() - t0 };
  }
  const compileMs = Date.now() - t0;

  // the clock is split so a caller can tell a slow compiler from a slow draw
  // from a slow picture encode: a total on its own says nothing useful
  let setupMs = 0, drawMs = 0, exportMs = 0;
  const tSetup = Date.now();
  const gui = makeGui(LIMITS);
  gui.setDeadline(Date.now() + maxMs);
  const printed = [];
  const saved = [];
  let inst = null, error = null, outLen = 0, exitCode = null;
  try {
    setupMs = Date.now() - tSetup;
    inst = await instantiateBytes(bytes, {
      gui,
      limits: { maxHeap: LIMITS.maxHeap },
      out: (t) => {
        outLen += String(t).length;
        if (outLen > LIMITS.maxStdout) throw new Error("output over the limit: at most " + LIMITS.maxStdout + " bytes of printed text");
        printed.push(t);
      },
      save: (name, b) => { saved.push({ name: String(name), bytes: b }); return true; },
    });
    gui.attach(inst);
    const tDraw = Date.now();
    inst.exports.main();
    if (withScene && inst.exports.__avelrik_build_mesh) {
      wantMesh = true;
      inst.exports.__avelrik_build_mesh();
    }
    drawMs = Date.now() - tDraw;
  } catch (e) {
    if (e && typeof e.exitCode === "number") exitCode = e.exitCode;
    else error = namedProgram(trapMessage(inst, e));
  }
  if (exitCode !== null && !error) error = exitCode === 0 ? null : "the program exited with code " + exitCode;

  // the picture: the last PNG the program saved, else the canvas it drew on.
  // A program that writes a model and then a frame saves two files, and the
  // model is not a picture - taking the first file handed the .obj back as the
  // image with a width of 0.
  const tExport = Date.now();
  const looksPng = (b) => !!pngSize(b);
  const pngs = saved.filter((s) => looksPng(s.bytes));
  let png = null;
  if (pngs.length) png = pngs[pngs.length - 1].bytes;
  else if (gui.surface.started) { try { png = await gui.surface.png(); } catch (e) { if (!error) error = tidy(e); } }
  exportMs = Date.now() - tExport;
  const size = png ? pngSize(png) : null;
  const raw = printed.join("");
  const parsed = wantMesh ? parseMesh(raw) : { mesh: null, colors: null, text: raw };
  return {
    // what the program wrote, named, so a caller can see a model came back too
    files: saved.map((f) => ({ name: f.name, size: f.bytes.length, bytes: f.bytes, kind: looksPng(f.bytes) ? "png" : "file" })),
    mesh: parsed.mesh,
    colors: parsed.colors,
    stdout: wantMesh ? parsed.text : raw,
    error,
    exit_code: exitCode,
    png: png ? new Uint8Array(png) : null,
    width: size ? size.width : (gui.surface.w || 0),
    height: size ? size.height : (gui.surface.h || 0),
    compileMs,
    setupMs,
    drawMs,
    exportMs,
    totalMs: Date.now() - t0,
    wasmBytes: bytes.length,
  };
}

parentPort.on("message", async (msg) => {
  if (!msg) return;
  if (msg.kind === "warm") {
    try { await wabt(); } catch (e) { /* reported on the first real run */ }
    parentPort.postMessage({ id: msg.id, warm: true });
    return;
  }
  if (msg.kind === "compile") {
    // compile only: the text for the target the caller asked for, nothing run
    const t0 = Date.now();
    let out = { id: msg.id, output: "", error: null, compileMs: 0 };
    try {
      out.output = String(compile(String(msg.code), String(msg.target || "page"), {}));
    } catch (e) {
      out.error = tidy(e);
    }
    out.compileMs = Date.now() - t0;
    parentPort.postMessage(out);
    return;
  }
  let res;
  try {
    res = await run(String(msg.code), msg.maxMs);
  } catch (e) {
    res = { stdout: "", error: tidy(e), png: null };
  }
  const out = { id: msg.id, ...res };
  const transfer = [];
  if (out.png) transfer.push(out.png.buffer);
  // the saved files go back to the host so it can hand out a short-lived link
  for (const f of out.files || []) { if (f.bytes && f.bytes.buffer) transfer.push(f.bytes.buffer); }
  parentPort.postMessage(out, transfer);
});

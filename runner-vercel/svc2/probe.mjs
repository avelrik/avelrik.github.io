import { createRequire } from "node:module"; const require = createRequire(import.meta.url);
import "./vfs.mjs";
import { instantiateBytes, trapMessage } from "./host.mjs";
import { makeGui } from "./gui.mjs";
const { compile } = require("./src/browser_entry.js");
const wabtPkg = require("wabt");
const src = require("node:fs").readFileSync(process.argv[2], "utf8");
const t0 = Date.now();
const w = await wabtPkg();
const wat = compile(src, "wasm", {});
const bin = w.parseWat("p.wat", wat).toBinary({ log: false, write_debug_names: false });
const bytes = new Uint8Array(bin.buffer, bin.byteOffset || 0, bin.byteLength);
console.log("compile ms", Date.now() - t0, "wasm bytes", bytes.length);
const gui = makeGui({ maxHeap: 1 << 30, maxOps: 20000000, maxFrames: 120 });
gui.setDeadline(Date.now() + 120000);
const printed = []; const saved = [];
let inst = null, err = null;
try {
  inst = await instantiateBytes(bytes, { gui, limits: { maxHeap: 1 << 30 }, out: (t) => printed.push(t), save: (n, b) => { saved.push([n, b]); return true; } });
  gui.attach(inst);
  inst.exports.main();
} catch (e) { err = trapMessage(inst, e); }
const mem = inst ? inst.exports.memory.buffer.byteLength : 0;
console.log("err:", err);
console.log("stdout:", JSON.stringify(printed.join("")));
console.log("saved:", saved.map(([n, b]) => n + ":" + b.length));
console.log("peak memory MB:", (mem / 1048576).toFixed(1), "ms", Date.now() - t0, "ops", gui.surface.ops, "canvas", gui.surface.w + "x" + gui.surface.h);
if (saved.length) require("node:fs").writeFileSync("/tmp/proto/svc2/out_probe.png", Buffer.from(saved[0][1]));

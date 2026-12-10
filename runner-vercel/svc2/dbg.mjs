import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const NODE_BUFFER = Buffer;
const { compile } = require("/tmp/proto/svc2/compiler.js");
globalThis.Buffer = NODE_BUFFER;
const { instantiateBytes, trapMessage } = await import("/tmp/proto/svc2/host.mjs");
const { makeGui } = await import("/tmp/proto/svc2/gui.mjs");
const fs = await import("node:fs");
const src = fs.readFileSync("/tmp/scene.avk","utf8");
const epi = `

# ---- appended by the build service ----
fn __avelrik_build_mesh() {
  let m: Mesh = scene()
  print("@@MESH", len(m.verts), len(m.faces))
  print("@@END")
}
`;
const wat = compile(src + epi, "wasm");
const wabt = require("/tmp/proto/svc2/node_modules/wabt");
const w = await wabt();
const bin = w.parseWat("p.wat", wat).toBinary({ log: false, write_debug_names: false });
const bytes = new Uint8Array(bin.buffer, bin.byteOffset || 0, bin.byteLength);
const gui = makeGui({});
const printed = [];
const inst = await instantiateBytes(bytes, { gui, out: (t) => printed.push(t), save: () => true });
gui.attach(inst);
console.log("exports have mesh fn:", typeof inst.exports.__avelrik_build_mesh);
try { inst.exports.main(); } catch (e) { console.log("main err:", trapMessage(inst, e)); }
try { inst.exports.__avelrik_build_mesh(); } catch (e) { console.log("mesh err:", trapMessage(inst, e)); }
console.log("printed:", JSON.stringify(printed.join("")));

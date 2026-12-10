#!/usr/bin/env node
// The four-frame check, extracted so it can be carried into another acceptance
// set without a translation step. It is the same program and the same assertion
// that run in this service's smoke.mjs (check 4c).
//
//   node loop-check.mjs --base http://127.0.0.1:8787
//   node loop-check.mjs --base https://<preview> --bypass <secret>
//
// A preview deployment answers 401 to a plain request, so a bypass value can be
// passed with --bypass or read from VERCEL_AUTOMATION_BYPASS_SECRET. It is
// appended to the two request URLs as a query parameter and is never written to
// a file, printed, or included in a failure message. This option exists so this
// copy and the repo's copy stay the same script; two copies that drift is the
// pattern the import gate exists to stop.
//
// What it asserts: POST /run with the program, ok === true, exactly four saved
// files, all four file links answer 200, and the four bodies have four distinct
// sha256 hashes. Distinctness is the hash of the bytes actually served, never a
// file name or a byte length. Exits 1 on failure and prints the mechanism with
// the symptom.
import { createHash } from "node:crypto";

const args = process.argv.slice(2);
const arg = (k, d) => { const i = args.indexOf("--" + k); return i >= 0 && args[i + 1] ? args[i + 1] : d; };
const BASE = arg("base", "http://127.0.0.1:8787").replace(/\/$/, "");
// read once, used in the URL, never echoed: a bypass value in a log or an error
// string is the same mistake as a bypass value in a commit
const BYPASS = arg("bypass", process.env.VERCEL_AUTOMATION_BYPASS_SECRET || "");
const withBypass = (u) => (BYPASS ? u + (u.includes("?") ? "&" : "?") + "x-vercel-protection-bypass=" + encodeURIComponent(BYPASS) : u);
const UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36";

const PROGRAM = `use model
use shape
use film

let red: Part = paint_rgb(box(0.5, 0.5, 0.5), 220, 20, 20)
let m: Mesh = assemble([red]).mesh
let f: Film = film_new("out/frames", "f", 200, 160, 12, 4)
var i: int = 0
while i < 4 {
  film_begin(f, i)
  let cam: Cam = make_cam(v3(2.4, 1.2 + film_seed(f, i), 2.8), v3(0.0, 0.0, 0.0), v3(0.0, 1.0, 0.0))
  draw_model(m, cam, focal_for(H, 60.0), key_for(cam), fill_for(cam), 200, 180, 140, [], 0.0)
  print("frame", str(i), str(film_end(f, i)))
  i = i + 1
}
`;

const sha = (buf) => createHash("sha256").update(Buffer.from(buf)).digest("hex");

const run = await fetch(withBypass(BASE + "/run?cb=" + Date.now() + "&v=test"), {
  method: "POST",
  headers: { "content-type": "application/json", "user-agent": UA },
  body: JSON.stringify({ code: PROGRAM, v: "test" }),
});
const json = await run.json().catch(() => null);
const files = (json && json.files) || [];

const hashes = [];
const missing = [];
for (const f of files) {
  try {
    const r = await fetch(withBypass(BASE + f.url), { headers: { "user-agent": UA } });
    if (!r.ok) { missing.push(f.name + " link " + r.status); continue; }
    hashes.push(sha(await r.arrayBuffer()));
  } catch (e) { missing.push(f.name + " fetch threw"); }
}
const distinct = new Set(hashes).size;
const ok = !!(json && json.ok === true && files.length === 4 && distinct === 4);

const detail =
  "files " + files.length + ", distinct " + distinct +
  " (film_begin called per frame, distinctness by sha256 of the served bytes)" +
  (missing.length ? ", unfetchable: " + missing.join(", ") : "") +
  (json && json.error ? ", error " + JSON.stringify(json.error).slice(0, 200) : "");

console.log((ok ? "PASS  " : "FAIL  ") + "four frames in a loop are four distinct pictures  " + detail);
if (BYPASS) console.log("bypass: supplied, " + BYPASS.length + " chars, not shown");
console.log("http " + run.status + "  ok=" + (json && json.ok) + "  stdout=" + JSON.stringify(String((json && json.stdout) || "").slice(0, 200)));
if (files.length) console.log("files: " + files.map((f, i) => f.name + " " + (hashes[i] || "-").slice(0, 12)).join("  "));
process.exit(ok ? 0 : 1);

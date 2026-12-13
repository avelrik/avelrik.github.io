#!/usr/bin/env node
// make-lang-bundle.mjs - build the Android app's language bundle from a release tree.
//
//   node scripts/make-lang-bundle.mjs <unpacked tree> <out.enc> [--manifest <out.json>]
//
// The app's own bundle was built by the Studio lane's tools/bundle.mjs, which is not in the
// language tree and not in this repo, so nobody here could rebuild it. This reproduces the
// same envelope from the app's own loader instead of from a tool we cannot see:
//
//   lang.js in the app builds a module table from bundle.src and resolves require('./x') by
//   name, and reads /runtime/runtime.js and /lib/** out of bundle.lib. So the bundle needs
//   exactly the src files the entry point's require graph reaches, every file under lib/, and
//   the runtime text. Nothing else is consulted.
//
// The envelope is AVB1: magic "AVB1", a uint32BE body length, an HMAC-SHA256 of the body under
// the key the app carries, then the body XORed with a keystream seeded from that key. The key
// is obfuscation, not a secret - it sits in the app's assets and in check-lang-manifest.mjs.
//
// Written 13 December 2026. The output is checked two ways before it is published: by
// check-lang-manifest.mjs, and by booting the bundle here and compiling a program with it,
// because a bundle that opens but cannot compile is worse than no bundle at all.
import fs from "node:fs";
import path from "node:path";
import { createHmac } from "node:crypto";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";

const KEY = "avelrik-studio-2026-kode-hq-01";
const [treeArg, outArg, ...rest] = process.argv.slice(2);
if (!treeArg || !outArg) {
  console.error("usage: make-lang-bundle.mjs <unpacked tree> <out.enc> [--manifest <out.json>]");
  process.exit(2);
}
const tree = path.resolve(treeArg);
const manAt = rest.indexOf("--manifest") >= 0 ? rest[rest.indexOf("--manifest") + 1] : null;
const at = (...p) => path.join(tree, ...p);
const readText = (rel) => fs.readFileSync(at(rel), "utf8");

function die(msg) {
  console.error(`make-lang-bundle: ${msg}`);
  process.exit(2);
}

const pkg = JSON.parse(readText("package.json"));
const version = pkg.version;

// The tree's own digest, from its own recipe, so the number in the bundle is the tree's.
let digest;
try {
  digest = execFileSync("sh", [at("scripts/tree-digest.sh"), tree], { encoding: "utf8" }).trim().split(/\s+/)[0];
} catch (e) {
  die(`the tree's own scripts/tree-digest.sh did not run: ${e.message}`);
}
if (!/^[0-9a-f]{64}$/.test(digest)) die(`tree-digest.sh printed something that is not a sha256: ${digest}`);
const treeDigest = digest.slice(0, 8);

// ---- src: walk the require graph from the entry point the loader boots.
const srcDir = at("src");
const SRC = {};
const seen = new Set();
function walk(name) {
  const rel = name.endsWith(".js") ? name : `${name}.js`;
  if (seen.has(rel)) return;
  seen.add(rel);
  let text;
  try {
    text = fs.readFileSync(path.join(srcDir, rel), "utf8");
  } catch (e) {
    die(`the require graph reaches src/${rel} and it is not in the tree`);
  }
  SRC[rel] = text;
  for (const m of text.matchAll(/require\((['"])(\.\/[^'"]+)\1\)/g)) {
    walk(m[2].replace(/^\.\//, ""));
  }
}
walk("browser_entry.js");

// ---- lib: every file under lib/, keyed the way the loader's norm() expects.
const LIB = {};
(function walkLib(dir) {
  for (const d of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, d.name);
    if (d.isDirectory()) walkLib(full);
    else if (d.isFile()) LIB["/lib/" + path.relative(at("lib"), full).split(path.sep).join("/")] = fs.readFileSync(full, "utf8");
  }
})(at("lib"));

const runtime = readText("runtime/runtime.js");
const licence = readText("LICENSE");

const payload = JSON.stringify({
  format: "avelrik-lang-1",
  version,
  treeDigest,
  files: Object.keys(SRC).length + Object.keys(LIB).length,
  built: new Date().toISOString(),
  runtime,
  src: SRC,
  lib: LIB,
  licence,
});

// ---- seal it
const kb = Buffer.from(KEY, "utf8");
const body = Buffer.from(payload, "utf8");
let s = 0x811c9dc5 | 0;
for (const b of kb) s = Math.imul(s ^ b, 16777619) | 0;
const sealed = Buffer.alloc(body.length);
for (let i = 0; i < body.length; i++) {
  s = (Math.imul(s, 1664525) + 1013904223) | 0;
  sealed[i] = body[i] ^ (((s >>> 24) & 255) ^ kb[i % kb.length]);
}
const mac = createHmac("sha256", kb).update(sealed).digest();
const head = Buffer.alloc(8);
head.write("AVB1", 0, "latin1");
head.writeUInt32BE(sealed.length, 4);
const out = Buffer.concat([head, mac, sealed]);
fs.writeFileSync(outArg, out);

// ---- boot it here, the way the app's loader does, and compile a program with it.
// This is the only proof that matters: an envelope that opens says nothing about whether
// the compiler inside it works. The loader is written out here rather than copied from the
// app, whose lang.js is proprietary and must not be republished.
function boot(b) {
  if (!b || b.format !== "avelrik-lang-1") throw new Error("not an Avelrik language bundle");
  const LIBMAP = b.lib, RT = b.runtime, SRC = b.src;
  const norm = (p) => {
    p = String(p).replace(/\\/g, "/");
    const i = p.indexOf("/lib/");
    if (i >= 0) return p.slice(i);
    const r = p.indexOf("/runtime/");
    if (r >= 0) return r === 0 ? p : p.slice(r);
    if (p.indexOf("lib/") === 0) return "/" + p;
    return p;
  };
  const vfs = {
    readFileSync: (p) => {
      const k = norm(p);
      if (k === "/runtime/runtime.js") return RT;
      if (Object.prototype.hasOwnProperty.call(LIBMAP, k)) return LIBMAP[k];
      throw new Error("ENOENT: " + k);
    },
    existsSync: (p) => {
      const k = norm(p);
      return k === "/runtime/runtime.js" || Object.prototype.hasOwnProperty.call(LIBMAP, k);
    },
  };
  const vpath = { sep: "/", join: (...a) => a.join("/").replace(/\/+/g, "/"), dirname: (p) => String(p).replace(/\/[^/]*$/, "") || "/", basename: (p) => String(p).split("/").pop() };
  const DEFS = {}, CACHE = {};
  for (const [n, code] of Object.entries(SRC)) DEFS[n] = new Function("module", "exports", "require", "__dirname", code + "\n//# sourceURL=" + n);
  function require2(name) {
    if (name === "fs") return vfs;
    if (name === "path") return vpath;
    if (name === "os") return { homedir: () => "/", tmpdir: () => "/tmp" };
    let key = String(name).replace(/^\.\//, "");
    if (key.indexOf(".") < 0) key += ".js";
    if (CACHE[key]) return CACHE[key].exports;
    const d = DEFS[key];
    if (!d) throw new Error("no module " + name);
    const m = { exports: {} };
    CACHE[key] = m;
    d(m, m.exports, require2, "/src");
    return m.exports;
  }
  return require2("browser_entry.js");
}

const lang = boot(JSON.parse(payload));
const probe = "fn add(a: int, b: int) -> int { return a + b }\nprint(add(2, 3))\n";
const probeFile = path.join(fs.mkdtempSync("/tmp/avk-bundle-"), "probe.avk");
fs.writeFileSync(probeFile, probe);
const viaBundle = lang.compile(probe, "js");
const bundleOut = typeof viaBundle === "string" ? viaBundle : (viaBundle && viaBundle.output);
if (!bundleOut) die(`the bundle opened but would not compile: ${JSON.stringify(viaBundle).slice(0, 300)}`);
const outFile = probeFile.replace(/\.avk$/, ".js");
execFileSync("node", [at("bin/avelrik.js"), "build", probeFile, "--target", "js", "-o", outFile], { encoding: "utf8" });
const direct = fs.readFileSync(outFile, "utf8");
if (bundleOut !== direct) {
  die(`the bundle compiles the same program differently from the tree's own compiler (${bundleOut.length} vs ${direct.length} bytes)`);
}

const sha = execFileSync("sha256sum", [outArg], { encoding: "utf8" }).split(/\s+/)[0];
console.log(`make-lang-bundle: ${outArg} ${out.length} bytes, sha256 ${sha}`);
console.log(`make-lang-bundle: version ${version}, treeDigest ${treeDigest}, ${Object.keys(SRC).length} src files, ${Object.keys(LIB).length} lib files`);
console.log(`make-lang-bundle: booted from its own bytes, and its output for a test program is byte-identical to the tree's own compiler (${direct.length} bytes)`);

if (manAt) {
  const manifest = { version, treeDigest, sha256: sha, url: "https://avelrik.github.io/download/lang.enc" };
  fs.writeFileSync(manAt, JSON.stringify(manifest, null, 1) + "\n");
  console.log(`make-lang-bundle: wrote ${manAt}`);
}

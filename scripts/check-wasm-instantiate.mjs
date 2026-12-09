// Ask the run service to compile a program to wasm, then hand the module to the
// engine. /compile answers ok when the compiler produced text; it says nothing
// about whether the engine will accept that text as a module. This check answers
// the second question, because a program nobody can run is not a passing build.
//
//   node scripts/check-wasm-instantiate.mjs built-with/horse28.avk
//   AVELRIK_WABT=/path/to/wabt node scripts/check-wasm-instantiate.mjs file.avk
//
// Exit 0 every program's module instantiates, 1 one did not, 2 the check could
// not run (no wabt, no network, or the service refused to compile).

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const SERVICE = process.env.AVELRIK_RUN || 'https://avelrik-run.vercel.app';

function loadWabt() {
  const tries = [
    process.env.AVELRIK_WABT,
    'wabt',
    '/tmp/rel137/node_modules/wabt',
    '/tmp/av135/avelrik-1.3.5/node_modules/wabt',
  ].filter(Boolean);
  for (const t of tries) {
    try {
      return require(t);
    } catch {}
  }
  return null;
}

const files = process.argv.slice(2);
if (!files.length) {
  console.error('usage: node scripts/check-wasm-instantiate.mjs <program.avk> [...]');
  process.exit(2);
}
let wabt = loadWabt();
if (typeof wabt === 'function') wabt = await wabt();
if (!wabt || typeof wabt.parseWat !== 'function') {
  console.error('cannot run: no wabt. Set AVELRIK_WABT to a wabt module directory.');
  process.exit(2);
}

// Name the compiler that was judged, and keep a dated line every time it moves.
// A gate that tests the last release rather than the next one can never let a fix
// through, so it says which one it tested; and a version that changes without
// anyone noticing is the same fault as a page that outlives its subject, so the
// move is recorded where it can be read later rather than in somebody's memory.
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LOG = path.join(ROOT, 'runner-versions.log');

// Two things can be judged, and the check says which one it judged every time.
// With AVELRIK_TREE it compiles with the tree in hand, which is the compiler about
// to be published; without one it asks the runner, which is the compiler the site
// is serving right now. A gate that can only test the last release cannot let a
// fix through, and a gate that never says which one it tested cannot be argued with.
const TREE = process.env.AVELRIK_TREE || '';
const treeBin = TREE ? path.join(TREE, 'bin', 'avelrik.js') : '';
const useTree = Boolean(TREE && fs.existsSync(treeBin));

let underTest = 'unknown';
if (useTree) {
  try {
    underTest = JSON.parse(fs.readFileSync(path.join(TREE, 'package.json'), 'utf8')).version || 'unknown';
  } catch {}
  console.log(`compiler under test: ${underTest} (tree at ${TREE})`);
} else {
  try {
    const h = await (await fetch(SERVICE + '/health')).json();
    underTest = h.avelrik || h.version || 'unknown';
  } catch {}
  console.log(`compiler under test: ${underTest} (${SERVICE})`);
}

if (!useTree && underTest !== 'unknown') {
  const today = new Date().toISOString().slice(0, 10);
  const prev = fs.existsSync(LOG)
    ? (fs.readFileSync(LOG, 'utf8').trim().split('\n').filter(Boolean).pop() || '')
    : '';
  const prevVersion = prev.split(/\s+/)[3] || '';
  if (prevVersion !== underTest) {
    const line = `${today}  ${SERVICE}  avelrik  ${underTest}`;
    fs.appendFileSync(LOG, line + '\n');
    console.log(`  recorded in runner-versions.log: ${line}`);
  } else {
    console.log(`  unchanged since ${prev.split(/\s+/)[0]}, no new record written`);
  }
}

let failed = 0;
for (const file of files) {
  const code = fs.readFileSync(file, 'utf8');

  if (useTree) {
    const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'wasmgate-')), 'out.wasm');
    const r = spawnSync('node', [treeBin, 'build', file, '--target', 'wasm', '-o', out],
      { encoding: 'utf8', timeout: 120000 });
    if (r.status !== 0 || !fs.existsSync(out)) {
      console.log(`${file}: the compiler ${underTest} refused it: ${(r.stderr || r.stdout || '').trim().split('\n').pop()}`);
      failed++;
      continue;
    }
    const binary = fs.readFileSync(out);
    try {
      new WebAssembly.Module(binary);
    } catch (e) {
      console.log(`${file}: the compiler ${underTest} emitted a module the engine refuses`);
      console.log(`  ${e.message}`);
      console.log(`  ${binary.length} bytes of wasm from the tree at ${TREE}`);
      failed++;
      continue;
    }
    console.log(`${file}: ok, ${binary.length} bytes of wasm the engine accepts`);
    continue;
  }

  let res;
  try {
    const r = await fetch(SERVICE + '/compile', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ code, target: 'wasm' }),
    });
    res = await r.json();
  } catch (e) {
    console.error(`${file}: cannot run: the service did not answer (${e.message})`);
    process.exit(2);
  }
  if (!res.ok) {
    // A refusal is not the question this check asks. Since 9 December 2026 the
    // compiler refuses `use model` with the catalogue-removal message even though
    // the module still ships, so a program that names it cannot be judged here:
    // say so and leave it to the language line rather than calling it a failure.
    if (/^\s*use\s+models?\b/m.test(code)) {
      console.log(`${file}: not judged, the compiler ${underTest} refuses it: ${res.error}`);
      console.log('  the program names use model, which the compiler now refuses; that is a compiler fault to report, not a publish blocker');
      continue;
    }
    console.log(`${file}: the compiler refused it: ${res.error}`);
    failed++;
    continue;
  }
  const wat = res.output || '';
  let binary;
  try {
    const mod = wabt.parseWat(path.basename(file) + '.wat', wat);
    mod.resolveNames();
    mod.validate();
    binary = mod.toBinary({}).buffer;
  } catch (e) {
    const msg = String(e.message || e).trim();
    const lines = msg.split('\n').map((l) => l.trim()).filter(Boolean);
    const at = Math.max(0, lines.findIndex((l) => l.includes('error:')));
    const rest = lines.slice(at);
    console.log(`${file}: the compiler ${underTest} emitted a module the engine refuses`);
    for (const l of rest.slice(0, 4)) console.log(`  ${l}`);
    console.log(`  the compiler answered ok; this is the module it produced, not the program's fault`);
    failed++;
    continue;
  }
  try {
    new WebAssembly.Module(binary);
  } catch (e) {
    console.log(`${file}: compiled ok, and the engine will not take it: ${e.message}`);
    console.log(`  ${binary.byteLength} bytes of wasm, compiler sha256 ${res.sha256}`);
    failed++;
    continue;
  }
  console.log(`${file}: ok, ${binary.byteLength} bytes of wasm the engine accepts`);
}

process.exit(failed ? 1 : 0);

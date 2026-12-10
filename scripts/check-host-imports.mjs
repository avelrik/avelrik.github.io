// check-host-imports.mjs - the run service's host must provide every import the
// release's host provides, or a program that uses one fails at instantiate.
//
// Why this exists: on 10 December the site's host.mjs was a hand copy of the
// release's runtime/wasm_host.js and the release had added seven imports since -
// str_join, arr_insert, arr_remove, arr_sort_i, arr_sort_s, map_get_or_i,
// map_get_or_s. Three deploys failed on real runs before one worked, and /health
// was green through all of them because it reported a version rather than a run.
// The release's own scripts/check-runner-imports.js cannot be pointed at this
// bundle: it wants a module exporting runAvelrik, and this artifact is a handler.
//
// WHAT THIS IS NOT: it compares source text, not the imports the module actually
// needs, so it cannot prove the wasm will instantiate; the release's own
// check-runner-imports.js does that and cannot be pointed at this bundle yet.
// This is a stopgap and it has an end date: delete it when the release exports
// makeHost(helpers, overrides) (ordered as 1.3.34 work), because then this host is
// the release's env plus this service's overrides and the release's gate can run
// against the pairing through a thin adapter. Two gates with one owner is the
// arrangement; two gates with two owners is the fault this file exists to stop.
//
// Usage:
//   node scripts/check-host-imports.mjs --release <unpacked avelrik tree> [--host runner-vercel/svc2/host.mjs]
// Exit 1 and name every missing import, because a count is not a report.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const argv = process.argv.slice(2);
const arg = (n, d) => {
  const i = argv.indexOf('--' + n);
  return i >= 0 ? argv[i + 1] : d;
};
const release = arg('release');
const hostPath = arg('host', path.join(root, 'runner-vercel', 'svc2', 'host.mjs'));
if (!release) {
  console.error('check-host-imports: --release <unpacked avelrik tree> is required');
  process.exit(2);
}

const members = (file) => {
  const src = fs.readFileSync(file, 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/[^\n]*/g, '$1');
  const out = new Set();
  for (const m of src.matchAll(/\n\s{2,}([A-Za-z_][A-Za-z0-9_]*)\s*(?::|\([^)\n]*\)\s*\{)/g)) out.add(m[1]);
  return out;
};

const releaseHost = path.join(release, 'runtime', 'wasm_host.js');
if (!fs.existsSync(releaseHost)) {
  console.error('check-host-imports: ' + releaseHost + ' is not there; is --release an unpacked tree?');
  process.exit(2);
}
const want = members(releaseHost);
const have = members(hostPath);
const missing = [...want].filter((n) => !have.has(n)).sort();
const extra = [...have].filter((n) => !want.has(n)).sort();

console.log('check-host-imports: the release host provides ' + want.size + ' members, ' + path.relative(root, hostPath) + ' provides ' + have.size);
if (extra.length) console.log('  extra in this host (its own helpers, not imports): ' + extra.join(', '));
if (missing.length) {
  console.error('  MISSING from this host: ' + missing.join(', '));
  console.error('check-host-imports: ' + missing.length + ' import(s) the release provides are absent here; a program that uses one fails at instantiate');
  process.exit(1);
}
console.log('  every member the release host provides is here');

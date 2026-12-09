// gen-builtins.mjs - the built-in count is measured from the compiler's own
// tables and written into every page that states it.
//
// Why this exists: the same count was typed into five places at five different
// times and no two agreed - index.html said 110, docs/builtins.html said 119 in
// 127 rows, llms.txt said 124, llms-full.txt said 119, and the table under the
// builtins header had 134 rows of 126 names. index.html called its number
// "straight from the compiler" while carrying the one number the compiler does
// not print. The fix is not a sixth number: it is one measurement, one file,
// and every page reading it.
//
// Usage:
//   node scripts/gen-builtins.mjs /path/to/avelrik-<version>   measure, write builtins-facts.json, stamp the pages
//   node scripts/gen-builtins.mjs --check                      change nothing, exit 1 if a page disagrees with the facts
//   node scripts/gen-builtins.mjs --verify-source <dir>        change nothing, exit 1 if the facts disagree with that artifact
//
// What it measures, from <dir>/src/compiler.js:
//   - the switch that types a call: every case label is a built-in that exists
//     on every target (the core). 'match' is a case label there but it is the
//     match expression, not a callable: `match("a","b")` is rejected as
//     "unexpected 'match'", so it is excluded by name and the exclusion is
//     asserted against the compiler rather than assumed.
//   - the per-target tables WEB (browser canvas), GUI_ONLY (native window),
//     DOWNLOAD + NATIVE_FS (files), MEDIA, AI. An entry is either
//     `name: { p: [...] }` or `name: { special: true }`; both count.
// Rows are per-target, so a name that exists on two targets is a row on each:
// rows is larger than names, and the difference is the number of shared names.

// Do not "fix" this back to the compiler's own scripts/gen-builtins.js. That
// script reports 116 and is wrong twice:
//   1. its table regex is anchored to two leading spaces, and those tables put
//      several entries on one line, so it only sees the first entry of each
//      line and misses 11 names;
//   2. it counts `match` as a built-in, because `case 'match':` sits in the
//      same switch. It is the match expression, not a callable: the compiler
//      rejects match("a","b") with "unexpected 'match'".
// Both are asserted against the compiler below rather than assumed, and the
// count that comes out of here is 126 names in 134 rows, which is what the
// builtins page's own table has always contained.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const FACTS = path.join(root, 'builtins-facts.json');
const checkOnly = process.argv.includes('--check');
const verifySource = process.argv.includes('--verify-source');
const srcDir = process.argv.slice(2).find((a) => !a.startsWith('-'));

const TARGETS = [
  ['canvas', ['WEB']],
  ['window', ['GUI_ONLY']],
  ['files', ['DOWNLOAD', 'NATIVE_FS']],
  ['media', ['MEDIA']],
  ['ai', ['AI']],
];
const NOT_A_BUILTIN = ['match']; // a case label in the typing switch, but the match expression

function measure(dir) {
  const file = path.join(dir, 'src', 'compiler.js');
  const src = fs.readFileSync(file, 'utf8');
  const lines = src.split('\n');

  const start = lines.findIndex((l) => /^\s*switch \(n\) \{/.test(l));
  const end = lines.findIndex((l, i) => i > start && /^\s*case '(let|assign|while|forr|fore|ret|if)':/.test(l));
  if (start < 0 || end < 0) throw new Error('cannot find the built-in switch in ' + file);
  const labels = new Set();
  for (const l of lines.slice(start, end)) {
    for (const m of l.matchAll(/case '([a-z_][a-z_0-9]*)':/g)) labels.add(m[1]);
  }
  if (!labels.has('match')) throw new Error('expected "match" among the switch labels; the exclusion list is stale');
  const core = [...labels].filter((n) => !NOT_A_BUILTIN.includes(n));

  const tables = {};
  for (const [, names] of TARGETS) {
    for (const t of names) {
      const m = src.match(new RegExp('^const ' + t + ' = \\{(.*?)^\\};', 's' + 'm'));
      if (!m) throw new Error('cannot find the ' + t + ' table in ' + file);
      tables[t] = [...m[1].matchAll(/([a-z_][a-z_0-9]*): \{ (?:p: \[|special:)/g)].map((x) => x[1]);
    }
  }

  const per = {};
  for (const [label, names] of TARGETS) {
    per[label] = names.reduce((a, t) => a + tables[t].length, 0);
  }
  const all = new Set(core);
  for (const [, names] of TARGETS) for (const t of names) for (const n of tables[t]) all.add(n);

  const rows = core.length + Object.values(per).reduce((a, b) => a + b, 0);
  const shared = rows - all.size;
  return {
    source: path.basename(path.dirname(path.dirname(file))) + ' src/compiler.js',
    measured_from: 'the switch that types a call, and the WEB, GUI_ONLY, DOWNLOAD, NATIVE_FS, MEDIA and AI tables',
    names: all.size,
    rows,
    core: core.length,
    canvas: per.canvas,
    window: per.window,
    files: per.files,
    media: per.media,
    ai: per.ai,
    shared,
  };
}

const fmt = (f) =>
  '<b>' + f.names + ' built-in names</b>, in ' + f.rows + ' rows';

// [file, pattern, replacement built from the facts, what it is]
const PAGES = [
  ['index.html', /(\d+) built-in names, with signatures/,
    (f) => f.names + ' built-in names, with signatures', 'the home page count'],
  ['docs/builtins.html', /<b>\d+ built-in names<\/b>, in \d+ rows/,
    (f) => fmt(f), 'the builtins header'],
  ['docs/builtins.html',
    /Per target: \d+ in the core, on every target, \+\d+ for the browser canvas, \+\d+ for the native window, \+\d+ for native files, \+\d+ for media, \+\d+ for AI calls\./,
    (f) => 'Per target: ' + f.core + ' in the core, on every target, +' + f.canvas + ' for the browser canvas, +' + f.window +
      ' for the native window, +' + f.files + ' for native files, +' + f.media + ' for media, +' + f.ai + ' for AI calls.',
    'the per-target breakdown'],
  ['docs/builtins.html', /Those add up to more than \d+ because/,
    (f) => 'Those add up to more than ' + f.names + ' because', 'the "adds up to more than" clause'],
  ['llms.txt', /all \d+ built-in names/, (f) => 'all ' + f.names + ' built-in names', 'the llms.txt count'],
  ['llms-full.txt', /\d+ built-in names, \d+ rows/,
    (f) => f.names + ' built-in names, ' + f.rows + ' rows', 'the llms-full count'],
  ['llms-full.txt',
    /Per target: \d+ in the core, on every target, \+\d+ for the browser canvas, \+\d+ for the native window, \+\d+ for native files, \+\d+ for media, \+\d+ for AI calls\./,
    (f) => 'Per target: ' + f.core + ' in the core, on every target, +' + f.canvas + ' for the browser canvas, +' + f.window +
      ' for the native window, +' + f.files + ' for native files, +' + f.media + ' for media, +' + f.ai + ' for AI calls.',
    'the llms-full per-target breakdown'],
];

let facts;
if (checkOnly || verifySource) {
  facts = JSON.parse(fs.readFileSync(FACTS, 'utf8'));
  if (verifySource) {
    const fresh = measure(srcDir);
    const diff = Object.keys(fresh).filter((k) => JSON.stringify(fresh[k]) !== JSON.stringify(facts[k]));
    if (diff.length) {
      for (const k of diff) console.error('gen-builtins: ' + k + ': facts say ' + facts[k] + ', the artifact says ' + fresh[k]);
      console.error('gen-builtins: builtins-facts.json is stale against ' + fresh.source + '; re-run without --verify-source');
      process.exit(1);
    }
    console.log('gen-builtins: builtins-facts.json matches ' + fresh.source + ' (' + fresh.names + ' names, ' + fresh.rows + ' rows)');
    process.exit(0);
  }
} else {
  if (!srcDir) {
    console.error('gen-builtins: give the path to an unpacked avelrik source tree, e.g. /tmp/r138/avelrik-1.3.8');
    process.exit(2);
  }
  facts = measure(srcDir);
  fs.writeFileSync(FACTS, JSON.stringify(facts, null, 2) + '\n');
  console.log('gen-builtins: measured ' + facts.names + ' names in ' + facts.rows + ' rows from ' + facts.source);
}

let bad = 0;
for (const [file, re, build, what] of PAGES) {
  const p = path.join(root, file);
  const before = fs.readFileSync(p, 'utf8');
  const want = build(facts);
  if (!re.test(before)) {
    console.error('gen-builtins: ' + file + ' has no match for ' + what + ' - the pattern is stale, not the page');
    bad++;
    continue;
  }
  const after = before.replace(re, want);
  if (checkOnly) {
    if (after !== before) {
      console.error('gen-builtins: ' + file + ' does not carry ' + what + ' (' + want.replace(/<[^>]+>/g, '') + ')');
      bad++;
    }
    continue;
  }
  if (after !== before) {
    fs.writeFileSync(p, after);
    console.log('  ' + file + ': ' + what + ' -> ' + want.replace(/<[^>]+>/g, ''));
  }
}

// The numbers must be on the pages when this finishes: a regex that stopped
// matching leaves the page untouched and the diff empty, so assert the result.
const MUST = [
  ['index.html', String(facts.names) + ' built-in names'],
  ['docs/builtins.html', '<b>' + facts.names + ' built-in names</b>, in ' + facts.rows + ' rows'],
  ['llms.txt', 'all ' + facts.names + ' built-in names'],
  ['llms-full.txt', facts.names + ' built-in names, ' + facts.rows + ' rows'],
  ['docs/builtins.html', '+' + facts.files + ' for native files'],
  ['llms-full.txt', '+' + facts.files + ' for native files'],
];
for (const [file, needle] of MUST) {
  if (!fs.readFileSync(path.join(root, file), 'utf8').includes(needle)) {
    console.error('gen-builtins: ' + file + ' does not carry "' + needle + '"');
    bad++;
  }
}
if (bad) {
  console.error('gen-builtins: ' + bad + ' problem(s)');
  process.exit(1);
}
console.log(checkOnly
  ? 'gen-builtins check passed: every page carries ' + facts.names + ' names in ' + facts.rows + ' rows'
  : 'gen-builtins: pages stamped from builtins-facts.json');

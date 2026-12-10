// check-docs.mjs - the three lists of built-ins must name the same built-ins.
//
//   node scripts/check-docs.mjs <path to avelrik-<version>/docs/SPEC.md> docs/spec.html docs/builtins.html
//
// The lists live in three documents: SPEC.md in the release tarball, the site's
// condensed spec page, and the site's built-in reference. Any name in one and not
// another is a failure, in both directions, and the message says which two
// documents disagree.
//
// Scope: each document's list of built-ins that every target has - SPEC.md's
// "Built-ins (both backends)" section, the same section of the site's spec page,
// and the Core table of the built-in reference. Target-specific names (canvas,
// native window, media) are listed differently in each document and are not
// compared here.
//
//   a name documented but missing from the compiler is a user who calls it and
//   loses an hour; a built-in that exists but is undocumented is one a model
//   reading the reference will never use. Same bug, two directions.
//
// Exit 0 agree, 1 drift, 2 could not compare.

import fs from 'node:fs';

const [specPath, specPagePath, builtinsPath] = process.argv.slice(2);
if (!specPath || !specPagePath || !builtinsPath) {
  console.error('usage: node scripts/check-docs.mjs <SPEC.md> <docs/spec.html> <docs/builtins.html>');
  process.exit(2);
}

const NAME = /^[a-z_][a-z0-9_]*$/;

// Language keywords turn up inside backticked examples on the same lines as the
// lists; they are not built-ins and are never compared.
const KEYWORDS = new Set(['fn', 'let', 'var', 'if', 'else', 'while', 'for', 'in', 'match',
  'struct', 'return', 'break', 'continue', 'true', 'false', 'null', 'use', 'async',
  'await', 'test', 'impl', 'self', 'f', 'n', 'x', 'y', 'z', 'v', 'a', 'b']);

// Fenced blocks and <pre> blocks are samples, not the lists being compared. Their
// backticks and tags would pair up with the inline ones and swallow whole sections.
function stripBlocks(text) {
  return text.replace(/```[\s\S]*?```/g, ' ').replace(/<pre[\s\S]*?<\/pre>/gi, ' ');
}

// `name(` inside a code span, and `a b c` groups of bare names, in either markup.
function namesIn(text) {
  const out = new Set();
  for (const span of text.matchAll(/`([^`]+)`/g)) {
    const body = span[1];
    const call = /^([a-z_][a-z0-9_]*)\(/.exec(body);
    if (call && !KEYWORDS.has(call[1])) { out.add(call[1]); continue; }
    if (/^[a-z_][a-z0-9_]*( [a-z_][a-z0-9_]*)+$/.test(body)) {
      for (const w of body.split(' ')) if (NAME.test(w) && !KEYWORDS.has(w)) out.add(w);
    }
  }
  for (const span of text.matchAll(/<code>([\s\S]*?)<\/code>/g)) {
    const body = span[1].replace(/<[^>]+>/g, '').replace(/&gt;/g, '>').replace(/&lt;/g, '<').replace(/&amp;/g, '&').trim();
    const call = /^([a-z_][a-z0-9_]*)\(/.exec(body);
    if (call && !KEYWORDS.has(call[1])) { out.add(call[1]); continue; }
    if (/^[a-z_][a-z0-9_]*( [a-z_][a-z0-9_]*)+$/.test(body)) {
      for (const w of body.split(' ')) if (NAME.test(w) && !KEYWORDS.has(w)) out.add(w);
    }
  }
  return out;
}

// The built-in reference lists one row per signature.
function namesFromSigCells(text) {
  const out = new Set();
  for (const cell of text.matchAll(/<td class="sig">([\s\S]*?)<\/td>/g)) {
    const body = cell[1].replace(/<[^>]+>/g, '').replace(/&gt;/g, '>').trim();
    const call = /^([a-z_][a-z0-9_]*)\(/.exec(body);
    if (call) out.add(call[1]);
  }
  return out;
}

// The built-ins section of SPEC.md: its un-indented lines that carry code, which
// is the list itself and the rounding rule under it, not the samples beside them.
function specSectionLines(text) {
  const sec = section(text, '## Built-ins (both backends)', '\n## ');
  return sec.split('\n').filter((l) => l.trim() && !l.startsWith('    ') && l.includes('`')).join('\n');
}

// The paragraphs under the built-ins heading of the site's spec page.
function pageListParagraphs(text) {
  const sec = section(text, '<h3>Built-ins (both backends)</h3>', '<h3>');
  return [...sec.matchAll(/<p>([\s\S]*?)<\/p>/g)].map((m) => m[1]).join('\n');
}

function union(a, b) {
  const out = new Set(a);
  for (const n of b) out.add(n);
  return out;
}

function section(text, start, end) {
  const i = text.indexOf(start);
  if (i < 0) return '';
  const j = end ? text.indexOf(end, i + start.length) : -1;
  return j < 0 ? text.slice(i) : text.slice(i, j);
}

let spec, specPage, builtins;
try {
  spec = stripBlocks(fs.readFileSync(specPath, 'utf8'));
  specPage = stripBlocks(fs.readFileSync(specPagePath, 'utf8'));
  builtins = stripBlocks(fs.readFileSync(builtinsPath, 'utf8'));
} catch (e) {
  console.error('doc check NOT run: ' + e.message);
  process.exit(2);
}

// Each document's own list of built-ins, then a name counts as documented in the
// other document if that document names it anywhere: a page may put `sleep` under
// the canvas rules and `download_text` under saving files, and that is documented.
const specList = namesIn(specSectionLines(spec));
const pageList = namesIn(pageListParagraphs(specPage));
const refList = namesFromSigCells(section(builtins, '<h2>Core</h2>', '<h2>'));

const docs = [
  { label: 'SPEC.md (tarball)', list: specList, all: namesIn(spec) },
  { label: specPagePath, list: pageList, all: namesIn(specPage) },
  { label: builtinsPath, list: refList, all: union(namesIn(builtins), namesFromSigCells(builtins)) },
];
for (const d of docs) {
  if (d.list.size < 20) {
    console.error('doc check NOT run: only ' + d.list.size + ' built-in names found in ' + d.label);
    process.exit(2);
  }
}


// Declared gaps, and the release that closes each one.
//
// An exception here is not a pass. It is a dated debt: a name one document is
// known not to carry yet, with the release that will carry it. Once site-version.txt
// reaches that release the exception must be gone, or this check fails - so it
// cannot quietly become permanent, which is what an exception without an end does.
const DECLARED = [
  {
    name: 'finite',
    missingFrom: 'SPEC.md (tarball)',
    until: '1.3.41',
    owner: 'the language line',
    why: 'the compiler has had finite since 1.3.34 and SPEC.md never documented it; the language line documents it in 1.3.41',
  },
];

const siteVersion = (() => {
  try { return fs.readFileSync('site-version.txt', 'utf8').trim(); } catch { return ''; }
})();
const versionCmp = (a, b) => {
  const pa = String(a).split('.').map(Number);
  const pb = String(b).split('.').map(Number);
  for (let i = 0; i < 3; i++) {
    const x = pa[i] || 0, y = pb[i] || 0;
    if (x !== y) return x - y;
  }
  return 0;
};

let bad = 0;

// An expired exception is a failure in its own right, whether or not the drift it
// covered is still there: the debt was due and nobody paid it.
for (const d of DECLARED) {
  if (siteVersion && versionCmp(siteVersion, d.until) >= 0) {
    console.log('doc check FAILED: the declared exception for ' + d.name + ' (missing from ' + d.missingFrom
      + ', owned by ' + d.owner + ') was due at ' + d.until + ' and site-version.txt is ' + siteVersion
      + '; remove it from DECLARED in scripts/check-docs.mjs and let the drift show if it is still there');
    bad = 1;
  }
}
for (let i = 0; i < docs.length; i++) {
  for (let j = i + 1; j < docs.length; j++) {
    const a = docs[i], b = docs[j];
    // A name declared as missing from this document is reported once, below, rather
    // than as drift in every pair it appears in.
    const declaredMissing = (name, docLabel) => DECLARED.some((d) => d.name === name && d.missingFrom === docLabel);
    const onlyA = [...a.list].filter((n) => !b.all.has(n) && !declaredMissing(n, b.label)).sort();
    const onlyB = [...b.list].filter((n) => !a.all.has(n) && !declaredMissing(n, a.label)).sort();
    if (onlyA.length) { console.log('doc drift: ' + a.label + ' names built-ins ' + b.label + ' does not: ' + onlyA.join(', ')); bad = 1; }
    if (onlyB.length) { console.log('doc drift: ' + b.label + ' names built-ins ' + a.label + ' does not: ' + onlyB.join(', ')); bad = 1; }
  }
}
for (const d of DECLARED) {
  if (siteVersion && versionCmp(siteVersion, d.until) >= 0) continue;
  console.log('doc check: declared gap, not drift - ' + d.name + ' is missing from ' + d.missingFrom
    + ' until ' + d.until + ' (' + d.owner + '): ' + d.why);
}
if (bad) { console.log('doc check FAILED: the three built-in lists disagree'); process.exit(1); }
console.log('doc check passed: ' + docs[0].list.size + ' built-in names agree across SPEC.md, ' + specPagePath + ' and ' + builtinsPath);

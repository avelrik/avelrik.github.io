// check-docs.mjs - the site's spec page must not disagree with the tarball's SPEC.md.
//
//   node scripts/check-docs.mjs <path to avelrik-<version>/docs/SPEC.md> docs/spec.html
//
// Two directions, because a page can be behind or ahead:
//   - a name the page's built-in list carries that SPEC.md never mentions at all
//   - a name in SPEC.md's own built-in list that the page does not carry
//
// Library functions (paint, sheet, ...) live in SPEC.md's 3D section, not in its
// built-in list, so they are not compared here; the page documents them elsewhere.
//
// Exit 0 agree, 1 drift, 2 could not compare.

import fs from 'node:fs';

const [specPath, pagePath] = process.argv.slice(2);
if (!specPath || !pagePath) {
  console.error('usage: node scripts/check-docs.mjs <SPEC.md> <docs/spec.html>');
  process.exit(2);
}
let spec, page;
try {
  spec = stripBlocks(fs.readFileSync(specPath, 'utf8'));
  page = stripBlocks(fs.readFileSync(pagePath, 'utf8'));
} catch (e) {
  console.error('doc check NOT run: ' + e.message);
  process.exit(2);
}

const NAME = /^[a-z_][a-z0-9_]*$/;

// Fenced blocks and <pre> blocks are samples, not the lists being compared. Their
// backticks and tags would pair up with the inline ones and swallow whole pages.
function stripBlocks(text) {
  return text.replace(/```[\s\S]*?```/g, ' ').replace(/<pre[\s\S]*?<\/pre>/gi, ' ');
}

// `name(` inside a code span, and `a b c` groups of bare names, in either markup.
function namesIn(text) {
  const out = new Set();
  for (const span of text.matchAll(/`([^`]+)`/g)) {
    const body = span[1];
    const call = /^([a-z_][a-z0-9_]*)\(/.exec(body);
    if (call) { out.add(call[1]); continue; }
    if (/^[a-z_][a-z0-9_]*( [a-z_][a-z0-9_]*)*$/.test(body)) {
      for (const w of body.split(' ')) if (NAME.test(w)) out.add(w);
    }
  }
  for (const span of text.matchAll(/<code>([\s\S]*?)<\/code>/g)) {
    const body = span[1].replace(/<[^>]+>/g, '').replace(/&gt;/g, '>').replace(/&lt;/g, '<').replace(/&amp;/g, '&').trim();
    const call = /^([a-z_][a-z0-9_]*)\(/.exec(body);
    if (call) { out.add(call[1]); continue; }
    if (/^[a-z_][a-z0-9_]*( [a-z_][a-z0-9_]*)*$/.test(body)) {
      for (const w of body.split(' ')) if (NAME.test(w)) out.add(w);
    }
  }
  return out;
}

function section(text, start, end) {
  const i = text.indexOf(start);
  if (i < 0) return '';
  const j = end ? text.indexOf(end, i + start.length) : -1;
  return j < 0 ? text.slice(i) : text.slice(i, j);
}

const specBuiltins = section(spec, '## Built-ins (both backends)', '\n## ');
const pageBuiltins = section(page, '<h3>Built-ins (both backends)</h3>', '<h3>');
if (!specBuiltins.trim() || !pageBuiltins.trim()) {
  console.error('doc check NOT run: could not find the built-ins section in ' + (specBuiltins.trim() ? pagePath : specPath));
  process.exit(2);
}

const specList = namesIn(specBuiltins);
const specAll = namesIn(spec);
const pageList = namesIn(pageBuiltins);

const pageOnly = [...pageList].filter((n) => !specAll.has(n)).sort();
const specOnly = [...specList].filter((n) => !pageList.has(n)).sort();

let bad = 0;
if (pageOnly.length) {
  console.log('doc drift: ' + pagePath + ' names built-ins SPEC.md never mentions: ' + pageOnly.join(', '));
  bad = 1;
}
if (specOnly.length) {
  console.log('doc drift: SPEC.md\'s built-in list has names ' + pagePath + ' does not: ' + specOnly.join(', '));
  bad = 1;
}
if (bad) { console.log('doc check FAILED: ' + (pageOnly.length + specOnly.length) + ' differing name(s)'); process.exit(1); }
console.log('doc check passed: ' + specList.size + ' built-in names agree between ' + pagePath + ' and the tarball\'s SPEC.md');

// audit-numbers.mjs - which numbers on the public pages are stamped from the
// record, and which a person typed by hand and nothing re-derives.
//
//   node scripts/audit-numbers.mjs              summary table, exit 0
//   node scripts/audit-numbers.mjs --md OUT     also write the full list
//
// It asks the stamper itself (--report) which text each rule matched, so the
// stamped population is the one the stamper actually covers rather than a second
// guess at it. A number is stamped when it falls inside a span a rule matched,
// typed when it does not. Typed does not mean wrong: changelog.html's 104 past
// versions are history and should stay typed. It means nothing here checks it.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const mdAt = process.argv.indexOf('--md') > -1 ? process.argv[process.argv.indexOf('--md') + 1] : null;

const rep = JSON.parse(execFileSync('node', [path.join(root, 'scripts/stamp-pages.mjs'), '--report'], { maxBuffer: 1 << 28 }).toString());
const rules = rep.rules.map((r) => ({ ...r, re: new RegExp(r.pattern, 'g') }));

// Files that are transcripts rather than pages, with the reason each is left out of the
// live-number count:
//   built-with/site-generator.txt - a snapshot of the site generator's own source, taken
//   at avelrik 1.3.20 on 10 December 2026 and published as a working example of the
//   language writing a file. Its numbers are that program's, not this release's, and it
//   carries the date and version it was taken from at its head. To make it current, take
//   a new snapshot and change that line.
const TRANSCRIPTS = ['built-with/site-generator.txt'];

const stampedFiles = [];
for (const d of fs.readdirSync(root, { withFileTypes: true })) if (d.isFile() && d.name.endsWith('.html')) stampedFiles.push(d.name);
for (const dir of ['docs', '3d']) {
  const p = path.join(root, dir);
  if (fs.existsSync(p)) for (const f of fs.readdirSync(p)) if (f.endsWith('.html')) stampedFiles.push(dir + '/' + f);
}
stampedFiles.push('llms.txt', 'for-ai.txt');
const extraFiles = ['llms-full.txt', 'sitemap.xml', 'robots.txt'].filter((f) => fs.existsSync(path.join(root, f)));
for (const t of TRANSCRIPTS) {
  const at = stampedFiles.indexOf(t);
  if (at > -1) stampedFiles.splice(at, 1);
  if (fs.existsSync(path.join(root, t))) console.log('excluded (a transcript, not a page): ' + t);
}

// Sentences that describe what a program DOES on failure, which no number can check.
// A number is derivable; a behaviour is not, so each one here is listed by hand with the
// release it was verified on, the date, and the program that was run. The check below
// only proves the sentence is still on the page: if it has been rewritten, the entry
// here has stopped describing it and the claim needs verifying again rather than
// inheriting the last verdict. This is the class that let api.html go on saying that
// exhausting memory stops a program "without a message" after 1.3.34 had started
// printing one.
const BEHAVIOUR = [
  {
    page: 'api.html',
    text: 'Exhausting memory stops the program with <code>runtime error at line N: out of memory</code> and exit status 1.',
    release: '1.3.34',
    verified: '2026-12-10',
    how: 'let a: [int] = [] / while i < 200000000 { push(a, i) i = i + 1 } through bin/avelrik.js of the 1.3.34 tree: "runtime error at line 3: out of memory", exit 1',
  },
  {
    page: 'api.html',
    text: 'On 1.3.33 and earlier it was a silent kernel kill with nothing printed and exit 137.',
    release: '1.3.33',
    verified: '2026-12-09',
    how: 'the 1.3.33 probe recorded in limits.json: killed by the kernel, nothing on either stream, exit 137',
  },
  {
    page: 'api.html',
    text: 'the released 1.3.34 bundle accepted a program of 65,537 bytes and a 1600 by 1251 canvas',
    release: '1.3.34',
    verified: '2026-12-10',
    how: 'a 65,537-byte program printed its output through bin/avelrik.js, and avelrik check accepted canvas(1600, 1251); both re-run on the 1.3.34 tree',
  },
];

const CLS = [
  ['hash64', /\b[0-9a-f]{64}\b/g],
  ['hash12', /\b[0-9a-f]{12}\b/g],
  ['bytes', /\b\d{1,3}(?:,\d{3})*\s?bytes\b/gi],
  ['mb', /\b\d+(?:\.\d+)?\s?(?:MB|GB)\b/g],
  ['kb', /\b\d+(?:\.\d+)?\s?KB\b/g],
  ['version', /\bv?\d+\.\d+\.\d+\b/g],
  ['count', /\b\d[\d,]*\s+(?:built-?ins?|rows?|models?|programs?|pages?|frames?|examples?|lines?|parts?|vertices|faces|tests?|routes?|files?|entries|names|columns|keywords|functions|releases?)\b/gi],
  ['date', /\b\d{4}-\d{2}-\d{2}\b/g],
  ['date', /\b\d{1,2}\s(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s\d{4}\b/g],
];

const out = [];
for (const rel of stampedFiles.concat(extraFiles)) {
  const p = path.join(root, rel);
  if (!fs.existsSync(p)) continue;
  const text = fs.readFileSync(p, 'utf8');
  const spans = [];
  if (stampedFiles.includes(rel)) {
    for (const r of rules) {
      if (r.scope && !r.scope.includes(rel)) continue;
      r.re.lastIndex = 0;
      let m;
      while ((m = r.re.exec(text)) !== null) {
        spans.push([m.index, m.index + m[0].length]);
        if (m[0].length === 0) r.re.lastIndex++;
      }
    }
  }
  const lineOf = (i) => text.slice(0, i).split('\n').length;
  for (const [cls, re] of CLS) {
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(text)) !== null) {
      const s = m.index, e = s + m[0].length;
      out.push({ file: rel, cls, text: m[0], line: lineOf(s), covered: spans.some(([a, b]) => s >= a && e <= b) });
      if (m[0].length === 0) re.lastIndex++;
    }
  }
}

const byFile = {};
for (const o of out) {
  byFile[o.file] = byFile[o.file] || { stamped: 0, typed: 0 };
  o.covered ? byFile[o.file].stamped++ : byFile[o.file].typed++;
}
let ts = 0, tt = 0;
for (const [f, c] of Object.entries(byFile).sort((a, b) => (b[1].stamped + b[1].typed) - (a[1].stamped + a[1].typed))) {
  ts += c.stamped; tt += c.typed;
  console.log(String(c.stamped).padStart(4) + ' stamped ' + String(c.typed).padStart(4) + ' typed   ' + f);
}
console.log('TOTAL ' + ts + ' stamped, ' + tt + ' typed, across ' + Object.keys(byFile).length + ' files');

// The behaviour sentences: each must still be on its page, and each is printed with the
// release it was verified on and the date, so a reader can see what the claim rests on.
let behaviourBad = 0;
console.log('\nbehaviour sentences (verified by hand, not derivable):');
for (const b of BEHAVIOUR) {
  const on = fs.existsSync(path.join(root, b.page)) && fs.readFileSync(path.join(root, b.page), 'utf8').includes(b.text);
  if (!on) {
    behaviourBad++;
    console.error('  MISSING  ' + b.page + ': the sentence this entry verified is no longer on the page, so it needs verifying again: ' + b.text.slice(0, 90));
  } else {
    console.log('  ' + b.page + '  ' + b.release + '  verified ' + b.verified + '  ' + b.how.slice(0, 90));
  }
}
if (behaviourBad) {
  console.error('audit: ' + behaviourBad + ' behaviour sentence(s) changed under their verdict');
  process.exit(1);
}

if (mdAt) {
  const L = ['# Numbers on the public site: stamped or typed by hand', '',
    'Site version ' + rep.version + '. Generated by `node scripts/audit-numbers.mjs --md`.', '',
    'A number is stamped when it falls inside text a stamping rule matched, typed when nothing re-derives it. Typed does not mean wrong: past releases in changelog.html are history and belong typed.', '',
    '**' + ts + ' stamped, ' + tt + ' typed, across ' + Object.keys(byFile).length + ' files.**', '',
    '| file | stamped | typed |', '|---|---|---|'];
  for (const [f, c] of Object.entries(byFile).sort()) L.push('| ' + f + ' | ' + c.stamped + ' | ' + c.typed + ' |');
  for (const title of ['hash64', 'hash12', 'version', 'mb', 'kb', 'bytes', 'count', 'date']) {
    const rows = out.filter((o) => o.cls === title);
    L.push('', '## ' + title + '', rows.filter((o) => o.covered).length + ' stamped, ' + rows.filter((o) => !o.covered).length + ' typed.', '', '| file | line | value |', '|---|---|---|');
    for (const o of rows) if (!o.covered) L.push('| ' + o.file + ' | ' + o.line + ' | `' + o.text.replace(/\|/g, '\\|') + '` |');
  }
  fs.writeFileSync(mdAt, L.join('\n') + '\n');
  console.log('list written to ' + mdAt);
}

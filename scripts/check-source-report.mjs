// check-source-report.mjs - the three archive-dependent checks, verified where the tree
// is not.
//
// CI has no release tree: the archive is committed encrypted because this repo is public,
// and its key is a vault tap that can be outstanding for a day. So the comparison happens
// at prepublish, on the unpacked release, and this checks the record of it: the report
// must exist, name the version this site is serving, name the archive the release record
// names with the same bytes and sha256, and say that every check passed.
//
// Missing, stale or mismatched is a failure. A report that says a check failed is a
// failure. None of those is "could not run": the comparison happened, and this reads what
// it said. Only an unreadable file is exit 2.
//
//   node scripts/check-source-report.mjs
//
// exit 0  the report covers this release and every check in it passed
// exit 1  missing, stale, mismatched, or a check in it failed
// exit 2  a file exists but cannot be read or parsed

import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const reportPath = path.join(root, 'source-report.json');
const recordPath = path.join(root, 'source-archive.txt');
const version = fs.readFileSync(path.join(root, 'site-version.txt'), 'utf8').trim();

const diffs = [];
const ok = (name, detail) => console.log(`MATCHED  ${name}: ${detail}`);
const bad = (name, detail) => { console.log(`DIFFERS  ${name}: ${detail}`); diffs.push(name); };

if (!fs.existsSync(reportPath)) {
  bad('the source report exists', 'source-report.json is missing: the three checks that need the release tree were never written down, so nothing covers them here. Run scripts/make-source-report.mjs at prepublish');
  console.log('check-source-report: 1 difference, nothing was compared');
  process.exit(1);
}

let report;
try {
  report = JSON.parse(fs.readFileSync(reportPath, 'utf8'));
} catch (e) {
  console.error(`check-source-report: source-report.json cannot be read: ${e.message}`);
  process.exit(2);
}

// The record of which archive the release is built from. It is a record, not a served
// file: the source is not distributed, and this says which tarball the report describes.
let record = null;
try {
  const lines = fs.readFileSync(recordPath, 'utf8').split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
  const line = lines.find((l) => l.split(/\s+/)[0] === version);
  if (line) {
    const [v, name, bytes, sha256] = line.split(/\s+/);
    record = { v, name, bytes: Number(bytes), sha256 };
  }
} catch (e) {
  console.error(`check-source-report: source-archive.txt cannot be read: ${e.message}`);
  process.exit(2);
}

if (!record) {
  bad('the release record names a source archive for ' + version,
    `source-archive.txt has no line for ${version}, so the report cannot be tied to an artifact: a report for any tarball would pass`);
} else {
  ok('the release record names a source archive for ' + version, `${record.name}, ${record.bytes} bytes, SHA-256 ${record.sha256}`);
}

report.version === version
  ? ok('the report names this release', `the report says ${report.version}, site-version.txt says ${version}`)
  : bad('the report names this release', `the report says ${report.version}, site-version.txt says ${version}: it was generated for another release`);

if (record) {
  const a = report.archive || {};
  a.name === record.name
    ? ok('the report names the recorded archive', a.name)
    : bad('the report names the recorded archive', `the report says ${a.name}, the record says ${record.name}`);
  a.bytes === record.bytes
    ? ok('the report\'s byte count', `${a.bytes} bytes`)
    : bad('the report\'s byte count', `the report says ${a.bytes} bytes, the record says ${record.bytes}`);
  a.sha256 === record.sha256
    ? ok('the report\'s sha256', a.sha256)
    : bad('the report\'s sha256', `the report says ${a.sha256}, the record says ${record.sha256}: the report describes a different artifact`);
}

const checks = Array.isArray(report.checks) ? report.checks : [];
const wanted = ['docs', 'builtins-against-compiler', 'models'];
for (const name of wanted) {
  const c = checks.find((x) => x.name === name);
  if (!c) { bad(`the report covers ${name}`, 'no result for it in source-report.json'); continue; }
  if (c.result === 'pass') ok(`the report covers ${name}`, c.detail || 'passed');
  else bad(`the report covers ${name}`, `${c.result}: ${c.detail || '(no detail)'}`);
}
for (const c of checks) {
  if (!wanted.includes(c.name)) bad(`the report has no unknown checks`, `${c.name} is in the report and this check does not know it`);
}

if (report.generated_at) ok('the report says when it was generated', report.generated_at);

if (diffs.length) {
  console.log(`check-source-report: ${diffs.length} difference(s). The three checks that need the release tree are not covered for ${version}.`);
  process.exit(1);
}
console.log(`check-source-report: source-report.json covers ${version}: the doc check, the built-in count against the compiler and the model count all passed when the release tree was unpacked`);

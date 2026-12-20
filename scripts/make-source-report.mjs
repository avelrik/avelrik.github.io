// make-source-report.mjs - the three archive-dependent checks, run where the tree is,
// written down so CI can check the report instead of needing the tree.
//
// The doc check, the built-in count against the compiler and the model count all compare
// the site's pages with the release's own tree. CI has no tree: the archive is committed
// encrypted because this repo is public, and its key is a vault tap that can be outstanding
// for a day. So the comparison happens here, at prepublish, on the unpacked release, and
// what CI verifies is this report: that it exists, that it names the version being
// released, that its sha256 is the archive the release record names, and that every check
// in it passed.
//
//   node scripts/make-source-report.mjs --tree /tmp/avelrik-1.3.99 --archive /downloads/avelrik-1.3.99-cae64b83.tgz
//
// Exit 0 when the report was written, whatever the checks said: the report records what
// happened, and check-source-report.mjs is what turns a failing check into a failing build.
// Exit 2 when the report could not be written at all.
//
// The report is a record of a run, not a claim that the checks pass. A "fail" in it is
// meant to be read, and it fails the build.

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const arg = (name) => {
  const i = args.indexOf(`--${name}`);
  return i === -1 ? null : args[i + 1];
};
const root = process.cwd();
const tree = arg('tree');
const archive = arg('archive');
const out = arg('out') || path.join(root, 'source-report.json');

if (!tree || !archive) {
  console.error('make-source-report: --tree and --archive are both required');
  process.exit(2);
}
if (!fs.existsSync(tree)) {
  console.error(`make-source-report: no tree at ${tree}`);
  process.exit(2);
}
if (!fs.existsSync(archive)) {
  console.error(`make-source-report: no archive at ${archive}`);
  process.exit(2);
}

let version = null;
try {
  version = JSON.parse(fs.readFileSync(path.join(tree, 'package.json'), 'utf8')).version;
} catch (e) {
  console.error(`make-source-report: cannot read ${tree}/package.json: ${e.message}`);
  process.exit(2);
}
const siteVersion = fs.readFileSync(path.join(root, 'site-version.txt'), 'utf8').trim();
if (version !== siteVersion) {
  // Not fatal to writing the report, but it must not be silent: a report for one release
  // checked against another release's pages is the failure this whole file exists to stop.
  console.error(`make-source-report: the tree says ${version} and site-version.txt says ${siteVersion}`);
  process.exit(2);
}

const sha256 = createHash('sha256').update(fs.readFileSync(archive)).digest('hex');
const bytes = fs.statSync(archive).size;

function run(name, cmd, cmdArgs, note) {
  let output = '';
  let code = 0;
  try {
    output = execFileSync(cmd, cmdArgs, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (e) {
    output = `${e.stdout || ''}${e.stderr || ''}`;
    code = typeof e.status === 'number' ? e.status : 2;
  }
  const lines = output.split('\n').map((l) => l.trim()).filter(Boolean);
  // The line that says what happened, not the stack trace: a crash prints twenty lines of
  // node internals above the one that names the disagreement.
  // A thrown error prints the source line that threw it before the message that says
  // what is wrong, so the message wins: the report is read by a person, not a parser.
  const said = lines.find((l) => /^Error: /.test(l))
    || lines.find((l) => /^[a-z-]+: (FAILED|the |a |cannot|no )/i.test(l) && !/\bthrow new Error\b/.test(l))
    || lines.find((l) => /FAILED|drift|does not|cannot/.test(l) && !/\bthrow new Error\b/.test(l))
    || lines[0] || '(no output)';
  const result = code === 0 ? 'pass' : code === 1 ? 'fail' : 'cannot-run';
  return { name, result, exit: code, detail: said.slice(0, 400), note: note || null };
}

const checks = [
  run('docs', 'node', ['scripts/check-docs.mjs', path.join(tree, 'docs/SPEC.md'), 'docs/spec.html', 'docs/builtins.html']),
  run('builtins-against-compiler', 'node', ['scripts/gen-builtins.mjs', '--verify-source', tree]),
  run('models', 'node', ['scripts/gen-shelf.mjs', path.join(tree, 'lib/models'), '--check'],
    fs.existsSync(path.join(tree, 'lib/models/variants.txt')) ? null : 'the artifact carries lib/models without variants.txt'),
];

const report = {
  version,
  // The canonical name a release publishes, not the local file's name: the file on this
  // box carries the build hash in it, and source-archive.txt records the release's name.
  archive: { name: `avelrik-${version}.tar.gz`, file: path.basename(archive), bytes, sha256 },
  generated_at: new Date().toISOString(),
  generated_by: 'scripts/make-source-report.mjs on the release machine, against the unpacked release',
  checks,
};
fs.writeFileSync(out, JSON.stringify(report, null, 2) + '\n');
for (const c of checks) console.log(`${c.result.toUpperCase().padEnd(11)} ${c.name}: ${c.detail}`);
console.log(`wrote ${path.relative(root, out)} for ${version}: ${checks.filter((c) => c.result === 'pass').length} passed, ` +
  `${checks.filter((c) => c.result === 'fail').length} failed, ${checks.filter((c) => c.result === 'cannot-run').length} could not run`);

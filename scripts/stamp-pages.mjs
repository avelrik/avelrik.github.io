// stamp-pages.mjs - the version, the release's filenames and their sizes are
// typed once, in site-version.txt and release-assets.txt, and written into the
// pages here.
//
//   node scripts/stamp-pages.mjs            rewrite the pages in place
//   node scripts/stamp-pages.mjs --check    change nothing, exit 1 if a page is stale
//
// Why this exists: those strings were typed into the pages by hand, and 1.3.5
// shipped with a home page offering "Download 1.2.4" over a 1.3.5 link, a
// download page printing "sh install.sh avelrik-1.2.3.tgz", and an install page
// naming AvelrikSetup-1.2.3.exe with that file's size and hash. check-version.sh
// could not see any of it: it only matched footers and release links. Now the
// strings come from one place and the check proves the stamping ran.
//
// What is stamped: the two asset filenames, their byte counts, their hashes,
// the sizes in KB and MB, the install command, and the "Version X" claim a page
// makes about itself. Sizes are computed, never typed: KB is bytes/1024 rounded
// to a whole number, MB is bytes/1,000,000 to one decimal.
//
// Historical text is not touched: changelog.html keeps every release it names,
// llms-full.txt keeps its provenance note, and a copy under /download/ keeps its
// own name.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const checkOnly = process.argv.includes('--check');

let version;
try {
  version = fs.readFileSync(path.join(root, 'site-version.txt'), 'utf8').trim();
} catch (e) {
  console.error('stamp: cannot read site-version.txt: ' + e.message);
  process.exit(2);
}

let assetLines;
try {
  assetLines = fs.readFileSync(path.join(root, 'release-assets.txt'), 'utf8');
} catch (e) {
  console.error('stamp: cannot read release-assets.txt: ' + e.message);
  process.exit(2);
}
const line = assetLines
  .split('\n')
  .filter((l) => l.trim() && !l.trim().startsWith('#'))
  .map((l) => l.trim().split(/\s+/))
  .find((cols) => cols[0] === version);
if (!line) {
  console.error('stamp: release-assets.txt has no line for ' + version);
  process.exit(2);
}
const [, tgz, tgzBytes, tgzSha, exe, exeBytes, exeSha] = line;
if (!tgz || !exe || !tgzSha || !exeSha || tgzSha === '-' || exeSha === '-') {
  console.error('stamp: the ' + version + ' line is missing a name, a size or a hash');
  process.exit(2);
}
const exeMb = (Number(exeBytes) / 1e6).toFixed(1);   // the setup carries its own runtime, so it is measured in MB
const mb = (Number(tgzBytes) / 1e6).toFixed(1);

// [pattern, replacement, files it applies to (null = every listed file)]
const RULES = [
  // names, wherever a command, a link text or a sentence carries them
  [/(?<!\/download\/)avelrik-\d+\.\d+\.\d+(?:-[0-9a-f]+)?\.tgz/g, tgz, null],
  [/(?<!\/download\/)AvelrikSetup-\d+\.\d+\.\d+(?:-[0-9a-f]+)?\.exe/g, exe, null],
  // the page saying which version it documents: "Version 1.3.5." and "Version 1.3.5:"
  [/(Version\s+)\d+\.\d+\.\d+(?=[.:<])/g, '$1' + version, null],
  // the button that says what it downloads
  [/(Download\s+)\d+\.\d+\.\d+(<small>)/g, '$1' + version + '$2', ['index.html']],

  // the release tag inside an asset URL: it must be the release that owns the
  // file, and for the current assets that is this version. Scoped to the same
  // pages as the names, so historical links in changelog.html are untouched.
  [/(releases\/download\/)v\d+\.\d+\.\d+(\/(?:avelrik-|AvelrikSetup-|compiler-bundle-))/g, '$1v' + version + '$2', null],
  // the machine-readable claim about which version this is
  [/("softwareVersion":")[0-9]+\.[0-9]+\.[0-9]+(")/g, '$1' + version + '$2', null],

  // the sizes, each in the sentence that carries it
  [/(Download\s+\d+\.\d+\.\d+<small>)\d+\.\d+ MB tarball/g, '$1' + mb + ' MB tarball', ['index.html']],
  [/(Windows setup<small>)\d+\.\d+ MB/g, '$1' + exeMb + ' MB', ['index.html']],
  [/(Download the setup<small>)\d+\.\d+ MB/g, '$1' + exeMb + ' MB', ['install.html']],
  [/(It is )\d+\.\d+ MB(, because it brings)/g, '$1' + exeMb + ' MB$2', ['download.html']],
  [/(<small>)\d+\.\d+ MB(, Windows)/g, '$1' + exeMb + ' MB$2', ['install.html']],
  
  [/(installer, )\d+\.\d+ MB/g, '$1' + exeMb + ' MB', ['llms.txt']],

  // the byte counts and hashes in the rows and sentences that carry a name
  // a table row that links the name: <td><a href="...">name</a></td><td>N bytes</td><td class="sig">hash</td>
  // the older rules below assume a bare <td>name</td> and stopped matching when the
  // row grew a link, which is how 1.3.7 shipped a row with the last release's numbers
  [/(avelrik-\d+\.\d+\.\d+(?:-[0-9a-f]+)?\.tgz<\/a><\/td><td>)\d+ bytes(<\/td><td class="sig">)[0-9a-f]{64}/g,
    '$1' + tgzBytes + ' bytes$2' + tgzSha, ['download.html']],
  [/(AvelrikSetup-\d+\.\d+\.\d+(?:-[0-9a-f]+)?\.exe<\/a><\/td><td>)\d+ bytes(<\/td><td class="sig">)[0-9a-f]{64}/g,
    '$1' + exeBytes + ' bytes$2' + exeSha, ['download.html']],
  [/<td>(avelrik-\d+\.\d+\.\d+(?:-[0-9a-f]+)?\.tgz)<\/td><td>\d+ bytes<\/td><td class="sig">[0-9a-f]{64}<\/td>/g,
    '<td>' + tgz + '</td><td>' + tgzBytes + ' bytes</td><td class="sig">' + tgzSha + '</td>', ['download.html']],
  [/<td>(AvelrikSetup-\d+\.\d+\.\d+(?:-[0-9a-f]+)?\.exe)<\/td><td>\d+ bytes<\/td><td class="sig">[0-9a-f]{64}<\/td>/g,
    '<td>' + exe + '</td><td>' + exeBytes + ' bytes</td><td class="sig">' + exeSha + '</td>', ['download.html']],
  [/(AvelrikSetup-\d+\.\d+\.\d+(?:-[0-9a-f]+)?\.exe<\/a>, )\d+ bytes, SHA-256 <code>[0-9a-f]{64}<\/code>/g,
    '$1' + exeBytes + ' bytes, SHA-256 <code>' + exeSha + '</code>', ['download.html']],
  [/The file is <code>AvelrikSetup-\d+\.\d+\.\d+(?:-[0-9a-f]+)?\.exe<\/code>, \d+\s*\n?\s*bytes\. SHA-256: <code>[0-9a-f]{64}<\/code>/g,
    'The file is <code>' + exe + '</code>, ' + exeBytes + '\n bytes. SHA-256: <code>' + exeSha + '</code>', ['install.html']],
];

const FILES = [
  'index.html', 'download.html', 'install.html', 'build.html', 'play.html',
  'docs/language.html', 'docs/cli.html', 'docs/features.html', 'docs/limits.html',
  'docs/roadmap.html', 'llms.txt', 'for-ai.txt',
];

let stale = 0;
for (const rel of FILES) {
  const p = path.join(root, rel);
  if (!fs.existsSync(p)) continue;
  const before = fs.readFileSync(p, 'utf8');
  let after = before;
  for (const [re, to, scope] of RULES) {
    if (scope && !scope.includes(rel)) continue;
    after = after.replace(re, to);
  }
  if (after === before) continue;
  stale++;
  const a = before.split('\n'), b = after.split('\n');
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if (a[i] !== b[i]) {
      console.log('  ' + rel + ':' + (i + 1) +
        '\n    was: ' + (a[i] || '').trim().slice(0, 200) +
        '\n    now: ' + (b[i] || '').trim().slice(0, 200));
    }
  }
  if (!checkOnly) fs.writeFileSync(p, after);
}

// The pages must carry these strings when this finishes. A regex that has
// stopped matching leaves the page untouched and the before/after diff empty,
// so this is the only thing that notices a rule going quiet.
const MUST = [
  ['download.html', tgz, 'the tarball name'],
  ['download.html', tgzBytes + ' bytes', 'the tarball size'],
  ['download.html', tgzSha, 'the tarball SHA-256'],
  ['download.html', exe, 'the setup name'],
  ['download.html', exeBytes + ' bytes', 'the setup size'],
  ['download.html', exeSha, 'the setup SHA-256'],
  ['install.html', exe, 'the setup name'],
  ['install.html', exeBytes, 'the setup size'],
  ['install.html', exeSha, 'the setup SHA-256'],
  ['release-assets.txt', tgz, 'the tarball name in the release record'],
];
let missing = 0;
for (const [file, needle, what] of MUST) {
  const p2 = path.join(root, file);
  if (!fs.existsSync(p2)) continue;
  if (!fs.readFileSync(p2, 'utf8').includes(needle)) {
    console.error('stamp: ' + file + ' does not carry ' + what + ' (' + needle.slice(0, 40) + ')');
    missing++;
  }
}
if (missing) {
  console.error('stamp: ' + missing + ' string(s) missing: a rule has stopped matching');
  process.exit(1);
}


if (checkOnly) {
  if (stale) { console.log('stamp check FAILED: ' + stale + ' page(s) do not carry ' + version + "'s filenames and numbers"); process.exit(1); }
  console.log("stamp check passed: every page carries " + version + "'s filenames and numbers");
  process.exit(0);
}
console.log(stale ? 'stamped ' + stale + ' page(s) for ' + version : 'nothing to stamp: the pages already carry ' + version);

// stamp-pages.mjs - the version, the release's filenames and their sizes are
// typed once, in site-version.txt and release-assets.txt, and written into the
// pages here.
//
//   node scripts/stamp-pages.mjs            rewrite the pages in place
//   node scripts/stamp-pages.mjs --check    change nothing, exit 1 if a page is stale
//   node scripts/stamp-pages.mjs --report   print every rule and what it matched, change nothing
//
// Every rule must find its shape at least once, in both modes. A rule whose page
// was restructured matches nothing, changes nothing, and leaves an empty diff:
// on 10 Dec that is how index.html kept "1.5 MB" for a 0.79 MB app while
// --check passed. A rule that matches nothing is now a failure, and --report
// prints the population each rule actually covers, so the numbers a page carries
// can be sorted into stamped and typed.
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
import zlib from 'node:zlib';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const checkOnly = process.argv.includes('--check');
const report = process.argv.includes('--report');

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
const [, tgzField, tgzBytesField, tgzShaField, exe, exeBytes, exeSha] = line;
// The Windows version the setup was verified on is a fact about a CI run, and the run is named on
// this release's record line: "run 48954355919 installs the setup silently on Windows Server 2025
// x64". The pages take the name from there instead of typing it, so a page cannot disagree with the
// record. The record is still typed by a person off that run's log: this moves a wrong number from
// two pages to one line, which is a smaller fault, not the same as no fault.
const recordNote = line.slice(9).join(' ');
const osName = (recordNote.match(/on (Windows Server \d{4}) x64/) || [])[1] || null;
const OS_PAGES = ['install.html', 'download.html'];
const osOnPages = OS_PAGES.filter((f) => {
  try { return /Windows Server \d{4}/.test(fs.readFileSync(path.join(root, f), 'utf8')); } catch { return false; }
});
if (osOnPages.length && !osName) {
  console.error(`stamp: ${osOnPages.join(" and ")} name a Windows Server version, and the ${version} line of release-assets.txt does not say which one the run used`);
  process.exit(2);
}
// A line may name no archive: this site ships a Windows setup and no tarball, so
// the tarball columns are '-' for the current release. The tarball rules and the
// must-carry list below are switched off for that line, and a page that still
// carries a .tgz name is then a fault rather than something to stamp.
const hasTgz = Boolean(tgzField && tgzField !== '-' && tgzShaField && tgzShaField !== '-');
const tgz = hasTgz ? tgzField : null;
const tgzBytes = hasTgz ? tgzBytesField : null;
const tgzSha = hasTgz ? tgzShaField : null;
if (!exe || !exeBytes || !exeSha || exeSha === '-') {
  console.error('stamp: the ' + version + ' line is missing a setup name, a size or a hash');
  process.exit(2);
}
const app = line[9] && !line[9].startsWith('note=') && line[9] !== '-' ? line[9] : null;
const appBytes = app ? line[10] : null;
const appSha = app && line[11] && line[11] !== '-' ? line[11] : null;
// The app's own version is read from the manifest that describes the app, so the
// sentence on the page cannot disagree with the file a phone installs.
const appMb = appBytes ? (Number(appBytes) / 1e6).toFixed(1) : null;
const appVersion = JSON.parse(fs.readFileSync(path.join(root, 'download/app-manifest.json'), 'utf8')).versionName;
// The examples zip is a download on the same page as the setup. Its size and hash
// are read from the file that ships, so the sentence beside it cannot drift.
const zipPath = path.join(root, 'download/avelrik-examples.zip');
let zip = null;
if (fs.existsSync(zipPath)) {
  const zbytes = fs.readFileSync(zipPath);
  zip = { bytes: zbytes.length, sha: createHash('sha256').update(zbytes).digest('hex') };
}
// A sentence that quotes a served file's size and hash is a claim anyone can
// check, so the numbers are read from the file itself. The file is found by the
// name the sentence uses; a name this repo holds zero or two of is a failure,
// because then the page is asserting something nothing here can settle.
const byName = new Map();
(function index(dir) {
  for (const d of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
    if (d.name === '.git' || d.name === 'node_modules') continue;
    const rel = dir === '.' ? d.name : dir + '/' + d.name;
    if (d.isDirectory()) index(rel);
    else {
      const list = byName.get(d.name) || [];
      list.push(rel);
      byName.set(d.name, list);
    }
  }
})('.');
const claimProblems = [];
function assetClaim(name) {
  const list = byName.get(name) || [];
  if (list.length !== 1) {
    claimProblems.push(name + ' is quoted with a size and hash and this repo holds ' + list.length + ' file(s) named that');
    return null;
  }
  const bytes = fs.readFileSync(path.join(root, list[0]));
  return {
    path: list[0],
    bytes: bytes.length,
    sha: createHash('sha256').update(bytes).digest('hex'),
    newlines: (bytes.toString('utf8').match(/\n/g) || []).length,
  };
}
const film = assetClaim('film3d.txt');
const filmFinal = assetClaim('film3d-final.txt');
// The silent cut was built on avelrik 1.3.35, in a tree this site does not publish, so
// none of its numbers can be read out of a file here. They live in one record, which the
// rebuild script sources and this stamper fills the page from, so the page cannot state a
// hash the script does not gate on, or the other way round.
const filmBuild = (() => {
  const f = path.join(root, 'built-with/film3d-build.txt');
  if (!fs.existsSync(f)) { claimProblems.push('built-with/film3d-build.txt is missing: the film page quotes its numbers'); return null; }
  const out = {};
  for (const line of fs.readFileSync(f, 'utf8').split('\n')) {
    const m = line.match(/^([A-Z_]+)=(\S+)$/);
    if (m) out[m[1]] = m[2];
  }
  for (const k of ['TREE_BYTES', 'TREE_ENTRIES', 'TREE_SHA', 'COMPILER_SHA', 'LIB_SHA', 'PROGRAM_SHA', 'FRAMES', 'FILM_BYTES', 'FILM_SHA']) {
    if (!out[k]) claimProblems.push('built-with/film3d-build.txt has no ' + k);
  }
  return out;
})();
if (filmFinal && filmBuild && filmFinal.sha !== filmBuild.PROGRAM_SHA) {
  claimProblems.push('built-with/film3d-final.txt is sha256 ' + filmFinal.sha + ' and the build record says the film was rendered from ' + filmBuild.PROGRAM_SHA);
}

// The run service's limits are measured, not copied: limits.json holds each one with
// the value, the bracket it was measured between, the refusal the runner gives and
// the program that was used, plus the runner version and the date. The pages that
// state a limit are stamped from it, so two pages cannot disagree with each other or
// with the record, which is how api.html and for-ai.txt came to say 384 MB while the
// runner said 1024 MB.
const limitsPath = path.join(root, 'limits.json');
const limits = fs.existsSync(limitsPath) ? JSON.parse(fs.readFileSync(limitsPath, 'utf8')).limits : null;
const commas = (n) => Number(n).toLocaleString('en-US');
const LIMIT_PAGES = ['api.html', 'for-ai.txt'];
// The homepage's JSON-LD used to say softwareVersion 1.3.20 while the runner served
// 1.3.34: the field a search engine or a model actually reads was the only place on
// the site that nothing compared with anything. It is now stamped from site-version.txt
// like every other version of the language on this site, because the SoftwareApplication
// it describes is the language this site publishes. The runner is a separate deploy with
// its own page (api.html and for-ai.txt carry its version from limits.json), so on
// 10 December the structured data said 1.3.40 while the runner served 1.3.37, and that
// is the truthful pair. The setup keeps its own node and its own version because it is
// a different artifact again.
const limitsRecord = limitsPath && fs.existsSync(limitsPath) ? JSON.parse(fs.readFileSync(limitsPath, 'utf8')) : null;
// The archive on download.html is the release this site publishes, so it is named from
// site-version.txt. It used to be named from limits.json's runner_version, which is the
// same number only while the site and the runner are on the same release: on 10 December
// the site moved to 1.3.40 while the runner stayed on 1.3.37, and the page then kept
// offering 1.3.37's archive as "the tree the changelog describes".
const archiveName = fs.existsSync(path.join(root, 'download'))
  ? (fs.readdirSync(path.join(root, 'download')).find((f) => f === 'avelrik-' + version + '.tar.gz') || null)
  : null;
// The download page states the archive's byte count and SHA-256 in a sentence. Nothing
// stamped that sentence, so it kept 1.3.34's name, size and hash while the archive beside
// it was 1.3.36 - the same shape as the setup sizes, and caught by the same idea: a figure
// that describes a file on the page is read from that file.
const archiveBytes = archiveName ? fs.statSync(path.join(root, 'download', archiveName)).size : null;
const archiveSha = archiveName
  ? createHash('sha256').update(fs.readFileSync(path.join(root, 'download', archiveName))).digest('hex')
  : null;
// How many files the archive carries, counted out of the archive: install.html states the
// number as the proof that the setup's payload was compared file for file, and a number
// typed into a page is the number that goes stale at the next release.
function countFilesInTarGz(file) {
  const tar = zlib.gunzipSync(fs.readFileSync(file));
  let n = 0, off = 0;
  while (off + 512 <= tar.length) {
    const block = tar.subarray(off, off + 512);
    if (block.every((b) => b === 0)) break;
    const name = block.subarray(0, 100).toString('utf8').replace(/\0.*$/, '');
    const size = parseInt(block.subarray(124, 136).toString('utf8').trim() || '0', 8) || 0;
    const type = String.fromCharCode(block[156] || 48);
    if (name && (type === '0' || type === '\0') && !name.endsWith('/')) n++;
    off += 512 + Math.ceil(size / 512) * 512;
  }
  return n;
}
const archiveFileCount = archiveName ? countFilesInTarGz(path.join(root, 'download', archiveName)) : null;

// The stylesheet's cache key is the first twelve hex of the file's own hash. It was
// typed into every page and had gone stale against style.css, so a style change would
// have shipped into a cache that never revalidated.
const stylePath = path.join(root, 'style.css');
const styleKey = fs.existsSync(stylePath)
  ? createHash('sha256').update(fs.readFileSync(stylePath)).digest('hex').slice(0, 12)
  : null;

// The built-in count is NOT stamped here. scripts/gen-builtins.mjs owns it: it measures
// src/compiler.js of a named release tree into builtins-facts.json and writes the count
// into every page that states it. A rule here would compute the count from the rendered
// table on docs/builtins.html, which is the page agreeing with itself, one step short of
// deriving it. The two are checked against each other by that script's --check.

const exeMb = (Number(exeBytes) / 1e6).toFixed(1);   // the setup carries its own runtime, so it is measured in MB
const mb = hasTgz ? (Number(tgzBytes) / 1e6).toFixed(1) : null;

// [pattern, replacement, files it applies to (null = every listed file)]
// benchmarks.html's "Where Avelrik loses" list is arithmetic on the table above it, and
// arithmetic typed by hand goes stale the same way a filename does: the table moves with a
// new run and the sentence beside it keeps the old ratio. The numbers here are computed
// from the results file the page links, which is the archive's own bench/results.md, so the
// section cannot disagree with the table it is describing. The prose is the template; only
// the figures come from the file.
function benchmarksLoses() {
  const dir = path.join(root, 'download');
  const file = fs.existsSync(dir)
    ? fs.readdirSync(dir).find((f) => f === 'bench-results-' + version + '.md')
    : null;
  if (!file) return null;
  const md = fs.readFileSync(path.join(dir, file), 'utf8');
  const COLS = ['C gcc -O3 (hand-written)', 'Avelrik -> C (checked)', 'Avelrik -> C (--unsafe)',
    'Avelrik -> JS (node)', 'JavaScript (hand, node)', 'Python 3'];
  const rows = {};
  for (const line of md.split('\n')) {
    if (!line.startsWith('|') || /^\|\s*(program|-)/.test(line)) continue;
    const cells = line.split('|').slice(1, -1).map((c) => c.trim());
    if (cells.length !== COLS.length + 1) continue;
    const get = (i) => { const m = /^([\d.]+)s$/.exec(cells[i]); return m ? Number(m[1]) : null; };
    rows[cells[0]] = {
      c: get(1), checked: get(2), unsafe: get(3), js: get(4), handjs: get(5), py: get(6),
    };
  }
  const need = ['fib', 'sieve', 'mandel', 'matmul', 'collatz'];
  if (!need.every((p) => rows[p] && rows[p].c)) return null;
  const r = (a, b) => (a / b).toFixed(2);
  const secs = (t) => (t >= 1 ? t.toFixed(1) : t.toFixed(3));
  const label = { fib: 'fib', sieve: 'sieve', mandel: 'mandelbrot', matmul: 'matmul', collatz: 'collatz' };
  const byC = need.slice().sort((a, b) => rows[a].checked / rows[a].c - rows[b].checked / rows[b].c);
  const byJs = need.slice().sort((a, b) => rows[a].js / rows[a].handjs - rows[b].js / rows[b].handjs);
  const li = [];
  // Every headline in this list is a claim about the figures printed beside it, so each one
  // is derived from the same rows instead of being fixed prose. The 1.3.99 run came back with
  // collatz at 0.97 times C and with --unsafe making no difference to matmul, and the old
  // template would have printed "behind C on every program" and "bounds checks cost real
  // time" directly above figures saying otherwise. The run decides which sentence is true.
  const behindC = need.filter((p) => rows[p].checked > rows[p].c);
  const levelC = need.filter((p) => rows[p].checked <= rows[p].c);
  const headC = behindC.length === need.length
    ? '<b>It is behind C on every program in the table.</b> '
    : levelC.length === need.length
      ? '<b>It is not behind C on any program in the table.</b> '
      : '<b>It is behind C on ' + ['no', 'one', 'two', 'three', 'four', 'five'][behindC.length] + ' of the five programs in the table.</b> ';
  li.push('<li>' + headC +
    byC.map((p) => `${r(rows[p].checked, rows[p].c)} times C on ${label[p]}`).join(', ') +
    '. The closest rows are within the noise of a single run pair, and the page does not read them as a tie it won.' +
    (levelC.length
      ? ' ' + levelC.map((p) => `${label[p]} at ` +
          `${rows[p].checked.toFixed(3)} against ${rows[p].c.toFixed(3)} s is ` +
          `${Math.abs(Math.round((rows[p].checked / rows[p].c - 1) * 100))} per cent, and this page reads it as level ` +
          'with C rather than as a win.').join(' ')
      : '') +
    '</li>');
  // The bounds-check bullet, derived the same way: the check costs what the run says it costs
  // on the program it is measured on, and a program where --unsafe changed nothing says so.
  const BOUNDS = ['matmul', 'sieve'];
  const delta = (p) => rows[p].checked - rows[p].unsafe;   // seconds the check costs on p
  const costs = (p) => delta(p) > 0.0005;
  const bounds = (p) => `${label[p]} is ${r(rows[p].checked, rows[p].c)} times C on the checked build ` +
    `(${rows[p].checked.toFixed(3)} against ${rows[p].c.toFixed(3)}) and ` +
    `${r(rows[p].unsafe, rows[p].c)} with <code>--unsafe</code> (${rows[p].unsafe.toFixed(3)})` +
    (costs(p)
      ? `, so the check itself costs ${delta(p).toFixed(3)} s there and part of that gap is the check`
      : delta(p) < -0.0005
        ? ', which is slower than the checked build, and this page does not read that as a saving'
        : ', the same time to the millisecond, so the check cost nothing measurable there');
  const costly = BOUNDS.filter(costs);
  const headBounds = costly.length === 0
    ? '<b>Bounds checks cost nothing measurable in this run.</b> '
    : costly.length === BOUNDS.length
      ? '<b>Bounds checks cost real time on array-heavy code.</b> '
      : '<b>Bounds checks cost real time on one array-heavy program and nothing measurable on the other in this run.</b> ';
  li.push('<li>' + headBounds + bounds('matmul') + ', and ' + bounds('sieve') +
    (costs('matmul') && costs('sieve') ? ', because sieve is not index-heavy' : '') + '.</li>');
  // "Recursion is the worst case" is a claim about which row is largest, so it is only
  // printed when fib is that row.
  const worst = byC[byC.length - 1];
  li.push(worst === 'fib'
    ? '<li><b>Recursion is the worst case here.</b> fib is ' +
      `${r(rows.fib.checked, rows.fib.c)} times C, and the collector is not the reason: the ` +
      'collector table further down puts it within about two percent on these programs.</li>'
    : `<li><b>The worst case here is ${label[worst]}</b>, at ${r(rows[worst].checked, rows[worst].c)} times C. ` +
      `fib is ${r(rows.fib.checked, rows.fib.c)} times C, and the collector is not the reason for that: the ` +
      'collector table further down puts it within about two percent on these programs.</li>');
  // Same for the JS comparison: behind on every program is printed only when it is.
  const behindJs = need.filter((p) => rows[p].js > rows[p].handjs);
  const headJs = behindJs.length === need.length
    ? '<b>The JS backend is behind hand-written JS on every program in the table.</b> '
    : behindJs.length === 0
      ? '<b>The JS backend is not behind hand-written JS on any program in the table.</b> '
      : '<b>The JS backend is behind hand-written JS on ' + ['no', 'one', 'two', 'three', 'four', 'five'][behindJs.length] + ' of the five programs in the table.</b> ';
  const widest = byJs[byJs.length - 1];
  li.push('<li>' + headJs +
    byJs.map((p) => `${label[p]} ${r(rows[p].js, rows[p].handjs)} times hand-written JS ` +
      `(${rows[p].js.toFixed(3)} against ${rows[p].handjs.toFixed(3)})`).join(', ') +
    (widest === 'sieve'
      ? '. The sieve is the widest gap because it uses a plain array of booleans where the hand-written version uses a typed array.</li>'
      : `. The widest gap is ${label[widest]}, at ${r(rows[widest].js, rows[widest].handjs)} times hand-written JS.</li>`));
  // A row whose Python run was skipped has no number, and the page must not invent
  // one: the sentence is built only from the rows that were measured, and the ones
  // that were skipped are named as skipped in the same sentence.
  const pyRows = need.filter((p) => rows[p].py !== null && rows[p].py !== undefined);
  const pySkipped = need.filter((p) => rows[p].py === null || rows[p].py === undefined);
  if (pyRows.length) {
    li.push('<li><b>Python 3</b> ' +
      (pyRows.length === 1 ? 'was measured on one program in this run: ' : 'was measured on ' + pyRows.length + ' of the five programs in this run: ') +
      pyRows.map((p) => `${label[p]} ${secs(rows[p].py)} seconds, ${Math.round(rows[p].py / rows[p].c)} times C`).join(', ') +
      (pySkipped.length ? `. ${pySkipped.map((p) => label[p]).join(', ')} ${pySkipped.length === 1 ? 'was' : 'were'} skipped in this run, so the page carries no Python figure for ${pySkipped.length === 1 ? 'it' : 'them'}.` : '.') +
      '</li>');
  }
  return '<h2>Where Avelrik loses</h2>\n<ul>\n' + li.join('\n') + '\n</ul>';
}
const loses = benchmarksLoses();

const RULES = [
  // The "Where Avelrik loses" section is generated from the results file, in place: the
  // rule matches the whole section whatever it currently says, so a stale figure is
  // replaced rather than merely detected.
  ...(loses ? [[/(<h2>Where Avelrik loses<\/h2>\n<ul>[\s\S]*?<\/ul>)/g, loses, ['benchmarks.html']]] : []),
  [/(?<!\/download\/)(?<!downloads-archive\/)AvelrikSetup-\d+\.\d+\.\d+(?:-[0-9a-f]+)?\.exe/g, exe, null],
  // The name rule above steps around anything under /download/, so the link target needs
  // its own rule: without it a page names 1.3.20 and links 1.3.19, which is how the
  // download page has shipped before. The same shape sits in index.html's JSON-LD.
  [/(\/download\/)AvelrikSetup-\d+\.\d+\.\d+(?:-[0-9a-f]+)?\.exe/g, '$1' + exe, null],
  // The source archive's own sentence: name, byte count and hash, all read off the file.
  ...(archiveName ? [[
    /(<a href="\/download\/)avelrik-\d+\.\d+\.\d+\.tar\.gz(">)avelrik-\d+\.\d+\.\d+\.tar\.gz(<\/a>, )\d+ bytes, SHA-256 <code>[0-9a-f]{64}<\/code>\. That is the \d+\.\d+\.\d+ tree/g,
    '$1' + archiveName + '$2' + archiveName + '$3' + archiveBytes + ' bytes, SHA-256 <code>' + archiveSha + '</code>. That is the ' + version + ' tree',
    ['download.html'],
  ], [
    /(all )\d+( files of the )\d+\.\d+\.\d+( archive this site publishes)/g,
    '$1' + archiveFileCount + '$2' + version + '$3',
    ['install.html'],
  ]] : []),
  // The footer says which release the site is serving. It was never stamped, so every
  // page kept the footer of whichever release last touched it by hand.
  [/(<p>Avelrik\s+)\d+\.\d+\.\d+(\.)/g, '$1' + version + '$2', null],
  // The sentences that name the compiler inside the setup, and the social titles.
  // Two sentences on the download page said which release the setup and the archive
  // beside it are, and stamp-pages did not own their shape, so 1.3.51 shipped a page
  // that still said the setup installs 1.3.47. check-claims caught it; these two rules
  // are so the next release does not need a hand edit to say what it is.
  // The changelog's description named 1.2.3 for eleven releases, in the description, the
  // two social cards and the structured data. The release it names is the newest entry
  // on the page, so it is stamped like every other version here.
  [/(newest first: the )\d+\.\d+\.\d+( notes)/g, '$1' + version + '$2', null],
  [/(carries the )\d+\.\d+\.\d+( compiler)/g, '$1' + version + '$2', null],
  [/(setup is version )\d+\.\d+\.\d+(:)/g, '$1' + version + '$2', null],
  [/(content="Download Avelrik )\d+\.\d+\.\d+(")/g, '$1' + version + '$2', null],
  // the page saying which version it documents: "Version 1.3.5." and "Version 1.3.5:"
  [/(Version\s+)\d+\.\d+\.\d+(?=[.:<])/g, '$1' + version, null],
  // the button that says what it downloads
  [/(Download\s+)\d+\.\d+\.\d+(<small>)/g, '$1' + version + '$2', ['index.html']],

  // RETIRED 10 Dec: the rule that stamped the release tag inside a
  // github.com/.../releases/download/ URL matched nothing, because no page links a
  // release asset any more: the site serves its own files from /download/. The rule
  // is deleted rather than left in place, since a rule that matches nothing is now
  // a failure. If a page ever links a release asset again, restore it:
  // /(releases\/download\/)v\d+\.\d+\.\d+(\/(?:avelrik-|AvelrikSetup-|compiler-bundle-))/
  // the machine-readable claim about which version this is
  [/("softwareVersion":")[0-9]+\.[0-9]+\.[0-9]+(")/g, '$1' + version + '$2', null],

  // the sizes, each in the sentence that carries it
  // RETIRED 10 Dec: this was the older button shape, "Windows setup<small>N MB".
  // index.html's button now reads "<small>19.6 MB setup", which the rule below
  // stamps, so this one matched nothing and is deleted for the same reason.
  [/(<small>)\d+\.\d+ MB( setup)/g, '$1' + exeMb + ' MB$2', ['index.html']],
  [/(Download the setup<small>)\d+\.\d+ MB/g, '$1' + exeMb + ' MB', ['install.html']],
  [/(It is )\d+\.\d+ MB(, because it brings)/g, '$1' + exeMb + ' MB$2', ['download.html']],
  [/(<small>)\d+\.\d+ MB(, Windows)/g, '$1' + exeMb + ' MB$2', ['install.html']],
  // Two sentences on install.html name the setup's size in passing. Neither was stamped,
  // so both kept the size of an older setup (19.6 and 19.8 MB) while the file on the page
  // was 19.9 MB - and check-claims passed them, because those numbers ARE the size of
  // other files the site serves. A size that describes THIS setup is stamped from it.
  [/(That is why it is )\d+\.\d+ MB( and not half a megabyte)/g, '$1' + exeMb + ' MB$2', ['install.html']],
  
  [/(installer, )\d+\.\d+ MB/g, '$1' + exeMb + ' MB', ['llms.txt']],

  // the byte counts and hashes in the rows and sentences that carry a name
  // a table row that links the name: <td><a href="...">name</a></td><td>N bytes</td><td class="sig">hash</td>
  // the older rules below assume a bare <td>name</td> and stopped matching when the
  // row grew a link, which is how 1.3.7 shipped a row with the last release's numbers
  // RETIRED 10 Dec: these two stamped the setup's byte count and hash in an asset
  // table row. download.html has no table any more; the same numbers are in the
  // sentence the rule below stamps ("AvelrikSetup-...exe</a>, N bytes, SHA-256
  // <code>...</code>"), and the MUST list checks that sentence carries them. Both
  // row rules matched nothing, so they are deleted rather than left to report green.
  [/(AvelrikSetup-\d+\.\d+\.\d+(?:-[0-9a-f]+)?\.exe<\/a>, )\d+ bytes, SHA-256 <code>[0-9a-f]{64}<\/code>/g,
    '$1' + exeBytes + ' bytes, SHA-256 <code>' + exeSha + '</code>', ['download.html']],
  [/The file is <code>AvelrikSetup-\d+\.\d+\.\d+(?:-[0-9a-f]+)?\.exe<\/code>, \d+\s*\n?\s*bytes\. SHA-256: <code>[0-9a-f]{64}<\/code>/g,
    'The file is <code>' + exe + '</code>, ' + exeBytes + '\n bytes. SHA-256: <code>' + exeSha + '</code>', ['install.html']],
  ...(styleKey ? [
    [/(style\.css\?v=)[0-9a-f]{12}/g, '$1' + styleKey, null],
  ] : []),
  ...(limits ? [
    [/(\d+) KB of source/g, Math.round(limits.source_bytes.value / 1024) + ' KB of source', LIMIT_PAGES],
    [/(\d+) seconds of running/g, (limits.run_ms.value / 1000) + ' seconds of running', LIMIT_PAGES],
    [/(\d+) KB of printed output/g, Math.round(limits.stdout_bytes.value / 1024) + ' KB of printed output', LIMIT_PAGES],
    [/(\d+) MB of memory/g, limits.memory_mb.value + ' MB of memory', LIMIT_PAGES],
    [/(A run gets )\d+( MB)/g, '$1' + limits.memory_mb.value + '$2', LIMIT_PAGES],
    [/(at most )([\d,]+)( pixels)/g, '$1' + commas(limits.canvas_pixels.value) + '$3', LIMIT_PAGES],
    [/(no side over )\d+/g, '$1' + limits.canvas_side.value, LIMIT_PAGES],
    [/(\d+) by (\d+)( is the largest square)/g,
      limits.canvas_pixels.accepted_square + ' by ' + limits.canvas_pixels.accepted_square + '$3', LIMIT_PAGES],
    [/(\d+) KB request body/g, Math.round(limits.body_bytes.value / 1024) + ' KB request body', LIMIT_PAGES],
    [/(more than )\d+( MB)/g, '$1' + limits.memory_mb.value + '$2', LIMIT_PAGES],
    [/(a list of )[\d,]+( integers finished, )[\d,]+( died)/g,
      '$1' + commas(limits.memory_mb.survived_ints) + '$2' + commas(limits.memory_mb.died_ints) + '$3', LIMIT_PAGES],
    [/(\d+)-frame film returned \d+( files)/g,
      limits.files_observed.value + '-frame film returned ' + limits.files_observed.value + '$2', LIMIT_PAGES],
  ] : []),

  // Any sentence of the shape "name</a>, N bytes, SHA-256 <code>hash</code>" is
  // filled from the file it names. This runs after the rules above, so those
  // sentences are already correct here and this only confirms them; a sentence
  // naming a file this repo does not hold is a failure, not a pass.
  [/(>)([\w.-]+\.(?:mp4|zip|txt|obj|avk|apk|exe|json))(<\/a>, )\d+ bytes, SHA-256 <code>[0-9a-f]{64}<\/code>/g,
    (m, open, name, mid) => {
      const c = assetClaim(name);
      if (!c) return m;
      return open + name + mid + c.bytes + ' bytes, SHA-256 <code>' + c.sha + '</code>';
    }],
  ...(filmFinal ? [
    [/(film3d-final\.txt<\/a>, the film's program: )\d+ lines, \d+ bytes, sha256 <code>[0-9a-f]{64}/g,
      '$1' + filmFinal.newlines + ' lines, ' + filmFinal.bytes + ' bytes, sha256 <code>' + filmFinal.sha, ['3d.html', 'docs/3d-film.html']],
  ] : []),
  ...(film ? [
    [/(film3d\.txt<\/a>, the earlier cut's program: )\d+ lines, \d+ bytes, sha256 <code>[0-9a-f]{64}/g,
      '$1' + film.newlines + ' lines, ' + film.bytes + ' bytes, sha256 <code>' + film.sha, ['3d.html']],
  ] : []),
  ...(filmBuild ? [
    [/(the avelrik 1\.3\.35 archive, )\d+ bytes, SHA-256 <code>[0-9a-f]{64}<\/code>, \d+ entries/g,
      '$1' + filmBuild.TREE_BYTES + ' bytes, SHA-256 <code>' + filmBuild.TREE_SHA + '</code>, ' + filmBuild.TREE_ENTRIES + ' entries', ['3d.html']],
    [/(whose <code>bin\/avelrik\.js<\/code> is SHA-256 <code>)[0-9a-f]{64}/g,
      '$1' + filmBuild.COMPILER_SHA, ['3d.html']],
    [/(whose <code>lib\/model\.avk<\/code> is SHA-256 <code>)[0-9a-f]{64}/g,
      '$1' + filmBuild.LIB_SHA, ['3d.html']],
    [/(with the file this site serves: )\d+ bytes, SHA-256 <code>[0-9a-f]{64}/g,
      '$1' + filmBuild.FILM_BYTES + ' bytes, SHA-256 <code>' + filmBuild.FILM_SHA, ['3d.html']],
  ] : []),
  ...(zip ? [
    [/(avelrik-examples\.zip<\/a>, )\d+ bytes, SHA-256 <code>[0-9a-f]{64}<\/code>/g,
      '$1' + zip.bytes + ' bytes, SHA-256 <code>' + zip.sha + '</code>', ['download.html']],
  ] : []),
  ...(app ? [
    // the download button's own subtitle: the anchor text is "Download Avelrik Studio",
    // so the pattern has to key on the button's id, not on a name followed by </a>
    [/(id="apk-download"[^>]*>[^<]*<small>)[0-9.]+ MB/g, '$1' + (Number(appBytes) / 1e6).toFixed(1) + ' MB', ['index.html', 'download.html']],
    [/(Its own version, read from the app's manifest, is )[0-9A-Za-z.]+/g, '$1' + appVersion, ['download.html']],
    // the download heading and the JSON-LD name carry the site version too
    [/(<h1>Download Avelrik )[0-9]+\.[0-9]+\.[0-9]+/g, '$1' + version, ['download.html']],
    // The <title> no longer carries a version at all: a title that names one goes stale
    // between releases, which is how changelog.html's title read "what 1.2.3 adds" long
    // after 1.2.3. check-claims fails any page whose <title> names a version, so there is
    // nothing here to stamp.
    [/(Download Avelrik )[0-9]+\.[0-9]+\.[0-9]+(: the Windows setup)/g, '$1' + version + '$2', ['download.html']],
    [/"name":"Download Avelrik [0-9]+\.[0-9]+\.[0-9]+"/g, '"name":"Download Avelrik ' + version + '"', ['download.html']],
    [/(<code>AvelrikStudio\.apk<\/code>, )\d+ bytes, SHA-256 <code>[0-9a-f]{64}<\/code>/g, '$1' + appBytes + ' bytes, SHA-256 <code>' + appSha + '</code>', ['download.html']],
    // The app's size in the two buttons that link it. It had no rule, so both buttons
    // said 0.8 MB while the app grew past it - the same rot the setup's MB rule stops.
    [/(<small>)\d+\.\d+ MB(, Avelrik Studio)/g, '$1' + appMb + ' MB$2', ['index.html']],
    [/(Download Avelrik Studio<small>)\d+\.\d+ MB/g, '$1' + appMb + ' MB', ['download.html']],
  ] : []),
  // The language node describes the language this site publishes, and its download is
  // the source archive that carries that version. The runner is a separate deploy: it
  // has its own version on api.html and for-ai.txt, and no field here claims to describe
  // both. The Windows setup is a third artifact with its own node and file.
  [
    /("https:\/\/avelrik\.github\.io\/#software"[^}]*?"softwareVersion":")[^"]*"/g,
    '$1' + version + '"',
    ['index.html'],
  ],
  ...(archiveName ? [[
    /("https:\/\/avelrik\.github\.io\/#software"[^}]*?"downloadUrl":")[^"]*"/g,
    '$1/download/' + archiveName + '"',
    ['index.html'],
  ]] : []),
  [
    /("https:\/\/avelrik\.github\.io\/#setup"[^}]*?"softwareVersion":")[^"]*"/g,
    '$1' + version + '"',
    ['index.html'],
  ],
];

// The tarball rules exist only for a release that still publishes an archive.
// This one does not, and a page that names a .tgz is then stale in the other
// direction: the check below fails instead of stamping it.
if (hasTgz) {
  RULES.push(
    [/(?<!\/download\/)avelrik-\d+\.\d+\.\d+(?:-[0-9a-f]+)?\.tgz/g, tgz, null],
    [/(Download\s+\d+\.\d+\.\d+<small>)\d+\.\d+ MB tarball/g, '$1' + mb + ' MB tarball', ['index.html']],
    [/(avelrik-\d+\.\d+\.\d+(?:-[0-9a-f]+)?\.tgz<\/a><\/td><td>)\d+ bytes(<\/td><td class="sig">)[0-9a-f]{64}/g,
      '$1' + tgzBytes + ' bytes$2' + tgzSha, ['download.html']],
    [/<td>(avelrik-\d+\.\d+\.\d+(?:-[0-9a-f]+)?\.tgz)<\/td><td>\d+ bytes<\/td><td class="sig">[0-9a-f]{64}<\/td>/g,
      '<td>' + tgz + '</td><td>' + tgzBytes + ' bytes</td><td class="sig">' + tgzSha + '</td>', ['download.html']],
  );
}

// The OS name in the two sentences that say where the setup was verified, read from the record line
// above rather than typed into the pages. Two phrasings because the two pages word it differently.
if (osName) {
  RULES.push(
    [/([Oo]n )(Windows Server \d{4})( x64 in CI)/g, '$1' + osName + '$3', ['install.html', 'download.html']],
    [/(on a )(Windows Server \d{4})( x64 CI runner)/g, '$1' + osName + '$3', ['download.html']],
  );
}

// Every page, not the short list it used to be: the footer carries the release and a
// page left out of this list kept the footer of an older release for weeks.
const FILES = fs.readdirSync(root, { withFileTypes: true })
  .filter((d) => d.isFile() && d.name.endsWith('.html'))
  .map((d) => d.name)
  .concat(
    ['docs', '3d'].flatMap((dir) => {
      const p = path.join(root, dir);
      if (!fs.existsSync(p)) return [];
      return fs.readdirSync(p)
        .filter((f) => f.endsWith('.html'))
        .map((f) => dir + '/' + f);
    }),
    ['llms.txt', 'for-ai.txt'],
  );

let stale = 0;
let examined = 0;
// How many times each rule found its shape. The count is taken on the text the
// rule is applied to, so a rule that depends on an earlier rule's rewrite is
// measured on the result it actually sees rather than on the raw page.
const hits = RULES.map(() => 0);
const spans = [];
for (const rel of FILES) {
  const p = path.join(root, rel);
  if (!fs.existsSync(p)) continue;
  const before = fs.readFileSync(p, 'utf8');
  examined++;
  let after = before;
  for (let r = 0; r < RULES.length; r++) {
    const [re, to, scope] = RULES[r];
    if (scope && !scope.includes(rel)) continue;
    const found = after.match(re);
    if (found && found.length) {
      hits[r] += found.length;
      if (report) {
        re.lastIndex = 0;
        let m;
        while ((m = re.exec(after)) !== null) {
          spans.push({ file: rel, rule: r, start: m.index, end: m.index + m[0].length, text: m[0].slice(0, 200) });
          if (m[0].length === 0) re.lastIndex++;
        }
      }
    }
    after = after.replace(re, to);
  }
  if (after === before) continue;
  stale++;
  if (!report) {
    const a = before.split('\n'), b = after.split('\n');
    for (let i = 0; i < Math.max(a.length, b.length); i++) {
      if (a[i] !== b[i]) {
        console.log('  ' + rel + ':' + (i + 1) +
          '\n    was: ' + (a[i] || '').trim().slice(0, 200) +
          '\n    now: ' + (b[i] || '').trim().slice(0, 200));
      }
    }
  }
  if (!checkOnly && !report) fs.writeFileSync(p, after);
}

if (report) {
  console.log(JSON.stringify({
    version,
    rules: RULES.map(([re, , scope], i) => ({ rule: i, pattern: re.source, scope: scope || null, hits: hits[i] })),
    matches: spans,
  }, null, 1));
  process.exit(0);
}

// Every limit-shaped sentence on the two pages that state limits must be inside text a
// rule matched. This is the check that would have caught 384 MB beside 1024 MB: the
// number is not in limits.json, so nothing stamped it, so it fails here. docs/limits.html
// is exempt because it is labelled a 1.1.0 snapshot and carries the label as its guard.
if (limits) {
  // global, so exec walks the text: a non-global regex matches the same spot forever
  const LIMIT_SHAPES = [
    /\d+ KB of source/g, /\d+ seconds of running/g, /\d+ KB of printed output/g,
    /\d+ MB of memory/g, /at most [\d,]+ pixels/g, /no side over \d+/g, /\d+ by \d+ is the largest square/g,
    /\d+ KB request body/g, /more than \d+ MB/g, /A run gets \d+ MB/g,
    /a list of [\d,]+ integers finished, [\d,]+ died/g, /\d+-frame film returned \d+ files/g,
  ];
  const stampedSpans = {};
  for (const rel of FILES) {
    const p5 = path.join(root, rel);
    if (!fs.existsSync(p5)) continue;
    const t = fs.readFileSync(p5, 'utf8');
    const sp = [];
    for (const [re, , scope] of RULES) {
      if (scope && !scope.includes(rel)) continue;
      re.lastIndex = 0;
      let m;
      while ((m = re.exec(t)) !== null) { sp.push([m.index, m.index + m[0].length]); if (m[0].length === 0) re.lastIndex++; }
    }
    stampedSpans[rel] = sp;
  }
  let loose = 0;
  for (const rel of LIMIT_PAGES) {
    const p6 = path.join(root, rel);
    if (!fs.existsSync(p6)) continue;
    const t = fs.readFileSync(p6, 'utf8');
    for (const shape of LIMIT_SHAPES) {
      shape.lastIndex = 0;
      let m;
      while ((m = shape.exec(t)) !== null) {
        const st = m.index, en = st + m[0].length;
        if (!stampedSpans[rel].some(([a, b]) => st >= a && en <= b)) {
          const line = t.slice(0, st).split('\n').length;
          console.error('stamp: ' + rel + ':' + line + ' states a limit the record does not hold: "' + m[0] + '"');
          loose++;
        }
        if (m[0].length === 0) shape.lastIndex++;
      }
    }
  }
  if (loose) {
    console.error('stamp: ' + loose + ' limit claim(s) are not in limits.json, so nothing here can check them');
    process.exit(1);
  }
}

if (claimProblems.length) {
  for (const c of claimProblems) console.error('stamp: ' + c);
  console.error('stamp: ' + claimProblems.length + ' quoted file(s) cannot be checked');
  process.exit(1);
}

// A rule that finds no anchor is a fault, not a pass. This is the check the
// 1.5 MB button needed and did not have.
const dead = RULES.map(([re, , scope], i) => ({ i, re, scope })).filter((r) => hits[r.i] === 0);
if (dead.length) {
  for (const d of dead) {
    console.error('stamp: rule ' + d.i + ' matched nothing in ' + (d.scope ? d.scope.join(', ') : 'every page') + ': /' + d.re.source + '/');
  }
  console.error('stamp: ' + dead.length + ' rule(s) matched nothing: the page they stamp has lost the shape they key on');
  process.exit(1);
}

// The pages must carry these strings when this finishes. A regex that has
// stopped matching leaves the page untouched and the before/after diff empty,
// so this is the only thing that notices a rule going quiet.
const MUST = [
  ['download.html', exe, 'the setup name'],
  ['download.html', exeBytes + ' bytes', 'the setup size'],
  ['download.html', exeSha, 'the setup SHA-256'],
  ['install.html', exe, 'the setup name'],
  ['install.html', exeBytes, 'the setup size'],
  ['install.html', exeSha, 'the setup SHA-256'],
];
if (app) {
  MUST.push(
    ['download.html', app, 'the app name'],
    ['download.html', appBytes + ' bytes', 'the app size'],
    ['download.html', appSha, 'the app SHA-256'],
    ['download.html', "read from the app's manifest, is " + appVersion, 'the app version the manifest names'],
  );
}
// The structured data a machine reads first. The language node's version comes from
// limits.json's runner_version and its downloadUrl from the archive that version names;
// the Windows setup keeps its own version from site-version.txt.
MUST.push(['index.html', '"softwareVersion":"' + version + '"', 'the language node softwareVersion']);
if (archiveName) MUST.push(['index.html', '"downloadUrl":"/download/' + archiveName + '"', 'the language node downloadUrl']);
MUST.push(['index.html', '/#setup"', 'the Windows setup node']);
MUST.push(['index.html', '"softwareVersion":"' + version + '"', 'the Windows setup softwareVersion']);
if (zip) {
  MUST.push(
    ['download.html', zip.bytes + ' bytes', 'the examples zip size'],
    ['download.html', zip.sha, 'the examples zip SHA-256'],
  );
}
if (hasTgz) {
  MUST.push(
    ['download.html', tgz, 'the tarball name'],
    ['download.html', tgzBytes + ' bytes', 'the tarball size'],
    ['download.html', tgzSha, 'the tarball SHA-256'],
    ['release-assets.txt', tgz, 'the tarball name in the release record'],
  );
}
let missing = 0;
// The app's size is written by a rule that keys on id="apk-download". A page that
// loses the id stops being stamped and says nothing about it, so the two buttons
// are read back and compared to the record here.
if (app) {
  const want = (Number(appBytes) / 1e6).toFixed(1) + ' MB';
  for (const rel of ['index.html', 'download.html']) {
    const p4 = path.join(root, rel);
    if (!fs.existsSync(p4)) continue;
    const m = /id="apk-download"[^>]*>[^<]*<small>([0-9.]+ MB)/.exec(fs.readFileSync(p4, 'utf8'));
    if (!m) {
      console.error('stamp: ' + rel + ' has no id="apk-download" button carrying a size, so the app size there is not stamped');
      missing++;
    } else if (m[1] !== want) {
      console.error('stamp: ' + rel + ' says the app is ' + m[1] + ' and the record says ' + want);
      missing++;
    }
  }
}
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

// No archive is published for this release, so no page in the stamped set may
// carry an archive name. A rule going quiet cannot catch this one: it is a page
// that kept a link the site no longer serves.
if (!hasTgz) {
  let archives = 0;
  for (const rel of FILES) {
    const p3 = path.join(root, rel);
    if (!fs.existsSync(p3)) continue;
    if (/\.tgz/.test(fs.readFileSync(p3, 'utf8'))) { console.error('stamp: ' + rel + ' still carries a .tgz name, and this release publishes no archive'); archives++; }
  }
  if (archives) process.exit(1);
}


console.log('stamp: examined ' + examined + ' page(s), ' + (checkOnly ? 'would change ' : 'changed ') + stale);

if (checkOnly) {
  if (stale) { console.log('stamp check FAILED: ' + stale + ' page(s) do not carry ' + version + "'s filenames and numbers"); process.exit(1); }
  console.log("stamp check passed: every page carries " + version + "'s filenames and numbers");
  process.exit(0);
}
console.log(stale ? 'stamped ' + stale + ' page(s) for ' + version : 'nothing to stamp: the pages already carry ' + version);

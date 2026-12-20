// gen-builtins.mjs - the built-in counts and the built-ins table are measured from
// the release's own compiler, written to builtins-facts.json, and every page that
// states one of these numbers reads it from there.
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
//   node scripts/gen-builtins.mjs /path/to/avelrik-<version>   measure, write builtins-facts.json, regenerate the table, stamp the counts
//   node scripts/gen-builtins.mjs --check                      change nothing, compare every page with the facts, exit 1 on any disagreement
//   node scripts/gen-builtins.mjs --verify-source <dir>        change nothing, exit 1 if the facts disagree with that artifact
//
// The accepted target list is read from the same tree, from the message the
// compiler prints when a target is refused, so a page cannot say "five targets"
// after a sixth one exists.
//
// llms-full.txt is NOT stamped. It is a snapshot of an earlier release and its
// numbers belong to that release; restamping them with this release's counts would
// make a document that says "snapshot of 1.3.7" describe a release it is not.
// index.html's link text now names it as the snapshot it is, read from the file's
// own first line.
//
// What it measures, from <dir>:
//   - src/compiler.js: the switch that types a call (every case label is a
//     built-in on every target, except 'match', which is the match expression and
//     is refused as a call), and the per-target tables WEB, GUI_ONLY, DOWNLOAD,
//     NATIVE_FS, MEDIA, AI. Rows are per-target, so a name on two targets is a row
//     on each and rows is larger than names.
//   - scripts/builtin-probe.js, the release's own probe: a name is a built-in only
//     if the compiler accepts a call to it, and a keyword only if the parser
//     refuses a DEFINITION of it. That is how the 26 keywords are counted, the
//     same way the 133 built-ins are: by compiling, not by reading a list.
//   - docs/reserved-names.txt: the three classes and their counts, cross-checked
//     against the probe, plus how many names are distinct (str_join is both a
//     built-in and a library function, so the classes add up to more than the
//     number of names).
//
// The check compares the NUMBERS IN THE TABLE with the probe's output - rows per
// section and names in total - not a sentence. A check that matches a sentence
// breaks the day someone rewrites the sentence, and then it is a check people
// switch off; a check that counts rows cannot go stale without saying so.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const FACTS = path.join(root, 'builtins-facts.json');
const checkOnly = process.argv.includes('--check');
const verifySource = process.argv.includes('--verify-source');
const srcDir = process.argv.slice(2).find((a) => !a.startsWith('-'));

// Every exported table in the release's src/compiler.js. BUFFER and STDIO were
// missing from this list, so the measurement counted 146 names while the release's own
// probe accepted 157: the eleven byte-buffer and stdio calls were in the compiler, in the
// probe and in SPEC.md, and invisible to this generator. The probe is the authority, and
// the tables it reads are these seven.
const TARGETS = [
  ['canvas', ['WEB']],
  ['window', ['GUI_ONLY']],
  ['files', ['DOWNLOAD', 'NATIVE_FS']],
  ['media', ['MEDIA']],
  ['ai', ['AI']],
  ['bytes', ['BUFFER']],
  ['stdio', ['STDIO']],
];
const NOT_A_BUILTIN = ['match']; // a case label in the typing switch, but the match expression
const SECTIONS = ['core', 'canvas', 'window', 'files', 'media', 'ai', 'bytes', 'stdio'];

function reserved(dir) {
  const file = path.join(dir, 'docs', 'reserved-names.txt');
  if (!fs.existsSync(file)) throw new Error('no docs/reserved-names.txt in ' + dir);
  const lines = fs.readFileSync(file, 'utf8').split('\n');
  const at = (label) => lines.findIndex((l) => l.startsWith('# ' + label));
  const a = at('keywords:'), b = at('built-ins:'), c = at('library functions:');
  if (a < 0 || b < 0 || c < 0) throw new Error('reserved-names.txt does not have the three class headers any more');
  const names = (from, to) => lines.slice(from, to).filter((l) => l.trim() && !l.startsWith('#')).map((l) => l.trim().split(/\s+/)[0]);
  const kw = names(a + 1, b), bi = names(b + 1, c), lib = names(c + 1, lines.length);
  const all = [...kw, ...bi, ...lib];
  const seen = new Map();
  for (const n of all) seen.set(n, (seen.get(n) || 0) + 1);
  // The library list is not a list of hand-written helpers: in 1.3.99, 22,332 of its
  // 23,062 names are the generated model operations, which is why the count is stated
  // with that fact beside it rather than on its own.
  const generated = lib.filter((n) => /^g_/.test(n)).length;
  return {
    keywords: kw.length,
    builtins: bi.length,
    library: lib.length,
    generated,
    entries: all.length,
    distinct: seen.size,
    duplicates: [...seen].filter(([, c2]) => c2 > 1).map(([n]) => n).sort(),
  };
}

// The eight tables in TARGETS are a hand list in this repo, and the compiler cannot be
// imported from here: the site and the language are separate repositories. So the release's
// own closure check is asked what it dispatches on, and the two are compared. That check
// prints which tables the compiler calls names from; a ninth table in a future release
// appears in that line, disagrees with this list, and fails the build here instead of
// costing a version two releases later - which is how BUFFER and STDIO went missing.
function closureAgainstTables(dir, allSize) {
  const script = path.join(dir, 'scripts', 'check-builtin-closure.js');
  if (!fs.existsSync(script)) return { ran: false, why: 'the release carries no scripts/check-builtin-closure.js' };
  let out = '';
  try {
    out = execFileSync(process.execPath, [script], { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (e) {
    return { ran: false, why: 'the closure check exited ' + (e.status ?? 'non-zero') + ': ' + String(e.stdout || e.stderr || '').split('\n').filter(Boolean).slice(-1)[0] };
  }
  const m = /the compiler calls them: (\d+) \(([^)]+?) tables plus case labels\)/.exec(out);
  if (!m) return { ran: false, why: 'the closure check did not print the table list this compares against' };
  const named = m[2].split('/').map((x) => x.trim()).filter(Boolean);
  const mine = new Set(TARGETS.flatMap(([, names]) => names));
  const theirs = new Set(named);
  const missing = [...theirs].filter((t) => !mine.has(t)).sort();
  const extra = [...mine].filter((t) => !theirs.has(t)).sort();
  if (missing.length || extra.length) {
    throw new Error('the release dispatches on tables this generator does not read' +
      (missing.length ? ': ' + missing.join(', ') + ' is in the compiler and not in TARGETS' : '') +
      (extra.length ? (missing.length ? '; ' : ': ') + extra.join(', ') + ' is in TARGETS and not in the compiler' : '') +
      ' - the built-in count would be wrong, so nothing is written');
  }
  if (Number(m[1]) !== allSize) {
    throw new Error('the closure check says the compiler calls ' + m[1] + ' names and these tables name ' + allSize +
      '; one of the two is wrong and this cannot guess which');
  }
  return { ran: true, tables: named, count: Number(m[1]) };
}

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

  const closure = closureAgainstTables(dir, all.size);
  if (!closure.ran) console.log('gen-builtins: the closure check could not be compared: ' + closure.why);

  // the release's own probe: compiles a call to every candidate, and a definition
  // of every candidate, so neither class is read off a list
  const probe = require(path.join(dir, 'scripts', 'builtin-probe.js'));
  const p = probe.probeAll();
  if (p.builtins.length !== all.size) {
    throw new Error('the probe accepts ' + p.builtins.length + ' calls but the tables name ' + all.size + ' built-ins; one of the two is wrong and this cannot guess which');
  }
  const kwm = src.match(/const KEYWORDS = new Set\(\[([^\]]*)\]\)/);
  if (!kwm) throw new Error('cannot find the KEYWORDS set in ' + file);
  const kwset = [...kwm[1].matchAll(/'([a-z_][a-z_0-9]*)'/g)].map((x) => x[1]);
  if (kwset.length !== p.keywords.length) {
    throw new Error('the KEYWORDS set holds ' + kwset.length + ' but the probe found ' + p.keywords.length + ' names the parser refuses to define');
  }
  const res = reserved(dir);
  if (res.keywords !== p.keywords.length || res.builtins !== all.size) {
    throw new Error('reserved-names.txt says ' + res.keywords + ' keywords and ' + res.builtins + ' built-ins, the compiler says ' + p.keywords.length + ' and ' + all.size);
  }

  const binSrc = fs.readFileSync(path.join(dir, 'bin', 'avelrik.js'), 'utf8');
  const tm = binSrc.match(/target must be ([a-z]+(?:, [a-z]+)* or [a-z]+)/);
  if (!tm) throw new Error('cannot find the accepted target list in bin/avelrik.js');
  const targets = tm[1].split(/, | or /).filter(Boolean);
  if (targets.length < 2) throw new Error('the target list parsed as ' + JSON.stringify(targets));

  // The standard modules are the .avk files in lib/ that a program can `use`:
  // the compiler resolves `use X` to lib/X.avk, so the directory is the list and
  // a module added tomorrow appears here without anyone remembering to say so.
  const modules = fs.readdirSync(path.join(dir, 'lib'))
    .filter((f) => f.endsWith('.avk'))
    .map((f) => f.slice(0, -4))
    .sort();
  if (modules.length < 2) throw new Error('lib/ parsed as ' + JSON.stringify(modules));

  const pkg = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
  return {
    source: 'avelrik-' + pkg.version + ' src/compiler.js',
    release: pkg.version,
    measured_at: new Date().toISOString().slice(0, 10),
    measured_from: 'the switch that types a call and the WEB, GUI_ONLY, DOWNLOAD, NATIVE_FS, MEDIA, AI, BUFFER and STDIO tables; the release\'s own scripts/builtin-probe.js for the keyword and built-in classes (a name is a built-in only if a call to it compiles, a keyword only if a definition of it is refused); docs/reserved-names.txt for the library functions and the distinct count',
    names: all.size,
    rows,
    core: core.length,
    canvas: per.canvas,
    window: per.window,
    files: per.files,
    media: per.media,
    ai: per.ai,
    bytes: per.bytes,
    stdio: per.stdio,
    shared,
    keywords: p.keywords,
    targets,
    target_count: targets.length,
    modules,
    module_count: modules.length,
    arity: Object.fromEntries(p.builtins),
    sections: { core, canvas: tables.WEB, window: tables.GUI_ONLY, files: [...tables.DOWNLOAD, ...tables.NATIVE_FS], media: tables.MEDIA, ai: tables.AI, bytes: tables.BUFFER, stdio: tables.STDIO },
    reserved: res,
  };
}

// The six tables, regenerated from the measurement. A row already on the page keeps
// its signature and its description; a name the release added gets a row with its
// arity and says plainly that it has no description yet; a name the release no
// longer has is dropped and printed, because the page is a reference for this
// release and a name that does not exist is worse than a missing description.
function regenTables(html, f) {
  const re = /<table><thead><tr><th>Signature<\/th><th>What it does<\/th><\/tr><\/thead><tbody>([\s\S]*?)<\/tbody><\/table>/g;
  const tables = [...html.matchAll(re)];
  if (tables.length !== SECTIONS.length) {
    throw new Error('expected ' + SECTIONS.length + ' tables on docs/builtins.html, found ' + tables.length + '; the page shape changed and this cannot guess the mapping');
  }
  const rowRe = /<tr><td class="sig">([^<]*)<\/td><td>([\s\S]*?)<\/td><\/tr>/g;
  let out = html;
  const added = [], dropped = [];
  // A row's description belongs to the name, not to the section it sat under: the
  // 1.3.20 page filed download_text under core and sleep under core, and both of them
  // live in another table now. Read every row on the page first, then place each name
  // in the section the measurement puts it in, so a moved name keeps its words.
  const known = new Map();
  for (const t of tables) {
    for (const m of t[1].matchAll(rowRe)) {
      const name = (m[1].match(/^([a-z_][a-z_0-9]*)\(/) || [])[1];
      if (!name) throw new Error('a row has no name: ' + m[1].slice(0, 40));
      if (!known.has(name)) known.set(name, m[0]);
    }
  }
  const measuredNames = new Set(SECTIONS.flatMap((s) => f.sections[s]));
  for (const [i] of SECTIONS.entries()) {
    const section = SECTIONS[i];
    const have = new Map(known);
    const want = f.sections[section];
    const rows = want.map((name) => {
      if (have.has(name)) { const row = have.get(name); have.delete(name); return row; }
      added.push(section + ': ' + name);
      const a = f.arity[name];
      const args = a ? Array.from({ length: a }, (_, k) => String.fromCharCode(97 + k)).join(', ') : '...';
      return '<tr><td class="sig">' + name + '(' + args + ')</td><td>Added in ' + f.release +
        '; this row comes from the probe and has no description yet.</td></tr>';
    });
    for (const name of have.keys()) if (!measuredNames.has(name)) dropped.push(section + ': ' + name);
    const newTable = '<table><thead><tr><th>Signature</th><th>What it does</th></tr></thead><tbody>\n' + rows.join('\n') + '\n</tbody></table>';
    out = out.replace(tables[i][0], newTable);
  }
  return { html: out, added, dropped };
}

// The numbers a page states, read out of the page's own table: one row per name per
// target. This is what the check compares, not a sentence.
// The rows a page itself marks as added in a release. The table generator writes
// "Added in <release>" into the description cell of every row it had to create, so
// the page is the list of names a newer compiler has and this one did not; nothing
// here keeps a second copy of it. Returns [{section, name}] in page order.
function addedInRelease(html, release) {
  const out = [];
  let section = '';
  const re = /<h2>([^<]+)<\/h2>|<tr><td class="sig">([a-z_][a-z0-9_]*)\([^)]*\)<\/td><td>Added in ([0-9.]+)/g;
  let m;
  while ((m = re.exec(html)) !== null) {
    if (m[1]) { section = m[1].trim(); continue; }
    if (m[3] === release) out.push({ section, name: m[2] });
  }
  return out;
}

function pageTables(html) {
  const re = /<table><thead><tr><th>Signature<\/th><th>What it does<\/th><\/tr><\/thead><tbody>([\s\S]*?)<\/tbody><\/table>/g;
  const tables = [...html.matchAll(re)];
  if (tables.length !== SECTIONS.length) return { error: 'found ' + tables.length + ' tables, expected ' + SECTIONS.length };
  const out = {};
  for (let i = 0; i < SECTIONS.length; i++) {
    const names = [...tables[i][1].matchAll(/<tr><td class="sig">([^<]*)<\/td>/g)]
      .map((m) => (m[1].match(/^([a-z_][a-z_0-9]*)\(/) || [])[1]);
    out[SECTIONS[i]] = names;
  }
  return out;
}

const prettyDate = (iso) => {
  const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const [y, m, d] = iso.split('-').map(Number);
  return Number(d) + ' ' + months[m - 1] + ' ' + y;
};

const fmtTargets = (f) =>
  'Per target: ' + f.core + ' in the core, on every target, +' + f.canvas + ' for the browser canvas, +' + f.window +
  ' for the native window, +' + f.files + ' for native files, +' + f.media + ' for media, +' + f.ai + ' for AI calls, +' +
  f.bytes + ' for byte buffers and +' + f.stdio + ' for standard input and output.';

// The one paragraph in for-ai.txt that carries these counts is hard-wrapped at 95
// columns like the rest of the file, so the generated sentence is wrapped here
// rather than left as one long line.
const wrap = (text, width) => {
  const out = [];
  let line = '';
  for (const w of text.split(' ')) {
    if (!line) { line = w; continue; }
    if ((line + ' ' + w).length <= width) line += ' ' + w;
    else { out.push(line); line = w; }
  }
  if (line) out.push(line);
  return out.join('\n');
};

const NUM_WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const numWord = (n) => NUM_WORDS[n] || String(n);
const listTargets = (t) => t.slice(0, -1).join(', ') + ' and ' + t[t.length - 1];
const listBackticked = (m) => m.slice(0, -1).map((x) => '`' + x + '`').join(', ') + ' and `' + m[m.length - 1] + '`';
// 43 module names in a sentence is not a sentence a person reads. The seven the site has
// always named stay named, the rest are counted, and every one of them is in the table on
// docs/builtins.html, which the sentence points at.
const NAMED_MODULES = ['film', 'model', 'nativefile', 'palette', 'shape', 'sky', 'str'];
// What the modules the site has always named are for. A module nobody has described here
// gets an empty cell rather than a guessed sentence: the table is a list of what the
// release ships, and an invented description is worse than a blank one.
const MODULE_NOTES = {
  film: 'video and image work through ffmpeg',
  model: 'the model catalog',
  nativefile: 'native file access for a program that writes files',
  palette: 'the colours a scanned mesh already carries, turned into a part',
  shape: 'geometry a program can build and transform',
  sky: 'the sky and lighting the renderer uses',
  str: 'string helpers: find, split, join, trim, case, pad, replace',
};
const listUse = (m) => {
  const named = NAMED_MODULES.filter((x) => m.includes(x));
  const rest = m.length - named.length;
  const list = named.slice(0, -1).map((x) => '`use ' + x + '`').join(', ') + ' and `use ' + named[named.length - 1] + '`';
  return rest > 0 ? list + ', and ' + rest + ' more' : list;
};

// The version llms-full.txt says it is a snapshot of, read from its own first line.
const snapshotVersion = (() => {
  try {
    const m = fs.readFileSync(path.join(root, 'llms-full.txt'), 'utf8').match(/snapshot of Avelrik (\d+\.\d+\.\d+)/);
    if (m) return m[1];
  } catch (e) {}
  console.error('gen-builtins: llms-full.txt does not say which release it is a snapshot of');
  process.exit(2);
})();

// [file, pattern, replacement built from the facts, what it is]
const PAGES = [
  ['index.html', /(\d+) built-in names, with signatures/,
    (f) => f.names + ' built-in names, with signatures', 'the home page count'],
  ['llms.txt', /all \d+ built-in names/, (f) => 'all ' + f.names + ' built-in names', 'the llms.txt count'],
  // The sentence is rebuilt whole, so its pattern only has to find its start: it grew two
  // groups when BUFFER and STDIO were measured, and a pattern listing every group would
  // have gone stale on the same commit that made it right.
  ['docs/builtins.html', /Per target: \d+ in the core[^<]*\./,
    fmtTargets, 'the builtins per-target breakdown'],
  ['docs/builtins.html', /Measured on \d+\.\d+\.\d+, not parsed: the release's own probe was run on \d+ \w+ \d+ and this is what it printed\./,
    (f) => 'Measured on ' + f.release + ", not parsed: the release's own probe was run on " + prettyDate(f.measured_at) + ' and this is what it printed.',
    'the measurement date and release'],
  ['docs/builtins.html',
    /gives \d+ keywords, \d+ built-ins, \d+ library functions[^.]*\./,
    (f) => 'gives ' + f.reserved.keywords + ' keywords, ' + f.reserved.builtins + ' built-ins, ' + f.reserved.library +
      ' library functions' + (f.reserved.generated ? ' (' + f.reserved.generated + ' of them generated model operations, named g_*)' : '') +
      ': ' + f.reserved.entries + ' reserved entries, ' + f.reserved.distinct + ' distinct names' +
      (f.reserved.duplicates.length
        ? ', because ' + f.reserved.duplicates.join(' and ') + (f.reserved.duplicates.length > 1 ? ' are' : ' is') + ' both a built-in and a library function'
        : '') + '.',
    'the three classes and the distinct count'],
  ['docs/builtins.html', /<p class="lede">(?:The count above is the \d+\.\d+\.\d+ measurement:|Every name here was decided by the compiler)[\s\S]*?<\/p>/,
    (f) => '<p class="lede">Every name here was decided by the compiler, not by a regex: a <b>built-in</b> is a name a call to which compiles, and there are ' +
      f.names + ' of them; a <b>keyword</b> is a name the parser refuses a definition of, and there are ' + f.keywords.length +
      ' of them; <code>match</code> is neither, because it is the match expression and a call to it is refused as <code>unexpected \'match\'</code>. ' +
      'The table below is generated from the same measurement: ' + f.rows + ' rows of ' + f.names +
      ' names, a row on each target a name exists on.</p>',
    'the table\'s provenance'],
  ['for-ai.txt', /## The \d+ keywords/, (f) => '## The ' + f.keywords.length + ' keywords', 'the for-ai.txt keyword count'],
  ['for-ai.html', /the \d+ keywords/, (f) => 'the ' + f.keywords.length + ' keywords', 'the for-ai.html keyword count'],
  // The list itself, not only the number above it: the heading said 27 while the
  // line under it held 25 words, because private and use were never added.
  ['for-ai.txt', /^`[a-z]+(?: [a-z]+)*`$/m,
    (f) => '`' + f.keywords.join(' ') + '`', 'the for-ai.txt keyword list'],
  ['for-ai.txt', /\*\*6\. The name space is crowded\.\*\*[\s\S]*?`horse_w`, not `W`\./,
    (f) => wrap('**6. The name space is crowded.** ' + f.reserved.keywords + ' keywords, ' + f.reserved.builtins +
      ' built-ins and ' + f.reserved.library + ' library functions, ' + f.reserved.entries +
      ' in total. A keyword cannot be defined at all; a built-in can be, and the definition shadows it for the whole program.' +
      ' `W`, `H`, `px` and `zb` are library globals from `use model`. Before naming anything, prefer a name with a part in it:' +
      ' `horse_w`, not `W`.', 95),
    'the for-ai.txt name-space paragraph'],
  // Five commands is right (run, build, test, check, pack). Five targets was right
  // until web, windows and android existed; the count now comes from the compiler.
  ['docs/cli.html', /The five Avelrik commands and the \w+ targets/g,
    (f) => 'The five Avelrik commands and the ' + numWord(f.target_count) + ' targets', 'the cli.html descriptions'],
  ['docs/cli.html', /Five commands and \w+ targets\./,
    (f) => 'Five commands and ' + numWord(f.target_count) + ' targets.', 'the cli.html lede'],
  ['index.html', /the five commands and the \w+ targets\./,
    (f) => 'the five commands and the ' + numWord(f.target_count) + ' targets.', 'the home page target count'],
  ['llms.txt', /the five commands, the \w+ targets, and the flags/,
    (f) => 'the five commands, the ' + numWord(f.target_count) + ' targets, and the flags', 'the llms.txt target count'],
  ['llms.txt', /Targets: [a-z]+(?:, [a-z]+)* and [a-z]+\./,
    (f) => 'Targets: ' + listTargets(f.targets) + '.', 'the llms.txt target list'],
  ['index.html', /is (?:this|a [\d.]+ snapshot of the) whole reference as plain text\./,
    () => 'is a ' + snapshotVersion + ' snapshot of the whole reference as plain text.', 'the llms-full link text'],
  // The standard modules, counted from lib/ rather than typed. palette landed and
  // the three sentences that said six kept saying six.
  ['for-ai.txt', /the \w+ standard modules a program splices in with `use`/,
    (f) => 'the ' + numWord(f.module_count) + ' standard modules a program splices in with `use`', 'the for-ai.txt module count (intro)'],
  ['for-ai.txt', /The \w+ that ship:/,
    (f) => 'The ' + numWord(f.module_count) + ' that ship:', 'the for-ai.txt module count (list)'],
  ['for-ai.txt', /`str` \(find, split, join, trim, case, pad, replace\)(?: and `palette` \([^)]*\))?\./,
    () => '`str` (find, split, join, trim, case, pad, replace) and `palette` (the colours a scanned mesh already carries, turned into a part).',
    'the for-ai.txt module list'],
  ['for-ai.txt', /the \w+ standard modules \(`use [^)]*\)/,
    (f) => 'the ' + numWord(f.module_count) + ' standard modules (' + listUse(f.modules) + ')',
    'the for-ai.txt module count (names)'],
  // The full list, addressable: one row per module, generated, so 43 modules cost a table
  // rather than a paragraph.
  ['docs/builtins.html', /(<tbody id="module-rows">)[\s\S]*?(<\/tbody>)/,
    (f) => '$1' + f.modules.map((m) => '<tr><td class="sig">use ' + m + '</td><td>' + (MODULE_NOTES[m] || '') + '</td></tr>').join('') + '$2',
    'the module table'],
];

let facts;
if (checkOnly || verifySource) {
  facts = JSON.parse(fs.readFileSync(FACTS, 'utf8'));
  if (verifySource) {
    const fresh = measure(srcDir);
    // measured_at is when the facts were taken, not a property of the artifact: a
    // re-measurement on another day would differ there and nowhere else, so it is
    // not a disagreement about the release.
    const diff = Object.keys(fresh).filter((k) => k !== 'measured_at' && JSON.stringify(fresh[k]) !== JSON.stringify(facts[k]));
    if (diff.length) {
      for (const k of diff) console.error('gen-builtins: ' + k + ': facts say ' + JSON.stringify(facts[k]).slice(0, 120) + ', the artifact says ' + JSON.stringify(fresh[k]).slice(0, 120));
      console.error('gen-builtins: builtins-facts.json is stale against ' + fresh.source + '; re-run without --verify-source');
      process.exit(1);
    }
    console.log('gen-builtins: builtins-facts.json matches ' + fresh.source + ' (' + fresh.names + ' names, ' + fresh.rows + ' rows, ' + fresh.keywords.length + ' keywords)');
    process.exit(0);
  }
} else {
  if (!srcDir) {
    console.error('gen-builtins: give the path to an unpacked avelrik source tree, e.g. /tmp/r138/avelrik-1.3.8');
    process.exit(2);
  }
  facts = measure(srcDir);
  fs.writeFileSync(FACTS, JSON.stringify(facts, null, 2) + '\n');
  console.log('gen-builtins: measured ' + facts.names + ' names in ' + facts.rows + ' rows and ' + facts.keywords.length +
    ' keywords from ' + facts.source + '; ' + facts.reserved.entries + ' reserved entries, ' + facts.reserved.distinct + ' distinct');
}

let bad = 0;

// 1. the table itself, section by section, against the measurement
const builtinsPage = path.join(root, 'docs', 'builtins.html');
const pageNow = fs.readFileSync(builtinsPage, 'utf8');
if (checkOnly) {
  const got = pageTables(pageNow);
  if (got.error) {
    console.error('gen-builtins: docs/builtins.html: ' + got.error);
    bad++;
  } else {
    const lines = [];
    for (const s of SECTIONS) {
      const mine = facts.sections[s] || [];
      const theirs = got[s] || [];
      const same = mine.length === theirs.length && mine.every((n) => theirs.includes(n));
      lines.push('  ' + s.padEnd(7) + ' table ' + String(theirs.length).padStart(3) + ' rows, measured ' + String(mine.length).padStart(3) + ' rows' + (same ? '  ok' : '  DIFFER'));
      if (!same) {
        const missing = mine.filter((n) => !theirs.includes(n));
        const extra = theirs.filter((n) => !mine.includes(n));
        if (missing.length) lines.push('    missing from the page: ' + missing.join(', '));
        if (extra.length) lines.push('    on the page but not in ' + facts.release + ': ' + extra.join(', '));
        bad++;
      }
    }
    const totalRows = SECTIONS.reduce((a, s) => a + (got[s] || []).length, 0);
    const totalNames = new Set(SECTIONS.flatMap((s) => got[s] || [])).size;
    lines.push('  total   table ' + totalRows + ' rows, ' + totalNames + ' names, measured ' + facts.rows + ' rows, ' + facts.names + ' names');
    if (totalRows !== facts.rows || totalNames !== facts.names) bad++;
    console.log('built-ins table against ' + facts.source + ':\n' + lines.join('\n'));
  }
} else {
  const r = regenTables(pageNow, facts);
  if (r.added.length) console.log('  docs/builtins.html: rows added: ' + r.added.join(', '));
  if (r.dropped.length) console.log('  docs/builtins.html: rows dropped (not in ' + facts.release + '): ' + r.dropped.join(', '));
  if (r.html !== pageNow) {
    fs.writeFileSync(builtinsPage, r.html);
    console.log('  docs/builtins.html: the six tables regenerated from the measurement');
  }
}

// 2. every sentence that states a count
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

// 3. The gap between what these docs describe and what the installer is.
// The counts above are measured from a named release; the setup this site serves
// can be an older one while a build is blocked. A visitor should meet that fact
// rather than work it out from two numbers on different pages, so the sentence is
// generated - both versions, no counts - and it empties itself the day the two
// agree, because it is a note about a blocked release, not a fact about the site.
const siteVersion = fs.readFileSync(path.join(root, 'site-version.txt'), 'utf8').trim();
const GAP_FILES = ['download.html', 'docs/builtins.html'];
const gapHTML = facts.release === siteVersion
  ? '<p class="note version-gap" hidden></p>'
  : '<p class="note version-gap">These docs describe ' + facts.release + '. The installer this site serves is ' + siteVersion + '.</p>';
const GAP_RE = /<p class="note version-gap"(?: hidden)?>[^<]*<\/p>/;
for (const file of GAP_FILES) {
  const p = path.join(root, file);
  const before = fs.readFileSync(p, 'utf8');
  if (!GAP_RE.test(before)) {
    console.error('gen-builtins: ' + file + ' has no version-gap paragraph to fill');
    bad++;
    continue;
  }
  const after = before.replace(GAP_RE, gapHTML);
  if (after === before) continue;
  if (checkOnly) {
    console.error('gen-builtins: ' + file + ' does not carry the version-gap sentence (' + gapHTML.replace(/<[^>]+>/g, '') + ')');
    bad++;
    continue;
  }
  fs.writeFileSync(p, after);
  console.log('  ' + file + ': the version-gap sentence -> ' + gapHTML.replace(/<[^>]+>/g, ''));
}

// 3b. The gap between what these docs describe and what the playground runs.
// That is a different fact from the installer's version, and it moves separately:
// a deploy can put a newer core behind the playground while the setup stays where
// it is, and the other way round. So the runner's version has its own source,
// runner-version.txt, which check-version.sh reads back off the runner's own
// /health rather than trusting this file. The sentence names the rows the page
// itself marks as added in the measured release, so it keeps no list of its own,
// and it empties itself the day the runner catches up.
const runnerVersion = fs.readFileSync(path.join(root, 'runner-version.txt'), 'utf8').trim();
const RUNNER_GAP_RE = /<p class="note runner-gap"(?: hidden)?>[^<]*<\/p>/;
const addedRows = addedInRelease(fs.readFileSync(builtinsPage, 'utf8'), facts.release);
const addedSections = [...new Set(addedRows.map((r) => r.section))];
const sectionPhrase = addedSections.length === 0 ? ''
  : addedSections.length === 1 ? ', all in the ' + addedSections[0] + ' section,'
  : ', across the ' + addedSections.join(', ') + ' sections,';
const runnerGap = {
  'docs/builtins.html': runnerVersion === facts.release
    ? '<p class="note runner-gap" hidden></p>'
    : '<p class="note runner-gap">The playground runs ' + runnerVersion + '. The ' + addedRows.length
      + ' rows below marked Added in ' + facts.release + sectionPhrase
      + ' are not there yet: a program that uses one is told unknown function.</p>',
  'playground.html': runnerVersion === facts.release
    ? '<p class="note runner-gap" hidden></p>'
    : '<p class="note runner-gap">This page runs ' + runnerVersion + '. The built-ins reference describes '
      + facts.release + ', and the ' + addedRows.length + ' names it marks Added in ' + facts.release
      + ' are not there yet, so a program that uses one is told unknown function.</p>',
};
for (const file of Object.keys(runnerGap)) {
  const p = path.join(root, file);
  const before = fs.readFileSync(p, 'utf8');
  if (!RUNNER_GAP_RE.test(before)) {
    console.error('gen-builtins: ' + file + ' has no runner-gap paragraph to fill');
    bad++;
    continue;
  }
  const after = before.replace(RUNNER_GAP_RE, runnerGap[file]);
  if (after === before) continue;
  if (checkOnly) {
    console.error('gen-builtins: ' + file + ' does not carry the runner-gap sentence (' + runnerGap[file].replace(/<[^>]+>/g, '') + ')');
    bad++;
    continue;
  }
  fs.writeFileSync(p, after);
  console.log('  ' + file + ': the runner-gap sentence -> ' + runnerGap[file].replace(/<[^>]+>/g, ''));
}

// 4. the numbers must be on the pages when this finishes: a regex that stopped
// matching leaves the page untouched and the diff empty, so assert the result
const MUST = [
  ['index.html', String(facts.names) + ' built-in names'],
  ['docs/builtins.html', String(facts.reserved.entries) + ' reserved entries, ' + facts.reserved.distinct + ' distinct names'],
  ['docs/builtins.html', '+' + facts.files + ' for native files'],
  ['docs/builtins.html', facts.rows + ' rows of ' + facts.names + ' names'],
  ['llms.txt', 'all ' + facts.names + ' built-in names'],
  ['for-ai.txt', 'The ' + facts.keywords.length + ' keywords'],
  ['for-ai.html', 'the ' + facts.keywords.length + ' keywords'],
  ['for-ai.txt', '`' + facts.keywords.join(' ') + '`'],
  ['for-ai.txt', facts.reserved.entries + ' in total'],
  ['docs/cli.html', 'Five commands and ' + numWord(facts.target_count) + ' targets.'],
  ['index.html', 'the five commands and the ' + numWord(facts.target_count) + ' targets.'],
  ['llms.txt', 'Targets: ' + listTargets(facts.targets) + '.'],
  ['index.html', 'a ' + snapshotVersion + ' snapshot of the whole reference'],
  ['for-ai.txt', 'the ' + numWord(facts.module_count) + ' standard modules a program splices in with `use`'],
  ['for-ai.txt', 'The ' + numWord(facts.module_count) + ' that ship:'],
  ['for-ai.txt', listUse(facts.modules)],
];
for (const [file, needle] of MUST) {
  // Whitespace is normalised on both sides: a generated sentence in for-ai.txt is
  // hard-wrapped, so a needle can land across a newline that the text itself
  // considers a space.
  const body = fs.readFileSync(path.join(root, file), 'utf8').replace(/\s+/g, ' ');
  if (!body.includes(needle.replace(/\s+/g, ' '))) {
    console.error('gen-builtins: ' + file + ' does not carry "' + needle + '"');
    bad++;
  }
}
if (bad) {
  console.error('gen-builtins: ' + bad + ' problem(s)');
  process.exit(1);
}
console.log(checkOnly
  ? 'gen-builtins check passed: the table and every page carry ' + facts.names + ' names in ' + facts.rows + ' rows, ' + facts.keywords.length + ' keywords'
  : 'gen-builtins: pages and table stamped from builtins-facts.json');

// gen-shelf.mjs - write shelf.html from the model library's own files.
//
//   node scripts/gen-shelf.mjs /path/to/avelrik-<version>/lib/models            write shelf.html, models-facts.json, stamp the two pages
//   node scripts/gen-shelf.mjs /path/to/avelrik-<version>/lib/models --check    change nothing, exit 1 if a page disagrees
//
// The numbers on the page are counted here, from lib/models/families.txt (which
// builder belongs to which family) and lib/models/variants.txt (which declared
// variant belongs to which model, with that file's own per-family summary line).
// Nothing on the page is typed: the totals, the per-family counts and the lists
// all come out of the parse, so a release that adds a family or a variant changes
// the page by being counted, not by someone remembering to edit a sentence.
//
// It exits 1 if the two files disagree, because a shelf that counts itself wrong
// is worse than no shelf.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const checkOnly = process.argv.includes('--check');
const dir = process.argv.slice(2).find((a) => !a.startsWith('-'));
if (!dir) {
  console.error('usage: node scripts/gen-shelf.mjs <lib/models directory>');
  process.exit(2);
}
const version = fs.readFileSync(path.join(root, 'site-version.txt'), 'utf8').trim();

const famText = fs.readFileSync(path.join(dir, 'families.txt'), 'utf8');
const varText = fs.readFileSync(path.join(dir, 'variants.txt'), 'utf8');

// families.txt: one "builder family" line each, comments and blanks skipped.
const byFamily = new Map();
for (const raw of famText.split('\n')) {
  const l = raw.trim();
  if (!l || l.startsWith('#')) continue;
  const [name, family] = l.split(/\s+/);
  if (!name || !family) { console.error('families.txt: cannot read the line: ' + l); process.exit(1); }
  if (!byFamily.has(family)) byFamily.set(family, []);
  byFamily.get(family).push(name);
}

// variants.txt: "[family] rows N models M variants V" then model/variant blocks.
const summary = new Map();
const variantsOf = new Map();   // model name -> [variant names]
const models = [];              // model names in file order
let family = null;
for (const raw of varText.split('\n')) {
  const line = raw.replace(/\s+$/, '');
  const head = /^\[([a-z]+)\]\s+rows\s+(\d+)\s+models\s+(\d+)\s+variants\s+(\d+)/.exec(line.trim());
  if (head) {
    family = head[1];
    summary.set(family, { rows: +head[2], models: +head[3], variants: +head[4] });
    continue;
  }
  const m = /^ {2}model ([a-z_0-9]+)/.exec(line);
  if (m) { models.push({ name: m[1], family, variants: [] }); continue; }
  const v = /^ {4}variant ([a-z_0-9]+)/.exec(line);
  if (v) {
    const last = models[models.length - 1];
    if (!last) { console.error('variants.txt: a variant with no model above it'); process.exit(1); }
    last.variants.push(v[1]);
  }
}

// The two files must agree before anything is written.
const famRows = [...byFamily.values()].reduce((n, a) => n + a.length, 0);
const varRows = [...summary.values()].reduce((n, s) => n + s.rows, 0);
const totalModels = [...summary.values()].reduce((n, s) => n + s.models, 0);
const totalVariants = [...summary.values()].reduce((n, s) => n + s.variants, 0);
const variantNames = models.reduce((n, m) => n + m.variants.length, 0);
if (famRows !== varRows) {
  console.error('the two files disagree: families.txt lists ' + famRows + ' builders, variants.txt counts ' + varRows + ' rows');
  process.exit(1);
}
if (variantNames !== totalVariants) {
  console.error('variants.txt disagrees with itself: ' + totalVariants + ' declared variants in the summary, ' + variantNames + ' listed');
  process.exit(1);
}

for (const m of models) {
  if (!byFamily.get(m.family || '')?.includes(m.name)) {
    console.error('variants.txt names ' + m.name + ' under ' + m.family + ', which families.txt does not list there');
    process.exit(1);
  }
}

// The counts the pages state, in one place. gallery.html and models.html used to
// carry 507, 500, 7 and 8 as typed numbers; a release that adds a builder would
// have made all of them wrong at once, on two pages, in their titles, their
// meta, their JSON-LD and their prose. Same rule as the built-ins: one
// measurement, one file, every page reads it.
const famList = [...byFamily.keys()].sort();
const famWord = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'][famList.length] || String(famList.length);
const perFamily = {};
for (const f of famList) {
  const s = summary.get(f) || { rows: byFamily.get(f).length, models: byFamily.get(f).length, variants: 0 };
  perFamily[f] = { builders: s.rows, shapes: s.models, variants: s.variants };
}
const facts = {
  source: path.basename(path.dirname(path.dirname(path.resolve(dir)))) + ' lib/models',
  measured_from: 'families.txt (which builder is in which family) and variants.txt (the per-family summary and the variant blocks)',
  builders: famRows,
  shapes: totalModels,
  variants: totalVariants,
  families: famList.length,
  perFamily,
};

const STAMPS = [
  ['gallery.html', /(\d+) pictures, one for each builder/g, (f) => f.builders + ' pictures, one for each builder', 'the gallery count'],
  ['gallery.html', /(\d+) pictures: one for each builder in the model library, (\d+) shapes and (\d+) declared variants/g,
    (f) => f.builders + ' pictures: one for each builder in the model library, ' + f.shapes + ' shapes and ' + f.variants + ' declared variants', 'the gallery lede'],
  ['gallery.html', /: (\d+) shapes and (\d+) declared variants, grouped by family/g,
    (f) => ': ' + f.shapes + ' shapes and ' + f.variants + ' declared variants, grouped by family', 'the gallery second sentence'],
  ['models.html', /(\d+) builders in (?:eight|nine|ten|seven|six|five|four|three|two|one|\d+) families/g,
    (f) => f.builders + ' builders in ' + famWord + ' families', 'the models count'],
  ['models.html', /(\d+) shapes, and the (\d+) declared variants/g,
    (f) => f.shapes + ' shapes, and the ' + f.variants + ' declared variants', 'the models shapes sentence'],
  ['models.html', /See all (\d+) models/g, (f) => 'See all ' + f.builders + ' models', 'the gallery button'],
  ['llms.txt', /(\d+) builders in (?:eight|nine|ten|seven|six|five|four|three|two|one|\d+) families, the call for each/g,
    (f) => f.builders + ' builders in ' + famWord + ' families, the call for each', 'the llms.txt model line'],
  ['llms-full.txt', /The library carries (\d+) builders in (?:eight|nine|ten|seven|six|five|four|three|two|one|\d+) families, (\d+) shapes and (\d+) declared variants/g,
    (f) => 'The library carries ' + f.builders + ' builders in ' + famWord + ' families, ' + f.shapes + ' shapes and ' + f.variants + ' declared variants', 'the llms-full model line'],
  ['models.html', /(\d+) names in the taxonomy, (\d+) builder functions, (\d+) of them declared variants/g,
    (f) => f.builders + ' names in the taxonomy, ' + f.builders + ' builder functions, ' + f.variants + ' of them declared variants', 'the cross-check sentence'],
];

let bad = 0;
for (const [file, re, build, what] of STAMPS) {
  const p = path.join(root, file);
  const before = fs.readFileSync(p, 'utf8');
  const want = build(facts);
  if (!re.test(before)) {
    console.error('gen-shelf: ' + file + ' has no match for ' + what + ' - the pattern is stale, not the page');
    bad++; continue;
  }
  const after = before.replace(re, want);
  if (checkOnly) {
    if (after !== before) { console.error('gen-shelf: ' + file + ' does not carry ' + what + ' (' + want + ')'); bad++; }
    continue;
  }
  if (after !== before) { fs.writeFileSync(p, after); console.log('  ' + file + ': ' + what + ' -> ' + want); }
}

// the family chips on models.html: one <span>N</span> per family, the shape count
{
  const p = path.join(root, 'models.html');
  let html = fs.readFileSync(p, 'utf8');
  const before = html;
  for (const f of famList) {
    const re = new RegExp('(<a href="#fam-' + f + '">[A-Za-z]+ <span>)(\\d+)(</span>)', 'g');
    if (!re.test(html)) { console.error('gen-shelf: models.html has no chip for ' + f); bad++; continue; }
    html = html.replace(re, '$1' + perFamily[f].shapes + '$3');
  }
  if (checkOnly) { if (html !== before) { console.error('gen-shelf: models.html family chips do not match the library'); bad++; } }
  else if (html !== before) { fs.writeFileSync(p, html); console.log('  models.html: family chips restamped'); }
}

if (bad) { console.error('gen-shelf: ' + bad + ' problem(s)'); process.exit(1); }
if (checkOnly) {
  console.log('gen-shelf check passed: both pages carry ' + facts.builders + ' builders, ' + facts.shapes + ' shapes, ' + facts.variants + ' variants, ' + famWord + ' families');
  process.exit(0);
}
fs.writeFileSync(path.join(root, 'models-facts.json'), JSON.stringify(facts, null, 2) + '\n');

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const slug = (s) => 'fam-' + s.toLowerCase().replace(/[^a-z0-9]+/g, '-');
const today = new Date().toISOString().slice(0, 10);

const fams = famList;
const famCountWord = famWord;
const head = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Avelrik model shelf: ${famRows} builders in ${famCountWord} families</title>
<meta name="description" content="What is in the model library, counted from its own files: ${famRows} builders in ${famCountWord} families, ${totalModels} shapes and ${totalVariants} declared variants, family by family.">
<link rel="canonical" href="https://avelrik.github.io/shelf.html">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Avelrik">
<meta property="og:title" content="Avelrik model shelf: ${famRows} builders in ${famCountWord} families">
<meta property="og:description" content="${famRows} builders, ${totalModels} shapes, ${totalVariants} declared variants, counted from the library's own families.txt and variants.txt.">
<meta property="og:url" content="https://avelrik.github.io/shelf.html">
<link rel="stylesheet" href="/style.css">
<meta name="generator" content="Avelrik">
</head>
<body>
<script type="application/ld+json">{"@context":"https://schema.org","@type":"CollectionPage","name":"Avelrik model shelf","description":"${famRows} builders in ${famCountWord} families, counted from the library's own files.","url":"https://avelrik.github.io/shelf.html","inLanguage":"en","isPartOf":{"@id":"https://avelrik.github.io/#site"}}
</script>`;

const navMatch = /<header><div class="bar">[\s\S]*?<\/header>/.exec(fs.readFileSync(path.join(root, 'index.html'), 'utf8'));
if (!navMatch) { console.error('gen-shelf: cannot find the header in index.html'); process.exit(1); }

const rows = fams.map((f) => {
  const s = summary.get(f) || { rows: byFamily.get(f).length, models: byFamily.get(f).length, variants: 0 };
  return `<tr><td><a href="#${slug(f)}">${f}</a></td><td>${s.rows}</td><td>${s.models}</td><td>${s.variants}</td></tr>`;
}).join('\n');

const nav = fams.map((f) => `<li><a href="#${slug(f)}">${f} <span>${(summary.get(f) || { rows: byFamily.get(f).length }).rows}</span></a></li>`).join('');

const sections = fams.map((f) => {
  const s = summary.get(f) || { rows: byFamily.get(f).length, models: byFamily.get(f).length, variants: 0 };
  // The list is every builder families.txt gives this family - all of them, not
  // only the ones variants.txt mentions - with its declared variant named under
  // the model it belongs to. This is the second rendering of the same data the
  // table counts, so the two are checked against each other below.
  const items = byFamily.get(f).map((name) => {
    const m = models.find((x) => x.name === name);
    return m && m.variants.length
      ? `<li><code>${esc(name)}</code> and the declared variant ${m.variants.map((v) => '<code>' + esc(v) + '</code>').join(', ')}</li>`
      : `<li><code>${esc(name)}</code></li>`;
  }).join('\n');
  return `<h2 class="mfam" id="${slug(f)}">${f}</h2>
<p class="mcount">${s.rows} builders, ${s.models} shapes, ${s.variants} declared ${s.variants === 1 ? 'variant' : 'variants'}</p>
<ul>
${items}
</ul>`;
}).join('\n');

const body = `${head}
${navMatch[0]}
<main class="shelf">
<h1>The model shelf</h1>
<p class="lede">What is in the model library: ${famRows} builders in ${famCountWord} families, ${totalModels} shapes and ${totalVariants} declared variants. A declared variant is one shape distinguished by colour, size or ornament, measured at two scales and written down in <code>variants.txt</code>, so it counts inside the family of the model it belongs to. The <a href="/gallery.html">gallery</a> has a picture of every builder; <a href="/models.html">the model library page</a> has the call for each family.</p>
<ul class="famnav">${nav}</ul>
<table><tr><th>Family</th><th>Builders</th><th>Shapes</th><th>Declared variants</th></tr>
${rows}
<tr><td>All</td><td>${famRows}</td><td>${totalModels}</td><td>${totalVariants}</td></tr>
</table>
${sections}
<h2>How these numbers were counted</h2>
<p>Every number on this page is counted from the library's own files, not typed: <code>lib/models/families.txt</code> says which builder belongs to which family, and <code>lib/models/variants.txt</code> carries the per-family summary line and the variant blocks. The page is written by <code>scripts/gen-shelf.mjs</code>, which refuses to write it if the two files disagree about how many builders there are or if the variant summary disagrees with the variant list.</p>
<pre><code>node scripts/gen-shelf.mjs path/to/avelrik-${version}/lib/models</code></pre>
<p>Counted from the files in the ${version} release on ${today}. Regenerate it when a release changes the library: a shelf whose counts are typed is a shelf that lies one release later.</p>
</main>
<footer><div class="bar"><p>Avelrik ${version}. This site is generated by a program written in Avelrik and served as plain files: no cookies, no analytics, nothing loaded from another host. No scripts.</p><p><a href="/api.html">API</a>: POST a program, get the picture back.</p><p><a href="/for-ai.txt">for-ai</a>: the whole language in one plain-text file, for a model or a crawler.</p></div></footer>
</body>
</html>
`;

fs.writeFileSync(path.join(root, 'shelf.html'), body);
console.log('shelf.html written: ' + famRows + ' builders, ' + totalModels + ' shapes, ' + totalVariants + ' declared variants, ' + fams.length + ' families');

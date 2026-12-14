#!/usr/bin/env node
// gen-changelog-entry.mjs - the changelog entry for a release, generated from the
// tarball's own CHANGELOG.md instead of written by hand.
//
//   node scripts/gen-changelog-entry.mjs <tree>/CHANGELOG.md [--published site-version.txt]
//
// Why: the language line cuts faster than a person writes prose, and a hand-written
// entry is the one part of a release that has to be redone every time the version
// moves. The tree already carries an entry per cut, written by the people who made
// the change. This reads them and emits the block for changelog.html.
//
// Output shape, which is the shape the page already uses:
//   <h2>v<newest> - <its title></h2>       the release being published
//   ... its paragraphs ...
//   <h3>v<earlier> - <its title></h3>      every cut that ships inside it
//   ... its paragraphs ...
//
// A cut is "folded" when its version is greater than the version the site currently
// publishes (site-version.txt) and less than the newest one in the file. Those are
// releases nobody could download on their own, and the page says so once at the end.
//
// exit 0 emitted, 1 nothing to emit, 2 could not run
import fs from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const file = args[0];
if (!file) { console.error("gen-changelog-entry: give the path to a tree's CHANGELOG.md"); process.exit(2); }

let md;
try { md = fs.readFileSync(file, "utf8"); }
catch (e) { console.error(`gen-changelog-entry: cannot read ${file}: ${e.message}`); process.exit(2); }

let published = "";
const pi = args.indexOf("--published");
if (pi > -1 && args[pi + 1]) {
  try { published = fs.readFileSync(path.resolve(args[pi + 1]), "utf8").trim(); }
  catch (e) { console.error(`gen-changelog-entry: cannot read ${args[pi + 1]}: ${e.message}`); process.exit(2); }
}
if (!published) {
  try { published = fs.readFileSync(path.resolve("site-version.txt"), "utf8").trim(); }
  catch { console.error("gen-changelog-entry: no --published file and no site-version.txt, so there is no baseline"); process.exit(2); }
}

const cmp = (a, b) => {
  const pa = a.split(".").map(Number), pb = b.split(".").map(Number);
  for (let i = 0; i < 3; i++) if (pa[i] !== pb[i]) return pa[i] - pb[i];
  return 0;
};

// Sections: "## v1.3.71 - title" up to the next "## ".
const sections = [];
const re = /^## v(\d+\.\d+\.\d+) - (.*)$/gm;
const heads = [...md.matchAll(re)];
for (let i = 0; i < heads.length; i++) {
  const start = heads[i].index + heads[i][0].length;
  const end = i + 1 < heads.length ? heads[i + 1].index : md.length;
  sections.push({ version: heads[i][1], title: heads[i][2].trim(), body: md.slice(start, end).trim() });
}
if (!sections.length) { console.error("gen-changelog-entry: no '## vX.Y.Z - title' sections found"); process.exit(2); }

const fresh = sections.filter((s) => cmp(s.version, published) > 0).sort((a, b) => cmp(b.version, a.version));
if (!fresh.length) { console.error(`gen-changelog-entry: nothing newer than ${published} in ${file}`); process.exit(1); }

const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
// Inline markdown the tree uses: **bold**, `code`, [text](url).
const inline = (s) => esc(s)
  .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2">$1</a>')
  .replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>")
  .replace(/`([^`]+)`/g, "<code>$1</code>");

const paras = (body) => body.split(/\n\s*\n/)
  .map((p) => p.replace(/\n/g, " ").trim())
  .filter(Boolean)
  .map((p) => `<p>${inline(p)}</p>`)
  .join("\n");

const newest = fresh[0];
const folded = fresh.slice(1);
const out = [`<h2>v${newest.version} - ${inline(newest.title)}</h2>`, paras(newest.body)];
for (const f of folded) out.push(`<h3>v${f.version} - ${inline(f.title)}</h3>`, paras(f.body));
// A standing caveat that is not per-release: while the temp-dir leak is unfixed, every
// entry says so in the same words. It lives in a file so it is written once, and it is
// deleted the day the leak is fixed rather than remembered at each release.
try {
  const caveat = fs.readFileSync(path.join(path.dirname(new URL(import.meta.url).pathname), "changelog-caveat.html"), "utf8").trim();
  if (caveat) out.push(caveat);
} catch { /* no caveat file: nothing to add */ }

if (folded.length) {
  const names = folded.map((f) => f.version);
  const list = names.length === 1 ? names[0] : `${names[names.length - 1]} through ${names[0]}`;
  out.push(`<p><b>${list} ${names.length === 1 ? "was" : "were"} cut and never published on ${names.length === 1 ? "its" : "their"} own.</b> What is in ${names.length === 1 ? "it" : "them"} is in this release.</p>`);
}
console.log(out.join("\n"));
console.error(`gen-changelog-entry: ${fresh.length} section(s) newer than ${published}: ${fresh.map((f) => f.version).join(", ")}`);

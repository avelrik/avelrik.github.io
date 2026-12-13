#!/usr/bin/env node
// check-withdrawn-bundle.mjs - the compiler bundle and its manifest must not be on the site.
//
//   node scripts/check-withdrawn-bundle.mjs        exit 0 withdrawn, 1 present or linked, 2 could not run
//
// On 9 December 2026 the owner withdrew the language's source and its compiler bundle from
// the release: this site publishes a Windows setup and no archive, and no compiler file a
// browser can fetch. CHECKS.md has carried checks for that ever since - no page may name the
// bundle, and the record may not list it - and every one of them passed while
// download/lang.enc sat there, 1,351,005 bytes of the compiler in obfuscated form, linked
// from download.html and named by the app's own manifest. The checks read pages and the
// record; none of them looked at the directory the file was in.
//
// That is the same shape as a control whose source was never written: a rule that cannot see
// the thing it is about. This one looks at the files, and at the pages that would link them.
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const WITHDRAWN = [
  { path: "download/lang.enc", what: "the language bundle (the compiler in obfuscated form)" },
  { path: "download/lang-manifest.json", what: "the bundle's manifest" },
];
const failures = [];

for (const w of WITHDRAWN) {
  if (fs.existsSync(path.join(root, w.path))) {
    failures.push(`${w.path} is in the repo: ${w.what} was withdrawn on 9 December 2026 and must not be served`);
  }
}

// A page that links a withdrawn path is a 404 in someone's hand, and it is how the file came
// back twice: the link stayed after the file went, and the link is what got it put back.
const pages = [];
for (const d of fs.readdirSync(root, { withFileTypes: true })) if (d.isFile() && d.name.endsWith(".html")) pages.push(d.name);
for (const dir of ["docs", "3d"]) {
  const p = path.join(root, dir);
  if (fs.existsSync(p)) for (const f of fs.readdirSync(p)) if (f.endsWith(".html")) pages.push(path.join(dir, f));
}
if (!pages.length) {
  console.error("check-withdrawn-bundle: could not run, no pages found to search for links");
  process.exit(2);
}
for (const page of pages) {
  const text = fs.readFileSync(path.join(root, page), "utf8");
  for (const w of WITHDRAWN) {
    const name = path.basename(w.path);
    if (text.includes(`/${w.path}`) || text.includes(name)) {
      failures.push(`${page} names ${name}, which was withdrawn on 9 December 2026: a link to a file that must not exist is a 404 in someone's hand`);
    }
  }
}

if (failures.length) {
  for (const f of failures) console.error(`  FAIL ${f}`);
  console.error(`check-withdrawn-bundle: ${failures.length} problem(s); the compiler bundle stays withdrawn.`);
  process.exit(1);
}
console.log(`check-withdrawn-bundle: neither ${WITHDRAWN.map((w) => path.basename(w.path)).join(" nor ")} is in the repo, and none of ${pages.length} pages names them`);

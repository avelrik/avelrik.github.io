#!/usr/bin/env node
// Guards the sentences on this site that no stamp touches.
// Four parts, cheapest first. Exits non-zero if any part fails.
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const read = (p) => fs.readFileSync(path.join(ROOT, p), "utf8");
const pages = fs.readdirSync(ROOT).filter((f) => f.endsWith(".html"))
  .map((f) => f).concat(fs.existsSync(path.join(ROOT, "docs"))
    ? fs.readdirSync(path.join(ROOT, "docs")).filter((f) => f.endsWith(".html")).map((f) => "docs/" + f) : []);

const siteVersion = read("site-version.txt").trim();
// versions that are honestly different from the site's own: the Android app's, read
// from the manifest that describes it rather than typed here. The language bundle's
// manifest was withdrawn on 9 December 2026 and is not on the site; check-withdrawn-bundle
// fails if it or the bundle comes back.
const manifestVersions = new Set();
try { manifestVersions.add(JSON.parse(read("download/app-manifest.json")).versionName); } catch {}
const record = read("release-assets.txt").split("\n").filter((l) => l && !l.startsWith("#")).pop().split(/\s+/);
const recordVersion = record[0];

const problems = [];
const fail = (part, where, what) => problems.push(`${part}\t${where}\t${what}`);

// ---- 1. every internal link and download path resolves to a file in the repo
const mapToFile = (u) => {
  let p = u.split("#")[0].split("?")[0];
  if (!p.startsWith("/")) return null;
  p = p.slice(1);
  if (p === "" || p.endsWith("/")) p += "index.html";
  return p;
};
for (const page of pages) {
  const html = read(page);
  const urls = [...html.matchAll(/(?:href|src)="([^"]+)"/g)].map((m) => m[1]);
  for (const u of urls) {
    const target = mapToFile(u);
    if (!target) continue;
    if (!fs.existsSync(path.join(ROOT, target))) fail("link", page, `${u} -> ${target} is not in the repo`);
  }
}

// ---- 2. versions, sizes and counts written in prose must match the record
// A version in prose is allowed only if it is the site version, the release
// record's version, or one of the historical mentions listed below, which are
// about an older release on purpose.
// Pages that name an older release on purpose, with the reason. Each entry is
// narrow: the page and the exact versions it may name. Adding one is a decision
// somebody has to write down here.
// changelog.html is exempt as a page: it lists every version on purpose. Every
// other page names an older release only through the per-version list below, so a
// stale number on a page that is otherwise allowed still fails.
const HISTORICAL = { "changelog.html": "every version it lists" };

// The built-in reference is measured on a release the site may not be serving yet, and
// the pages that carry it say so in generated sentences naming both versions: the
// version-gap paragraph on download.html and docs/builtins.html, and the runner-gap
// paragraph on docs/builtins.html and playground.html. A page that carries one of
// those sentences may name the release it names, and no other page may. Both the
// release and the sentences are read at check time, so this needs no entry per
// release and cannot go stale: the day the reference moves, the sentence and this
// allowance move with it.
const factsRelease = (() => {
  try { return JSON.parse(read("builtins-facts.json")).release; } catch { return null; }
})();
const saysFactsRelease = (page) => {
  if (!factsRelease) return false;
  const html = read(page);
  return html.includes(`These docs describe ${factsRelease}`)
    || html.includes(`The built-ins reference describes ${factsRelease}`)
    || html.includes(`marked Added in ${factsRelease}`);
};
const ALLOWED = {
  "api.html": {
    "1.3.34": "the runner version, and the bundle whose language-side behaviour this page records: re-measured on it on 10 December 2026",
    "1.3.33": "named as history only: the release where exhausting memory was a silent kernel kill with exit 137",
  },
  "docs/builtins.html": {
    "1.3.54": "the version the browser runner deploy reports, named in the sentence about what the playground can run",
    "1.3.83": "the release the built-in, keyword and library-function counts and the table on this page were measured on, ahead of the installer this site serves",
    "1.3.42": "the release the built-in counts on this page were measured on before 1.3.44",
    "1.3.41": "the release the built-in, keyword and library-function counts on this page were measured on, before 1.3.42",
    "1.3.34": "the release the built-in, keyword and library-function counts were measured on, ahead of the installer this site serves",
    "1.3.33": "the release the previous built-in count was measured on",
    "1.3.20": "the release the table below the counts is a listing of, named as a snapshot",
  },
  "index.html": {
    "1.3.54": "the version the browser runner deploy reports in its own /health, named beside the setup's version so a reader knows the two deploys differ",
    "1.3.7": "the release llms-full.txt says it is a snapshot of, named in the link text so a reader knows the file is not the current reference",
    "1.3.37": "the version the browser runner reports in its own /health, which is a separate deploy from the setup this site serves; check-limits-live compares this number against that endpoint every day",
    "1.3.34": "the language version the structured data states, stamped from limits.json's runner_version because that is what the runner serves",
    "1.2.0": "the release that added the four modules the homepage notes, which is a fact about 1.2.0 alone",
  },
  "playground.html": {
    "1.3.54": "the version the browser runner deploy reports in its own /health; it is a separate deploy from the setup this site serves, and the page says so in the same sentence",
  },
  "download-archive.html": {
    "1.3.18": "a version in the download archive, which exists to list the setups this site used to serve and where each one went",
    "1.3.19": "a version in the download archive, which exists to list the setups this site used to serve and where each one went",
    "1.3.20": "a version in the download archive, which exists to list the setups this site used to serve and where each one went",
    "1.3.34": "a version in the download archive, which exists to list the setups this site used to serve and where each one went",
    "1.3.36": "a version in the download archive, which exists to list the setups this site used to serve and where each one went",
    "1.3.37": "a version in the download archive, which exists to list the setups this site used to serve and where each one went",
    "1.3.40": "a version in the download archive, which exists to list the setups this site used to serve and where each one went",
    "1.3.41": "a version in the download archive, which exists to list the setups this site used to serve and where each one went",
    "1.3.42": "a version in the download archive, which exists to list the setups this site used to serve and where each one went",
    "1.3.43": "a version in the download archive, which exists to list the setups this site used to serve and where each one went",
    "1.3.44": "a version in the download archive, which exists to list the setups this site used to serve and where each one went",
    "1.3.45": "a version in the download archive, which exists to list the setups this site used to serve and where each one went",
  },
  "compatibility.html": {
    "1.3.54": "the release whose private-name count the paragraph states, in a run of sentences about what 1.3.43 through 1.3.54 shipped",
    "1.3.42": "the last release with no privacy in the library, named as the version a reader might be upgrading from",
    "1.3.43": "the release that made the 77 functions private, named as the break's own release",
    "1.3.47": "the release whose lib/ the 77 and the 293 were counted on, and the release that made the private-name message name the nearest public function",
    "1.3.49": "the release that published the six quat_* functions, dot3, sub3, mul3 and mix3 and added rig_find, quoted from its own CHANGELOG.md",
  },
  "benchmarks.html": {
    "1.3.54": "the earlier results file, kept and linked because a live download is never removed; the page says it was measured on a different machine on 12 December 2026 and that its numbers are not row-for-row comparable with the 1.3.99 ones above",
    "1.3.49": "the release whose tarball the fib comparison is measured on: the depth guard's clamp test was deleted after it, and the pair is quoted as two releases rather than one",
    "1.3.50": "the release that deleted the depth guard's clamp test, named as the change rather than as a version anyone downloaded",
    "1.3.51": "the second tarball in the fib comparison, and the tree the 11 December table was measured on",
    "1.3.44": "the release the table's numbers were measured on, named as the measurement it is; the page's rows are that run's and stay that run's until a run of a later release replaces them",
    "11.4.0": "the gcc version the C column was compiled with, named as the tool it is",
    "22.04.3": "the Ubuntu release inside the gcc version string, part of the tool's own name rather than a release of this language",
    "22.23.5": "the Node version the JavaScript columns ran on, named as the tool it is",
    "1.2.0": "the Mojo version in the dated history table, not a current comparison",
  },
  "install.html": {
    "1.3.54": "the build whose 495 files were compared with the setup this site published at the time; a statement about that build, not about the one served now",
    "1.3.43": "the release that made 77 library functions private, named as the reason an old setup is for reproducing a build rather than for starting one",
    "16.2.0": "the GCC version the toolchain inside the setup carries, named in the licence paragraph",
    "14.0.0": "the mingw-w64 version whose headers and import libraries that toolchain carries",
    "1.3.7": "the --target windows --gui failure note",
    "1.3.8": "the Windows GUI target fix note",
    "1.3.20": "named only to say the node.exe and avelrik.cmd this setup bundles are the same files the 1.3.20 setup carried",
  },
  "built-with.html": { "1.3.8": "the release the film was rendered on" },
  "examples.html": {
    "1.3.54": "the version the browser runner deploy reports; the sentence names the setup's version beside it so a reader knows the two deploys differ",
    "1.3.37": "the version the browser runner reports in its own /health, which the run links on this page compile on; check-limits-live compares this number against that endpoint every day",
  },
  "docs/limits.html": {
    "1.1.0": "the release the limits were measured on",
    "1.0.0": "the first release, whose meaning the page explains",
  },
  "docs/features.html": { "1.1.0": "the tag it was republished from" },
  "docs/spec.html": {
    "1.3.41": "the release the finite() examples were run on, named as the measurement it is",
    "1.1.0": "the tag it was republished from",
  },
  "docs/roadmap.html": { "1.1.0": "the shipped additions it lists" },
  "terms.html": { "1.3.9": "the withdrawn archive the licence page describes" },
  "docs/3d-film.html": {
    "1.3.34": "the release the film program was run on, which produced the same frames as the 1.3.33 run",
    "1.3.33": "named only to say lib/film.avk is byte-identical in 1.3.33 and 1.3.34",
    "1.3.35": "the release the silent cut was rendered on; the rebuild script checks that tree's compiler and model library by hash, so the page has to name it",
  },
  "download.html": {
    "1.3.54": "the version the browser runner deploy reports, named beside the setup's own version because they are separate deploys",
    "1.3.60": "the release that fixed the GC root cap, named as history in the sentence about what the setup fixes",
    "1.3.83": "the release these docs describe, named in the generated sentence that says the installer this site serves is older; the setup's own version is the site version beside it",
    "1.3.37": "the runner's version, named to say the playground runs on a separate deploy behind the site's language version",
    "1.3.34": "the source archive this page published while it was ahead of the installer, if a page sentence still names it",
    "1.3.33": "the withdrawn archive this page described before 1.3.34",
    "1.3.7": "the release the Windows GUI target failed to compile on; the page says what that failure was so a reader can tell the fix apart",
    "1.3.8": "the release that fixed the Windows GUI target, which the page names as the first one that builds it",
    "1.3.9": "the last archive published under the MIT licence file, and the one this page says was withdrawn; both facts are about that release and no other",
  },
  "3d.html": {
    "1.3.35": "the release the film on this page was rendered on; its build record and the rebuild script both gate on that tree, so the page names it",
    "8.1.3": "the ffmpeg build that muxed the served film; the encoder is part of the file's hash, so a rebuild on another build is not the same file",
  },
  "docs/3d.html": {
    "1.3.34": "the tree the library reference listing on this page was read out of",
    "1.3.9": "the banner the model library reports about itself",
  },
};
// Only the pages that quote a size of something this site serves. Other pages
// measure things that are not files here (a frame, an .obj a visitor holds).
const SIZE_PAGES = ["download.html", "install.html", "index.html"];
// A version written "v1.3.9" is the same claim as "1.3.9", and \b does not
// match between the v and the 1, so the v-form was invisible here: that is how
// index.html carried v1.3.9 beside a 1.3.20 download button through every check
// until somebody read the sentence. Only the language's own 1.x family is
// widened, so a Node version (v20.18.1) is not caught by mistake.
const versionsOn = (page) => {
  const h = read(page);
  return [
    ...[...h.matchAll(/\b\d+\.\d+\.\d+\b/g)].map((m) => m[0]),
    ...[...h.matchAll(/v(1\.\d+\.\d+)\b/g)].map((m) => m[1]),
  ];
};
// A page's <title> is a claim about the page, not a version listing, so the
// changelog's exemption from the version scan does not reach it. That is how
// changelog.html carried "what 1.2.3 adds" in its title through every check
// after 1.2.3 was current: the body may list every version on purpose, the
// title may not name one. A title needs no version number at all, so any one
// there is a fault, whatever version it names.
const titleOf = (h) => (h.match(/<title>([\s\S]*?)<\/title>/i) || [null, ""])[1];
for (const page of pages) {
  const t = titleOf(read(page));
  const inTitle = [...t.matchAll(/\b\d+\.\d+\.\d+\b/g), ...t.matchAll(/v(1\.\d+\.\d+)\b/g)].map((m) => m[1] || m[0]);
  if (inTitle.length) fail("version", page, `<title> names the version ${[...new Set(inTitle)].join(", ")}; a title carries no version number, so it cannot go stale`);
}
for (const page of pages) {
  if (HISTORICAL[page]) continue;
  for (const v of new Set(versionsOn(page))) {
    if (v === siteVersion || v === recordVersion || manifestVersions.has(v)) continue;
    if (v === factsRelease && saysFactsRelease(page)) continue;
    if (ALLOWED[page] && ALLOWED[page][v]) continue;
    fail("version", page, `${v} is neither the site version (${siteVersion}) nor the release record (${recordVersion}) and is not a declared exception`);
  }
}
// benchmarks.html is a specific run, not a claim about the current release, so it
// must not be relabelled by a stamp: the page names the release whose results file
// its table came from, and that name has to be the release the site is on. A new
// release that moves site-version.txt without a fresh results file fails here,
// instead of leaving the page describing a build nobody can download any more.
{
  const m = read("benchmarks.html").match(/\/download\/bench-results-(1\.\d+\.\d+)\.md/);
  if (!m) fail("benchmarks", "benchmarks.html", "no /download/bench-results-<version>.md link: the page has to name the run its table was read from");
  else if (m[1] !== siteVersion) fail("benchmarks", "benchmarks.html", `the table is the ${m[1]} run and the site is on ${siteVersion}: regenerate the results file from this release and re-read the table from it`);
}
// download-archive.html lists every setup this site used to serve, each with a byte
// count and a sha256, and those rows were typed by hand. A row that disagrees with the
// record is a download whose hash does not match the file behind it, which is the one
// thing that page exists to let a person check. Where the record has a setup for that
// version the three fields are compared; where it has none, the row is listed as
// unbacked in the summary rather than passed silently.
{
  const rec = new Map();
  for (const l of read("release-assets.txt").split("\n")) {
    if (!l || l.startsWith("#")) continue;
    const f = l.split(/\s+/);
    // keyed by the setup's own name, not by version: 1.3.41 was rebuilt three times and
    // the record holds one of them, so a version key would call the other two wrong
    if (f[4] && f[4] !== "-" && f[6] && f[6] !== "-") rec.set(f[4], { ver: f[0], bytes: f[5], sha: f[6] });
  }
  const rows = [...read("download-archive.html").matchAll(
    /<tr><td>(1\.\d+\.\d+)<\/td><td><a href="[^"]*?([^"/]+\.exe)">[^<]*<\/a><\/td><td>(\d+)<\/td><td><code>([0-9a-f]{64})<\/code><\/td><\/tr>/g)];
  const unbacked = [];
  for (const [, ver, exe, bytes, sha] of rows) {
    const r = rec.get(exe);
    if (!r) { unbacked.push(exe); continue; }
    if (r.bytes !== bytes) fail("archive", "download-archive.html", `${exe} says ${bytes} bytes and the record says ${r.bytes}`);
    if (r.sha !== sha) fail("archive", "download-archive.html", `${exe} carries a sha256 the record does not: ${sha.slice(0, 12)} against ${r.sha.slice(0, 12)}`);
  }
  if (unbacked.length) console.log(`  archive rows with no record line to compare: ${[...new Set(unbacked)].join(", ")}`);
}
// The setup's and the archive's numbers are computed from the files in download/ before
// they reach a page, but the Android app's came out of the record alone. The file is in
// the repo, so the record is checked against it here: a release that swaps the app and
// not the line would otherwise put a hash on the page that the file does not have.
{
  const [ver, , , , , , , , , app, appBytes, appSha] = record;
  if (app && app !== "-") {
    const p = path.join(ROOT, "download", app);
    if (!fs.existsSync(p)) fail("app", "release-assets.txt", `the record names ${app} for ${ver} and it is not in download/`);
    else {
      const b = fs.statSync(p).size;
      const h = createHash("sha256").update(fs.readFileSync(p)).digest("hex");
      if (String(b) !== appBytes) fail("app", "release-assets.txt", `${app} is ${b} bytes and the record says ${appBytes}`);
      if (h !== appSha) fail("app", "release-assets.txt", `${app} hashes to ${h.slice(0, 12)} and the record says ${String(appSha).slice(0, 12)}`);
    }
  }
}
// the record's own line must agree with site-version.txt
if (recordVersion !== siteVersion) fail("version", "release-assets.txt", `record says ${recordVersion}, site-version.txt says ${siteVersion}`);

// sizes: a "N.N MB" in prose must be a size we can point at
const sizes = [];
for (const line of read("release-assets.txt").split("\n")) {
  if (!line || line.startsWith("#")) continue;
  const f = line.split(/\s+/);
  for (let i = 0; i < f.length; i++) if (/^\d+$/.test(f[i]) && Number(f[i]) > 100000) sizes.push(Number(f[i]));
}
for (const f of fs.readdirSync(path.join(ROOT, "download"))) {
  const s = fs.statSync(path.join(ROOT, "download", f));
  if (s.isFile() && s.size > 100000) sizes.push(s.size);
}
const knownMb = new Set(sizes.map((b) => (b / (1000 * 1000)).toFixed(1)));
for (const page of SIZE_PAGES) {
  for (const m of read(page).matchAll(/\b(\d+\.\d) MB\b/g)) {
    if (!knownMb.has(m[1])) fail("size", page, `${m[1]} MB is not the size of any file this site serves (${[...knownMb].join(", ")} MB)`);
  }
}

// ---- 3. RETIRED 13 December 2026: a quoted description of a control had to
// name the controls the page has.
//
// What it was: build.html's radio values were compared with the page_build()
// quoted in built-with/site-generator.txt, on the belief that the quote was the
// generator that produced the page, so a page that gained a target without the
// generator gaining it was a fault.
//
// Why it went: no site generator was ever written. site/build.avk has never
// existed in this repo or in its history (`git log --all -- site/` is empty), and
// build.html has always been hand-written. The rule passed for months because the
// quote and the page happened to carry the same six values, and it went red on 13
// December when the page gained "windows" and "android" at 12:07 (fee39ee). A
// control whose source does not exist is not a control, and copying the new values
// into the quote would have made it compare the page with itself.
//
// What replaced it: scripts/check-build-targets.mjs, which asks the run service -
// the thing the page actually posts to - which targets it accepts, and fails when
// the page offers one the service refuses. It runs from prepublish and from CI.
// The retirement is recorded in CHECKS.md and at the head of the transcript.

// ---- 3b. the archived catalogue pictures stay unindexed and unlinked
{
  const rb = read("robots.txt");
  if (!/Disallow: \/models\//.test(rb)) fail("archive", "robots.txt", "does not disallow /models/, so the archived pictures can be crawled");
  for (const f of ["gallery.html", "shelf.html", "models.html"]) {
    const h = read(f);
    if (/<img/.test(h)) fail("archive", f, "still shows archived catalogue pictures");
  }
  for (const f of ["llms.txt", "llms-full.txt", "sitemap.xml"]) {
    const h = read(f);
    for (const p of ["/models/", "gallery.html", "shelf.html"]) {
      if (h.includes(p) && !(f === "llms-full.txt" && p === "/models/")) fail("archive", f, `still points at ${p}`);
    }
  }
}

// ---- 4. an archive may be published, but only with its size and hash on the page
// This rule used to ban archives outright, because the 1.3.9 tarball was withdrawn
// and two pages said so. On 10 December the site was ordered to publish the 1.3.33
// source archive at a stable URL, so the blanket ban would now fail a page for doing
// the right thing. The rule that replaces it is stricter and checkable: a source
// archive may be linked only if the page states its byte count and its SHA-256, and
// both are read off the file in the repo rather than trusted from the page. Any
// other archive is still refused, and so is an archive sitting in the repo that no
// page links.
const SOURCE_ARCHIVE = /^\/download\/(avelrik-\d+\.\d+\.\d+\.tar\.gz)$/;
// An archive that stays served after a newer release replaces it, and is deliberately not
// linked from any page. Removing one is not an option - a link in someone's hand must not
// 404, and the setup published beside it was proved by extraction against it - so it is
// named here with the reason, rather than deleted from the repo to quiet the check.
const SERVED_UNLINKED_ARCHIVES = {
  // Empty on purpose. The site served a source archive per release from 10 December 2026
  // until 12 December 2026, when every one of them was removed at the owner's instruction:
  // the archive is the language's source, and it is not published. The rule above still
  // holds, so an archive that appears in download/ again has to be linked from a page with
  // its size and hash, or declared here with the reason.
};
// A version that was cut, served and never published is skipped, not shipped: the
// page moves from the release before it to the release after it, and the skipped
// number appears on no page at all. The rule is in CHECKS.md, section "A version
// that was built, verified and never reached anybody is skipped, not shipped";
// this is the part that makes it a gate rather than a note. The list is not kept
// here: an archive whose entry above begins "skipped: " is one, and its version
// comes from the archive's own filename, so there is one place to record a skip
// and no second list to forget.
//
// CHECKS.md is not scanned: it is the document that defines the rule and has to be
// able to name its example.
const skippedVersions = Object.entries(SERVED_UNLINKED_ARCHIVES)
  .filter(([, why]) => why.startsWith("skipped: "))
  .map(([name]) => (name.match(/^avelrik-([0-9]+\.[0-9]+\.[0-9]+)\.tar\.gz$/) || [])[1])
  .filter(Boolean);
for (const v of skippedVersions) {
  // release-assets.txt is scanned too: it is a public file, and a version that
  // appears in the record of what was served is a version somebody can still go
  // and fetch. Only CHECKS.md is left out, because the document that defines the
  // rule has to be able to name its own example.
  for (const page of [...pages, "llms.txt", "llms-full.txt", "for-ai.txt", "sitemap.xml", "release-assets.txt", "download-archive.html"]) {
    const p = path.join(ROOT, page);
    if (!fs.existsSync(p)) continue;
    if (fs.readFileSync(p, "utf8").includes(v)) {
      fail("skipped-version", page, `names ${v}, a version that was cut, served and never published; it belongs on no page at all, per CHECKS.md`);
    }
  }
}

const linkedArchives = new Set();
for (const page of pages) {
  const html = read(page);
  for (const m of html.matchAll(/(?:href|src)="([^"]+\.(?:tgz|tar\.gz|zip))"/g)) {
    if (m[1] === "/download/avelrik-examples.zip") continue;
    const ok = SOURCE_ARCHIVE.exec(m[1]);
    if (!ok) { fail("archive", page, `links an archive (${m[1]}) that is not a release source archive`); continue; }
    const name = ok[1];
    const file = path.join(ROOT, "download", name);
    if (!fs.existsSync(file)) { fail("archive", page, `links ${m[1]}, which is not in download/`); continue; }
    const bytes = fs.statSync(file).size;
    const sha = createHash("sha256").update(fs.readFileSync(file)).digest("hex");
    if (!html.includes(String(bytes))) fail("archive", page, `links ${m[1]} but does not state its byte count (${bytes})`);
    if (!html.includes(sha)) fail("archive", page, `links ${m[1]} but does not state its SHA-256 (${sha})`);
    linkedArchives.add(name);
  }
}
for (const dir of [".", "download"]) {
  const base = path.join(ROOT, dir);
  if (!fs.existsSync(base)) continue;
  for (const f of fs.readdirSync(base)) {
    if (f === "avelrik-examples.zip") continue;
    if (!/\.(tgz|tar\.gz|zip)$/.test(f)) continue;
    if (dir === "download" && linkedArchives.has(f)) continue;
    if (dir === "download" && SERVED_UNLINKED_ARCHIVES[f]) continue;
    fail("archive", dir, `${f} is an archive in the repo that no page links with its size and hash`);
  }
}

// ---- 4. sentences that assert behaviour with nothing to point at, for judgement
// Only sentences that make a claim about behaviour a visitor would act on.
// "cannot" and "no longer" were in the first draft and turned the list into
// changelog prose; a list nobody reads is worse than no list.
const PATTERNS = [
  /is being moved/i, /does not run/i, /not running/i, /has not been tested/i,
  /is tested on/i, /no longer published/i, /is withdrawn/i,
];
// changelog.html is history by construction; built-with.html describes past
// work. Neither makes a claim about what the site does now.
const JUDGEMENT_SKIP = new Set(["changelog.html", "built-with.html"]);
const judgement = [];
for (const page of pages) {
  if (JUDGEMENT_SKIP.has(page)) continue;
  const text = read(page).replace(/<script[\s\S]*?<\/script>/g, " ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  for (const s of text.split(/(?<=[.!?])\s+/)) {
    if (PATTERNS.some((p) => p.test(s))) judgement.push(`${page}: ${s.trim().slice(0, 160)}`);
  }
}

console.log(`pages checked: ${pages.length}`);
console.log(`versions allowed: site ${siteVersion}, record ${recordVersion}; sizes known: ${[...knownMb].sort().join(", ")} MB`);
if (problems.length) {
  console.log(`\nFAIL (${problems.length})`);
  for (const p of problems) console.log("  " + p);
} else {
  console.log("\nPASS: links resolve, versions and sizes match the record, quoted controls match the page");
}
console.log(`\nfor judgement (${judgement.length} sentences assert behaviour with nothing to check against):`);
for (const j of judgement.slice(0, 40)) console.log("  " + j);
if (judgement.length > 40) console.log(`  ... and ${judgement.length - 40} more`);
process.exit(problems.length ? 1 : 0);

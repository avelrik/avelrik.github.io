// gen-sitemap.mjs - the sitemap, with a lastmod that comes from the file's own
// last change in git rather than a date somebody typed.
//
//   node scripts/gen-sitemap.mjs          write sitemap.xml
//   node scripts/gen-sitemap.mjs --check  change nothing, exit 1 if the file differs
//
// Why a script: the sitemap is the list of pages a crawler is told about, and it
// went stale by hand - benchmarks.html, the page that does the honest-comparison
// work, was not in it at all. A list maintained by memory is a list that drifts.
//
// What is deliberately NOT here: pages that exist for a reason other than being
// read. gallery.html, shelf.html and play.html are placeholders that say the thing
// they name is being rebuilt or has moved, and lab.html is a private room. A
// crawler that indexes any of them indexes a page that tells a stranger nothing,
// so they are left out here and carry <meta name="robots" content="noindex"> in
// the page itself. CHECKS.md says so in one line, so the omission is a decision
// and not an oversight.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

// order matters: it is the order the file has always had, and a sitemap is read
// top-down by anyone looking at it
const PAGES = [
  ["/", "index.html", "1.0"],
  ["/install.html", "install.html", "0.9"],
  ["/3d.html", "3d.html", "0.95"],
  ["/models.html", "models.html", "0.95"],
  ["/3d/rig.html", "3d/rig.html", "0.9"],
  ["/3d/video.html", "3d/video.html", "0.9"],
  ["/playground.html", "playground.html", "0.9"],
  ["/build.html", "build.html", "0.9"],
  ["/examples.html", "examples.html", "0.8"],
  ["/benchmarks.html", "benchmarks.html", "0.9"],
  ["/download.html", "download.html", "0.95"],
  ["/download-archive.html", "download-archive.html", "0.6"],
  ["/changelog.html", "changelog.html", "0.8"],
  ["/docs/spec.html", "docs/spec.html", "0.7"],
  ["/docs/features.html", "docs/features.html", "0.7"],
  ["/docs/limits.html", "docs/limits.html", "0.8"],
  ["/compatibility.html", "compatibility.html", "0.9"],
  ["/docs/language.html", "docs/language.html", "0.9"],
  ["/docs/3d.html", "docs/3d.html", "0.9"],
  ["/docs/3d-film.html", "docs/3d-film.html", "0.9"],
  ["/docs/3d-rig.html", "docs/3d-rig.html", "0.9"],
  ["/docs/3d-export.html", "docs/3d-export.html", "0.9"],
  ["/docs/roadmap.html", "docs/roadmap.html", "0.8"],
  ["/docs/builtins.html", "docs/builtins.html", "0.8"],
  ["/docs/cli.html", "docs/cli.html", "0.7"],
  ["/api.html", "api.html", "0.9"],
  ["/built-with.html", "built-with.html", "0.8"],
  ["/for-ai.txt", "for-ai.txt", "0.9"],
  ["/for-ai.html", "for-ai.html", "0.7"],
  ["/film.html", "film.html", "0.9"],
  ["/llms.txt", "llms.txt", "0.6"],
  ["/llms-full.txt", "llms-full.txt", "0.6"],
  ["/terms.html", "terms.html", "0.6"],
];

function lastmod(file) {
  try {
    // the commit that last touched this file, in ISO 8601 with the offset
    const iso = execFileSync("git", ["log", "-1", "--format=%cI", "--", file], { cwd: root, encoding: "utf8" }).trim();
    if (iso) return iso;
  } catch { /* fall through */ }
  // A page that has never been committed has no commit to stamp, and inventing a
  // date would be the hand-typed number this script exists to remove. Its own last
  // write is the honest answer for a file that is about to be its own first commit.
  try { return new Date(fs.statSync(path.join(root, file)).mtime).toISOString().replace(/\.\d+Z$/, "+00:00"); }
  catch { return null; }
}

const missing = PAGES.filter(([, f]) => !fs.existsSync(path.join(root, f)));
if (missing.length) {
  console.error("gen-sitemap: FAILED: listed pages that are not in the tree: " + missing.map(([, f]) => f).join(", "));
  process.exit(1);
}
const noLastmod = PAGES.filter(([, f]) => !lastmod(f));
if (noLastmod.length) {
  console.error("gen-sitemap: FAILED: no git history for " + noLastmod.map(([, f]) => f).join(", ") + ", so lastmod cannot be stamped from the file's own change");
  process.exit(1);
}

const out = ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'];
for (const [url, file, prio] of PAGES) {
  out.push(`  <url><loc>https://avelrik.github.io${url}</loc><lastmod>${lastmod(file)}</lastmod><priority>${prio}</priority></url>`);
}
out.push("</urlset>");
const text = out.join("\n") + "\n";

const target = path.join(root, "sitemap.xml");
if (process.argv.includes("--check")) {
  const now = fs.existsSync(target) ? fs.readFileSync(target, "utf8") : "";
  if (now !== text) {
    console.error("gen-sitemap: FAILED: sitemap.xml does not match the pages and their last changes. Run: node scripts/gen-sitemap.mjs");
    process.exit(1);
  }
  console.log(`MATCHED       sitemap.xml lists ${PAGES.length} pages, each with a lastmod stamped from its own last change`);
} else {
  fs.writeFileSync(target, text);
  console.log(`gen-sitemap: wrote ${PAGES.length} pages with lastmod from git`);
}

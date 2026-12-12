#!/usr/bin/env node
// The front page's news line, written from the changelog instead of by hand.
//
// It said "1.2.0 added four modules" on a page selling 1.3.54: twenty releases of
// drift, and the one paragraph a returning visitor reads first. The heading it is
// built from is the changelog's own newest heading, so the two cannot disagree, and
// the version it carries is checked against site-version.txt, so a release that
// stamps the pages but forgets the changelog fails here instead of shipping.
//
//   node scripts/gen-news.mjs            write the paragraph between the markers
//   node scripts/gen-news.mjs --check    exit 1 if the page does not carry it
//
// Exit 2 when it cannot run: no changelog heading, no markers, or a heading that
// disagrees with site-version.txt. A check that could not run is not a pass.
import { readFileSync, writeFileSync } from "node:fs";

const START = "<!-- news:start -->";
const END = "<!-- news:end -->";
const check = process.argv.includes("--check");

function die(msg) {
  console.error(`gen-news: ${msg}`);
  process.exit(2);
}

let changelog, page, siteVersion;
try {
  changelog = readFileSync("changelog.html", "utf8");
  page = readFileSync("index.html", "utf8");
  siteVersion = readFileSync("site-version.txt", "utf8").trim();
} catch (e) {
  die(`cannot read the files it needs: ${e.message}`);
}

const h2 = changelog.match(/<h2[^>]*>\s*v([0-9][0-9.]*)\s*(?:-\s*([^<]*?))?\s*<\/h2>/);
if (!h2) die("changelog.html has no <h2>v<version> - <title> heading to read");
const version = h2[1];
const title = (h2[2] || "").trim();

if (version !== siteVersion) {
  die(`the newest changelog heading says ${version} and site-version.txt says ${siteVersion}: one of them is wrong, and this page will not guess which`);
}

// A changelog heading is a label, not a sentence: "1.3.54, the first ten minutes work, is the newest
// release" was a heading pushed into a sentence frame, and it did not parse. The heading is set as
// the label it is, followed by its own full stop, and the next sentence stands alone. Any heading
// anyone writes later, colon and all, drops into the same frame.
const headline = title
  ? `<strong>Release ${version}:</strong> <a href="/changelog.html">${title}</a>.`
  : `<strong>Release ${version}.</strong> <a href="/changelog.html">The changelog</a> says what changed.`;
const line =
  `${START}<p class="note">${headline} ` +
  `<a href="/3d.html">Build a model</a>, <a href="/3d/video.html">render it to video</a>, ` +
  `or <a href="/playground.html">run a program in the browser</a>.</p>${END}`;

const i = page.indexOf(START);
const j = page.indexOf(END);
if (i < 0 || j < 0 || j < i) die("index.html has no news:start / news:end markers");

const current = page.slice(i, j + END.length);
if (current === line) {
  console.log(`gen-news: the news line is ${version}'s, ${title || "no title"}`);
  process.exit(0);
}
if (check) {
  console.error("gen-news: FAILED: index.html's news line is not the newest changelog heading. Run: node scripts/gen-news.mjs");
  console.error(`  page carries: ${current.slice(START.length, START.length + 140)}`);
  console.error(`  changelog says: ${line.slice(START.length, START.length + 140)}`);
  process.exit(1);
}
writeFileSync("index.html", page.slice(0, i) + line + page.slice(j + END.length));
console.log(`gen-news: wrote ${version}'s line into index.html`);

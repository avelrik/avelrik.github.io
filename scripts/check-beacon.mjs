// Does the page actually send a page view, with the same visitor id its run carries?
//
// The runner's page-view count is only real if a page fires /pv and tags it with
// the same v the run form sends. A page that lost its beacon still loads and
// still runs programs, so nothing else here would notice. This check reads the
// beacon out of each page and runs it against stubs, then compares the id it
// sends with the id the page's own run request sends.
//
// Three outcomes, and they are not the same:
//   MATCHED        the page sent /pv with the id its run carries
//   DID NOT MATCH  the page has a beacon, but it is wrong (no v, another id, no /pv)
//   COULD NOT RUN  the page has no beacon at all, or no script to run it in
// A DID NOT MATCH or a COULD NOT RUN exits 1. Silence is not a pass.

import fs from "node:fs";

const MARKER = "// A page view, so the runner can tell";
const RUNNER = "https://avelrik-run.vercel.app";
const PAGES = ["playground.html", "build.html", "download.html"];

let failures = 0;
const say = (kind, page, text) => {
  console.log(`${kind.padEnd(13)} ${page.padEnd(16)} ${text}`);
  if (kind !== "MATCHED") failures++;
};

for (const page of PAGES) {
  let html;
  try { html = fs.readFileSync(page, "utf8"); }
  catch (e) { say("COULD NOT RUN", page, `cannot read the file: ${e.message}`); continue; }

  const at = html.indexOf(MARKER);
  if (at < 0) { say("COULD NOT RUN", page, "no page-view beacon in the page, so nothing is sent and the visitor count cannot see this page"); continue; }
  const end = html.indexOf("\n  })();", at);
  if (end < 0) { say("COULD NOT RUN", page, "the beacon is there but its closing brace is not, so the page would not parse"); continue; }
  const code = html.slice(at, end + "\n  })();".length);

  // The id the run carries: the page's own visitor() call, read out of the page.
  const runUsesVisitor = /v:\s*visitor\(\)/.test(html) || /[?&]v=" \+ v\b/.test(html) || /\/pv\?v=" \+ visitor\(\)/.test(html);
  if (!runUsesVisitor) { say("DID NOT MATCH", page, "no run request in this page sends visitor(), so there is no id for the page view to match"); continue; }

  const calls = [];
  const stubs = {
    visitor: () => "id-from-this-browser",
    RUNNER,
    location: { pathname: "/" + page },
    document: { title: "a page" },
    fetch: (url, opts) => { calls.push({ url, opts }); return { catch() {} }; },
  };
  try {
    new Function(...Object.keys(stubs), code)(...Object.values(stubs));
  } catch (e) {
    say("COULD NOT RUN", page, `the beacon threw when it ran: ${e.message}`);
    continue;
  }
  if (calls.length !== 1) { say("DID NOT MATCH", page, `the beacon made ${calls.length} requests, expected exactly one`); continue; }
  const url = calls[0].url;
  if (!url.startsWith(RUNNER + "/pv?")) { say("DID NOT MATCH", page, `the beacon sent ${url}, which is not a page view to the runner`); continue; }
  const q = new URL(url).searchParams;
  const gotV = q.get("v");
  if (gotV !== "id-from-this-browser") { say("DID NOT MATCH", page, `the page view carries v=${gotV === null ? "nothing" : gotV}, which is not the visitor id the run sends`); continue; }
  if (q.get("p") !== "/" + page) { say("DID NOT MATCH", page, `the page view says the path is ${q.get("p")}, not /${page}`); continue; }
  if (calls[0].opts && calls[0].opts.method !== "POST") { say("DID NOT MATCH", page, `the page view was sent with ${calls[0].opts.method}, and the runner counts a page view on GET or POST, so say which one on purpose`); continue; }
  say("MATCHED", page, `POST ${RUNNER}/pv  v=${gotV}  p=${q.get("p")}`);
}

console.log(failures ? `\n${failures} page(s) do not send a page view that can be matched to a run.` : `\n${PAGES.length} pages send a page view carrying the same visitor id as their run.`);
process.exit(failures ? 1 : 0);

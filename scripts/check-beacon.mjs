// Does the page actually send a page view, with the same visitor id its run carries,
// to both hosts that keep the counters?
//
// The counts are only real if a page fires /pv and tags it with the same v the run
// form sends. A page that lost its beacon still loads and still runs programs, so
// nothing else here would notice. This check reads the beacon out of each page and
// runs it against stubs, then compares the ids it sends with the id the page's own
// run request sends.
//
// Two hosts since 19 December 2026: the runner at avelrik-run.vercel.app keeps its
// own store, and avelrik-counters.kodeai.workers.dev is where the numbers are read
// from. A page that sends only one of the two is a page whose counts silently stop
// moving on one of them, which is why exactly two requests is the requirement.
//
// Three outcomes, and they are not the same:
//   MATCHED        the page sent /pv to both hosts with the id its run carries
//   DID NOT MATCH  the page has a beacon, but it is wrong (one host, no v, another id)
//   COULD NOT RUN  the page has no beacon at all, or no script to run it in
// A DID NOT MATCH or a COULD NOT RUN exits 1. Silence is not a pass.

import fs from "node:fs";

const MARKER = "// A page view, so the runner can tell";
const RUNNER = "https://avelrik-run.vercel.app";
const COUNTERS = "https://avelrik-counters.kodeai.workers.dev";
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

  // The counters host also has to be allowed by the page's own CSP, or the browser
  // drops the request and the beacon is correct on paper and dead in practice.
  const csp = (html.match(/content="[^"]*connect-src[^"]*"/) || [""])[0];
  const cspOk = csp.includes(COUNTERS);

  const calls = [];
  const stubs = {
    visitor: () => "id-from-this-browser",
    RUNNER,
    COUNTERS,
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
  if (calls.length !== 2) {
    say("DID NOT MATCH", page, `the beacon made ${calls.length} request(s), expected two: one to the runner and one to the counters`);
    continue;
  }
  const toRunner = calls.find((c) => c.url.startsWith(RUNNER + "/pv?"));
  const toCounters = calls.find((c) => c.url.startsWith(COUNTERS + "/pv?"));
  if (!toRunner) { say("DID NOT MATCH", page, `no page view went to the runner (sent: ${calls.map((c) => c.url.split("?")[0]).join(", ")})`); continue; }
  if (!toCounters) { say("DID NOT MATCH", page, `no page view went to the counters (sent: ${calls.map((c) => c.url.split("?")[0]).join(", ")})`); continue; }

  const qr = new URL(toRunner.url).searchParams;
  const qc = new URL(toCounters.url).searchParams;
  const gotV = qr.get("v");
  if (gotV !== "id-from-this-browser") { say("DID NOT MATCH", page, `the page view carries v=${gotV === null ? "nothing" : gotV}, which is not the visitor id the run sends`); continue; }
  if (qc.get("v") !== gotV) { say("DID NOT MATCH", page, `the counters were told v=${qc.get("v")} while the runner was told v=${gotV}`); continue; }
  if (qr.get("p") !== "/" + page) { say("DID NOT MATCH", page, `the page view says the path is ${qr.get("p")}, not /${page}`); continue; }
  if (qc.get("p") !== qr.get("p")) { say("DID NOT MATCH", page, `the counters were told p=${qc.get("p")} while the runner was told p=${qr.get("p")}`); continue; }
  for (const c of calls) {
    if (c.opts && c.opts.method !== "POST") { say("DID NOT MATCH", page, `a page view was sent with ${c.opts.method}, and both hosts count a page view on GET or POST, so say which one on purpose`); continue; }
  }
  if (!cspOk) { say("DID NOT MATCH", page, `the page's CSP does not allow ${COUNTERS}, so the browser blocks the counters beacon`); continue; }

  say("MATCHED", page, `POST ${RUNNER}/pv + ${COUNTERS}/pv  v=${gotV}  p=${qr.get("p")}`);
}

console.log(failures ? `\n${failures} page(s) do not send a page view that can be matched to a run on both hosts.` : `\n${PAGES.length} pages send a page view carrying the same visitor id as their run, to both hosts, and their CSP allows the counters.`);
process.exit(failures ? 1 : 0);

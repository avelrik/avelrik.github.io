#!/usr/bin/env node
// check-examples.mjs - the blocks on /examples.html are quoted from the runner,
// so each one is a claim with a shelf life: the compiler behind the runner moves
// and nothing else on this site would notice. This follows every "Run it" link
// on the page and compares what comes back with the block printed above it, then
// checks the totals the page states in prose against the same run.
//
//   node scripts/check-examples.mjs              the page in this repo
//   node scripts/check-examples.mjs --file P     another page file
//   node scripts/check-examples.mjs --url U      a served page instead
//
// exit 0 every block and every stated total matches the runner
// exit 1 a block or a total does not match
// exit 2 the check could not run: no network, or the page has no run links
//
// A block that shows only the first lines of a long output is checked as a
// prefix, which is what it is. Anything the page states beyond that - "It prints
// 100 lines in all. The last three are 98, Fizz, Buzz." - is checked against the
// same run, so the sentence cannot rot either.

import fs from "node:fs";

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(name);
  return i === -1 ? fallback : args[i + 1];
};

let pageName = opt("--file", "examples.html");
let html;
const servedUrl = opt("--url", null);
if (servedUrl) {
  let res;
  try {
    res = await fetch(servedUrl, { signal: AbortSignal.timeout(30000) });
  } catch (e) {
    console.log(`check-examples: cannot fetch ${servedUrl}: ${e.message}`);
    process.exit(2);
  }
  if (!res.ok) { console.log(`check-examples: ${servedUrl} answered ${res.status}`); process.exit(2); }
  html = await res.text();
  pageName = servedUrl;
} else {
  try {
    html = fs.readFileSync(pageName, "utf8");
  } catch (e) {
    console.log(`check-examples: cannot read ${pageName}: ${e.message}`);
    process.exit(2);
  }
}

const links = [...html.matchAll(/<a href="(https:\/\/avelrik-run\.vercel\.app\/run\?[^"]*)"[^>]*>[^<]*<\/a>/g)];
if (!links.length) {
  console.log(`check-examples: ${pageName} has no run links to check`);
  process.exit(2);
}

const decode = (s) => s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'");
const lines = (s) => s.replace(/\r/g, "").replace(/\n+$/, "").split("\n");
const stdoutOf = (body) => {
  const cut = body.indexOf("stdout:");
  if (cut === -1) return null;
  return lines(body.slice(cut + "stdout:".length).replace(/^\n/, ""));
};

let failed = 0;
let unreachable = 0;
const results = [];
for (const m of links) {
  const href = decode(m[1]);
  const after = html.slice(m.index + m[0].length);
  const pre = after.match(/<pre>([\s\S]*?)<\/pre>/);
  const name = decodeURIComponent((href.match(/examples%2F([^&]+\.avk)/) || [, href])[1]);

  let body;
  try {
    const res = await fetch(href, { signal: AbortSignal.timeout(60000) });
    body = await res.text();
    if (!res.ok) { results.push(`FAIL ${name}: the runner answered ${res.status}`); failed++; continue; }
  } catch (e) {
    results.push(`FAIL ${name}: could not reach the runner: ${e.message}`);
    unreachable++;
    continue;
  }
  if (/^error:/m.test(body)) {
    results.push(`FAIL ${name}: the runner returned an error where the page quotes output: ${body.trim().split("\n")[0]}`);
    failed++;
    continue;
  }
  const out = stdoutOf(body);
  if (!out) { results.push(`FAIL ${name}: the runner's answer has no stdout section`); failed++; continue; }
  if (!pre) { results.push(`FAIL ${name}: the page has no quoted block beside this link`); failed++; continue; }

  const quoted = lines(decode(pre[1]));
  const at = quoted.findIndex((l, i) => l !== out[i]);
  if (at !== -1 || out.length < quoted.length) {
    const k = at === -1 ? quoted.length - 1 : at;
    results.push(`FAIL ${name}: line ${k + 1} of the quoted block is not what the runner returned (page ${JSON.stringify(quoted[k])}, runner ${JSON.stringify(out[k])})`);
    failed++;
    continue;
  }
  results.push(`ok   ${name}: the ${quoted.length} quoted line${quoted.length === 1 ? " is" : "s are"} what the runner returns`);
}

// A total the page states in prose is checked against the run that produced it.
const totals = html.match(/It prints (\d+) lines in all\.\s*The last three are <code>([^<]+)<\/code>, <code>([^<]+)<\/code>, <code>([^<]+)<\/code>/);
if (totals) {
  const link = links.find((m) => /fizzbuzz/.test(m[1]));
  if (!link) {
    results.push("FAIL the page states a line total for a program with no run link");
    failed++;
  } else {
    let body = "";
    try { body = await (await fetch(decode(link[1]), { signal: AbortSignal.timeout(60000) })).text(); } catch (e) { body = ""; }
    const out = body ? stdoutOf(body) : null;
    if (!out) {
      results.push("FAIL the page's stated line total could not be checked: the runner was not reachable");
      unreachable++;
    } else {
      const [, n, a, b, c] = totals;
      const tail = out.slice(-3);
      if (out.length !== Number(n) || tail.join(",") !== [a, b, c].join(",")) {
        results.push(`FAIL the page says ${n} lines ending ${a}, ${b}, ${c}; the runner returned ${out.length} lines ending ${tail.join(", ")}`);
        failed++;
      } else {
        results.push(`ok   the page's stated total: ${n} lines ending ${a}, ${b}, ${c}`);
      }
    }
  }
}

for (const r of results) console.log(r);
if (failed) { console.log(`\ncheck-examples: ${failed} claim${failed === 1 ? "" : "s"} on ${pageName} no longer match the runner`); process.exit(1); }
if (unreachable) { console.log(`\ncheck-examples: ${unreachable} claim${unreachable === 1 ? "" : "s"} could not be checked: the runner was not reachable`); process.exit(2); }
console.log(`\ncheck-examples: ${links.length} run link${links.length === 1 ? "" : "s"} on ${pageName} return what the page says`);
process.exit(0);

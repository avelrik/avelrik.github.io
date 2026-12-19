// Seed avelrik-counters with the records the Vercel runner can still hand back:
// its recent page views, runs and downloads, with their own timestamps and fields.
// Nothing is invented here. What the old host cannot hand back (the individual
// records older than its recent windows) is not created: the reports on the two
// hosts are compared on the records both of them have.
import fs from "node:fs";

const BASE = process.argv[2] || "https://avelrik-counters.kodeai.workers.dev";
const src = JSON.parse(fs.readFileSync("/tmp/live-stats.json", "utf8"));

// Write nothing until the address answers with the object this seed is for. A
// deploy takes a few seconds to reach every edge, and a write that lands on the
// previous version lands in a different object: that is how nine records were
// lost the first time, silently, with every request answered 200.
const health = await (await fetch(BASE + "/health")).json();
if (health.store_name !== "counters-3") {
  console.error("refusing to seed: " + BASE + " reports store_name " + JSON.stringify(health.store_name));
  process.exit(2);
}

const post = async (path, body) => {
  const r = await fetch(BASE + path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!r.ok) throw new Error(path + " -> " + r.status + " " + (await r.text()).slice(0, 200));
  return r.json();
};

let n = { pv: 0, run: 0, dl: 0 };
for (const v of src.recent_views || []) {
  await post("/record", {
    id: "seed:pv:" + v.ts + ":" + (v.visitor || ""), kind: "pv", ts: v.ts, path: v.path, visitor: v.visitor,
    visitor_source: v.visitor_source, referrer_host: v.referrer_host,
    country: v.country, region: v.region, city: v.city, os: v.os, device: v.device,
    test: !!v.test, source: "seed",
  });
  n.pv++;
}
for (const r of src.recent_runs || []) {
  await post("/record", {
    id: "seed:run:" + r.ts + ":" + (r.visitor || ""), kind: "run", ts: r.ts, ok: !!r.ok, path: r.target || null, visitor: r.visitor,
    visitor_source: r.visitor_source, country: r.country, region: r.region, city: r.city,
    os: r.os, device: r.device, total_ms: r.total_ms, error: r.error || null,
    test: !!r.test, source: "seed",
  });
  n.run++;
}
for (const d of src.recent_downloads || []) {
  await post("/record", {
    id: "seed:dl:" + d.ts + ":" + (d.file || ""), kind: "dl", ts: d.ts, file: d.file, visitor: d.visitor, visitor_source: d.visitor_source,
    completed: d.completed === true, country: d.country, region: d.region, city: d.city,
    os: d.os, device: d.device, test: !!d.test, source: "seed",
  });
  n.dl++;
}
// The id is derived from the record, so running this again rewrites the same
// rows instead of doubling them. That is what makes it safe to run twice: the
// first run after a deploy can lose writes to an edge still serving the previous
// version, and a second run puts them back.
console.log("seeded", JSON.stringify(n));

// Read the store back and compare it with what was sent. A seed that says it
// wrote and a store that says otherwise is the failure this whole endpoint
// exists to make impossible, so the check is here and it exits non-zero.
const after = await (await fetch(BASE + "/health")).json();
const got = { pv: (after.records.pv || {}).records || 0, run: (after.records.run || {}).records || 0, dl: (after.records.dl || {}).records || 0 };
const same = got.pv === n.pv && got.run === n.run && got.dl === n.dl;
console.log("store holds", JSON.stringify(got), same ? "MATCHED" : "DID NOT MATCH (run the seed again)");
if (!same) process.exit(1);

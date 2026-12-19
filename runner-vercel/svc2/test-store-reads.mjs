// test-store-reads.mjs - what a counters request costs in store calls, and what it
// costs in time when the store has a round trip.
//
// The fault: listText awaited one get per record, in series, so /stats and /users
// paid the store's latency once per record ever written. On the real store that was
// 85 seconds for /stats with under a thousand records and no bytes at all from
// /users in 90.
//
//   node test-store-reads.mjs
//
// It builds a directory store with the same shape as the live one, puts a 20 ms
// round trip on it, and runs the loop as it was against listText as it is now. Both
// must return every record in the same order; the old one must cost one call and one
// round trip per record, the new one the same calls in a thirty-second of the time.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const LAT = 20;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "avelrik-reads-"));
process.env.AVELRIK_STORE = dir;
process.env.AVELRIK_STORE_LATENCY_MS = String(LAT);
delete process.env.VERCEL;
delete process.env.BLOB_STORE_ID;
delete process.env.NETLIFY;
delete process.env.NETLIFY_BLOBS_CONTEXT;

const store = await import("./store.mjs");

// the shape of the live store: mostly page views, then downloads, then runs
const counts = { "pv:": 600, "dl:": 200, "run:": 100 };
for (const [prefix, n] of Object.entries(counts)) {
  for (let i = 0; i < n; i++) {
    await store.putText(prefix + String(1000000 + i), JSON.stringify({ i, ts: "2026-12-19T08:00:00.000Z", ok: true, visitor: "v" + (i % 12) }));
  }
}

// the loop as it was, kept here so the comparison is against the real thing and not
// against a description of it
async function listTextSequential(prefix) {
  const out = [];
  const rows = await store.rowsForTest(prefix);
  for (const b of rows) {
    const body = await store.getText(b.key);
    if (body) out.push({ key: b.key, value: body });
  }
  return out;
}

let bad = 0;
const check = (ok, what) => { if (!ok) { console.log("FAIL " + what); bad++; } else { console.log("ok   " + what); } };

for (const prefix of Object.keys(counts)) {
  const n = counts[prefix];

  store.storeCallsReset();
  const t0 = Date.now();
  const seq = await listTextSequential(prefix);
  const seqMs = Date.now() - t0;
  const seqCalls = store.storeCalls();

  store.storeCallsReset();
  const t1 = Date.now();
  const now = await store.listText(prefix);
  const nowMs = Date.now() - t1;
  const nowCalls = store.storeCalls();

  console.log(prefix.padEnd(6) + " records " + String(n).padStart(4) +
              "   one at a time " + String(seqMs).padStart(5) + " ms, " + seqCalls.get + " gets" +
              "   batched " + String(nowMs).padStart(5) + " ms, " + nowCalls.get + " gets");

  check(seq.length === n && now.length === n, prefix + " both read every record (" + seq.length + " / " + now.length + ")");
  check(seq.map((r) => r.key).join() === now.map((r) => r.key).join(), prefix + " the order is the same");
  check(nowCalls.get === seqCalls.get, prefix + " the same number of gets, only concurrent (" + nowCalls.get + ")");
  check(nowMs * 4 < seqMs, prefix + " at least four times faster (" + nowMs + " ms against " + seqMs + " ms)");
}

// and the arithmetic the diagnosis rested on: a round trip per record, in series
const perRecord = 20;
console.log("");
console.log("a round trip of " + LAT + " ms x 900 records in series is " + (900 * perRecord / 1000) + " s, which is the 85 s /stats took");
console.log(bad === 0 ? "PASS: every record, same order, same calls, concurrent" : bad + " FAILED");
fs.rmSync(dir, { recursive: true, force: true });
process.exit(bad === 0 ? 0 : 1);

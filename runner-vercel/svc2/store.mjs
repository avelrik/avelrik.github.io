// Saved programs, download records and page views. One interface - putText,
// getText, putBytes, getBytes, listText - behind three backends, so the same
// code runs on Vercel Blob, on Netlify Blobs, or in a plain node process
// against a directory.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

let backend = null; // { put, get, list }
// A backend that fails to open used to be swallowed, so the service fell back to
// a directory in /tmp and every counter read zero - a plausible number, which is
// the worst kind of wrong. The error is kept now and reported on /health.
let openError = null;
let tried = false;
let dir = null;

function localBackend() {
  if (!dir) {
    dir = process.env.AVELRIK_STORE || path.join(os.tmpdir(), "avelrik-store");
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

async function store() {
  if (tried) return backend;
  tried = true;
  // Vercel: Blob, with the OIDC credentials the platform hands the function
  if (process.env.BLOB_STORE_ID || process.env.VERCEL) {
    try {
      const mod = await import("@vercel/blob");
      backend = {
        name: "vercel-blob",
        put: (key, value, type) =>
          mod.put(key, value, { access: "private", addRandomSuffix: false, allowOverwrite: true, contentType: type }),
        get: async (key) => {
          const r = await mod.get(key, { access: "private" });
          if (!r || !r.stream) return null;
          // the SDK hands back a web stream; the callers want bytes
          return new Uint8Array(await new Response(r.stream).arrayBuffer());
        },
        list: async (prefix) => {
          const res = await mod.list({ prefix, limit: 1000 });
          return (res.blobs || []).map((b) => ({ key: b.pathname || b.key }));
        },
      };
      return backend;
    } catch (e) {
      backend = null;
      openError = 'vercel-blob: ' + String((e && e.message) || e);
    }
  }
  try {
    if (!process.env.NETLIFY && !process.env.NETLIFY_BLOBS_CONTEXT) throw new Error("no blobs context here");
    const mod = await import("@netlify/blobs");
    const s = mod.getStore({ name: "avelrik" });
    backend = {
      name: "netlify-blobs",
      put: (key, value, type) => s.set(key, value),
      get: async (key) => s.get(key, { type: "arrayBuffer" }),
      list: async (prefix) => ((await s.list({ prefix })).blobs || []).map((b) => ({ key: b.key })),
    };
    return backend;
  } catch (e) {
    backend = null;
    openError = (openError ? openError + '; ' : '') + 'netlify-blobs: ' + String((e && e.message) || e);
  }
  if (!backend && !openError) openError = 'no backend matched, writing to ' + localBackend();
  return backend;
}

export function storeError() { return openError; }

// Every call that fails records why here. Before this only the backend open was
// caught and kept, so a failing put or get left the counters reading zero - a
// plausible number - with nothing anywhere saying a write had failed.
const last = { write: null, read: null, list: null };

// HOW MANY STORE CALLS A REQUEST COSTS. The counters endpoint took 85 seconds on a
// store with under a thousand records, which is not work - it is one network round
// trip per record, in series. Counting calls is how that is proved and how a
// regression is caught without a stopwatch: a request whose cost is proportional to
// the answer makes a fixed number of calls, one proportional to the history makes
// one per record.
const calls = { list: 0, get: 0, put: 0 };
export function storeCalls() { return { ...calls }; }

// the keys under a prefix, without reading them - the harness needs the same list
// the real path gets so the old loop and the new one read the same records
export async function rowsForTest(prefix) {
  const s = await store();
  if (s) return (await s.list(prefix)).map((b) => ({ key: b.key }));
  return fs.readdirSync(localBackend()).map((f) => decodeURIComponent(f)).filter((k) => k.startsWith(prefix)).sort().map((key) => ({ key }));
}
export function storeCallsReset() { calls.list = 0; calls.get = 0; calls.put = 0; }
const note = (slot, e, key) => { last[slot] = (key ? key + ': ' : '') + String((e && e.message) || e); };
export function storeLast() { return { ...last }; }

// A real round trip, so a diagnostic asks the backend to do the thing that is
// failing instead of reading a field that says it is configured.
export async function storeSelftest() {
  const key = 'selftest/' + Date.now() + '-' + Math.random().toString(36).slice(2, 8);
  const out = { backend: await storeName(), put: null, get: null, list: null };
  try { await putText(key, 'ok'); out.put = 'ok'; } catch (e) { out.put = String((e && e.message) || e); }
  try { const v = await getText(key); out.get = v === 'ok' ? 'ok' : 'read back ' + JSON.stringify(v); } catch (e) { out.get = String((e && e.message) || e); }
  try { const rows = await listText('selftest/'); out.list = rows.length + ' rows; ours present: ' + rows.some((r) => r.key === key); } catch (e) { out.list = String((e && e.message) || e); }
  return out;
}

export async function storeName() {
  const s = await store();
  return s ? s.name : "directory";
}

export async function putText(key, value) {
  calls.put++;
  const s = await store();
  if (s) { try { return await s.put(key, value, "text/plain; charset=utf-8"); } catch (e) { note("write", e, key); throw e; } }
  fs.writeFileSync(path.join(localBackend(), encodeURIComponent(key)), value);
}

export async function getText(key) {
  calls.get++;
  const s = await store();
  if (s) {
    let body;
    try { body = await s.get(key); } catch (e) { note("read", e, key); throw e; }
    return body ? Buffer.from(body).toString("utf8") : null;
  }
  await fakeLatency();
  const f = path.join(localBackend(), encodeURIComponent(key));
  return fs.existsSync(f) ? fs.readFileSync(f, "utf8") : null;
}

// A round trip on a local directory costs nothing, which makes a timing test on it
// meaningless. AVELRIK_STORE_LATENCY_MS puts the store's own cost back into the
// directory backend so a harness can measure the difference between reading one key
// at a time and reading thirty-two. It never touches Blob or Netlify.
const fakeLatency = () => {
  const ms = Number(process.env.AVELRIK_STORE_LATENCY_MS || 0);
  return ms > 0 ? new Promise((r) => setTimeout(r, ms)) : Promise.resolve();
};

export async function putBytes(key, value) {
  const s = await store();
  if (s) return s.put(key, Buffer.from(value), "application/octet-stream");
  fs.writeFileSync(path.join(localBackend(), encodeURIComponent(key)), Buffer.from(value));
}

export async function getBytes(key) {
  const s = await store();
  if (s) {
    const body = await s.get(key);
    return body ? new Uint8Array(Buffer.from(body)) : null;
  }
  const f = path.join(localBackend(), encodeURIComponent(key));
  return fs.existsSync(f) ? new Uint8Array(fs.readFileSync(f)) : null;
}

// every record under a prefix
//
// THE READS ARE CONCURRENT, IN BOUNDED BATCHES. This used to await one get at a time
// for every row the list returned: a thousand records at the store's ~90 ms a round
// trip is 90 seconds for one request, which is exactly what /stats and /users were
// doing. Thirty-two at a time is 32 round trips in flight instead of one, the order
// is kept, and the cost of a record is still one call - the number of calls is the
// thing that has to change for the O(1) shape, and this is not that. It is the fix
// that makes the site usable at the size it is today.
const READ_BATCH = 32;
export async function listText(prefix) {
  const s = await store();
  calls.list++;
  // one path for both backends, so the batching is exercised by the directory store
  // in the test as well as by Blob in production - a fix that only exists on the
  // backend the tests cannot reach is a fix nobody has run
  let rows;
  if (s) {
    try { rows = await s.list(prefix); } catch (e) { note("list", e, prefix); throw e; }
  } else {
    rows = fs.readdirSync(localBackend())
      .map((f) => decodeURIComponent(f))
      .filter((k) => k.startsWith(prefix))
      .sort()
      .map((key) => ({ key }));
  }
  const out = [];
  for (let i = 0; i < rows.length; i += READ_BATCH) {
    const slice = rows.slice(i, i + READ_BATCH);
    const got = await Promise.all(slice.map(async (b) => {
      calls.get++;
      if (s) {
        try {
          const body = await s.get(b.key);
          return body ? { key: b.key, value: Buffer.from(body).toString("utf8") } : null;
        } catch (e) { note("read", e, b.key); throw e; }
      }
      await fakeLatency();
      const f = path.join(localBackend(), encodeURIComponent(b.key));
      return fs.existsSync(f) ? { key: b.key, value: fs.readFileSync(f, "utf8") } : null;
    }));
    for (const g of got) if (g) out.push(g);
  }
  return out;
}

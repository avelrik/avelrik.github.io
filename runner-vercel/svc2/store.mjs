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

export async function storeName() {
  const s = await store();
  return s ? s.name : "directory";
}

export async function putText(key, value) {
  const s = await store();
  if (s) return s.put(key, value, "text/plain; charset=utf-8");
  fs.writeFileSync(path.join(localBackend(), encodeURIComponent(key)), value);
}

export async function getText(key) {
  const s = await store();
  if (s) {
    const body = await s.get(key);
    return body ? Buffer.from(body).toString("utf8") : null;
  }
  const f = path.join(localBackend(), encodeURIComponent(key));
  return fs.existsSync(f) ? fs.readFileSync(f, "utf8") : null;
}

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
export async function listText(prefix) {
  const s = await store();
  const out = [];
  if (s) {
    for (const b of await s.list(prefix)) {
      const body = await s.get(b.key);
      if (body) out.push({ key: b.key, value: Buffer.from(body).toString("utf8") });
    }
    return out;
  }
  for (const f of fs.readdirSync(localBackend()).slice(0, 1000)) {
    const key = decodeURIComponent(f);
    if (key.startsWith(prefix)) out.push({ key, value: fs.readFileSync(path.join(localBackend(), f), "utf8") });
  }
  return out;
}

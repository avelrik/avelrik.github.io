#!/usr/bin/env node
// The Android app's update channel, checked against the file it actually serves.
//
// The app fetches /download/lang-manifest.json, and installs the bundle only if the manifest's
// version is newer than the one it carries; after downloading it opens the bundle and refuses it
// unless the bundle's own inner version equals the manifest's. So the manifest and the bundle have
// to agree, and both numbers have to be real.
//
// This opens the served bundle with the envelope the app itself uses (AVB1: magic, length, HMAC,
// XOR keystream; the key is in the app's own assets, so nothing here is a secret) and compares what
// is inside it with what the manifest promises.
//
//   node scripts/check-lang-manifest.mjs
//
// Exit 1 when the manifest and the bundle disagree. Exit 2 when it cannot run: no files, or a bundle
// that will not open.
import { readFileSync } from "node:fs";
import { createHash, createHmac } from "node:crypto";

const KEY = "avelrik-studio-2026-kode-hq-01"; // in the app's assets/app/app.js; obfuscation, not a secret
const MANIFEST = "download/lang-manifest.json";
const BUNDLE = "download/lang.enc";

function open(bundle) {
  if (bundle.length < 41) return { ok: false, why: "too short" };
  if (bundle.subarray(0, 4).toString("latin1") !== "AVB1") return { ok: false, why: "not a bundle" };
  const len = bundle.readUInt32BE(4);
  if (len !== bundle.length - 40) return { ok: false, why: "length mismatch" };
  const body = bundle.subarray(40), mac = bundle.subarray(8, 40);
  const kb = Buffer.from(KEY, "utf8");
  const want = createHmac("sha256", kb).update(body).digest();
  if (!want.equals(mac)) return { ok: false, why: "signature mismatch" };
  let s = 0x811c9dc5 | 0;
  for (const b of kb) s = Math.imul(s ^ b, 16777619) | 0;
  const out = Buffer.alloc(body.length);
  for (let i = 0; i < body.length; i++) {
    s = (Math.imul(s, 1664525) + 1013904223) | 0;
    out[i] = body[i] ^ (((s >>> 24) & 255) ^ kb[i % kb.length]);
  }
  return { ok: true, text: out.toString("utf8") };
}

let manifest, bundle;
try {
  manifest = JSON.parse(readFileSync(MANIFEST, "utf8"));
  bundle = readFileSync(BUNDLE);
} catch (e) {
  console.error(`check-lang-manifest: cannot read the manifest or the bundle: ${e.message}`);
  process.exit(2);
}
const op = open(bundle);
if (!op.ok) {
  console.error(`check-lang-manifest: ${BUNDLE} does not open with the app's envelope (${op.why}), so nothing could be compared`);
  process.exit(2);
}
const inner = JSON.parse(op.text);
const siteVersion = readFileSync("site-version.txt", "utf8").trim();
const sha = createHash("sha256").update(bundle).digest("hex");

let bad = 0;
const line = (ok, what, detail) => {
  if (ok) console.log(`  ok      ${what}${detail ? ": " + detail : ""}`);
  else { console.error(`  DIFFERS ${what}: ${detail}`); bad++; }
};

line(manifest.sha256 === sha, "the manifest's sha256 is the bundle's", `manifest ${manifest.sha256}, file ${sha}`);
line(manifest.version === inner.version, "the manifest's version is the bundle's own", `manifest ${manifest.version}, inside ${inner.version}`);
line(!manifest.treeDigest || manifest.treeDigest === inner.treeDigest, "the manifest's treeDigest is the bundle's own", `manifest ${manifest.treeDigest}, inside ${inner.treeDigest}`);

// Not a failure: the channel is allowed to lag the site while a bundle is rebuilt. It is printed
// because a channel 44 releases behind is a silent "no update" on every installed copy.
if (inner.version !== siteVersion) {
  console.log(`  note    the update channel serves ${inner.version} and this site is ${siteVersion}: an installed app only updates when the manifest is newer than the bundle it carries`);
}
process.exit(bad ? 1 : 0);

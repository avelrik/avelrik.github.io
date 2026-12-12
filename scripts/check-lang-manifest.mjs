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
import { inflateRawSync } from "node:zlib";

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

// What the app in the store actually carries, read the same way: the bundle inside the APK is the
// thing the update is compared against, so "will an installed app update" is a question about two
// numbers, and neither of them needs the app opened.
const APK = "download/AvelrikStudio.apk";
function apkEntry(apk, wanted) {
  // Minimal zip reader: end-of-central-directory, then the central directory, then the entry.
  const eocd = apk.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (eocd < 0) throw new Error("no end-of-central-directory record");
  const count = apk.readUInt16LE(eocd + 10);
  let off = apk.readUInt32LE(eocd + 16);
  for (let i = 0; i < count; i++) {
    if (apk.readUInt32LE(off) !== 0x02014b50) throw new Error("bad central directory entry");
    const method = apk.readUInt16LE(off + 10);
    const compSize = apk.readUInt32LE(off + 20);
    const nameLen = apk.readUInt16LE(off + 28);
    const extraLen = apk.readUInt16LE(off + 30);
    const commentLen = apk.readUInt16LE(off + 32);
    const localOff = apk.readUInt32LE(off + 42);
    const name = apk.subarray(off + 46, off + 46 + nameLen).toString("utf8");
    if (name === wanted) {
      const lNameLen = apk.readUInt16LE(localOff + 26);
      const lExtraLen = apk.readUInt16LE(localOff + 28);
      const start = localOff + 30 + lNameLen + lExtraLen;
      const raw = apk.subarray(start, start + compSize);
      return method === 0 ? raw : inflateRawSync(raw);
    }
    off += 46 + nameLen + extraLen + commentLen;
  }
  return null;
}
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
  console.log(`  note    the update channel serves ${inner.version} and this site is ${siteVersion}`);
}

// Will an installed app update? The app installs a bundle only when the manifest's version is greater
// than the bundle it carries, so this is a comparison of two numbers and neither needs the app open.
let apkVersion = null;
try {
  const apk = readFileSync(APK);
  const bytes = apkEntry(apk, "assets/app/lang.enc");
  if (bytes) {
    const op2 = open(bytes);
    if (op2.ok) apkVersion = JSON.parse(op2.text).version;
  }
} catch (e) {
  console.error(`check-lang-manifest: cannot read ${APK} (${e.message}), so whether an installed app would update was not answered`);
  process.exit(2);
}
if (!apkVersion) {
  console.error(`check-lang-manifest: ${APK} carries no readable assets/app/lang.enc, so whether an installed app would update was not answered`);
  process.exit(2);
}
const cmp = (a, b) => {
  const pa = a.split(".").map(Number), pb = b.split(".").map(Number);
  for (let i = 0; i < 3; i++) if (pa[i] !== pb[i]) return pa[i] - pb[i];
  return 0;
};
if (cmp(manifest.version, apkVersion) > 0) {
  console.log(`  update  the APK bundles ${apkVersion} and the channel serves ${manifest.version}: an installed app updates on its next launch`);
} else {
  console.log(`  update  the APK bundles ${apkVersion} and the channel serves ${manifest.version}: NO installed app will update, because the channel is not newer than the app`);
}
process.exit(bad ? 1 : 0);

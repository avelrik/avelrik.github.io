#!/usr/bin/env node
// The Windows version on the site, against the run that produced the setup.
//
// install.html and download.html say the installer was verified on Windows Server <year> x64. That
// name is stamped from the release's record line, which is typed by a person off the run's log. This
// reads the log itself, for the run the record names, and compares: the last line of typing becomes
// a read.
//
//   GITHUB_TOKEN=... node scripts/check-run-os.mjs        (GITHUB_REPOSITORY is set in Actions)
//
// Exit 1 when the log and the record disagree. Exit 2 when it cannot run: no token, no run id on the
// record line, no OS string on either side, or the log cannot be fetched. It cannot run locally, and
// says so: the log endpoint needs a credential, so this check lives in CI.
import { readFileSync } from "node:fs";
import { inflateRawSync } from "node:zlib";

const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN || "";
const repo = process.env.GITHUB_REPOSITORY || "avelrik/avelrik.github.io";
if (!token) {
  console.error("check-run-os: no GITHUB_TOKEN, so the run's log cannot be read. This check runs in CI, not locally.");
  process.exit(2);
}

const version = readFileSync("site-version.txt", "utf8").trim();
const record = readFileSync("release-assets.txt", "utf8")
  .split("\n").map((l) => l.trim().split(/\s+/)).find((c) => c[0] === version);
if (!record) {
  console.error(`check-run-os: release-assets.txt has no line for ${version}`);
  process.exit(2);
}
const note = record.slice(9).join(" ");
const runId = (note.match(/run (\d{6,})/) || [])[1];
const recorded = (note.match(/on (Windows Server \d{4}) x64/) || [])[1];
if (!runId || !recorded) {
  console.error(`check-run-os: the ${version} record line names ${runId ? "a run but no Windows Server version" : "no run id"}, so there is nothing to compare`);
  process.exit(2);
}

const res = await fetch(`https://api.github.com/repos/${repo}/actions/runs/${runId}/logs`, {
  headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json" },
  redirect: "follow",
});
if (!res.ok) {
  console.error(`check-run-os: the log for run ${runId} answered HTTP ${res.status}, so nothing was compared`);
  process.exit(2);
}
const zip = Buffer.from(await res.arrayBuffer());

// Minimal zip reader: walk the central directory and return every entry's bytes.
function entries(buf) {
  const eocd = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (eocd < 0) throw new Error("no end-of-central-directory record");
  const count = buf.readUInt16LE(eocd + 10);
  let off = buf.readUInt32LE(eocd + 16);
  const out = [];
  for (let i = 0; i < count; i++) {
    if (buf.readUInt32LE(off) !== 0x02014b50) throw new Error("bad central directory entry");
    const method = buf.readUInt16LE(off + 10);
    const compSize = buf.readUInt32LE(off + 20);
    const nameLen = buf.readUInt16LE(off + 28);
    const extraLen = buf.readUInt16LE(off + 30);
    const commentLen = buf.readUInt16LE(off + 32);
    const localOff = buf.readUInt32LE(off + 42);
    const name = buf.subarray(off + 46, off + 46 + nameLen).toString("utf8");
    const lNameLen = buf.readUInt16LE(localOff + 26);
    const lExtraLen = buf.readUInt16LE(localOff + 28);
    const start = localOff + 30 + lNameLen + lExtraLen;
    const raw = buf.subarray(start, start + compSize);
    out.push({ name, bytes: method === 0 ? raw : inflateRawSync(raw) });
    off += 46 + nameLen + extraLen + commentLen;
  }
  return out;
}

let seen = null;
for (const e of entries(zip)) {
  const text = e.bytes.toString("utf8");
  const m = text.match(/Microsoft (Windows Server \d{4})/);
  if (m) { seen = m[1]; break; }
}
if (!seen) {
  console.error(`check-run-os: no "Microsoft Windows Server" line in the log of run ${runId}, so the record was not compared with anything`);
  process.exit(2);
}
if (seen !== recorded) {
  console.error(`  DIFFERS the record says ${recorded}, and the log of run ${runId} says ${seen}`);
  process.exit(1);
}
console.log(`check-run-os: the record and the log of run ${runId} agree on ${seen}`);

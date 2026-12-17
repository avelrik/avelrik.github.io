
// test-people-addresses.mjs - /users counts the addresses behind a fingerprint, and
// names them only when the caller holds the control token.
//
//   node svc2/test-people-addresses.mjs
//
// The question this answers is the one that needed a judgement call on 17 December:
// three runs from one new fingerprint in 1.04s, and no way to tell whether that was
// one machine or a fleet without asking the store. The count is public and identifies
// nobody; the list is behind the token.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const dir = process.env.AVELRIK_STORE || fs.mkdtempSync(path.join(os.tmpdir(), "avelrik-store-"));
process.env.AVELRIK_STORE = dir;
process.env.AVELRIK_CONTROL_TOKEN = "tok-test-1234";

// run.mjs is written to be bundled to CommonJS, so it uses __dirname; in plain ESM
// that name resolves through the global scope, which is where this puts it
globalThis.__dirname = process.cwd();

const { putText } = await import("./store.mjs");
const { handler } = await import("./run.mjs");

const now = new Date().toISOString();
const rec = (visitor, ip, ok = true, test = false) => ({
  ts: now, kind: "run", ok, compiled: ok, target: "js", visitor, visitor_source: "ip+ua",
  test, ip, country: "US", region: "IA", city: "Council Bluffs",
  user_agent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0.0.0 Safari/537.36",
  os: "Windows", device: "computer", referrer: null, error: null,
});
await putText("run:" + now + "-a", JSON.stringify(rec("fp-aaa", "203.0.113.7")));
await putText("run:" + now + "-b", JSON.stringify(rec("fp-aaa", "203.0.113.7")));
await putText("run:" + now + "-c", JSON.stringify(rec("fp-aaa", "198.51.100.9")));
await putText("run:" + now + "-d", JSON.stringify(rec("fp-bbb", "192.0.2.44")));

// the handler reads its query out of the request URL, the way Vercel hands it over
const call = async (headers, qs) => {
  const rawUrl = "https://x/users?" + new URLSearchParams(qs).toString();
  const res = await handler({ httpMethod: "GET", path: "/users", rawUrl, headers, body: null });
  return JSON.parse(res.body);
};

const pub = await call({}, { format: "json" });
const a = pub.people_today.find((p) => p.visitor === "fp-aaa");
const b = pub.people_today.find((p) => p.visitor === "fp-bbb");
let bad = 0;
const check = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) { bad++; console.log("FAIL " + name + "  got " + JSON.stringify(got) + " want " + JSON.stringify(want)); }
  else console.log("ok   " + name);
};
check("fp-aaa runs", a.runs, 3);
check("fp-aaa addresses counted", a.addresses, 2);
check("fp-bbb addresses counted", b.addresses, 1);
check("no address list without the token", "address_list" in a, false);
const unauthed = await call({}, { format: "json", addresses: "1" });
check("asking for the list without the token gives nothing", unauthed.people_today.find((p) => p.visitor === "fp-aaa").address_list, undefined);

const priv = await call({ "x-avelrik-control": "tok-test-1234" }, { format: "json", addresses: "1" });
const pa = priv.people_today.find((p) => p.visitor === "fp-aaa");
check("address list with the token", (pa.address_list || []).slice().sort(), ["198.51.100.9", "203.0.113.7"]);
const wrong = await call({ "x-avelrik-control": "not-the-token" }, { format: "json", addresses: "1" });
check("a wrong token gets nothing", wrong.people_today.find((p) => p.visitor === "fp-aaa").address_list, undefined);


// the crawler label: counted as a real user, excluded from customers, and named on
// its own so the exclusion is visible rather than a silent subtraction
const post = async (body, headers = {}) => {
  const res = await handler({ httpMethod: "POST", path: "/users/label", rawUrl: "https://x/users/label", headers, body: JSON.stringify(body) });
  return { status: res.statusCode, body: res.body };
};
const lab = await post({ v: "fp-aaa", label: "crawler", note: "three runs in 1.04s from a datacenter" });
check("the crawler label is accepted", lab.status, 200);
const after = await call({}, { format: "json" });
check("a crawler still counts as a real user", after.real_users_today, 2);
check("a crawler is not a customer", after.customers_today, 1);
check("and it is named on its own", after.marked_crawler_today, 1);
const refused = await post({ v: "fp-bbb", label: "robot" });
check("a word outside the vocabulary is refused", refused.status, 400);

console.log(bad === 0 ? "ALL PEOPLE-ADDRESS CHECKS PASS, crawler label included" : bad + " FAILED");
process.exit(bad === 0 ? 0 : 1);

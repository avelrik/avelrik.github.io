// Vercel entry: the same handler, with Vercel's own request and response.
// The limits here are the host's: 2 GB and a 300 s wall, so a big model gets
// 30 s instead of the 8 s a 10 s function allowed, and the picture is kept
// under the 4.5 MB response ceiling.
process.env.AVELRIK_RUN_MS = process.env.AVELRIK_RUN_MS || "30000";
// the host was measured, not assumed: a 5.4 MB picture and its 7.3 MB base64 body
// both come back from this function, so the inline cap is set where the picture
// stops being useful, not where a rumoured 4.5 MB ceiling used to sit
process.env.AVELRIK_IMAGE_BYTES = process.env.AVELRIK_IMAGE_BYTES || String(8 * 1024 * 1024);

// The bundle installs a browser Buffer shim on the global as it loads
// (`global.Buffer = __Buffer`, an object with from and alloc and no concat), so
// the host's own Buffer is kept here, before the require, and used below. The
// shim is for the page runtime; the glue that reads a request body and writes a
// response needs the real one. Found on 15 December 2026 by running the 1.3.86
// bundle under test.mjs: without this, every request answered
// "threw: TypeError: Buffer.concat is not a function".
const NodeBuffer = Buffer;
const { handler } = require("./run.cjs");

async function sendStreamed(res, payload, onComplete) {
  const CHUNK = 64 * 1024;
  let sent = 0;
  const closed = new Promise((_, reject) => res.once("close", () => reject(new Error("the caller closed"))));
  try {
    for (let i = 0; i < payload.length; i += CHUNK) {
      const slice = payload.subarray(i, i + CHUNK);
      if (!res.write(slice)) {
        await Promise.race([new Promise((resolve) => res.once("drain", resolve)), closed]);
      }
      sent += slice.length;
    }
    await Promise.race([new Promise((resolve) => res.end(resolve)), closed]);
    if (onComplete) await onComplete({ completed: true, sent });
  } catch (e) {
    if (onComplete) await onComplete({ completed: false, sent });
  }
}


module.exports = async function (req, res) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const body = NodeBuffer.concat(chunks).toString("utf8");
  const event = {
    httpMethod: req.method,
    path: String(req.url || "/").split("?")[0],
    rawUrl: "https://" + (req.headers.host || "avelrik.vercel.app") + req.url,
    headers: req.headers,
    body: body || null,
    isBase64Encoded: false,
  };
  const out = await handler(event);
  res.statusCode = out.statusCode;
  for (const [k, v] of Object.entries(out.headers || {})) {
    try { res.setHeader(k, v); } catch (e) { /* a header the host owns */ }
  }
  const payload = out.isBase64Encoded ? NodeBuffer.from(out.body || "", "base64") : out.body || "";
  if (out.streamBody) return sendStreamed(res, payload, out.onComplete);
  const settled = new Promise((resolve) => {
    res.on("finish", resolve);
    res.on("close", resolve);
  });
  res.end(payload);
  await settled;
  if (typeof out.onComplete === "function") {
    try { await out.onComplete({ completed: !!res.writableFinished, sent: payload.length || 0 }); } catch (e) { /* the record is a nicety */ }
  }
};

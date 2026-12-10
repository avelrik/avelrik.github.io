import http from "node:http";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { handler } = require("./dist/run.cjs");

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

const server = http.createServer(async (req, res) => {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const body = Buffer.concat(chunks).toString("utf8");
  const event = {
    httpMethod: req.method,
    path: req.url.split("?")[0],
    rawUrl: "http://localhost:8787" + req.url,
    headers: req.headers,
    body: body || null,
    isBase64Encoded: false,
  };
  try {
    const out = await handler(event);
    res.writeHead(out.statusCode, out.headers);
    const payload = out.isBase64Encoded ? Buffer.from(out.body, "base64") : out.body;
    if (out.streamBody) { await sendStreamed(res, payload, out.onComplete); return; }
    const settled = new Promise((resolve) => { res.on("finish", resolve); res.on("close", resolve); });
    res.end(payload);
    await settled;
    if (typeof out.onComplete === "function") {
      try { await out.onComplete({ completed: !!res.writableFinished, sent: (payload && payload.length) || 0 }); } catch (e) { /* the record is a nicety */ }
    }
  } catch (e) {
    res.writeHead(500, { "content-type": "text/plain" });
    res.end("handler threw: " + (e && e.stack || e));
  }
});
server.listen(8787, () => console.log("listening on 8787"));

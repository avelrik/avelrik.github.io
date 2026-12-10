// the same handler under Vercel's request shape, on a local port
import http from "node:http";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const fn = require("./api/index.js");
http.createServer(async (req, res) => {
  try { await fn(req, res); } catch (e) { res.statusCode = 500; res.end("threw: " + (e && e.stack || e)); }
}).listen(8788, () => console.log("vercel-shaped server on 8788"));

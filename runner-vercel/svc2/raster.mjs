// A canvas that rasterises to a PNG, for the Avelrik run service.
// Implements the drawing the Avelrik web canvas does (clear, fill, rect, circle,
// line, rect_outline, text) into an RGBA buffer, then encodes the buffer as PNG.
// No DOM, no native code, no dependencies.

import { FONT } from "./font.mjs";

const FONT_BITS = (() => {
  const bin = atob(FONT.bits);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
})();

const NAMED = {
  black: [0, 0, 0], white: [255, 255, 255], red: [255, 0, 0], green: [0, 128, 0],
  blue: [0, 0, 255], yellow: [255, 255, 0], orange: [255, 165, 0], purple: [128, 0, 128],
  gray: [128, 128, 128], grey: [128, 128, 128], silver: [192, 192, 192], navy: [0, 0, 128],
  teal: [0, 128, 128], lime: [0, 255, 0], maroon: [128, 0, 0], olive: [128, 128, 0],
  aqua: [0, 255, 255], cyan: [0, 255, 255], fuchsia: [255, 0, 255], magenta: [255, 0, 255],
  pink: [255, 192, 203], brown: [165, 42, 42], gold: [255, 215, 0], beige: [245, 245, 220],
  ivory: [255, 255, 240], khaki: [240, 230, 140], violet: [238, 130, 238], indigo: [75, 0, 130],
  salmon: [250, 128, 114], tomato: [255, 99, 71], coral: [255, 127, 80], crimson: [220, 20, 60],
  skyblue: [135, 206, 235], darkblue: [0, 0, 139], darkgreen: [0, 100, 0], darkred: [139, 0, 0],
  lightgray: [211, 211, 211], lightgrey: [211, 211, 211], lightblue: [173, 216, 230],
  lightgreen: [144, 238, 144], darkgray: [169, 169, 169], darkgrey: [169, 169, 169],
  slategray: [112, 128, 144], steelblue: [70, 130, 180], royalblue: [65, 105, 225],
  forestgreen: [34, 139, 34], seagreen: [46, 139, 87], midnightblue: [25, 25, 112],
  wheat: [245, 222, 179], tan: [210, 180, 140], plum: [221, 160, 221], orchid: [218, 112, 214],
  transparent: [0, 0, 0, 0],
};

export function parseColor(s) {
  if (typeof s !== "string") return null;
  const t = s.trim().toLowerCase();
  if (!t) return null;
  if (t[0] === "#") {
    const h = t.slice(1);
    if (h.length === 3) return [parseInt(h[0] + h[0], 16), parseInt(h[1] + h[1], 16), parseInt(h[2] + h[2], 16), 255];
    if (h.length === 6) return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16), 255];
    if (h.length === 8) return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16), parseInt(h.slice(6, 8), 16)];
    return null;
  }
  const m = /^rgba?\(([^)]*)\)$/.exec(t);
  if (m) {
    const parts = m[1].split(",").map((x) => parseFloat(x));
    if (parts.length >= 3 && parts.slice(0, 3).every((n) => Number.isFinite(n))) {
      let a = 255;
      if (parts.length > 3 && Number.isFinite(parts[3])) a = parts[3] <= 1 ? parts[3] * 255 : parts[3];
      return [parts[0], parts[1], parts[2], a].map((v) => Math.max(0, Math.min(255, Math.round(v))));
    }
    return null;
  }
  const named = NAMED[t];
  if (named) return [named[0], named[1], named[2], named.length > 3 ? named[3] : 255];
  return null;
}

export class Surface {
  constructor(limits) {
    this.limits = limits;
    this.w = 0;
    this.h = 0;
    this.buf = null;
    this.fill = [255, 255, 255, 255];
    this.fontSize = 20;
    this.ops = 0;
    this.frames = 0;
    this.started = false;
  }

  // every drawing call spends one op; a program that draws in a loop hits this
  tick() {
    if (++this.ops > this.limits.maxOps) {
      throw new Error("too much drawing: the program passed " + this.limits.maxOps + " canvas operations");
    }
  }

  canvas(w, h) {
    this.tick();
    w = Math.round(Number(w)) || 0;
    h = Math.round(Number(h)) || 0;
    if (w <= 0 || h <= 0) throw new Error("canvas(w, h) needs a positive width and height, got " + w + "x" + h);
    if (w > this.limits.maxW || h > this.limits.maxH || w * h > this.limits.maxPixels) {
      throw new Error(
        "canvas " + w + "x" + h + " is over the limit: at most " + this.limits.maxW + "x" + this.limits.maxH +
        " and " + this.limits.maxPixels + " pixels"
      );
    }
    this.w = w;
    this.h = h;
    this.buf = new Uint8Array(w * h * 4);
    this.started = true;
  }

  need() {
    if (!this.started) throw new Error("call canvas(w, h) before drawing");
  }

  clear() {
    this.tick();
    this.need();
    this.buf.fill(0);
  }

  setFill(rgba) {
    if (rgba) this.fill = rgba;
  }

  blend(x, y, r, g, b, a) {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h || a === 0) return;
    const i = (y * this.w + x) * 4;
    const buf = this.buf;
    if (a === 255) { buf[i] = r; buf[i + 1] = g; buf[i + 2] = b; buf[i + 3] = 255; return; }
    const sa = a / 255, da = buf[i + 3] / 255;
    const oa = sa + da * (1 - sa);
    if (oa === 0) { buf[i] = buf[i + 1] = buf[i + 2] = buf[i + 3] = 0; return; }
    buf[i] = Math.round((r * sa + buf[i] * da * (1 - sa)) / oa);
    buf[i + 1] = Math.round((g * sa + buf[i + 1] * da * (1 - sa)) / oa);
    buf[i + 2] = Math.round((b * sa + buf[i + 2] * da * (1 - sa)) / oa);
    buf[i + 3] = Math.round(oa * 255);
  }

  rect(x, y, w, h) {
    this.tick();
    this.need();
    const [r, g, b, a] = this.fill;
    let x0 = Math.round(x), y0 = Math.round(y), x1 = Math.round(x + w), y1 = Math.round(y + h);
    if (x1 < x0) { const t = x0; x0 = x1; x1 = t; }
    if (y1 < y0) { const t = y0; y0 = y1; y1 = t; }
    x0 = Math.max(0, x0); y0 = Math.max(0, y0);
    x1 = Math.min(this.w, x1); y1 = Math.min(this.h, y1);
    for (let yy = y0; yy < y1; yy++) {
      for (let xx = x0; xx < x1; xx++) this.blend(xx, yy, r, g, b, a);
    }
  }

  circle(cx, cy, rad) {
    this.tick();
    this.need();
    const [r, g, b, a] = this.fill;
    const rr = Math.max(0, rad);
    const y0 = Math.max(0, Math.floor(cy - rr)), y1 = Math.min(this.h - 1, Math.ceil(cy + rr));
    const x0 = Math.max(0, Math.floor(cx - rr)), x1 = Math.min(this.w - 1, Math.ceil(cx + rr));
    const rr2 = rr * rr;
    for (let yy = y0; yy <= y1; yy++) {
      const dy = yy + 0.5 - cy;
      for (let xx = x0; xx <= x1; xx++) {
        const dx = xx + 0.5 - cx;
        if (dx * dx + dy * dy <= rr2) this.blend(xx, yy, r, g, b, a);
      }
    }
  }

  line(x1, y1, x2, y2) {
    this.tick();
    this.need();
    const [r, g, b, a] = this.fill;
    let x = Math.round(x1), y = Math.round(y1);
    const xe = Math.round(x2), ye = Math.round(y2);
    const dx = Math.abs(xe - x), dy = Math.abs(ye - y);
    const sx = x < xe ? 1 : -1, sy = y < ye ? 1 : -1;
    let err = dx - dy;
    for (let guard = 0; guard < 100000; guard++) {
      this.blend(x, y, r, g, b, a);
      if (x === xe && y === ye) break;
      const e2 = 2 * err;
      if (e2 > -dy) { err -= dy; x += sx; }
      if (e2 < dx) { err += dx; y += sy; }
    }
  }

  rectOutline(x, y, w, h, t) {
    this.tick();
    this.need();
    const th = Math.max(1, Number(t) || 1);
    const half = th / 2;
    this.rect(x - half, y - half, w + th, th);
    this.rect(x - half, y + h - half, w + th, th);
    this.rect(x - half, y + half, th, h - th);
    this.rect(x + w - half, y + half, th, h - th);
  }

  textWidth(s) {
    const scale = this.fontSize / FONT.size;
    let w = 0;
    for (const ch of String(s)) {
      const code = ch.codePointAt(0);
      w += code >= 32 && code <= 126 ? FONT.adv[code - 32] : FONT.adv[0];
    }
    return w * scale;
  }

  text(s, x, y) {
    this.tick();
    this.need();
    const [r, g, b, a] = this.fill;
    const scale = this.fontSize / FONT.size;
    let pen = x;
    for (const ch of String(s)) {
      const code = ch.codePointAt(0);
      if (code < 32 || code > 126) { pen += FONT.adv[0] * scale; continue; }
      const idx = code - 32;
      const cw = FONT.cellW, chh = FONT.cellH;
      const gw = Math.ceil(cw * scale), gh = Math.ceil(chh * scale);
      const left = Math.round(pen);
      const top = Math.round(y - FONT.ascent * scale);
      for (let gy = 0; gy < gh; gy++) {
        const sy = Math.min(chh - 1, Math.floor(gy / scale));
        for (let gx = 0; gx < gw; gx++) {
          const sx = Math.min(cw - 1, Math.floor(gx / scale));
          const alpha = FONT_BITS[idx * cw * chh + sy * cw + sx];
          if (!alpha) continue;
          this.blend(left + gx, top + gy, r, g, b, Math.round((alpha * a) / 255));
        }
      }
      pen += FONT.adv[idx] * scale;
    }
  }

  // ---- PNG ------------------------------------------------------------
  rows() {
    const stride = this.w * 4;
    const out = new Uint8Array((stride + 1) * this.h);
    for (let y = 0; y < this.h; y++) {
      out[y * (stride + 1)] = 0; // filter: none
      out.set(this.buf.subarray(y * stride, y * stride + stride), y * (stride + 1) + 1);
    }
    return out;
  }

  async png() {
    if (!this.started) return null;
    const raw = this.rows();
    const idat = await deflate(raw);
    const out = [];
    out.push(sig);
    out.push(chunk("IHDR", ihdr(this.w, this.h)));
    out.push(chunk("IDAT", idat));
    out.push(chunk("IEND", new Uint8Array(0)));
    let n = 0;
    for (const p of out) n += p.length;
    const png = new Uint8Array(n);
    let at = 0;
    for (const p of out) { png.set(p, at); at += p.length; }
    return png;
  }
}

const sig = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);

function ihdr(w, h) {
  const b = new Uint8Array(13);
  const dv = new DataView(b.buffer);
  dv.setUint32(0, w);
  dv.setUint32(4, h);
  b[8] = 8;  // bit depth
  b[9] = 6;  // colour type RGBA
  b[10] = 0;
  b[11] = 0;
  b[12] = 0;
  return b;
}

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const out = new Uint8Array(12 + data.length);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  dv.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

async function deflate(bytes) {
  if (typeof CompressionStream === "function") {
    const cs = new CompressionStream("deflate");
    const stream = new Blob([bytes]).stream().pipeThrough(cs);
    const buf = await new Response(stream).arrayBuffer();
    return new Uint8Array(buf);
  }
  // stored deflate, for a host with no CompressionStream
  const max = 65535;
  const blocks = Math.max(1, Math.ceil(bytes.length / max));
  const out = new Uint8Array(2 + bytes.length + blocks * 5 + 4);
  let at = 0;
  out[at++] = 0x78;
  out[at++] = 0x01;
  for (let i = 0; i < blocks; i++) {
    const start = i * max;
    const len = Math.min(max, bytes.length - start);
    out[at++] = i === blocks - 1 ? 1 : 0;
    out[at++] = len & 0xff;
    out[at++] = (len >>> 8) & 0xff;
    out[at++] = ~len & 0xff;
    out[at++] = (~len >>> 8) & 0xff;
    out.set(bytes.subarray(start, start + len), at);
    at += len;
  }
  // adler32
  let a = 1, b = 0;
  for (let i = 0; i < bytes.length; i++) {
    a = (a + bytes[i]) % 65521;
    b = (b + a) % 65521;
  }
  const ad = ((b << 16) | a) >>> 0;
  out[at++] = (ad >>> 24) & 0xff;
  out[at++] = (ad >>> 16) & 0xff;
  out[at++] = (ad >>> 8) & 0xff;
  out[at++] = ad & 0xff;
  return out.subarray(0, at);
}

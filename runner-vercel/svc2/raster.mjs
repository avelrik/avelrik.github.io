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
    // the transform, in the same layout and the same composition order as the
    // compiler's own canvas (runtime/windows/gui.c): x' = m0*x + m2*y + m4,
    // y' = m1*x + m3*y + m5, and the call a program makes last applies first
    this.m = [1, 0, 0, 1, 0, 0];
    this.mstack = [];
    // a linear gradient, when one is set, is the fill colour until fill() replaces it
    this.grad = null;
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
    this.grad = null;
  }

  // ---- the transform ---------------------------------------------------
  xfApply(x, y) {
    const m = this.m;
    return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
  }

  xfIdent() {
    const m = this.m;
    return m[0] === 1 && m[1] === 0 && m[2] === 0 && m[3] === 1 && m[4] === 0 && m[5] === 0;
  }

  xfMul(a, b, c, d, e, f) {
    const [m0, m1, m2, m3, m4, m5] = this.m;
    this.m = [m0 * a + m2 * b, m1 * a + m3 * b, m0 * c + m2 * d, m1 * c + m3 * d,
              m0 * e + m2 * f + m4, m1 * e + m3 * f + m5];
  }

  translate(dx, dy) { this.tick(); this.need(); this.xfMul(1, 0, 0, 1, dx, dy); }

  scale(sx, sy) { this.tick(); this.need(); this.xfMul(sx, 0, 0, sy, 0, 0); }

  rotate(a) { this.tick(); this.need(); const c = Math.cos(a), s = Math.sin(a); this.xfMul(c, s, -s, c, 0, 0); }

  xformPush() { this.tick(); this.need(); this.mstack.push(this.m.slice()); }

  // a pop with nothing pushed resets to no transform, the same way the C canvas does
  xformPop() {
    this.tick();
    this.need();
    this.m = this.mstack.length ? this.mstack.pop() : [1, 0, 0, 1, 0, 0];
  }

  // the colour of one pixel: the flat fill, or the gradient along its own axis
  colAt(x, y) {
    const g = this.grad;
    if (!g || g.len2 <= 0) return this.fill;
    let t = ((x + 0.5 - g.x1) * g.dx + (y + 0.5 - g.y1) * g.dy) / g.len2;
    if (t < 0) t = 0;
    if (t > 1) t = 1;
    const out = [0, 0, 0, 255];
    for (let i = 0; i < 3; i++) {
      const a = g.from[i], b = g.to[i];
      let v = Math.trunc(a + (b - a) * t + 0.5);
      if (v < 0) v = 0;
      if (v > 255) v = 255;
      out[i] = v;
    }
    out[3] = g.from[3];
    return out;
  }

  put(x, y) {
    const c = this.colAt(x, y);
    this.blend(x, y, c[0], c[1], c[2], c[3]);
  }

  gradient(x1, y1, x2, y2, from, to) {
    this.tick();
    this.need();
    const a = parseColor(from) || this.fill;
    const b = parseColor(to) || this.fill;
    this.grad = { x1, y1, dx: x2 - x1, dy: y2 - y1, len2: (x2 - x1) * (x2 - x1) + (y2 - y1) * (y2 - y1), from: a, to: b };
  }

  // ---- the shapes 1.3.83 added ----------------------------------------
  // A closed polygon, x and y alternating, filled by the even-odd rule on the
  // scan lines: exactly the filler the compiler's own canvas uses, so a shape
  // that crosses itself leaves the crossings it encloses empty.
  polygon(pts) {
    this.tick();
    this.need();
    if (!pts || pts.length < 6) return;
    if (!this.xfIdent()) {
      const t = new Array(pts.length);
      for (let i = 0; i + 1 < pts.length; i += 2) {
        const [ox, oy] = this.xfApply(pts[i], pts[i + 1]);
        t[i] = ox; t[i + 1] = oy;
      }
      this.polyD(t);
      return;
    }
    this.polyD(pts);
  }

  // the scanline fill itself, on points already in device space: split out so a
  // transformed polygon fills through the same code instead of re-entering it
  polyD(d) {
    const n = d.length, count = n / 2;
    let miny = d[1], maxy = d[1];
    for (let i = 1; i < count; i++) {
      const y = d[2 * i + 1];
      if (y < miny) miny = y;
      if (y > maxy) maxy = y;
    }
    const y0 = Math.floor(miny), y1 = Math.ceil(maxy);
    const xs = new Array(count);
    for (let y = y0; y <= y1; y++) {
      const sy = y + 0.5;
      let cnt = 0;
      for (let i = 0; i < count; i++) {
        const ax = d[2 * i], ay = d[2 * i + 1];
        const j = (i + 1) % count;
        const bx = d[2 * j], by = d[2 * j + 1];
        if ((ay <= sy && by > sy) || (by <= sy && ay > sy)) xs[cnt++] = ax + ((sy - ay) * (bx - ax)) / (by - ay);
      }
      for (let a = 1; a < cnt; a++) {
        const v = xs[a];
        let b = a - 1;
        while (b >= 0 && xs[b] > v) { xs[b + 1] = xs[b]; b--; }
        xs[b + 1] = v;
      }
      for (let a = 0; a + 1 < cnt; a += 2) {
        const xa = Math.ceil(xs[a] - 0.5), xb = Math.floor(xs[a + 1] - 0.5);
        for (let x = xa; x <= xb; x++) this.put(x, y);
      }
    }
  }

  // A filled triangle by its three corners: the three edges oriented by the sign of
  // the whole area, so either winding fills the same and a degenerate one fills
  // nothing. Under a transform it is the polygon, as on the compiler's canvas.
  triangle(x1, y1, x2, y2, x3, y3) {
    this.tick();
    this.need();
    if (!this.xfIdent()) {
      const [ax, ay] = this.xfApply(x1, y1), [bx, by] = this.xfApply(x2, y2), [cx, cy] = this.xfApply(x3, y3);
      this.polyD([ax, ay, bx, by, cx, cy]);
      return;
    }
    const area = (x2 - x1) * (y3 - y1) - (x3 - x1) * (y2 - y1);
    if (area === 0) return;
    if (area < 0) { const tx = x2, ty = y2; x2 = x3; y2 = y3; x3 = tx; y3 = ty; }
    const minx = Math.floor(Math.min(x1, x2, x3)), maxx = Math.ceil(Math.max(x1, x2, x3));
    const miny = Math.floor(Math.min(y1, y2, y3)), maxy = Math.ceil(Math.max(y1, y2, y3));
    for (let y = miny; y <= maxy; y++) {
      for (let x = minx; x <= maxx; x++) {
        const px = x + 0.5, py = y + 0.5;
        const w0 = (x2 - x1) * (py - y1) - (px - x1) * (y2 - y1);
        const w1 = (x3 - x2) * (py - y2) - (px - x2) * (y3 - y2);
        const w2 = (x1 - x3) * (py - y3) - (px - x3) * (y1 - y3);
        if (w0 >= 0 && w1 >= 0 && w2 >= 0) this.put(x, y);
      }
    }
  }

  // An axis-aligned ellipse: the circle test with each axis divided by its radius, so
  // rx == ry draws exactly what circle draws. Off-axis after a transform, it is a
  // 32-sided polygon, the same flattening the compiler's canvas uses.
  ellipse(cx, cy, rx, ry) {
    this.tick();
    this.need();
    if (rx <= 0 || ry <= 0) return;
    if (!this.xfIdent()) {
      const p = [];
      for (let i = 0; i < 32; i++) {
        const a = (6.283185307179586 * i) / 32;
        const [ox, oy] = this.xfApply(cx + rx * Math.cos(a), cy + ry * Math.sin(a));
        p.push(ox, oy);
      }
      this.polyD(p);
      return;
    }
    const ex = Math.ceil(rx), ey = Math.ceil(ry);
    const ox = Math.round(cx), oy = Math.round(cy);
    for (let y = -ey; y <= ey; y++) {
      for (let x = -ex; x <= ex; x++) {
        const u = x / rx, v = y / ry;
        if (u * u + v * v <= 1) this.put(ox + x, oy + y);
      }
    }
  }

  // The wedge a circle covers between two angles in radians, measured from three
  // o'clock with y growing down the screen; a whole turn or more is a circle.
  arc(cx, cy, r, a0, a1) {
    this.tick();
    this.need();
    if (r <= 0) return;
    if (!this.xfIdent()) {
      if (a1 - a0 >= 6.283185307179586) { this.circle(cx, cy, r); return; }
      if (a1 < a0) { const t = a0; a0 = a1; a1 = t; }
      const p = [];
      const [sx, sy] = this.xfApply(cx, cy);
      p.push(sx, sy);
      for (let i = 0; i <= 32; i++) {
        const a = a0 + ((a1 - a0) * i) / 32;
        const [ox, oy] = this.xfApply(cx + r * Math.cos(a), cy + r * Math.sin(a));
        p.push(ox, oy);
      }
      this.polyD(p);
      return;
    }
    if (a1 - a0 >= 6.283185307179586) { this.circle(cx, cy, r); return; }
    if (a1 < a0) { const t = a0; a0 = a1; a1 = t; }
    const R = Math.ceil(r);
    const ox = Math.round(cx), oy = Math.round(cy);
    for (let y = -R; y <= R; y++) {
      for (let x = -R; x <= R; x++) {
        if (x * x + y * y > R * R) continue;
        let a = Math.atan2(y, x);
        while (a < a0) a += 6.283185307179586;
        if (a <= a1) this.put(ox + x, oy + y);
      }
    }
  }

  // One channel of one pixel out of the frame: 0 red, 1 green, 2 blue.
  pixel(x, y, ch) {
    this.tick();
    this.need();
    const ix = Math.round(x), iy = Math.round(y);
    if (ix < 0 || iy < 0 || ix >= this.w || iy >= this.h) return 0;
    const i = (iy * this.w + ix) * 4;
    const which = Math.round(ch);
    if (which === 0) return this.buf[i];
    if (which === 1) return this.buf[i + 1];
    return this.buf[i + 2];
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
    if (!this.xfIdent() || this.grad) {
      const p = [];
      for (const [px0, py0] of [[x, y], [x + w, y], [x + w, y + h], [x, y + h]]) {
        const [ox, oy] = this.xfApply(px0, py0);
        p.push(ox, oy);
      }
      this.polyD(p);
      return;
    }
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
    if (!this.xfIdent()) {
      const p = [];
      for (let i = 0; i < 32; i++) {
        const a = (6.283185307179586 * i) / 32;
        const [ox, oy] = this.xfApply(cx + rad * Math.cos(a), cy + rad * Math.sin(a));
        p.push(ox, oy);
      }
      this.polyD(p);
      return;
    }
    const [r, g, b, a] = this.fill;
    const rr = Math.max(0, rad);
    // integer offsets from the rounded centre, which is how the compiler's own canvas
    // draws a circle: it is what makes ellipse(cx, cy, r, r) identical to circle(cx, cy, r)
    const R = Math.round(rr);
    const ox = Math.round(cx), oy = Math.round(cy);
    for (let y = -R; y <= R; y++) {
      for (let x = -R; x <= R; x++) {
        if (x * x + y * y <= R * R) this.blend(ox + x, oy + y, r, g, b, a);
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

// The canvas a wasm program draws on, backed by our own raster surface, so a
// program that only draws still hands back a picture. The contract is the one
// the release's own host expects (see runtime/wasm_host.js): every call the
// module makes as an import lands here.
import { Surface, parseColor } from "./raster.mjs";

export const LIMITS = {
  maxW: 1600,
  maxH: 1600,
  maxPixels: 2000000,
  maxOps: 400000,
  maxHeap: 1024 * 1024 * 1024,
  maxStdout: 64 * 1024,
  maxFrames: 120,
};

export function makeGui(opts = {}) {
  const limits = { ...LIMITS, ...(opts.limits || {}) };
  const s = new Surface(limits);
  let put = null, str = null, inst = null, frames = 0, inTick = false, deadline = 0;
  const time = () => {
    if (deadline && Date.now() > deadline) throw new Error("time limit reached: the program ran longer than its time budget");
  };
  return {
    surface: s,
    bind(h) { put = h.put; str = h.str; },
    attach(i) { inst = i; },
    setDeadline(d) { deadline = d; },
    canvas(w, h) { time(); s.canvas(w, h); },
    clear() { time(); s.clear(); },
    fill(c) { time(); s.setFill(parseColor(str(c))); },
    rgb(r, g, b) { return put("rgb(" + Math.round(r) + "," + Math.round(g) + "," + Math.round(b) + ")"); },
    rect(x, y, w, h) { time(); s.rect(x, y, w, h); },
    triangle(x1, y1, x2, y2, x3, y3) { time(); s.triangle(x1, y1, x2, y2, x3, y3); },
    ellipse(cx, cy, rx, ry) { time(); s.ellipse(cx, cy, rx, ry); },
    arc(cx, cy, r, a0, a1) { time(); s.arc(cx, cy, r, a0, a1); },
    pixel(x, y, ch) { time(); return s.pixel(x, y, ch); },
    polygon(pts) { time(); s.polygon(pts); },
    translate(dx, dy) { time(); s.translate(dx, dy); },
    rotate(a) { time(); s.rotate(a); },
    scale(sx, sy) { time(); s.scale(sx, sy); },
    xform_push() { time(); s.xformPush(); },
    xform_pop() { time(); s.xformPop(); },
    gradient(x1, y1, x2, y2, from, to) { time(); s.gradient(x1, y1, x2, y2, str(from), str(to)); },
    circle(x, y, r) { time(); s.circle(x, y, r); },
    line(a, b, c, d) { time(); s.line(a, b, c, d); },
    text(p, x, y) { time(); s.text(str(p), x, y); },
    text_width(p) { time(); return s.textWidth(str(p)); },
    rect_outline(x, y, w, h, t) { time(); s.rectOutline(x, y, w, h, t); },
    text_size(px) { s.fontSize = Math.max(1, Math.min(512, Number(px) || 20)); },
    text_height() { return s.fontSize; },
    key() { return 0; },
    key_pressed() { return 0; },
    text_input() { return put(""); },
    text_set() {},
    text_clear() {},
    font() { return 0; },
    mouse_x() { return 0; },
    mouse_y() { return 0; },
    mouse_clicked() { return 0; },
    frame_start() {
      time();
      if (++frames > limits.maxFrames) {
        throw new Error("the program asked for more than " + limits.maxFrames + " frames; the runner draws one image, so it stopped there");
      }
      if (inTick) throw new Error("frame_start() was called from inside tick()");
      if (inst && inst.exports.tick) { inTick = true; try { inst.exports.tick(1 / 60); } finally { inTick = false; } }
    },
  };
}

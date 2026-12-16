'use strict';
// v1.0.0 rename: the environment variables are AVELRIK_* now. The old QALAM_*
// names are still read, so a script or a shell that sets them keeps working.
// This alias layer is temporary; LIMITS.md says so.
for (const k of Object.keys(process.env)) {
  if (!k.startsWith('QALAM_')) continue;
  const now = 'AVELRIK_' + k.slice(6);
  if (process.env[now] === undefined) process.env[now] = process.env[k];
}
// Host for Avelrik's WebAssembly output: implements the imports the module expects.
//
// The same file runs in Node (`avelrik run f.avk --wasm`, the test suite) and in a
// browser page, where the page passes `opts.gui` with the canvas built-ins and
// `opts.out` with somewhere to write. Nothing here touches a Node API unless the
// caller asks for a file by path.

async function instantiateBytes(bytes, opts = {}) {
  let pending = [];
  let inst = null;
  const dv = () => new DataView(inst.exports.memory.buffer);
  const u8 = () => new Uint8Array(inst.exports.memory.buffer);
  const dec = new TextDecoder();
  const enc = new TextEncoder();
  let heap = 1 << 16;
  const MAX_HEAP = (opts.limits && opts.limits.maxHeap) || 64 * 1024 * 1024;
  const alloc = (n) => {
    const sz = (n + 7) & ~7;
    const p = heap;
    heap += sz;
    if (heap > MAX_HEAP) throw new Error('out of memory: the program asked for more than ' + (MAX_HEAP >> 20) + ' MB');
    if (heap > inst.exports.memory.buffer.byteLength) inst.exports.memory.grow(Math.ceil((heap - inst.exports.memory.buffer.byteLength) / 65536) + 1);
    return p;
  };
  const put = (str) => {
    const b = enc.encode(str);
    const p = alloc(4 + b.length);
    dv().setInt32(p, b.length, true);
    u8().set(b, p + 4);
    return p;
  };
  const str = (p) => { const m = u8(), d = dv(); const n = d.getInt32(p, true); return dec.decode(m.subarray(p + 4, p + 4 + n)); };
  // maps live on this side of the boundary, keyed by a small integer handle, the
  // same way arrays live in the module's own memory
  const maps = new Map();
  let mapSeq = 1;
  // the keys are encoded first: encoding a string allocates, and an alloc can
  // grow memory, which detaches any DataView taken before it
  // an array is a header that never moves: [length][capacity][elements pointer].
  // Growth rewrites the pointer inside the header, so a callee that grows an
  // array argument is visible to the caller, which shares that header.
  const arrayOf = (vals, write) => {
    const n = vals.length || 1;
    const buf = alloc(8 * n);
    const hdr = alloc(16);
    const d = dv();
    d.setInt32(hdr, vals.length, true); d.setInt32(hdr + 4, n, true); d.setInt32(hdr + 8, buf, true);
    vals.forEach((v, i) => write(d, buf + 8 * i, v));
    return hdr;
  };
  // decoding is a pass over the whole string and substr/len are usually called
  // in a walk over one string. This target allocates with a bump allocator that
  // never frees, so a pointer is a stable key for its own contents.
  const cpCache = new Map();
  const cpOf = (p) => {
    let c = cpCache.get(p);
    if (c) return c;
    c = Array.from(str(p));
    if (cpCache.size >= 4) cpCache.delete(cpCache.keys().next().value);
    cpCache.set(p, c);
    return c;
  };
  // the same rule as C and the JS runtime: a half away from zero, no signed
  // zero, and nan / inf / -inf spelled the same on every target
  const fmtNum = (x, d) => {
    const n = Number(x); let k = Number(d) | 0; if (k < 0) k = 0; if (k > 40) k = 40;
    if (!isFinite(n)) return n !== n ? 'nan' : (n < 0 ? '-inf' : 'inf');
    const s = Math.pow(10, k); const y = n * s;
    const r = Math.abs(y) < 1e15 ? (y < 0 ? -Math.round(-y) : Math.round(y)) : y;
    return (r / s).toFixed(k);
  };
  // what print has queued, written now: a program that ends with exit(n) must
  // not lose the lines it printed before it asked to stop
  const flushNow = () => {
    if (!pending.length) return;
    const text = pending.join('');
    pending = [];
    if (opts.out) opts.out(text);
    else if (typeof process !== 'undefined' && process.stdout) process.stdout.write(text);
  };
  const env = {
    put_str(p) { const mem = u8(); const n = dv().getInt32(p, true); pending.push(dec.decode(mem.subarray(p + 4, p + 4 + n))); },
    put_i64(v) { pending.push(String(v)); },
    put_f64(v) { pending.push(fmtNum(v, 6)); },
    put_bool(v) { pending.push(v ? 'true' : 'false'); },
    put_sp() { pending.push(' '); },
    put_nl() { pending.push('\n'); },
    flush() { flushNow(); },
    fail(code, a, b) {
      // 90 carries the index and the length, so wasm says what native and JS say
      if (code === 90) throw new Error('index ' + a + ' out of range (length ' + b + ')');
      // exit(n) arrives as 1000 + n so it cannot collide with the runtime's own
      // codes; the program's own number is what the shell must see
      if (code >= 1000) {
        flushNow();
        const n = code - 1000;
        const e = new Error('the program exited with code ' + n); e.exitCode = n; throw e;
        throw new Error('exit with code ' + n);
      }
      const m = { 0: 'division by zero', 1: 'modulo by zero', 2: 'assertion failed' }[code];
      throw new Error(m || ('exit with code ' + code));
    },
    failstr(code, p) { throw new Error(str(p)); },
    alloc,
    map_new() { const id = mapSeq++; maps.set(id, new Map()); return id; },
    map_set_s(m, k, v) { maps.get(m).set(str(k), v); },
    map_set_i(m, k, v) { maps.get(m).set(k, v); },
    map_get_s(m, k) { const x = maps.get(m).get(str(k)); return x === undefined ? 0n : x; },
    map_get_i(m, k) { const x = maps.get(m).get(k); return x === undefined ? 0n : x; },
    map_has_s(m, k) { return maps.get(m).has(str(k)) ? 1 : 0; },
    map_has_i(m, k) { return maps.get(m).has(k) ? 1 : 0; },
    map_del_s(m, k) { maps.get(m).delete(str(k)); },
    map_del_i(m, k) { maps.get(m).delete(k); },
    map_len(m) { return maps.get(m).size; },
    arr_insert(p, i, bits) {
      const idx = Number(i);
      const d0 = dv();
      const len = d0.getInt32(p, true), cap = d0.getInt32(p + 4, true);
      let base = d0.getInt32(p + 8, true);
      if (idx < 0 || idx > len) throw new Error('index ' + idx + ' out of range (length ' + len + ')');
      if (len >= cap) {
        const nc = cap ? cap * 2 : 4;
        const np = alloc(8 * nc);
        const nd = dv();
        new Uint8Array(nd.buffer).copyWithin(np, base, base + 8 * len);
        nd.setInt32(p + 4, nc, true);
        nd.setInt32(p + 8, np, true);
        base = np;
      }
      const d = dv();
      new Uint8Array(d.buffer).copyWithin(base + 8 * (idx + 1), base + 8 * idx, base + 8 * len);
      d.setBigInt64(base + 8 * idx, BigInt.asIntN(64, bits), true);
      d.setInt32(p, len + 1, true);
    },
    arr_remove(p, i) {
      const idx = Number(i);
      const d0 = dv();
      const len = d0.getInt32(p, true), base = d0.getInt32(p + 8, true);
      if (idx < 0 || idx >= len) throw new Error('index ' + idx + ' out of range (length ' + len + ')');
      const v = d0.getBigInt64(base + 8 * idx, true);
      new Uint8Array(d0.buffer).copyWithin(base + 8 * idx, base + 8 * (idx + 1), base + 8 * len);
      const d = dv();
      d.setInt32(p, len - 1, true);
      d.setBigInt64(base + 8 * (len - 1), 0n, true);
      return v;
    },
    arr_sort_i(p) {
      const d = dv();
      const len = d.getInt32(p, true), base = d.getInt32(p + 8, true);
      if (len < 2) return;
      const vals = [];
      for (let i = 0; i < len; i++) vals.push(d.getBigInt64(base + 8 * i, true));
      vals.sort((x, y) => (x < y ? -1 : x > y ? 1 : 0));
      const dd = dv();
      for (let i = 0; i < len; i++) dd.setBigInt64(base + 8 * i, vals[i], true);
    },
    arr_sort_s(p) {
      const d = dv();
      const len = d.getInt32(p, true), base = d.getInt32(p + 8, true);
      if (len < 2) return;
      const ptrs = [];
      for (let i = 0; i < len; i++) ptrs.push(d.getInt32(base + 8 * i, true));
      const cmp = (x, y) => {
        const m = u8(), dd = dv();
        const lx = dd.getInt32(x, true), ly = dd.getInt32(y, true);
        const n = lx < ly ? lx : ly;
        for (let i = 0; i < n; i++) { const a = m[x + 4 + i], b = m[y + 4 + i]; if (a !== b) return a < b ? -1 : 1; }
        return lx < ly ? -1 : lx > ly ? 1 : 0;
      };
      ptrs.sort(cmp);
      const dd = dv();
      for (let i = 0; i < len; i++) dd.setInt32(base + 8 * i, ptrs[i], true);
    },
    map_get_or_i(m, k, d) { const mm = maps.get(m); return mm.has(k) ? mm.get(k) : d; },
    map_get_or_s(m, k, d) { const mm = maps.get(m), key = str(k); return mm.has(key) ? mm.get(key) : d; },
    map_keys_s(m) { const ks = [...maps.get(m).keys()].map(put); return arrayOf(ks, (d, at, p) => d.setInt32(at, p, true)); },
    map_keys_i(m) { const ks = [...maps.get(m).keys()]; return arrayOf(ks, (d, at, n) => d.setBigInt64(at, n, true)); },
    arr_push(p, bits) {
      const d = dv();
      const len = d.getInt32(p, true), cap = d.getInt32(p + 4, true);
      let base = d.getInt32(p + 8, true);
      if (len >= cap) {
        const nc = cap ? cap * 2 : 4;
        const np = alloc(8 * nc);
        const nd = dv();
        new Uint8Array(nd.buffer).copyWithin(np, base, base + 8 * len);
        nd.setInt32(p + 4, nc, true);
        nd.setInt32(p + 8, np, true);
        base = np;
      }
      const dd = dv();
      dd.setBigInt64(base + 8 * len, BigInt.asIntN(64, bits), true);
      dd.setInt32(p, len + 1, true);
      return p;
    },
    arr_pop(p) {
      const d = dv();
      const len = d.getInt32(p, true);
      if (!len) throw new Error('pop from empty array');
      const base = d.getInt32(p + 8, true);
      d.setInt32(p, len - 1, true);
      return d.getBigInt64(base + 8 * (len - 1), true);
    },
    fmt_i64: v => put(String(v)),
    fmt_f64: v => put(fmtNum(v, 6)),
    fmt_bool: v => put(v ? 'true' : 'false'),
    cat: (a, b) => { const m = u8(), d = dv(); const la = d.getInt32(a, true), lb = d.getInt32(b, true); const s = dec.decode(m.subarray(a + 4, a + 4 + la)) + dec.decode(m.subarray(b + 4, b + 4 + lb)); return put(s); },
    fmt: (v, d) => put(fmtNum(v, d)),
    streq: (a, b) => (str(a) === str(b) ? 1 : 0),
    dom_text: () => {},
    // a finished file, handed to the person: the page saves it, node writes it
    download_text: (n, b) => (saveTo(str(n), enc.encode(str(b))) ? 1 : 0),
    download_bytes: (n, p) => {
      const d = dv(), len = d.getInt32(p, true);
      const base = d.getInt32(p + 8, true);
      const bytes = new Uint8Array(len);
      for (let i = 0; i < len; i++) { const v = Number(d.getBigInt64(base + 8 * i, true)); bytes[i] = v < 0 ? 0 : v > 255 ? 255 : v; }
      return saveTo(str(n), bytes) ? 1 : 0;
    },
    dom_value: () => put(''),
    // code points, to match the C backend and the JS runtime
    substr: (p, x, y) => { const c = cpOf(p); let a = Number(x), b = Number(y); if (a < 0) a = 0; if (b > c.length) b = c.length; if (b < a) b = a; return put(c.slice(a, b).join('')); },
    chars: (p) => { const out = []; for (const ch of str(p)) out.push(BigInt(ch.codePointAt(0))); return arrayOf(out, (d, at, n) => d.setBigInt64(at, n, true)); },
    bytes_of: (p) => { const b = Array.from(enc.encode(str(p))); return arrayOf(b, (d, at, n) => d.setBigInt64(at, BigInt(n), true)); },
    chr: (n) => { const k = Number(n); return put((k >= 0 && k <= 0x10FFFF && !(k >= 0xD800 && k <= 0xDFFF)) ? String.fromCodePoint(k) : '\uFFFD'); },
    ord: (p) => { const s = str(p); return s === '' ? 0xFFFDn : BigInt(s.codePointAt(0)); },
    // the handles are made before the array is built: put() allocates, an
    // allocation can grow memory, and growing detaches the DataView the array
    // writer holds, which is the bug this comment exists to stop coming back
    split: (p, sp) => { const sep = str(sp); const src = str(p); const parts = sep === '' ? [src] : src.split(sep); const hs = parts.map(put); return arrayOf(hs, (d, at, h) => d.setInt32(at, h, true)); },
    // str_join joins an [str] with a separator; the typed variants format each
    // element the way str() spells it, so one number cannot have two spellings.
    str_join: (h, sp) => {
      const d = dv();
      const len = d.getInt32(h, true);
      const base = d.getInt32(h + 8, true);
      const parts = [];
      for (let i = 0; i < len; i++) parts.push(str(Number(d.getBigInt64(base + 8 * i, true))));
      return put(parts.join(str(sp)));
    },
    str_join_i: (h, sp) => {
      const d = dv();
      const len = d.getInt32(h, true), base = d.getInt32(h + 8, true);
      const parts = [];
      for (let i = 0; i < len; i++) parts.push(String(d.getBigInt64(base + 8 * i, true)));
      return put(parts.join(str(sp)));
    },
    str_join_f: (h, sp) => {
      const d = dv();
      const len = d.getInt32(h, true), base = d.getInt32(h + 8, true);
      const parts = [];
      for (let i = 0; i < len; i++) parts.push(fmtNum(d.getFloat64(base + 8 * i, true), 6));
      return put(parts.join(str(sp)));
    },
    str_join_b: (h, sp) => {
      const d = dv();
      const len = d.getInt32(h, true), base = d.getInt32(h + 8, true);
      const parts = [];
      for (let i = 0; i < len; i++) parts.push(d.getBigInt64(base + 8 * i, true) !== 0n ? 'true' : 'false');
      return put(parts.join(str(sp)));
    },
    parse_i: (p) => { const n = parseInt(str(p).trim().slice(0, 63), 10); return BigInt(Number.isFinite(n) ? n : 0); },
    parse_f: (p) => { const v = parseFloat(str(p).trim().slice(0, 63)); return Number.isFinite(v) ? v : 0; },
    strcmp: (a, b) => { const x = str(a), y = str(b); return x < y ? -1 : x > y ? 1 : 0; },
    slen: (p) => cpOf(p).length,
    sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan2: Math.atan2,
    exp: Math.exp, log: Math.log, pow: Math.pow, floor: Math.floor, ceil: Math.ceil,
    // a half goes away from zero, as in C: round(-1.5) is -2, not Math.round's -1
    round: (x) => (x < 0 ? -Math.round(-x) : Math.round(x)),
    clock: () => Date.now() / 1000,
    random: () => Math.random(),
  };
  // The canvas. A page passes its own; anywhere else the calls are recorded and
  // change nothing, and one frame runs, so a headless run of a drawing program
  // finishes instead of spinning a loop with nothing to draw on.
  // named `ops`, never `log`: the module imports Math.log as env.log
  const ops = [];
  const nodeGui = {
    ops,
    canvas(w, h) { ops.push('canvas ' + w + 'x' + h); },
    clear() { ops.push('clear'); },
    fill(c) { ops.push('fill ' + str(c)); },
    rgb: (r, g, b) => put('rgb(' + Math.round(r) + ',' + Math.round(g) + ',' + Math.round(b) + ')'),
    rect(x, y, w, h) { ops.push('rect ' + x + ',' + y + ',' + w + ',' + h); },
    circle(x, y, r) { ops.push('circle ' + x + ',' + y + ',' + r); },
    line(a, b, c, d) { ops.push('line ' + a + ',' + b + ',' + c + ',' + d); },
    text(s, x, y) { ops.push('text ' + JSON.stringify(str(s)) + ' ' + x + ',' + y); },
    key: () => 0,
    key_pressed: () => 0,
    text_input: () => put(''),
    text_set: () => {},
    text_clear: () => {},
    text_height: () => 20,
    font: () => 0,
    mouse_x: () => 0,
    mouse_y: () => 0,
    mouse_clicked: () => 0,
    // no font here, so the width is an estimate: eleven pixels a character, the
    // rough width of the browser's 20px sans-serif
    text_width: (s) => { const t = str(s); ops.push('text_width ' + JSON.stringify(t)); return t.length * 11; },
    rect_outline(x, y, w, h, t) { ops.push('rect_outline ' + x + ',' + y + ',' + w + ',' + h + ',' + t); },
    // the eleven the compiler's canvas gained in 1.3.83; recorded here so a headless
    // run of a drawing program still finishes, and given pixels by the raster surface
    triangle(x1, y1, x2, y2, x3, y3) { ops.push('triangle ' + x1 + ',' + y1 + ',' + x2 + ',' + y2 + ',' + x3 + ',' + y3); },
    ellipse(cx, cy, rx, ry) { ops.push('ellipse ' + cx + ',' + cy + ',' + rx + ',' + ry); },
    arc(cx, cy, r, a0, a1) { ops.push('arc ' + cx + ',' + cy + ',' + r + ',' + a0 + ',' + a1); },
    pixel(x, y, ch) { ops.push('pixel ' + x + ',' + y + ',' + ch); return 0; },
    polygon(pts) { ops.push('polygon ' + pts.join(',')); },
    translate(dx, dy) { ops.push('translate ' + dx + ',' + dy); },
    rotate(a) { ops.push('rotate ' + a); },
    scale(sx, sy) { ops.push('scale ' + sx + ',' + sy); },
    xform_push() { ops.push('xform_push'); },
    xform_pop() { ops.push('xform_pop'); },
    gradient(x1, y1, x2, y2, from, to) { ops.push('gradient ' + x1 + ',' + y1 + ',' + x2 + ',' + y2 + ' ' + str(from) + '->' + str(to)); },
    text_size(px) { ops.push('text_size ' + px); },
    frame_start() { ops.push('frame'); if (inst && inst.exports.tick) inst.exports.tick(1 / 60); },
  };
  const gui = opts.gui || nodeGui;
  // where a download lands: the page's save() when it has one, else the disk
  const saveTo = (name, bytes) => {
    // a page that only wants the bytes - a runner showing the picture inline -
    // passes opts.save and does not have to supply a whole canvas to get one file
    if (typeof opts.save === 'function') return !!opts.save(String(name), bytes);
    if (typeof gui.save === 'function') return !!gui.save(name, bytes);
    try { require('fs').writeFileSync(String(name), Buffer.from(bytes)); return true; } catch (e) { return false; }
  };
  // the page's canvas needs the host's string helpers: rgb() hands the module a
  // pointer to a colour string, and text()/key() read one
  if (typeof gui.bind === 'function') gui.bind({ put, str });
  // polygon is the one canvas call that takes an array, and on wasm an array is a
  // header: a length at hdr, the f64 buffer's pointer at hdr+8. The module hands the
  // canvas a pointer, so it is read here once and the canvas gets plain numbers -
  // the same decoding the release's own host does (runtime/wasm_host.js).
  const readF64s = (hdr) => {
    const d = dv();
    const n = d.getInt32(hdr, true);
    const buf = d.getInt32(hdr + 8, true);
    const out = new Array(n);
    for (let i = 0; i < n; i++) out[i] = d.getFloat64(buf + 8 * i, true);
    return out;
  };
  const merged = { ...env, ...gui };
  if (typeof gui.polygon === 'function') merged.polygon = (hdr) => gui.polygon(readF64s(hdr));
  const { instance } = await WebAssembly.instantiate(bytes, { env: merged });
  inst = instance;
  instance.avelrikCanvasLog = gui.ops || null;
  return instance;
}

async function instantiate(file, opts = {}) {
  const fs = require('fs');
  return instantiateBytes(fs.readFileSync(file), opts);
}

// A wasm trap carries no message of its own, so the module keeps the line it
// is on and the module that line belongs to. After a trap the host reads both
// and names the place, the same way the native and JS backends do.
function trapMessage(inst, e) {
  const msg = String(e && e.message ? e.message : e);
  let line = 0, fl = -1;
  try {
    if (inst && inst.exports && inst.exports.get_line) { line = inst.exports.get_line() | 0; fl = inst.exports.get_fl() | 0; }
  } catch (_) { /* an instantiation failure has no globals to read */ }
  if (!line) return msg;
  let name = '';
  if (fl >= 0) {
    try {
      const d = new DataView(inst.exports.memory.buffer);
      const n = d.getInt32(fl, true);
      name = new TextDecoder().decode(new Uint8Array(inst.exports.memory.buffer, fl + 4, n)) + ': ';
    } catch (_) { name = ''; }
  }
  return name ? name + 'line ' + line + ': ' + msg : 'runtime error at line ' + line + ': ' + msg;
}

async function runWasm(file, opts = {}) {
  const inst = await instantiate(file, opts);
  try { inst.exports.main(); }
  catch (e) { throw new Error(trapMessage(inst, e)); }
  return inst;
}

const API = { instantiate, instantiateBytes, runWasm };
// `node runtime/wasm_host.js module.wasm` runs a module: that is what
// `avelrik run f.avk --wasm` spawns.
if (typeof require !== 'undefined' && typeof module !== 'undefined' && require.main === module) {
  let instRef = null;
  instantiate(process.argv[2]).then((inst) => {
    instRef = inst;
    inst.exports.main();
    // AVELRIK_CANVAS_LOG=1 prints the recorded draw calls, so a headless run can be
    // checked against what the program asked for
    if (process.env.AVELRIK_CANVAS_LOG && inst.avelrikCanvasLog && inst.avelrikCanvasLog.length) process.stderr.write(inst.avelrikCanvasLog.join('\n') + '\n');
  }).catch((e) => { process.stderr.write(trapMessage(instRef, e) + '\n'); process.exit(1); });
}
export { instantiate, instantiateBytes, runWasm, trapMessage };
if (typeof globalThis !== 'undefined') globalThis.AvelrikWasmHost = API;

'use strict';
// Avelrik -> WebAssembly (WAT, assembled with wabt at build time).
// Numbers are i64/f64, bools i32, strings a pointer to [len:i32][bytes] in linear memory.
// Anything this backend cannot do yet is rejected with a clear error instead of emitting broken code.
const { isArr, elOf, isMap, mapKV, isFn, fnSig, QError } = require('./compiler');

const W = t => t === 'int' ? 'i64' : t === 'float' ? 'f64' : t === 'bool' ? 'i32' : 'i32'; // str, arrays, structs, enums are pointers
const mangle = n => /^[A-Za-z_][A-Za-z0-9_]*$/.test(n) ? 'v_' + n : 'v_u' + [...n].map(c => c.codePointAt(0).toString(16)).join('_');
const MATH1 = new Set(['sqrt', 'sin', 'cos', 'tan', 'asin', 'acos', 'floor', 'ceil', 'round', 'exp', 'log']);

function emitWasm(prog, info) {
  const { structs, enums, fns, generics, impls } = info;
  const implFns = [];
  if (impls) for (const m of impls.values()) for (const d of m.values()) implFns.push(d);
  const data = []; let dataSize = 0;
  const strOff = new Map();
  const intern = s => {
    if (strOff.has(s)) return strOff.get(s);
    const b = Buffer.from(s, 'utf8');
    const off = 1024 + dataSize;
    data.push([off, b]);
    dataSize += 4 + b.length;
    strOff.set(s, off);
    return off;
  };

  function bad(what, line) { throw new QError(`${what} is not supported by the wasm backend yet`, line); }
  let out = [];
  const L = s => out.push(s);
  let temps = [];
  const T = (wt) => { const n = 't' + (tmpN++); temps.push({ n, wt: wt || 'i32' }); return n; };
  // ---- boxing
  // A variable a closure captures mutably lives in a heap cell so the closure
  // and its enclosing function share one value; an immutable capture is copied
  // into the closure's environment.
  let curBoxed = new Map();        // name -> type, for the function being emitted
  let curCaptures = null;          // name -> {off, mut, t}, for a closure body
  const globalBoxed = new Set();   // top-level mutables some closure captures
  const globalType = new Map();
  const boxedTypeOf = (n) => curBoxed.has(n) ? curBoxed.get(n) : (globalBoxed.has(n) ? globalType.get(n) : null);
  function boxAddr(n, line) {
    if (globalBoxed.has(n) && gnames.has(n)) return `(global.get $${gnames.get(n)})`;
    for (let i = scopes.length - 1; i >= 0; i--) if (scopes[i].has(n) && curBoxed.has(n)) return `(local.get $${scopes[i].get(n)})`;
    throw new Error(`wasm backend: '${n}' is captured mutably but is not boxed (line ${line})`);
  }
  function boxedRef(n) {
    if (curCaptures && curCaptures.has(n)) {
      const c = curCaptures.get(n);
      const cell = off('(local.get $env)', c.off);
      return { l: slot(c.t).l, s: slot(c.t).s, addr: c.mut ? `(i32.load ${cell})` : cell, t: c.t };
    }
    for (let i = scopes.length - 1; i >= 0; i--) if (scopes[i].has(n)) {
      const ln = scopes[i].get(n);
      if (!curBoxed.has(n)) return null;
      return { l: slot(curBoxed.get(n)).l, s: slot(curBoxed.get(n)).s, addr: `(local.get $${ln})`, t: curBoxed.get(n) };
    }
    if (gnames.has(n) && globalBoxed.has(n)) {
      const t = globalType.get(n);
      return { l: slot(t).l, s: slot(t).s, addr: `(global.get $${gnames.get(n)})`, t };
    }
    return null;
  }

  function checkType(t, line) {
    if (isArr(t)) checkType(elOf(t), line);
    if (isMap(t)) { const [k, v] = mapKV(t); checkType(k, line); checkType(v, line); }
  }

  // ---- validation pass: reject what we cannot compile, before emitting anything
  const SUPPORTED = new Set(['print', 'str', 'int', 'float', 'fmt', 'len', 'push', 'pop', 'substr', 'dom_text', 'dom_value', 'sqrt', 'sin', 'cos', 'tan', 'asin', 'acos', 'floor', 'ceil', 'round', 'exp', 'log', 'pow', 'atan2', 'abs', 'min', 'max', 'clock', 'random', 'exit', 'assert',
    'map_new', 'map_set', 'map_get', 'map_has', 'map_del', 'map_keys',
    'canvas', 'clear', 'fill', 'rgb', 'rect', 'circle', 'line', 'text', 'key', 'mouse_x', 'mouse_y', 'frame',
    'mouse_clicked', 'text_width', 'rect_outline', 'text_size', 'key_pressed',
    'text_input', 'text_set', 'text_clear', 'text_height', 'font', 'download_text', 'download_bytes', 'band', 'bor', 'bxor', 'shl', 'shr']);
  // ---- function values
  // A function value is a 16-byte cell in linear memory: [table index][environment].
  // Every function that can be held in a variable gets a wrapper whose first
  // parameter is the environment, so a call through a value always has one shape.
  let usesCanvas = false;
  const CANVAS_CALLS = new Set(['canvas', 'clear', 'fill', 'rgb', 'rect', 'circle', 'line', 'text', 'key', 'mouse_x', 'mouse_y', 'frame',
    'mouse_clicked', 'text_width', 'rect_outline', 'text_size', 'key_pressed',
    'text_input', 'text_set', 'text_clear', 'text_height', 'font', 'download_text', 'download_bytes']);
  const usedFnVals = new Set();
  const sigOrder = [];
  const sigIndex = new Map();
  const sigType = (sig) => {
    const key = sig.params.join(',') + '->' + sig.ret;
    if (!sigIndex.has(key)) { sigIndex.set(key, sigOrder.length); sigOrder.push(sig); }
    return '$s' + sigIndex.get(key);
  };

  function scanExpr(e) {
    if (!e || typeof e !== 'object') return;
    if (e.k === 'id' && e.fnref) usedFnVals.add(e.fnref);
    if (e.k === 'call' && !e.user && CANVAS_CALLS.has(e.name)) usesCanvas = true;
    if (e.k === 'call' && e.thru) sigType(e.sig);
    if (e.k === 'mcall') {
      if (e.dispatch !== 'static') bad('a value typed as a trait (dynamic dispatch)', e.line);
      scanExpr(e.e); e.args.forEach(scanExpr);
    }
    if (e.k === 'call' && !e.user && !e.thru) {
      if (e.media) bad(`${e.name} (media/file call)`, e.line);
      if (e.web && !SUPPORTED.has(e.name)) bad(`${e.name} (web call)`, e.line);
      if (!SUPPORTED.has(e.name)) bad(`${e.name}()`, e.line);
    }
    if (e.k === 'call' && e.user) {
      const d = fns.get(e.name);
      if (d) { checkType(d.ret, e.line); for (const p of d.params) checkType(p.t, e.line); }
    }
    for (const k of ['e', 'l', 'r', 'i']) if (e[k]) scanExpr(e[k]);
    if (e.args) e.args.forEach(scanExpr);
    if (e.items) e.items.forEach(scanExpr);
    if (e.fields) e.fields.forEach(f => scanExpr(f.e));
  }
  function scanStmts(list) {
    for (const s of list) {
      if (s.k === 'let') checkType(s.t, s.line);
      if (s.e) scanExpr(s.e);
      if (s.c) scanExpr(s.c);
      if (s.from) scanExpr(s.from);
      if (s.to) scanExpr(s.to);
      if (s.k === 'match') s.arms.forEach(a => scanStmts(a.body));
      if (s.body) scanStmts(s.body);
      if (s.a) scanStmts(s.a);
      if (s.b) scanStmts(s.b);
    }
  }
  if (generics && generics.size && [...generics.values()].some(g => ![...fns.keys()].some(k => k.startsWith(g.name + '$')))) bad('an unused generic function', 0);
  for (const d of fns.values()) {
    checkType(d.ret, d.line);
    for (const p of d.params) checkType(p.t, d.line);
    scanStmts(d.body);
  }
  let frameTarget = null;
  const scanFrames = (e) => {
    if (!e || typeof e !== 'object') return;
    if (e.k === 'call' && e.name === 'frame' && e.args && e.args[0] && e.args[0].k === 'id') {
      if (frameTarget && frameTarget !== e.args[0].name) bad('a second frame() loop', e.line);
      frameTarget = e.args[0].name;
    }
    for (const k of ['e', 'l', 'r', 'i']) if (e[k]) scanFrames(e[k]);
    if (e.args) e.args.forEach(scanFrames);
  };
  for (const d of fns.values()) d.body.forEach(x => { scanFrames(x); if (x.body) x.body.forEach(scanFrames); });
  prog.stmts.forEach(scanFrames);
  scanStmts(prog.stmts);
  for (const s of prog.stmts) if (s.k === 'let') checkType(s.t, s.line);

  L('(module');
  L('  (import "env" "put_str" (func $put_str (param i32)))');
  L('  (import "env" "put_i64" (func $put_i64 (param i64)))');
  L('  (import "env" "put_f64" (func $put_f64 (param f64)))');
  L('  (import "env" "put_bool" (func $put_bool (param i32)))');
  L('  (import "env" "put_sp" (func $put_sp))');
  L('  (import "env" "put_nl" (func $put_nl))');
  L('  (import "env" "flush" (func $flush))');
  L('  (import "env" "fail" (func $fail (param i32 i32 i32)))');
  L('  (import "env" "failstr" (func $failstr (param i32 i32)))');
  for (const m of ['sin', 'cos', 'tan', 'asin', 'acos', 'exp', 'log', 'pow', 'atan2', 'floor', 'ceil', 'round']) {
    const two = m === 'pow' || m === 'atan2';
    L(`  (import "env" "${m}" (func $${m} (param f64${two ? ' f64' : ''}) (result f64)))`);
  }
  L('  (import "env" "fmt_i64" (func $fmt_i64 (param i64) (result i32)))');
  L('  (import "env" "fmt_f64" (func $fmt_f64 (param f64) (result i32)))');
  L('  (import "env" "fmt_bool" (func $fmt_bool (param i32) (result i32)))');
  L('  (import "env" "cat" (func $cat (param i32) (param i32) (result i32)))');
  L('  (import "env" "streq" (func $streq (param i32) (param i32) (result i32)))');
  L('  (import "env" "strcmp" (func $strcmp (param i32) (param i32) (result i32)))');
  L('  (import "env" "substr" (func $substr (param i32) (param i64) (param i64) (result i32)))');
  L('  (import "env" "parse_i" (func $parse_i (param i32) (result i64)))');
  L('  (import "env" "parse_f" (func $parse_f (param i32) (result f64)))');
  L('  (import "env" "fmt" (func $fmt (param f64) (param i64) (result i32)))');
  L('  (import "env" "slen" (func $slen (param i32) (result i32)))');
  L('  (import "env" "alloc" (func $alloc (param i32) (result i32)))');
  L('  (import "env" "arr_push" (func $arr_push (param i32) (param i64) (result i32)))');
  L('  (import "env" "arr_pop" (func $arr_pop (param i32) (result i64)))');
  L('  (import "env" "map_new" (func $map_new (result i32)))');
  L('  (import "env" "map_set_s" (func $map_set_s (param i32) (param i32) (param i64)))');
  L('  (import "env" "map_set_i" (func $map_set_i (param i32) (param i64) (param i64)))');
  L('  (import "env" "map_get_s" (func $map_get_s (param i32) (param i32) (result i64)))');
  L('  (import "env" "map_get_i" (func $map_get_i (param i32) (param i64) (result i64)))');
  L('  (import "env" "map_has_s" (func $map_has_s (param i32) (param i32) (result i32)))');
  L('  (import "env" "map_has_i" (func $map_has_i (param i32) (param i64) (result i32)))');
  L('  (import "env" "map_del_s" (func $map_del_s (param i32) (param i32)))');
  L('  (import "env" "map_del_i" (func $map_del_i (param i32) (param i64)))');
  L('  (import "env" "map_len" (func $map_len (param i32) (result i32)))');
  L('  (import "env" "map_keys_s" (func $map_keys_s (param i32) (result i32)))');
  L('  (import "env" "map_keys_i" (func $map_keys_i (param i32) (result i32)))');
  L('  (import "env" "dom_text" (func $dom_text (param i32) (param i32)))');
  L('  (import "env" "download_text" (func $download_text (param i32) (param i32) (result i32)))');
  L('  (import "env" "download_bytes" (func $download_bytes (param i32) (param i32) (result i32)))');
  L('  (import "env" "dom_value" (func $dom_value (param i32) (result i32)))');
  L('  (import "env" "clock" (func $clock (result f64)))');
  L('  (import "env" "random" (func $random (result f64)))');
  // ---- the web canvas, as imports the browser host answers, only for a program
  // that draws: a program without a canvas must not require these
  if (usesCanvas) {
  L('  (import "env" "canvas" (func $canvas (param f64) (param f64)))');
  L('  (import "env" "clear" (func $clear))');
  L('  (import "env" "fill" (func $fill (param i32)))');
  L('  (import "env" "rgb" (func $rgb (param f64) (param f64) (param f64) (result i32)))');
  L('  (import "env" "rect" (func $rect (param f64) (param f64) (param f64) (param f64)))');
  L('  (import "env" "circle" (func $circle (param f64) (param f64) (param f64)))');
  L('  (import "env" "line" (func $line (param f64) (param f64) (param f64) (param f64)))');
  L('  (import "env" "text" (func $text (param i32) (param f64) (param f64)))');
  L('  (import "env" "key" (func $key (param i32) (result i32)))');
  L('  (import "env" "mouse_x" (func $mouse_x (result f64)))');
  L('  (import "env" "mouse_y" (func $mouse_y (result f64)))');
  L('  (import "env" "mouse_clicked" (func $mouse_clicked (result i32)))');
  L('  (import "env" "text_width" (func $text_width (param i32) (result f64)))');
  L('  (import "env" "rect_outline" (func $rect_outline (param f64) (param f64) (param f64) (param f64) (param f64)))');
  L('  (import "env" "text_size" (func $text_size (param f64)))');
  L('  (import "env" "key_pressed" (func $key_pressed (param i32) (result i32)))');
  L('  (import "env" "text_input" (func $text_input (result i32)))');
  L('  (import "env" "text_set" (func $text_set (param i32)))');
  L('  (import "env" "text_clear" (func $text_clear))');
  L('  (import "env" "text_height" (func $text_height (result f64)))');
  L('  (import "env" "font" (func $font (param i32)))');
  L('  (import "env" "frame_start" (func $frame_start))');
  }
  L('  (memory (export "memory") 4)');

  // one call type per shape, environment first, then the table of wrappers
  const fvNames = [...usedFnVals].filter(n => fns.has(n)).sort();
  const fvIndex = new Map(fvNames.map((n, i) => [n, i + 1]));
  sigOrder.forEach((sig, i) => {
    const ps = ['i32', ...sig.params.map(p => W(p))].map(w => `(param ${w})`).join(' ');
    L(`  (type $s${i} (func ${ps}${sig.ret !== 'void' ? ` (result ${W(sig.ret)})` : ''}))`);
  });
  // a top-level mutable that a closure captures has to live in a box as well
  for (const rec of (info.closures || [])) for (const c of rec.captures) if (c.mut && info.globals.has(c.n)) globalBoxed.add(c.n);
  const closureRecs = info.closures || [];
  const closureIndex = new Map(closureRecs.map((r, i) => [r, fvNames.length + 1 + i]));
  const tableEntries = [...fvNames.map(n => '$fv_' + mangle(n)), ...closureRecs.map(r => '$' + mangle(r.name))];
  if (tableEntries.length) {
    L(`  (table $fv ${tableEntries.length + 1} funcref)`);
    L(`  (elem (i32.const 1) ${tableEntries.join(' ')})`);
  }
  for (const n of fvNames) {
    const d = fns.get(n);
    const ps = ['(param $env i32)', ...d.params.map((p, i) => `(param $a${i} ${W(p.t)})`)].join(' ');
    L(`  (func $fv_${mangle(n)} ${ps}${d.ret !== 'void' ? ` (result ${W(d.ret)})` : ''}`);
    L(`    (call $${mangle(n)} ${d.params.map((p, i) => `(local.get $a${i})`).join(' ')})`);
    L('  )');
  }

  // globals
  const gnames = new Map();
  for (const [n, v] of info.globals) {
    checkType(v.t, 0);
    globalType.set(n, v.t);
    const wt = globalBoxed.has(n) ? 'i32' : W(v.t);
    L(`  (global $${mangle(n)} (mut ${wt}) (${wt}.const 0))`);
    gnames.set(n, mangle(n));
  }
  // the line the program is on, and which module it belongs to (an offset into
  // linear memory of that module's name, or -1 for the program itself). A trap
  // carries no message, so the host reads these two after the trap and says
  // where it happened instead of printing a bare "index out of bounds".
  L('  (global $aline (mut i32) (i32.const 0))');
  L('  (global $afl (mut i32) (i32.const -1))');

  // helpers
  L('  (func $div_i64 (param $a i64) (param $b i64) (result i64)');
  L('    (if (i64.eqz (local.get $b)) (then (call $fail (i32.const 0) (i32.const 0) (i32.const 0))))');
  L('    (i64.div_s (local.get $a) (local.get $b)))');
  L('  (func $mod_i64 (param $a i64) (param $b i64) (result i64)');
  L('    (if (i64.eqz (local.get $b)) (then (call $fail (i32.const 1) (i32.const 0) (i32.const 0))))');
  L('    (i64.rem_s (local.get $a) (local.get $b)))');

  // ---- memory helpers: every value sits in an 8-byte slot
  function slot(t) {
    if (t === 'float') return { l: 'f64.load', s: 'f64.store' };
    if (t === 'bool') return { l: 'i32.load8_u', s: 'i32.store8' };
    if (t === 'int') return { l: 'i64.load', s: 'i64.store' };
    return { l: 'i32.load', s: 'i32.store' };
  }
  const ld = (addr, t) => `(${slot(t).l} ${addr})`;
  const sto = (addr, val, t) => `(${slot(t).s} ${addr} ${val})`;
  const off = (base, o) => o ? `(i32.add ${base} (i32.const ${o}))` : base;
  // header: [length i32][capacity i32][elements pointer i32][pad i32]. The
  // header address is the array's identity and never changes; growth rewrites
  // the pointer inside it, so a callee that grows an array argument is visible
  // to the caller (arrays are passed by value, the header is what is copied).
  const elemAddr = (base, ix) => `(i32.add (i32.load offset=8 ${base}) (i32.wrap_i64 (i64.mul ${ix} (i64.const 8))))`;
  const boundsChk = (base, ix) => `(if (i32.or (i64.lt_s ${ix} (i64.const 0)) (i64.ge_s ${ix} (i64.extend_i32_s (i32.load ${base})))) (then (call $fail (i32.const 90) (i32.wrap_i64 ${ix}) (i32.load ${base}))))`;
  function addrOf(tg) {
    if (tg.k === 'fld') {
      const d = structs.get(tg.e.t); const i = d.fields.findIndex(x => x.n === tg.name);
      if (i < 0) bad(`field '${tg.name}'`, tg.line);
      return { pre: '', addr: off(ex(tg.e), 8 * i), t: d.fields[i].t };
    }
    if (tg.k === 'idx') {
      const a = T('i32'), ix = T('i64');
      const pre = `(local.set $${a} ${ex(tg.e)})(local.set $${ix} ${ex(tg.i)})${boundsChk(`(local.get $${a})`, `(local.get $${ix})`)}`;
      return { pre, addr: elemAddr(`(local.get $${a})`, `(local.get $${ix})`), t: elOf(tg.e.t) };
    }
    return null;
  }
  function bitsOf(e, t) {
    const w = W(t);
    const v = ex(e);
    if (w === 'i64') return co(e, 'i64');
    if (w === 'f64') return `(i64.reinterpret_f64 ${v})`;
    return `(i64.extend_i32_u ${v})`;
  }
  function fromBits(expr, t) {
    const w = W(t);
    if (w === 'i64') return expr;
    if (w === 'f64') return `(f64.reinterpret_i64 ${expr})`;
    return `(i32.wrap_i64 ${expr})`;
  }

  // ---- expressions
  function ex(e) {
    switch (e.k) {
      case 'num': return e.t === 'float' ? `(f64.const ${Number.isInteger(e.v) ? e.v + '.0' : e.v})` : `(i64.const ${e.v})`;
      case 'bool': return `(i32.const ${e.v ? 1 : 0})`;
      case 'strlit': return `(i32.const ${intern(e.v)})`;
      case 'id': {
        if (e.fnref && fvIndex.has(e.fnref)) {
          const t = T('i32');
          return `(block (result i32) (local.set $${t} (call $alloc (i32.const 16)))`
            + ` (i32.store (local.get $${t}) (i32.const ${fvIndex.get(e.fnref)}))`
            + ` (i32.store ${off(`(local.get $${t})`, 4)} (i32.const 0)) (local.get $${t}))`;
        }
        return localRef(e.name, e.line);
      }
      case 'un': return e.op === '-' ? (e.e.t === 'float' ? `(f64.neg ${ex(e.e)})` : `(i64.sub (i64.const 0) ${ex(e.e)})`) : `(i32.eqz ${ex(e.e)})`;
      case 'bin': return bin(e);
      case 'mcall': {
        const d = e.implFn;
        return `(call $${mangle(d.selfType + '_' + e.name)} ${[e.e, ...e.args].map((a, i) => co(a, W(d.params[i].t))).join(' ')})`;
      }
      case 'call': return call(e);
      case 'arr': {
        const el = elOf(e.t), t = T('i32');
        return `(block (result i32) (local.set $${t} (call $alloc (i32.const ${16 + 8 * e.items.length})))`
          + ` (i32.store (local.get $${t}) (i32.const ${e.items.length}))`
          + ` (i32.store ${off(`(local.get $${t})`, 4)} (i32.const ${e.items.length}))`
          + ` (i32.store ${off(`(local.get $${t})`, 8)} (i32.add (local.get $${t}) (i32.const 16)))`
          + e.items.map((it, i) => ` ${sto(off(`(local.get $${t})`, 16 + 8 * i), co(it, W(el)), el)}`).join('')
          + ` (local.get $${t}))`;
      }
      case 'slit': {
        const d = structs.get(e.name), t = T('i32');
        return `(block (result i32) (local.set $${t} (call $alloc (i32.const ${8 * d.fields.length})))`
          + e.fields.map(f => { const i = d.fields.findIndex(x => x.n === f.n); return i < 0 ? '' : ` ${sto(off(`(local.get $${t})`, 8 * i), co(f.e, W(d.fields[i].t)), d.fields[i].t)}`; }).join('')
          + ` (local.get $${t}))`;
      }
      case 'closure': {
        const rec = e.rec, idx = closureIndex.get(rec);
        if (idx === undefined) bad('this closure', e.line);
        const envp = T('i32'), cell = T('i32'), n = rec.captures.length;
        let code = `(block (result i32) (local.set $${envp} (call $alloc (i32.const ${Math.max(8, 8 * n)})))`;
        rec.captures.forEach((c, i) => {
          const at = off(`(local.get $${envp})`, 8 * i);
          code += c.mut ? ` (i32.store ${at} ${boxAddr(c.n, e.line)})` : ` (${slot(c.t).s} ${at} ${localRef(c.n, e.line)})`;
        });
        code += ` (local.set $${cell} (call $alloc (i32.const 16))) (i32.store (local.get $${cell}) (i32.const ${idx}))`
          + ` (i32.store ${off(`(local.get $${cell})`, 4)} (local.get $${envp})) (local.get $${cell}))`;
        return code;
      }
      case 'fld': { const a = addrOf(e); return ld(a.addr, a.t); }
      case 'idx': {
        const el = elOf(e.e.t), wt = W(el), a = T('i32'), ix = T('i64');
        return `(block (result ${wt}) (local.set $${a} ${ex(e.e)}) (local.set $${ix} ${ex(e.i)}) ${boundsChk(`(local.get $${a})`, `(local.get $${ix})`)} ${ld(elemAddr(`(local.get $${a})`, `(local.get $${ix})`), el)})`;
      }
      case 'ctor': case 'evariant': {
        const ed = enums.get(e.en), args = e.args || [], t = T('i32');
        const flds = ed.variants[e.vi].fields;
        return `(block (result i32) (local.set $${t} (call $alloc (i32.const ${8 + 8 * args.length}))) (i32.store (local.get $${t}) (i32.const ${e.vi}))`
          + args.map((x, i) => ` ${sto(off(`(local.get $${t})`, 8 + 8 * i), co(x, W(flds[i].t)), flds[i].t)}`).join('')
          + ` (local.get $${t}))`;
      }
    }
    bad(`expression '${e.k}'`, e.line);
  }
  function co(e, want) {
    const v = ex(e);
    if (want === 'f64' && e.t === 'int') return `(f64.convert_i64_s ${v})`;
    return v;
  }
  function bin(e) {
    const num0 = e.l.t === 'float' || e.r.t === 'float' ? 'f64' : 'i64';
    const l = co(e.l, num0), r = co(e.r, num0), op = e.op, t = e.t;
    const num = num0;
    if (op === '&&') return `(i32.and ${l} ${r})`;
    if (op === '||') return `(i32.or ${l} ${r})`;
    if (e.l.t === 'str' && op === '+') return `(call $cat ${l} ${r})`;
    if (e.l.t === 'str' && (op === '==' || op === '!=')) return op === '==' ? `(call $streq ${l} ${r})` : `(i32.eqz (call $streq ${l} ${r}))`;
    if (e.l.t === 'str') {
      const c = { '<': 'lt_s', '>': 'gt_s', '<=': 'le_s', '>=': 'ge_s' }[op];
      if (c) return `(i32.${c} (call $strcmp ${l} ${r}) (i32.const 0))`;
    }
    if (e.l.t === 'bool' && (op === '==' || op === '!=')) return `(i32.${op === '==' ? 'eq' : 'ne'} ${l} ${r})`;
    if (num === 'f64') {
      const m = { '+': 'add', '-': 'sub', '*': 'mul', '/': 'div' }[op];
      if (m) return `(f64.${m} ${l} ${r})`;
      const c = { '==': 'eq', '!=': 'ne', '<': 'lt', '>': 'gt', '<=': 'le', '>=': 'ge' }[op];
      if (c) return `(f64.${c} ${l} ${r})`;
    } else {
      if (op === '/') return `(call $div_i64 ${l} ${r})`;
      if (op === '%') return `(call $mod_i64 ${l} ${r})`;
      const m = { '+': 'add', '-': 'sub', '*': 'mul' }[op];
      if (m) return `(i64.${m} ${l} ${r})`;
      const c = { '==': 'eq', '!=': 'ne', '<': 'lt_s', '>': 'gt_s', '<=': 'le_s', '>=': 'ge_s' }[op];
      if (c) return `(i64.${c} ${l} ${r})`;
    }
    bad(`operator '${op}'`, e.line);
  }
  function call(e) {
    if (e.thru) {
      const sig = e.sig, ty = sigType(sig), cell = T('i32');
      const args = e.args.map((a, i) => co(a, W(sig.params[i]))).join(' ');
      const body = `(local.set $${cell} ${localRef(e.name, e.line)})`
        + ` (call_indirect (type ${ty}) (i32.load ${off(`(local.get $${cell})`, 4)})${args ? ' ' + args : ''} (i32.load (local.get $${cell})))`;
      return sig.ret === 'void' ? `(block ${body})` : `(block (result ${W(sig.ret)}) ${body})`;
    }
    if (e.user) {
      const d = fns.get(e.name);
      return `(call $${mangle(e.name)} ${e.args.map((a, i) => d ? co(a, W(d.params[i].t)) : ex(a)).join(' ')})`;
    }
    if (e.name === 'frame') return '(call $frame_start)';
    const A = e.args.map(ex);
    switch (e.name) {
      case 'print': return '(call $put_nl)';
      case 'band': return `(i64.and ${A[0]} ${A[1]})`;
      case 'bor': return `(i64.or ${A[0]} ${A[1]})`;
      case 'bxor': return `(i64.xor ${A[0]} ${A[1]})`;
      case 'shl': return `(i64.shl ${A[0]} ${A[1]})`;
      case 'shr': return `(i64.shr_u ${A[0]} ${A[1]})`;
      case 'sqrt': return `(f64.sqrt ${co(e.args[0], 'f64')})`;
      case 'sin': case 'cos': case 'tan': case 'asin': case 'acos':
      case 'floor': case 'ceil': case 'round': case 'exp': case 'log': return `(call $${e.name} ${co(e.args[0], 'f64')})`;
      case 'pow': case 'atan2': return `(call $${e.name} ${co(e.args[0], 'f64')} ${co(e.args[1], 'f64')})`;
      case 'fmt': return `(call $fmt ${A[0]} ${A[1]})`;
      case 'len': return e.args[0].t === 'str' ? `(i64.extend_i32_s (call $slen ${A[0]}))` : isMap(e.args[0].t) ? `(i64.extend_i32_s (call $map_len ${A[0]}))` : `(i64.extend_i32_s (i32.load ${A[0]}))`;
      case 'map_new': return '(call $map_new)';
      case 'map_set': {
        const [k, v] = mapKV(e.args[0].t);
        const kn = k === 'str' ? 's' : 'i';
        return `(call $map_set_${kn} ${A[0]} ${A[1]} ${bitsOf(e.args[2], v)})`;
      }
      case 'map_get': {
        const [k, v] = mapKV(e.args[0].t);
        const kn = k === 'str' ? 's' : 'i';
        return fromBits(`(call $map_get_${kn} ${A[0]} ${A[1]})`, v);
      }
      case 'map_has': {
        const [k] = mapKV(e.args[0].t);
        return `(call $map_has_${k === 'str' ? 's' : 'i'} ${A[0]} ${A[1]})`;
      }
      case 'map_del': {
        const [k] = mapKV(e.args[0].t);
        return `(call $map_del_${k === 'str' ? 's' : 'i'} ${A[0]} ${A[1]})`;
      }
      case 'map_keys': {
        const [k] = mapKV(e.args[0].t);
        return `(call $map_keys_${k === 'str' ? 's' : 'i'} ${A[0]})`;
      }
      case 'pop': {
        const el = elOf(e.args[0].t);
        return fromBits(`(call $arr_pop ${A[0]})`, el);
      }
      case 'push': bad('push used as a value (it must be a statement)', e.line); break;
      case 'substr': return `(call $substr ${A[0]} ${A[1]} ${A[2]})`;
      case 'dom_text': return `(call $dom_text ${A[0]} ${A[1]})`;
      case 'download_text': return `(call $download_text ${A[0]} ${A[1]})`;
      case 'download_bytes': return `(call $download_bytes ${A[0]} ${A[1]})`;
      case 'dom_value': return `(call $dom_value ${A[0]})`;
      case 'int': {
        const t = e.args[0].t;
        if (t === 'str') return `(call $parse_i ${A[0]})`;
        if (t === 'float') return `(i64.trunc_f64_s ${A[0]})`;
        if (t === 'bool') return `(i64.extend_i32_u ${A[0]})`;
        return A[0];
      }
      case 'float': {
        const t = e.args[0].t;
        if (t === 'str') return `(call $parse_f ${A[0]})`;
        if (t === 'int') return `(f64.convert_i64_s ${A[0]})`;
        return A[0];
      }
      case 'str': {
        const t = e.args[0].t;
        return t === 'str' ? A[0] : t === 'int' ? `(call $fmt_i64 ${A[0]})` : t === 'float' ? `(call $fmt_f64 ${A[0]})` : `(call $fmt_bool ${A[0]})`;
      }
      case 'abs': return e.args[0].t === 'float' ? `(f64.abs ${A[0]})` : `(select (i64.sub (i64.const 0) ${A[0]}) ${A[0]} (i64.lt_s ${A[0]} (i64.const 0)))`;
      case 'min': case 'max': {
        const f = e.t === 'float';
        const x = co(e.args[0], f ? 'f64' : 'i64'), y = co(e.args[1], f ? 'f64' : 'i64');
        const cmp = f ? `(f64.${e.name === 'min' ? 'lt' : 'gt'} ${x} ${y})` : `(i64.${e.name === 'min' ? 'lt_s' : 'gt_s'} ${x} ${y})`;
        return `(select ${x} ${y} ${cmp})`;
      }
      case 'canvas': return `(call $canvas ${co(e.args[0], 'f64')} ${co(e.args[1], 'f64')})`;
      case 'clear': return '(call $clear)';
      case 'fill': return `(call $fill ${A[0]})`;
      case 'rgb': return `(call $rgb ${co(e.args[0], 'f64')} ${co(e.args[1], 'f64')} ${co(e.args[2], 'f64')})`;
      case 'rect': return `(call $rect ${co(e.args[0], 'f64')} ${co(e.args[1], 'f64')} ${co(e.args[2], 'f64')} ${co(e.args[3], 'f64')})`;
      case 'circle': return `(call $circle ${co(e.args[0], 'f64')} ${co(e.args[1], 'f64')} ${co(e.args[2], 'f64')})`;
      case 'line': return `(call $line ${co(e.args[0], 'f64')} ${co(e.args[1], 'f64')} ${co(e.args[2], 'f64')} ${co(e.args[3], 'f64')})`;
      case 'text': return `(call $text ${A[0]} ${co(e.args[1], 'f64')} ${co(e.args[2], 'f64')})`;
      case 'key': return `(call $key ${A[0]})`;
      case 'mouse_x': return '(call $mouse_x)';
      case 'mouse_y': return '(call $mouse_y)';
      case 'mouse_clicked': return '(call $mouse_clicked)';
      case 'text_size': return `(call $text_size ${co(e.args[0], 'f64')})`;
      case 'key_pressed': return `(call $key_pressed ${A[0]})`;
      case 'text_input': return '(call $text_input)';
      case 'text_set': return `(call $text_set ${A[0]})`;
      case 'text_clear': return '(call $text_clear)';
      case 'text_height': return '(call $text_height)';
      case 'font': return `(call $font ${A[0]})`;
      case 'text_width': return `(call $text_width ${A[0]})`;
      case 'rect_outline': return `(call $rect_outline ${co(e.args[0], 'f64')} ${co(e.args[1], 'f64')} ${co(e.args[2], 'f64')} ${co(e.args[3], 'f64')} ${co(e.args[4], 'f64')})`;
      case 'frame': return '(call $frame_start)';
      case 'clock': return '(call $clock)';
      case 'random': return '(call $random)';
      // exit codes are offset so that a program's own code can never be
      // confused with the runtime's internal ones (0 div, 1 mod, 2 assert, 90 index)
      case 'exit': return `(call $fail (i32.add (i32.wrap_i64 ${A[0]}) (i32.const 1000)) (i32.const 0) (i32.const 0))`;
      // the message is part of assert: native and JS print it, so wasm does too
      case 'assert': return `(if (i32.eqz ${A[0]}) (then ${A[1] ? `(call $failstr (i32.const 2) ${A[1]})` : '(call $fail (i32.const 2) (i32.const 0) (i32.const 0))'}))`;
    }
    bad(`${e.name}()`, e.line);
  }
  function printOf(a) {
    const v = ex(a);
    return a.t === 'str' ? `(call $put_str ${v})` : a.t === 'int' ? `(call $put_i64 ${v})` : a.t === 'float' ? `(call $put_f64 ${v})` : `(call $put_bool ${v})`;
  }

  // ---- locals and scopes
  let scopes = [];
  function scopeFor(list) {
    const m = new Map();
    for (const x of list) {
      if (x.k === 'let' && x._loc) m.set(x.name, x._loc);
      if ((x.k === 'forr' || x.k === 'fore') && x._loc) m.set(x.v, x._loc);
    }
    return m;
  }
  const declOf = (stm) => stm._loc || scopes[0].get(stm.k === 'let' ? stm.name : stm.v);
  function localRef(n, line) {
    const bx = boxedRef(n);
    if (bx) return `(${bx.l} ${bx.addr})`;
    for (let i = scopes.length - 1; i >= 0; i--) if (scopes[i].has(n)) return `(local.get $${scopes[i].get(n)})`;
    if (gnames.has(n)) return `(global.get $${gnames.get(n)})`;
    throw new Error(`wasm backend: unknown name '${n}' (line ${line})`);
  }
  function collectLocals(list, acc) {
    for (const s of list) {
      if (s.k === 'let') acc.push({ n: s.name, t: s.t });
      if (s.k === 'forr') { acc.push({ n: s.v, t: 'int' }); collectLocals(s.body, acc); }
      if (s.k === 'fore') { acc.push({ n: s.v, t: elOf(s.e.t) }); collectLocals(s.body, acc); }
      if (s.k === 'match') s.arms.forEach(a => { if (!a.wild) a.binds.forEach((b, i) => acc.push({ n: b, t: s.enum.variants[a.vi].fields[i].t })); collectLocals(a.body, acc); });
      if (s.body) collectLocals(s.body, acc);
      if (s.a) collectLocals(s.a, acc);
      if (s.b) collectLocals(s.b, acc);
    }
  }
  let tmpN = 0;
  let curFlOff = -1;
  const st = (s, ind) => {
    const I = '  '.repeat(ind);
    if (s.line) { L(`${I}(global.set $aline (i32.const ${s.line}))`); L(`${I}(global.set $afl (i32.const ${curFlOff}))`); }
    switch (s.k) {
      case 'let': {
        const bt = boxedTypeOf(s.name);
        if (bt) {
          const isGlobal = !s._loc && gnames.has(s.name);
          const where = isGlobal ? `(global.set $${gnames.get(s.name)} (call $alloc (i32.const 8)))` : `(local.set $${declOf(s)} (call $alloc (i32.const 8)))`;
          const boxp = isGlobal ? `(global.get $${gnames.get(s.name)})` : `(local.get $${declOf(s)})`;
          L(`${I}${where}`);
          L(`${I}(${slot(bt).s} ${boxp} ${co(s.e, W(bt))})`);
          break;
        }
        // a top-level binding is a wasm global (functions read it through
        // gnames), so main must store into the global, not into a local
        if (!s._loc && gnames.has(s.name)) {
          L(`${I}(global.set $${gnames.get(s.name)} ${co(s.e, W(s.t))})`);
          break;
        }
        const ln = declOf(s);
        L(`${I}(local.set $${ln} ${co(s.e, W(s.t))})`);
        break;
      }
      case 'assign': {
        const agg = addrOf(s.target);
        if (agg) {
          const t = agg.t, wt = W(t);
          const cur = ld(agg.addr, t);
          let val;
          if (s.op === '=') val = co(s.e, wt);
          else {
            const m = { '+=': 'add', '-=': 'sub', '*=': 'mul' }[s.op];
            if (m) val = `(${wt}.${m} ${cur} ${co(s.e, wt)})`;
            else if (s.op === '/=') val = wt === 'f64' ? `(f64.div ${cur} ${co(s.e, 'f64')})` : `(call $div_i64 ${cur} ${co(s.e, 'i64')})`;
            else if (s.op === '%=') val = `(call $mod_i64 ${cur} ${co(s.e, 'i64')})`;
            else bad(`assignment '${s.op}'`, s.line);
          }
          L(`${I}${agg.pre}${sto(agg.addr, val, t)}`);
          break;
        }
        if (s.target.k === 'id') {
          const bx = boxedRef(s.target.name);
          if (bx) {
            const cur = `(${bx.l} ${bx.addr})`;
            let val;
            if (s.op === '=') val = co(s.e, W(bx.t));
            else if (bx.t === 'str' && s.op === '+=') val = `(call $cat ${cur} ${co(s.e, 'i32')})`;
            else {
              const mm = { '+=': 'add', '-=': 'sub', '*=': 'mul' }[s.op];
              if (mm) val = `(${W(bx.t)}.${mm} ${cur} ${co(s.e, W(bx.t))})`;
              else if (s.op === '/=') val = W(bx.t) === 'f64' ? `(f64.div ${cur} ${co(s.e, 'f64')})` : `(call $div_i64 ${cur} ${co(s.e, 'i64')})`;
              else if (s.op === '%=') val = `(call $mod_i64 ${cur} ${co(s.e, 'i64')})`;
              else bad(`assignment '${s.op}'`, s.line);
            }
            L(`${I}(${bx.s} ${bx.addr} ${val})`);
            break;
          }
        }
        const v = ex(s.target);
        const val = co(s.e, W(s.target.t));
        const t = s.target.t;
        const op = s.op;
        if (op === '=') { L(`${I}(${setOf(v)} ${val})`); break; }
        if (t === 'str') {
          if (op === '+=') { L(`${I}(${setOf(v)} (call $cat ${v} ${val}))`); break; }
          bad(`string assignment '${op}'`, s.line);
        }
        const m = { '+=': 'add', '-=': 'sub', '*=': 'mul' }[op];
        if (m) { L(`${I}(${setOf(v)} (${t === 'float' ? 'f64' : 'i64'}.${m} ${v} ${val}))`); break; }
        if (op === '/=') { L(`${I}(${setOf(v)} ${t === 'float' ? `(f64.div ${v} ${val})` : `(call $div_i64 ${v} ${val})`})`); break; }
        if (op === '%=') { L(`${I}(${setOf(v)} (call $mod_i64 ${v} ${val}))`); break; }
        bad(`assignment '${op}'`, s.line);
      }
      case 'if': {
        L(`${I}(if ${ex(s.c)}`);
        L(`${I}  (then`);
        scopes.push(scopeFor(s.a)); s.a.forEach(x => st(x, ind + 2)); scopes.pop();
        L(`${I}  )`);
        if (s.b) { L(`${I}  (else`); scopes.push(scopeFor(s.b)); s.b.forEach(x => st(x, ind + 2)); scopes.pop(); L(`${I}  )`); }
        L(`${I})`);
        break;
      }
      case 'while': {
        const brk = `brk${tmpN++}`, cont = `cont${tmpN++}`;
        L(`${I}(block $${brk}`);
        L(`${I}  (loop $${cont}`);
        L(`${I}    (br_if $${brk} (i32.eqz ${ex(s.c)}))`);
        brkStack.push([brk, cont]);
        scopes.push(scopeFor(s.body)); s.body.forEach(x => st(x, ind + 2)); scopes.pop();
        brkStack.pop();
        L(`${I}    (br $${cont})`);
        L(`${I}  )`);
        L(`${I})`);
        break;
      }
      case 'forr': {
        const brk = `brk${tmpN++}`, cont = `cont${tmpN++}`, endv = s._end || `e${tmpN++}`;
        const ln = declOf(s);
        L(`${I}(local.set $${ln} ${ex(s.from)})`);
        L(`${I}(local.set $${endv} ${ex(s.to)})`);
        L(`${I}(block $${brk}`);
        const contb = `contb${tmpN++}`;
        L(`${I}  (loop $${cont}`);
        L(`${I}    (br_if $${brk} (i64.ge_s (local.get $${ln}) (local.get $${endv})))`);
        L(`${I}    (block $${contb}`);
        brkStack.push([brk, contb]);
        const fsc = scopeFor(s.body); fsc.set(s.v, ln);
        scopes.push(fsc); s.body.forEach(x => st(x, ind + 3)); scopes.pop();
        brkStack.pop();
        L(`${I}    )`);
        L(`${I}    (local.set $${ln} (i64.add (local.get $${ln}) (i64.const 1)))`);
        L(`${I}    (br $${cont})`);
        L(`${I}  )`);
        L(`${I})`);
        break;
      }
      case 'fore': {
        const el = elOf(s.e.t), a = T('i32'), ix = T('i64');
        const ln = declOf(s);
        const brk = `brk${tmpN++}`, cont = `cont${tmpN++}`, contb = `contb${tmpN++}`;
        L(`${I}(block $${brk}`);
        L(`${I}  (local.set $${a} ${ex(s.e)})`);
        L(`${I}  (local.set $${ix} (i64.const 0))`);
        L(`${I}  (loop $${cont}`);
        L(`${I}    (br_if $${brk} (i64.ge_s (local.get $${ix}) (i64.extend_i32_s (i32.load (local.get $${a})))))`);
        L(`${I}    (local.set $${ln} ${ld(elemAddr(`(local.get $${a})`, `(local.get $${ix})`), el)})`);
        L(`${I}    (block $${contb}`);
        const rsc = scopeFor(s.body); rsc.set(s.v, ln);
        brkStack.push([brk, contb]); scopes.push(rsc); s.body.forEach(x => st(x, ind + 3)); scopes.pop(); brkStack.pop();
        L(`${I}    )`);
        L(`${I}    (local.set $${ix} (i64.add (local.get $${ix}) (i64.const 1)))`);
        L(`${I}    (br $${cont})`);
        L(`${I}  )`);
        L(`${I})`);
        break;
      }
      case 'match': {
        const m = T('i32');
        const arm = (k, d) => {
          if (k >= s.arms.length) return;
          const A = s.arms[k], J = '  '.repeat(d);
          if (A.wild) { scopes.push(scopeFor(A.body)); A.body.forEach(x => st(x, d)); scopes.pop(); return; }
          const flds = s.enum.variants[A.vi].fields;
          L(`${J}(if (i32.eq (i32.load (local.get $${m})) (i32.const ${A.vi})) (then`);
          A.binds.forEach((b, i) => L(`${J}  (local.set $${scopes[0].get(b)} ${ld(off(`(local.get $${m})`, 8 + 8 * i), flds[i].t)})`));
          // the arm body is a scope of its own. Without it a `var` declared in
          // the arm is written to the binder's local when the two share a name:
          // `JVal.Num(n)` binds a float and the arm's `var n: int` was emitted
          // into the float slot, and the module died at instantiation on
          // i64.add over an f64 local.
          scopes.push(scopeFor(A.body));
          A.body.forEach(x => st(x, d + 1));
          scopes.pop();
          L(`${J})`);
          if (k + 1 < s.arms.length) { L(`${J}(else`); arm(k + 1, d + 1); L(`${J})`); }
          L(`${J})`);
        };
        L(`${I}(local.set $${m} ${ex(s.e)})`);
        arm(0, ind);
        break;
      }
      case 'ret': L(`${I}(return${s.e ? ' ' + ex(s.e) : ''})`); break;
      case 'break': L(`${I}(br $${brkStack[brkStack.length - 1][0]})`); break;
      case 'continue': L(`${I}(br $${brkStack[brkStack.length - 1][1]})`); break;
      case 'expr':
        if (s.e.k === 'call' && s.e.name === 'push' && !s.e.user) {
          const tg = s.e.args[0];
          if (tg.k !== 'id') bad('push into anything but a variable', s.line);
          const el = elOf(tg.t), v = localRef(tg.name, s.line);
          L(`${I}(${setOf(v)} (call $arr_push ${v} ${bitsOf(s.e.args[1], el)}))`);
          break;
        }
        if (s.e.k === 'call' && s.e.name === 'print' && !s.e.user) {
          s.e.args.forEach((a, i) => { if (i) L(`${I}(call $put_sp)`); L(`${I}${printOf(a)}`); });
          L(`${I}(call $put_nl)`);
        } else if (s.e.t && s.e.t !== 'void') L(`${I}(drop ${ex(s.e)})`);
        else L(`${I}${ex(s.e)}`);
        break;
      default: bad(`statement '${s.k}'`, s.line);
    }
  };
  let brkStack = [];
  function setOf(v) {
    const m = /^\(local\.get \$(\w+)\)$/.exec(v);
    if (m) return `local.set $${m[1]}`;
    const g = /^\(global\.get \$(\w+)\)$/.exec(v);
    if (g) return `global.set $${g[1]}`;
    bad('this assignment target', 0);
  }

  // ---- functions
  const emitFn = (name, params, ret, body, extraLocals, opts = {}) => {
    const locals = [];
    collectLocals(body, locals);
    const used = new Set();
    scopes = [new Map()];
    const boxedNames = opts.boxed || new Set();
    const localType = new Map();
    curCaptures = opts.captures ? new Map(opts.captures.map((c, i) => [c.n, { off: 8 * i, mut: c.mut, t: c.t }])) : null;
    curBoxed = new Map();
    const paramDecl = [];
    if (opts.env) paramDecl.push('(param $env i32)');
    params.forEach(p => {
      localType.set(p.n, p.t);
      let ln = mangle(p.n);
      while (used.has(ln)) ln += '_';
      used.add(ln);
      scopes[0].set(p.n, ln);
      paramDecl.push(`(param $${ln} ${W(p.t)})`);
    });
    const localDecl = [];
    const seen = new Map();
    const declareAll = (list) => {
      for (const l of list) {
        let ln = mangle(l.n);
        while (used.has(ln)) ln += '_';
        used.add(ln);
        localDecl.push(`(local $${ln} ${W(l.t)})`);
        seen.set(l.n, ln);
      }
    };
    // two passes so shadowed names still get distinct slots
    const flat = [];
    const walk = list => {
      for (const s of list) {
        if (s.k === 'let' || s.k === 'forr') flat.push(s);
        if (s.k === 'fore') flat.push({ k: 'fore', v: s.v, t: elOf(s.e.t), ref: s });
        if (s.k === 'match') s.arms.forEach(a => { if (!a.wild) a.binds.forEach((b, i) => flat.push({ k: 'bind', name: b, t: s.enum.variants[a.vi].fields[i].t })); walk(a.body); });
        if (s.body) walk(s.body); if (s.a) walk(s.a); if (s.b) walk(s.b);
      }
    };
    walk(body);
    for (const s of flat) {
      if (s.k === 'forr') { let en = `e${used.size}`; while (used.has(en)) en += '_'; used.add(en); localDecl.push(`(local $${en} i64)`); s._end = en; }
      const nm = s.k === 'let' || s.k === 'bind' ? s.name : s.v;
      let ln = mangle(nm);
      while (used.has(ln)) ln += '_';
      used.add(ln);
      const lt = s.k === 'forr' ? 'int' : s.t;
      localType.set(nm, lt);
      localDecl.push(`(local $${ln} ${boxedNames.has(nm) ? 'i32' : W(lt)})`);
      s._loc = ln;
      if (s.ref) s.ref._loc = ln;
      if (!seen.has(nm)) seen.set(nm, ln);
    }
    for (const n of boxedNames) if (localType.has(n)) curBoxed.set(n, localType.get(n));
    for (const x of (typeof body !== 'undefined' ? body : prog.stmts)) if (x._loc) scopes[0].set(x.k === 'let' ? x.name : x.v, x._loc);
    for (const [n, ln] of seen) if (!scopes[0].has(n)) scopes[0].set(n, ln);
    temps = [];
    const prevOut = out; out = [];
    body.forEach(x => st(x, 2));
    const bodyLines = out; out = prevOut;
    const allLocals = localDecl.concat(temps.map(t => `(local $${t.n} ${t.wt})`));
    const exp = (name === 'main' || opts.closure) ? '' : ` (export "${name}")`;
    L(`  (func $${mangle(name)}${exp} ${paramDecl.join(' ')}${ret !== 'void' ? ` (result ${W(ret)})` : ''}`);
    if (allLocals.length) L(`    ${allLocals.join(' ')}`);
    bodyLines.forEach(l => L(l));
    L('  )');
    curBoxed = new Map(); curCaptures = null;
  };
  for (const d of implFns) { curFlOff = d._file ? intern(d._file) : -1; emitFn(d.selfType + '_' + d.name, d.params, d.ret, d.body, []); }
  for (const d of fns.values()) { curFlOff = d._file ? intern(d._file) : -1; emitFn(d.name, d.params, d.ret, d.body, [], { boxed: d.boxed }); }
  curFlOff = -1;
  for (const rec of closureRecs) emitFn(rec.name, rec.params, rec.ret, rec.body, [], { env: true, captures: rec.captures, boxed: rec.boxed, closure: true });
  // the frame loop: the host calls tick(dt) once per animation frame
  if (frameTarget) {
    L('  (func $tick (export "tick") (param $dt f64)');
    L(`    (call $${mangle(frameTarget)} (local.get $dt))`);
    L('  )');
  }

  // ---- entry point
  {
    curBoxed = new Map(); curCaptures = null;
    const locals = [];
    collectLocals(prog.stmts.filter(s => s.k !== 'let'), locals);
    const initLets = prog.stmts.filter(s => s.k === 'let');
    scopes = [new Map()];
    const used = new Set();
    const localDecl = [];
    const seen = new Map();
    for (const s of prog.stmts) {
      const nm = s.k === 'let' ? s.name : (s.k === 'forr' ? s.v : null);
      if (!nm) continue;
      if (s.k === 'let' && info.globals.has(nm)) continue;   // a global, not a local
      let ln = mangle(nm);
      while (used.has(ln)) ln += '_';
      used.add(ln);
      localDecl.push(`(local $${ln} ${W(s.k === 'let' ? s.t : 'int')})`);
      if (!seen.has(nm)) seen.set(nm, ln);
    }
    const walk = list => {
      for (const s of list) {
        if (s.k === 'match') s.arms.forEach(a => { if (!a.wild) a.binds.forEach((b, i) => { let ln = mangle(b); while (used.has(ln)) ln += '_'; used.add(ln); localDecl.push(`(local $${ln} ${W(s.enum.variants[a.vi].fields[i].t)})`); if (!seen.has(b)) seen.set(b, ln); }); walk(a.body); });
        if (s.k === 'fore') { const nm = s.v; let ln = mangle(nm); while (used.has(ln)) ln += '_'; used.add(ln); localDecl.push(`(local $${ln} ${W(elOf(s.e.t))})`); if (!seen.has(nm)) seen.set(nm, ln); s._loc = ln; }
        if (s.k === 'let' && info.globals.has(s.name)) { /* global: main stores into it */ }
        else if (s.k === 'let' || s.k === 'forr') {
          const nm = s.k === 'let' ? s.name : s.v; let ln = mangle(nm); while (used.has(ln)) ln += '_'; used.add(ln);
          localDecl.push(`(local $${ln} ${W(s.k === 'let' ? s.t : 'int')})`); if (!seen.has(nm)) seen.set(nm, ln); s._loc = ln;
          if (s.k === 'forr') { let en = `e${used.size}`; while (used.has(en)) en += '_'; used.add(en); localDecl.push(`(local $${en} i64)`); s._end = en; }
        }
        if (s.body) walk(s.body); if (s.a) walk(s.a); if (s.b) walk(s.b);
      }
    };
    walk(prog.stmts.filter(s => s.k !== 'let'));
    for (const x of (typeof body !== 'undefined' ? body : prog.stmts)) if (x._loc) scopes[0].set(x.k === 'let' ? x.name : x.v, x._loc);
    for (const [n, ln] of seen) if (!scopes[0].has(n)) scopes[0].set(n, ln);
    temps = [];
    const prevOut2 = out; out = [];
    curFlOff = -1;
    for (const s of prog.stmts) st(s, 2);
    const mainLines = out; out = prevOut2;
    const allMain = localDecl.concat(temps.map(t => `(local $${t.n} ${t.wt})`));
    L('  (func (export "main")');
    if (allMain.length) L(`    ${allMain.join(' ')}`);
    mainLines.forEach(l => L(l));
    const um = fns.get('main');
    if (um) { L(`    (call $${mangle('main')})`); if (um.ret !== 'void') L('    drop'); }
    L('    (call $flush)');
    L('  )');
  }

  // where a trap happened: the host reads these after catching one
  L('  (func (export "get_line") (result i32) (global.get $aline))');
  L('  (func (export "get_fl") (result i32) (global.get $afl))');

  // ---- data
  if (data.length) {
    const esc = b => [...b].map(x => (x >= 32 && x < 127 && x !== 34 && x !== 92) ? String.fromCharCode(x) : '\\' + x.toString(16).padStart(2, '0')).join('');
    for (const [off, b] of data) {
      const len = Buffer.alloc(4); len.writeInt32LE(b.length, 0);
      L(`  (data (i32.const ${off}) "${esc(len)}${esc(b)}")`);
    }
  }
  L(')');
  return out.join('\n') + '\n';
}

module.exports = { emitWasm };

'use strict';
const fs = require('fs');
const path = require('path');
const { isArr, elOf, isMap, mapKV, QError } = require('./compiler');
const zeroOf = t => (t === 'int' || t === 'bool') ? '0' : t === 'float' ? '0.0' : t === 'str' ? "''" : 'null';

const mangle = n => /^[A-Za-z_][A-Za-z0-9_]*$/.test(n) ? 'v_' + n : 'v_u' + [...n].map(c => c.codePointAt(0).toString(16)).join('_');
const AVELRIK_HOME = (typeof process !== 'undefined' && process.env && process.env.AVELRIK_HOME) || path.join(__dirname, '..');
const RUNTIME = (globalThis.__AVELRIK_LIB__ && globalThis.__AVELRIK_LIB__['runtime/runtime.js']) || fs.readFileSync(path.join(AVELRIK_HOME, 'runtime', 'runtime.js'), 'utf8');

function emitJS(prog, info, opts = {}) {
  const { structs, fns, isAsync } = info;
  const implFns = [];
  if (info.impls) for (const m of info.impls.values()) for (const d of m.values()) implFns.push(d);
  const traits = info.traits || new Map(), impls = info.impls || new Map();
  const isTrait = t => traits.has(t);
  const vtName = (tr, st) => `v_${tr}_${st}_vt`;
  const box = (e, want) => `({ d: ${ex(e)}, vt: ${vtName(want, e.t)} })`;
  const adapt = (e, want) => (want && isTrait(want) && e.t !== want) ? box(e, want) : ex(e);
  let curRet = null;
  const out = [];
  let L = s => out.push(s);
  // the module each function came from, so a runtime error can name the file
  const modFiles = [];
  const fileIdx = f => { if (!f) return -1; let i = modFiles.indexOf(f); if (i < 0) { modFiles.push(f); i = modFiles.length - 1; } return i; };
  let curFl = -1;
  for (const d of implFns) fileIdx(d._file);
  for (const d of fns.values()) fileIdx(d._file);
  // run an emitter into its own buffer, for expressions that contain statements
  const grab = fn => { const keep = L, tmp = []; L = s => tmp.push(s); try { fn(); } finally { L = keep; } return tmp.join('\n'); };
  const explicit = info.explicitAsync || new Set();
  const aw = name => (isAsync.has(name) && !explicit.has(name)) ? 'await ' : '';
  const num = e => e.t === 'float' ? String(e.v) : String(e.v);

  function toStr(a) {
    const s = ex(a);
    return a.t === 'str' ? s : a.t === 'float' ? `(${s}).toFixed(6)` : `String(${s})`;
  }
  function ex(e) {
    switch (e.k) {
      case 'num': return e.v < 0 ? `(${num(e)})` : num(e);
      case 'bool': return String(e.v);
      case 'strlit': return JSON.stringify(e.v);
      case 'id': return mangle(e.name);
      // a real JS closure: the enclosing function's variables are in scope, so
      // var captures are shared by reference and let captures are values
      case 'closure': {
        const ps = e.params.map(p => mangle(p.n)).join(', ');
        return grab(() => { L(`(function (${ps}) {`); body(e.body, 2); L('})'); });
      }
      case 'un': return e.op === '-' ? `(-${ex(e.e)})` : `(!${ex(e.e)})`;
      case 'bin': {
        const l = ex(e.l), r = ex(e.r), op = e.op;
        if (e.t === 'int' && op === '/') return `$div(${l}, ${r})`;
        if (op === '%') return `$mod(${l}, ${r})`;
        if (op === '==') return `(${l} === ${r})`;
        if (op === '!=') return `(${l} !== ${r})`;
        return `(${l} ${op} ${r})`;
      }
      case 'arr': return `[${e.items.map(ex).join(', ')}]`;
      case 'slit': return `{${e.fields.map(f => `${mangle(f.n)}: ${ex(f.e)}`).join(', ')}}`;
      case 'fld': return `${ex(e.e)}.${mangle(e.name)}`;
      case 'idx': { const a = ex(e.e); return `${a}[$ix(${a}, ${ex(e.i)})]`; }
      case 'ctor': return `({tag: ${e.vi}, v: [${e.args.map(ex).join(', ')}]})`;
      case 'evariant': return `({tag: ${e.vi}, v: []})`;
      case 'mcall': {
        if (e.dispatch === 'static') return `${mangle(e.implFn.selfType + '_' + e.name)}(${[e.e, ...e.args].map(ex).join(', ')})`;
        const tr = traits.get(e.traitName);
        const idx = tr.methods.findIndex(m => m.n === e.name);
        return `((b) => b.vt[${idx}](b.d${e.args.map(a => ', ' + ex(a)).join('')}))(${ex(e.e)})`;
      }
      case 'await': return `(await ${ex(e.e)})`;
      case 'call': return call(e);
    }
    throw new Error('emit ' + e.k);
  }
  function call(e) {
    const A = e.args, n = e.name;
    if (e.thru) return `${mangle(n)}(${A.map(ex).join(', ')})`;
    if (e.user) return `${aw(n)}${mangle(n)}(${A.map(ex).join(', ')})`;
    if (e.media) return `$m.${n}(${A.map(ex).join(', ')})`;
    if (e.dl) return `$w.${n}(${A.map(ex).join(', ')})`;
    if (e.ai) return `await $w.${n}(${A.map(ex).join(', ')})`;
    if (e.web) {
      if (n === 'frame') return `$frame(${mangle(A[0].name)})`;
      return `${n === 'ask' || n === 'ask_int' || n === 'ask_float' || n === 'ask_bool' ? 'await ' : ''}$w.${n}(${A.map(ex).join(', ')})`;
    }
    switch (n) {
      case 'print': return `$print(${A.map(toStr).join(', ')})`;
      case 'len': return A[0].t === 'str' ? `$len(${ex(A[0])})` : `${ex(A[0])}.${isMap(A[0].t) ? 'size' : 'length'}`;
      case 'map_new': return `new Map()`;
      case 'map_set': return `${ex(A[0])}.set(${ex(A[1])}, ${ex(A[2])})`;
      case 'map_get': return `$mg(${ex(A[0])}, ${ex(A[1])}, ${zeroOf(mapKV(A[0].t)[1])})`;
      case 'map_has': return `${ex(A[0])}.has(${ex(A[1])})`;
      case 'map_del': return `${ex(A[0])}.delete(${ex(A[1])})`;
      case 'map_keys': return `[...${ex(A[0])}.keys()]`;
      case 'push': return `${ex(A[0])}.push(${ex(A[1])})`;
      case 'pop': return `$pop(${ex(A[0])})`;
      case 'str': return toStr(A[0]);
      case 'int': return A[0].t === 'str' ? `($pi(${ex(A[0])}))` : `Math.trunc(${ex(A[0])})`;
      case 'float': return A[0].t === 'str' ? `($pf(${ex(A[0])}))` : `(${ex(A[0])})`;
      case 'band': return `((${ex(A[0])} & ${ex(A[1])}) >>> 0)`;
      case 'bor': return `((${ex(A[0])} | ${ex(A[1])}) >>> 0)`;
      case 'bxor': return `((${ex(A[0])} ^ ${ex(A[1])}) >>> 0)`;
      case 'shl': return `((${ex(A[0])} << (${ex(A[1])} & 31)) >>> 0)`;
      case 'shr': return `((${ex(A[0])} >>> (${ex(A[1])} & 31)) >>> 0)`;
      case 'sqrt': case 'sin': case 'cos': case 'tan': case 'asin': case 'acos':
      case 'floor': case 'ceil': case 'round': case 'exp': return `Math.${n}(${ex(A[0])})`;
      case 'log': return `Math.log(${ex(A[0])})`;
      case 'pow': return `Math.pow(${ex(A[0])}, ${ex(A[1])})`;
      case 'atan2': return `Math.atan2(${ex(A[0])}, ${ex(A[1])})`;
      case 'abs': return `Math.abs(${ex(A[0])})`;
      case 'min': case 'max': return `Math.${n}(${ex(A[0])}, ${ex(A[1])})`;
      case 'substr': return `$substr(${ex(A[0])}, ${ex(A[1])}, ${ex(A[2])})`;
      case 'fmt': return `(${ex(A[0])}).toFixed(${ex(A[1])})`;
      case 'clock': return '$clock()';
      case 'dom_text': return `((document.getElementById(${ex(A[0])}).textContent = ${ex(A[1])}), 0)`;
      case 'dom_value': return `(document.getElementById(${ex(A[0])}).value ?? '')`;
      case 'sleep': return `$sleep(${ex(A[0])})`;
      case 'rss_kb': return '$rss()';
      case 'random': return 'Math.random()';
      case 'exit': return `$exit(${ex(A[0])})`;
      case 'assert': return `$assert(${ex(A[0])}${A[1] ? ', ' + ex(A[1]) : ''})`;
    }
    throw new Error('emit call ' + n);
  }
  const ind = n => '  '.repeat(n);
  function body(list, d) { list.forEach(x => st(x, d)); }
  function st(s, d) {
    if (s.line) { L('$line = ' + s.line + ';'); L('$fl = ' + curFl + ';'); }
    const I = ind(d);
    switch (s.k) {
      case 'let': L(`${I}${s.mut ? 'let' : 'const'} ${mangle(s.name)} = ${adapt(s.e, s.t)};`); break;
      case 'assign': {
        const t = ex(s.target);
        if (s.tt === 'int' && s.op === '/=') L(`${I}${t} = $div(${t}, ${ex(s.e)});`);
        else if (s.op === '%=') L(`${I}${t} = $mod(${t}, ${ex(s.e)});`);
        else L(`${I}${t} ${s.op} ${ex(s.e)};`);
        break;
      }
      case 'if':
        L(`${I}if (${ex(s.c)}) {`); body(s.a, d + 1);
        if (s.b) { L(`${I}} else {`); body(s.b, d + 1); }
        L(`${I}}`); break;
      case 'while': L(`${I}while (${ex(s.c)}) {`); body(s.body, d + 1); L(`${I}}`); break;
      case 'forr': {
        const v = mangle(s.v);
        L(`${I}for (let ${v} = ${ex(s.from)}, $e = ${ex(s.to)}; ${v} < $e; ${v}++) {`); body(s.body, d + 1); L(`${I}}`); break;
      }
      case 'fore': L(`${I}for (const ${mangle(s.v)} of ${ex(s.e)}) {`); body(s.body, d + 1); L(`${I}}`); break;
      case 'match': {
        const m = '$m' + (Math.random() * 1e9 | 0);
        L(`${I}{ const ${m} = ${ex(s.e)};`);
        L(`${I}  switch (${m}.tag) {`);
        s.arms.forEach(arm => {
          L(arm.wild ? `${I}  default: {` : `${I}  case ${arm.vi}: {`);
          if (!arm.wild) arm.binds.forEach((b, i) => L(`${I}    const ${mangle(b)} = ${m}.v[${i}];`));
          body(arm.body, d + 2);
          L(`${I}  } break;`);
        });
        L(`${I}  }`);
        L(`${I}}`);
        break;
      }
      case 'ret': {
        if (!s.e) { L(`${I}$leave(); return;`); break; }
        const isTail = s.e.k === 'call' || s.e.k === 'mcall';
        if (isTail) { L(`${I}$leave(); return ${adapt(s.e, curRet)};`); break; }
        L(`${I}{ const $r = ${adapt(s.e, curRet)}; $leave(); return $r; }`);
        break;
      }
      case 'break': L(`${I}break;`); break;
      case 'continue': L(`${I}continue;`); break;
      case 'expr': L(`${I}${ex(s.e)};`); break;
    }
  }
  L(RUNTIME);
  L('(async () => {');
  L('$files = ' + JSON.stringify(modFiles) + ';');
  for (const [tn, tr] of traits) {
    for (const [sn, ms] of impls) {
      if (!tr.methods.every(m => ms.has(m.n))) continue;
      L(`const ${vtName(tn, sn)} = [${tr.methods.map(m => mangle(sn + '_' + m.n)).join(', ')}];`);
    }
  }
  for (const d of implFns) {
    curFl = fileIdx(d._file);
    curRet = d.ret;
    L(`function ${mangle(d.selfType + '_' + d.name)}(${d.params.map(p => mangle(p.n)).join(', ')}) {`);
    L('  $enter();');
    body(d.body, 1);
    L('  $leave();');
    if (d.needsTail) L('  throw new Error("runtime error: function ended without return");');
    L('}');
  }
  for (const d of fns.values()) {
    curFl = fileIdx(d._file);
    curRet = d.ret;
    L(`${isAsync.has(d.name) ? 'async ' : ''}function ${mangle(d.name)}(${d.params.map(p => mangle(p.n)).join(', ')}) {`);
    L('  $enter();');
    body(d.body, 1);
    L('  $leave();');
    if (d.needsTail) L('  throw new Error("runtime error: function ended without return");');
    L('}');
  }
  curFl = -1;
  const tests = prog.decls.filter(d => d.k === 'test');
  const lets = prog.stmts.filter(s => s.k === 'let');
  if (opts.test) {
    lets.forEach(s => st(s, 1));
    for (const t of tests) {
      L('  {'); body(t.body, 2); L(`  $print("ok  " + ${JSON.stringify(t.name)}); }`);
    }
    L(`  $print("${tests.length} test(s) passed");`);
  } else {
    body(prog.stmts, 1);
  }
  L('  $flush();');
  L('})().catch(e => $die(e));');
  return out.join('\n') + '\n';
}

function webPage(js, title) {
  return `<!doctype html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title>
<style>html,body{margin:0;background:#111;color:#ddd;font-family:monospace}canvas{display:block;margin:0 auto;max-width:100%}pre{margin:8px}</style>
</head><body><pre id="avelrik-out"></pre>
<script>
${js}
</script></body></html>
`;
}

module.exports = { emitJS, webPage };

'use strict';
// Avelrik optimizer: runs on the checked AST in front of the C backend.
// Passes: constant folding and propagation, dead code elimination, inlining of
// small functions, loop-invariant hoisting, strength reduction.
// Every pass is conservative: when it cannot prove something safe, it leaves the
// node alone. tests/opt/run.js checks both the emitted C and the program output.

const PURE = new Set(['num', 'bool', 'strlit']);
const isLit = e => e && PURE.has(e.k);
const isPow2 = n => Number.isInteger(n) && n > 1 && (n & (n - 1)) === 0;
const log2 = n => Math.log2(n);

// ---------------------------------------------------------------- pass 1
// constant folding and propagation
function foldConsts(e) {
  if (!e || typeof e !== 'object') return e;
  for (const k of ['e', 'l', 'r', 'i', 'from', 'to', 'c']) if (e[k] && typeof e[k] === 'object') e[k] = foldConsts(e[k]);
  if (e.args) e.args = e.args.map(foldConsts);
  if (e.items) e.items = e.items.map(foldConsts);
  if (e.fields) e.fields = e.fields.map(f => ({ ...f, e: foldConsts(f.e) }));
  if (e.k === 'un' && isLit(e.e)) {
    if (e.e.k === 'num') return { k: 'num', v: -e.e.v, t: e.e.t, line: e.line };
    if (e.e.k === 'bool') return { k: 'bool', v: !e.e.v, t: 'bool', line: e.line };
  }
  if (e.k !== 'bin' || !isLit(e.l) || !isLit(e.r)) return e;
  const l = e.l, r = e.r;
  const ints = l.t === 'int' && r.t === 'int';
  const nums = (l.t === 'int' || l.t === 'float') && (r.t === 'int' || r.t === 'float');
  const mk = v => ({ k: 'num', v, t: e.t === 'float' ? 'float' : 'int', line: e.line });
  if (e.op === 'and' || e.op === '&&') return { k: 'bool', v: !!(l.v && r.v), t: 'bool', line: e.line };
  if (e.op === 'or' || e.op === '||') return { k: 'bool', v: !!(l.v || r.v), t: 'bool', line: e.line };
  if (nums && ['+', '-', '*'].includes(e.op)) return mk(e.op === '+' ? l.v + r.v : e.op === '-' ? l.v - r.v : l.v * r.v);
  if (nums && e.op === '/' && r.v !== 0) {
    const v = l.v / r.v;
    return mk(e.t === 'float' ? v : Math.trunc(v));
  }
  if (ints && e.op === '%' && r.v !== 0) return mk(l.v % r.v);
  if (nums && ['<', '>', '<=', '>=', '==', '!='].includes(e.op)) {
    const v = e.op === '<' ? l.v < r.v : e.op === '>' ? l.v > r.v : e.op === '<=' ? l.v <= r.v
      : e.op === '>=' ? l.v >= r.v : e.op === '==' ? l.v === r.v : l.v !== r.v;
    return { k: 'bool', v, t: 'bool', line: e.line };
  }
  return e;
}

function propagate(list, env) {
  const out = [];
  for (let s of list) {
    if (!s || typeof s !== 'object') { out.push(s); continue; }
    if (s.k === 'let' || s.k === 'assign' || s.k === 'ret' || s.k === 'expr') {
      if (s.e) s.e = subIds(s.e, env);
    }
    if (s.c) s.c = subIds(s.c, env);
    if (s.k === 'forr') { s.from = subIds(s.from, env); s.to = subIds(s.to, env); }
    if (s.k === 'fore') s.e = subIds(s.e, env);
    if (s.k === 'if') {
      s.a = propagate(s.a, env);
      if (s.b) s.b = propagate(s.b, env);
    } else if (s.body) {
      const inner = new Map(env);
      if (s.k === 'while' || s.k === 'forr' || s.k === 'fore') for (const [n, v] of env) inner.set(n, v);
      s.body = propagate(s.body, inner);
    } else if (s.k === 'match') {
      s.arms = s.arms.map(a => ({ ...a, body: propagate(a.body, new Map(env)) }));
    }
    if (s.k === 'let' && !s.mut && isLit(s.e)) env.set(s.name, s.e);
    if (s.k === 'assign' && env.has(s.target && s.target.name)) env.delete(s.target.name);
    out.push(s);
  }
  return out;
}

function subIds(e, env) {
  if (!e || typeof e !== 'object' || !env || !env.size) return e;
  if (e.k === 'id' && env.has(e.name)) return { ...env.get(e.name), line: e.line };
  for (const k of ['e', 'l', 'r', 'i', 'from', 'to', 'c']) if (e[k] && typeof e[k] === 'object') e[k] = subIds(e[k], env);
  if (e.args) e.args = e.args.map(a => subIds(a, env));
  if (e.items) e.items = e.items.map(a => subIds(a, env));
  if (e.fields) e.fields = e.fields.map(f => ({ ...f, e: subIds(f.e, env) }));
  return e;
}

// ---------------------------------------------------------------- pass 2
// dead code elimination
function namesUsed(list, acc = new Set()) {
  const walk = e => {
    if (!e || typeof e !== 'object') return;
    if (e.k === 'id') acc.add(e.name);
    for (const k of ['e', 'l', 'r', 'i', 'from', 'to', 'c']) if (e[k] && typeof e[k] === 'object') walk(e[k]);
    if (e.args) e.args.forEach(walk);
    if (e.items) e.items.forEach(walk);
    if (e.fields) e.fields.forEach(f => walk(f.e));
    if (e.target) walk(e.target);
    // a closure body reads the names it captured: those reads keep a binding
    // alive just like any other read
    if (e.k === 'closure' && e.body) namesUsed(e.body, acc);
  };
  for (const s of list) {
    if (!s || typeof s !== 'object') continue;
    walk(s);
    if (s.body) namesUsed(s.body, acc);
    if (s.a) namesUsed(s.a, acc);
    if (s.b) namesUsed(s.b, acc);
    if (s.arms) s.arms.forEach(a => namesUsed(a.body, acc));
  }
  return acc;
}

// Names used inside function bodies are live for the whole program: a
// top-level `let` that only a function reads must not be dropped as unused.
let globalLive = null;

function dce(list) {
  const out = [];
  let live = namesUsed(list);
  if (globalLive) for (const n of globalLive) live.add(n);
  let dead = false;
  for (const s of list) {
    if (dead) continue;                                   // unreachable after return/break/continue
    if (s.k === 'if' && s.c && s.c.k === 'bool') {        // constant condition
      const branch = s.c.v ? s.a : (s.b || []);
      out.push(...dce(branch));
      continue;
    }
    if (s.k === 'while' && s.c && s.c.k === 'bool' && !s.c.v) continue;
    if (s.k === 'let' && !s.mut && isLit(s.e) && !live.has(s.name)) continue;  // unused constant binding
    if (s.body) s.body = dce(s.body);
    if (s.a) s.a = dce(s.a);
    if (s.b) s.b = dce(s.b);
    if (s.arms) s.arms = s.arms.map(a => ({ ...a, body: dce(a.body) }));
    out.push(s);
    if (s.k === 'ret' || s.k === 'break' || s.k === 'continue') dead = true;
  }
  return out;
}

// ---------------------------------------------------------------- pass 3
// inlining of small functions
// A closure node carries its own capture list, and inlining moves the node to a
// different scope, where the captured names mean something else (or nothing).
// Nothing that builds a closure gets inlined.
function hasClosure(e) {
  if (!e || typeof e !== 'object') return false;
  if (e.k === 'closure') return true;
  for (const k of Object.keys(e)) {
    if (k === 'k' || k === 't') continue;
    const v = e[k];
    if (Array.isArray(v) ? v.some(hasClosure) : hasClosure(v)) return true;
  }
  return false;
}

function inlineExpr(body, params, args) {
  // only a body of exactly `return <expr>` and pure arguments
  if (body.length !== 1 || body[0].k !== 'ret' || !body[0].e) return null;
  if (!args.every(isLit)) return null;
  if (hasClosure(body[0].e)) return null;
  const map = new Map();
  params.forEach((p, i) => map.set(p.n, args[i]));
  const clone = (e) => {
    if (!e || typeof e !== 'object') return e;
    if (e.k === 'id' && map.has(e.name)) return { ...map.get(e.name) };
    const c = { ...e };
    for (const k of ['e', 'l', 'r', 'i']) if (c[k] && typeof c[k] === 'object') c[k] = clone(c[k]);
    if (c.args) c.args = c.args.map(clone);
    if (c.items) c.items = c.items.map(clone);
    // a struct literal keeps its values in fields, not in e/l/r/i: without this
    // the inlined body still named the parameters and the C build did not compile
    if (c.fields) c.fields = c.fields.map(f => ({ ...f, e: clone(f.e) }));
    return c;
  };
  return clone(body[0].e);
}

function inlinePass(list, fns) {
  const fix = e => {
    if (!e || typeof e !== 'object') return e;
    for (const k of ['e', 'l', 'r', 'i', 'from', 'to', 'c']) if (e[k] && typeof e[k] === 'object') e[k] = fix(e[k]);
    if (e.args) e.args = e.args.map(fix);
    if (e.items) e.items = e.items.map(fix);
    if (e.fields) e.fields = e.fields.map(f => ({ ...f, e: fix(f.e) }));
    if (e.k === 'call' && e.user && fns.has(e.name)) {
      const d = fns.get(e.name);
      if (d.async || (d.gparams && d.gparams.length)) return e;
      const inlined = inlineExpr(d.body, d.params, e.args);
      if (inlined) { e.inlined = true; return inlined; }
    }
    return e;
  };
  for (const s of list) {
    if (!s || typeof s !== 'object') continue;
    for (const k of ['e', 'c', 'from', 'to']) if (s[k] && typeof s[k] === 'object') s[k] = fix(s[k]);
    if (s.target) s.target = fix(s.target);
    if (s.body) s.body = inlinePass(s.body, fns);
    if (s.a) s.a = inlinePass(s.a, fns);
    if (s.b) s.b = inlinePass(s.b, fns);
    if (s.arms) s.arms = s.arms.map(a => ({ ...a, body: inlinePass(a.body, fns) }));
  }
  return list;
}

// ---------------------------------------------------------------- pass 4
// loop-invariant hoisting
function assignedNames(list, acc = new Set()) {
  const walk = e => {
    if (!e || typeof e !== 'object') return;
    if (e.k === 'id') acc.add(e.name);
    for (const k of ['e', 'l', 'r', 'i', 'from', 'to', 'c']) if (e[k] && typeof e[k] === 'object') walk(e[k]);
    if (e.args) e.args.forEach(walk);
    if (e.target) walk(e.target);
    // a closure body can assign a captured var, so what it writes counts
    if (e.k === 'closure' && e.body) assignedNames(e.body, acc);
  };
  for (const s of list) {
    if (!s || typeof s !== 'object') continue;
    if (s.k === 'assign') { walk(s.target); walk(s.e); }
    if (s.body) assignedNames(s.body, acc);
    if (s.a) assignedNames(s.a, acc);
    if (s.b) assignedNames(s.b, acc);
    if (s.arms) s.arms.forEach(a => assignedNames(a.body, acc));
  }
  return acc;
}

// Hoisting is only sound for expressions that compute a value: no calls, no
// allocation, nothing whose identity a loop iteration could observe. A map or
// array built by a loop-local let is a fresh object every iteration, so moving
// that let out of the loop hands every iteration the same object.
const HOISTABLE = new Set(['num', 'bool', 'id', 'bin', 'un', 'strlit', 'str']);
function scalarOnly(e) {
  if (e === null || typeof e !== 'object') return true;
  if (Array.isArray(e)) return e.every(scalarOnly);
  // containers with no kind of their own, like the parts of a string literal
  if (e.k === undefined) {
    for (const k of Object.keys(e)) if (typeof e[k] === 'object' && !scalarOnly(e[k])) return false;
    return true;
  }
  if (!HOISTABLE.has(e.k)) return false;
  for (const k of Object.keys(e)) {
    if (k === 'k' || k === 't' || k === 'name') continue;
    if (typeof e[k] === 'object' && !scalarOnly(e[k])) return false;
  }
  return true;
}

function hoist(list, hoistedOut) {
  const out = [];
  for (const s of list) {
    if (!s || typeof s !== 'object') { out.push(s); continue; }
    if ((s.k === 'while' || s.k === 'forr' || s.k === 'fore') && s.body) {
      const loopVars = new Set();
      if (s.v) loopVars.add(s.v);
      const modified = assignedNames(s.body);
      // A let declared inside the loop is not invariant just because nothing
      // assigns it: its own initialiser can depend on something that changes
      // every iteration. Hoisting a let that reads another loop-local let put
      // the declaration above the one it depends on, and the C did not compile.
      const locals = new Set();
      const collectLocals = (list) => {
        for (const x of list || []) {
          if (!x || typeof x !== 'object') continue;
          if (x.k === 'let') locals.add(x.name);
          if (x.body) collectLocals(x.body);
          if (x.a) collectLocals(x.a);
          if (x.b) collectLocals(x.b);
          if (x.arms) x.arms.forEach(ar => collectLocals(ar.body));
        }
      };
      collectLocals(s.body);
      const keep = [];
      const moved = [];
      for (const b of s.body) {
        if (b.k === 'let' && !b.mut && b.e && !b.e.side && !b.e.inlined && scalarOnly(b.e)) {
          const used = namesUsed([{ k: 'expr', e: b.e }]);
          const deps = [...used].filter(n => loopVars.has(n) || modified.has(n) || locals.has(n));
          if (!deps.length) { moved.push(b); continue; }
        }
        keep.push(b);
      }
      if (moved.length) {
        for (const m of moved) { m.hoisted = true; out.push(m); }
      }
      s.body = hoist(keep, hoistedOut);
      out.push(s);
      continue;
    }
    if (s.body) s.body = hoist(s.body, hoistedOut);
    if (s.a) s.a = hoist(s.a, hoistedOut);
    if (s.b) s.b = hoist(s.b, hoistedOut);
    if (s.arms) s.arms = s.arms.map(a => ({ ...a, body: hoist(a.body, hoistedOut) }));
    out.push(s);
  }
  return out;
}

// ---------------------------------------------------------------- pass 5
// strength reduction: x * 2^k becomes a shift
function strength(e) {
  if (!e || typeof e !== 'object') return e;
  for (const k of ['e', 'l', 'r', 'i', 'from', 'to', 'c']) if (e[k] && typeof e[k] === 'object') e[k] = strength(e[k]);
  if (e.args) e.args = e.args.map(strength);
  if (e.items) e.items = e.items.map(strength);
  if (e.fields) e.fields = e.fields.map(f => ({ ...f, e: strength(f.e) }));
  if (e.k === 'bin' && e.t === 'int') {
    if (e.op === '*') {
      if (e.r.k === 'num' && e.r.t === 'int' && isPow2(e.r.v)) return { k: 'shiftl', e: e.l, n: log2(e.r.v), t: 'int', line: e.line };
      if (e.l.k === 'num' && e.l.t === 'int' && isPow2(e.l.v)) return { k: 'shiftl', e: e.r, n: log2(e.l.v), t: 'int', line: e.line };
      if (e.r.k === 'num' && e.r.v === 1) return e.l;
      if (e.l.k === 'num' && e.l.v === 1) return e.r;
    }
    if (e.op === '+' && e.r.k === 'num' && e.r.v === 0) return e.l;
    if (e.op === '+' && e.l.k === 'num' && e.l.v === 0) return e.r;
    if (e.op === '-' && e.r.k === 'num' && e.r.v === 0) return e.l;
    if (e.op === '*' && ((e.r.k === 'num' && e.r.v === 0) || (e.l.k === 'num' && e.l.v === 0))) {
      return { k: 'num', v: 0, t: 'int', line: e.line };
    }
  }
  return e;
}

function strengthPass(list) {
  for (const s of list) {
    if (!s || typeof s !== 'object') continue;
    for (const k of ['e', 'c', 'from', 'to']) if (s[k] && typeof s[k] === 'object') s[k] = strength(s[k]);
    if (s.target) s.target = strength(s.target);
    if (s.body) strengthPass(s.body);
    if (s.a) strengthPass(s.a);
    if (s.b) strengthPass(s.b);
    if (s.arms) s.arms = s.arms.map(a => ({ ...a, body: (strengthPass(a.body), a.body) }));
  }
  return list;
}

// ---------------------------------------------------------------- driver
function optimize(prog, opts = {}) {
  const on = k => opts[k] !== false;
  const stats = { folded: 0, propagated: 0, dead: 0, inlined: 0, hoisted: 0, strength: 0 };
  const before = JSON.stringify(prog);
  const fns = new Map();
  for (const d of prog.decls) if (d.k === 'fn' && !d.async) fns.set(d.name, d);

  const run = list => {
    let l = list;
    if (on('fold')) {
      const count = JSON.stringify(l).length;
      l = l.map(s => (typeof s === 'object' && s ? s : s));
      const walk = e => foldConsts(e);
      const fix = lst => lst.map(s => {
        if (!s || typeof s !== 'object') return s;
        for (const k of ['e', 'c', 'from', 'to']) if (s[k] && typeof s[k] === 'object') s[k] = walk(s[k]);
        if (s.target) s.target = walk(s.target);
        if (s.body) s.body = fix(s.body);
        if (s.a) s.a = fix(s.a);
        if (s.b) s.b = fix(s.b);
        if (s.arms) s.arms = s.arms.map(a => ({ ...a, body: fix(a.body) }));
        return s;
      });
      l = fix(l);
      if (JSON.stringify(l).length !== count) stats.folded++;
      l = propagate(l, new Map());
    }
    if (on('dce')) {
      // names a function body reads are live at the top level, and this is
      // recomputed after folding so a folded-away constant can still go
      globalLive = namesUsed(prog.stmts.concat(prog.decls));
      const n0 = JSON.stringify(l).length;
      l = dce(l);
      if (JSON.stringify(l).length !== n0) stats.dead++;
    }
    if (on('inline')) {
      const n0 = JSON.stringify(l).length;
      l = inlinePass(l, fns);
      if (JSON.stringify(l).length !== n0) stats.inlined++;
    }
    if (on('hoist')) {
      const n0 = JSON.stringify(l).length;
      l = hoist(l, []);
      if (JSON.stringify(l).length !== n0) stats.hoisted++;
    }
    if (on('strength')) {
      const n0 = JSON.stringify(l).length;
      l = strengthPass(l);
      if (JSON.stringify(l).length !== n0) stats.strength++;
    }
    return l;
  };

  for (const d of prog.decls) {
    if ((d.k === 'fn' || d.k === 'test') && d.body) d.body = run(d.body);
    if (d.k === 'impl') for (const m of d.methods) if (m.body) m.body = run(m.body);
  }
  prog.stmts = run(prog.stmts);
  stats.changed = JSON.stringify(prog) !== before;
  return { prog, stats };
}

module.exports = { optimize };

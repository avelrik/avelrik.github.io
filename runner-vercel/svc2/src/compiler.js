'use strict';
// Avelrik compiler: lexer -> parser -> type checker -> C and JavaScript emitters.
// One source, two backends. English keywords only.

const fs = require('fs');
const path = require('path');

const KEYWORDS = new Set(['fn','let','var','if','else','while','for','in','return','break','continue','struct','true','false','and','or','not','test','enum','match','trait','impl','self','async','await','use']);

class QError extends Error {
  constructor(msg, line) { super(line ? `line ${line}: ${msg}` : msg); this.line = line; }
}

// ---------------------------------------------------------------- lexer
function lex(src) {
  const toks = [];
  let i = 0, line = 1, nl = false;
  const push = (t, v, extra) => { toks.push(Object.assign({ t, v, line, nl }, extra)); nl = false; };
  const isIdS = c => /[\p{L}_]/u.test(c);
  const isId = c => /[\p{L}\p{N}_]/u.test(c);
  while (i < src.length) {
    const c = src[i];
    if (c === '\n') { line++; nl = true; i++; continue; }
    if (c === ' ' || c === '\t' || c === '\r') { i++; continue; }
    if (c === '#' || (c === '/' && src[i + 1] === '/')) { while (i < src.length && src[i] !== '\n') i++; continue; }
    if (/[0-9]/.test(c)) {
      let j = i; let isF = false;
      while (/[0-9_]/.test(src[j] || '')) j++;
      if (src[j] === '.' && /[0-9]/.test(src[j + 1] || '')) { isF = true; j++; while (/[0-9_]/.test(src[j] || '')) j++; }
      if (/[eE]/.test(src[j] || '') && /[0-9+-]/.test(src[j + 1] || '')) { isF = true; j += 2; while (/[0-9]/.test(src[j] || '')) j++; }
      const txt = src.slice(i, j).replace(/_/g, '');
      push('num', Number(txt), { isF });
      i = j; continue;
    }
    if (isIdS(c)) {
      let j = i; while (j < src.length && isId(src[j])) j++;
      const w = src.slice(i, j);
      push(KEYWORDS.has(w) ? 'kw' : 'id', w);
      i = j; continue;
    }
    if (c === '"') {
      let j = i + 1; const parts = []; let cur = ''; const startLine = line;
      while (j < src.length && src[j] !== '"') {
        const d = src[j];
        if (d === '\n') throw new QError('unterminated string', startLine);
        if (d === '\\') {
          const n = src[j + 1]; j += 2;
          cur += n === 'n' ? '\n' : n === 't' ? '\t' : n === 'r' ? '\r' : n === '0' ? '\0' : n;
        } else if (d === '{') {
          let depth = 1, k = j + 1;
          while (k < src.length && depth > 0) { if (src[k] === '{') depth++; else if (src[k] === '}') depth--; k++; }
          if (depth) throw new QError('unterminated {..} in string', startLine);
          if (cur) parts.push({ s: cur }); cur = '';
          parts.push({ e: src.slice(j + 1, k - 1), line });
          j = k;
        } else { cur += d; j++; }
      }
      if (src[j] !== '"') throw new QError('unterminated string', startLine);
      if (cur || !parts.length) parts.push({ s: cur });
      push('str', null, { parts });
      i = j + 1; continue;
    }
    const three = src.substr(i, 2);
    if (['==', '!=', '<=', '>=', '&&', '||', '+=', '-=', '*=', '/=', '%=', '->', '..', '=>'].includes(three)) { push('op', three); i += 2; continue; }
    if ('+-*/%<>=!(){}[],:;.'.includes(c)) { push('op', c); i++; continue; }
    throw new QError(`unexpected character '${c}'`, line);
  }
  toks.push({ t: 'eof', v: 'end of file', line, nl: true });
  return toks;
}

// ---------------------------------------------------------------- parser
const MAX_DEPTH = 400;
const MAX_CHAIN = 1000;

class Parser {
  constructor(toks, structNames, enumNames) { this.toks = toks; this.p = 0; this.structs = structNames; this.enums = enumNames || new Set(); this.noLit = 0; this.depth = 0; }
  get tok() { return this.toks[this.p]; }
  peek(n = 1) { return this.toks[Math.min(this.p + n, this.toks.length - 1)]; }
  is(v) { const t = this.tok; return (t.t === 'op' || t.t === 'kw') && t.v === v; }
  eat(v) { if (this.is(v)) { this.p++; return true; } return false; }
  expect(v) { if (!this.eat(v)) throw new QError(`expected '${v}' but found '${this.tok.v}'`, this.tok.line); }
  ident() { const t = this.tok; if (t.t !== 'id') throw new QError(`expected a name but found '${t.v}'`, t.line); this.p++; return t.v; }

  program() {
    const decls = [], stmts = [];
    while (this.tok.t !== 'eof') {
      if (this.eat(';')) continue;
      if (this.is('use')) {
        // use model: bring a standard module into this program. The module is
        // read by expandModules below, before the type checker sees anything.
        // use models(a, b): the model catalog, only the builders named here.
        const line = this.tok.line; this.p++; const name = this.ident();
        let list = null;
        if (this.is('(')) {
          this.p++; list = [];
          while (!this.is(')')) { list.push(this.ident()); if (!this.eat(',')) break; }
          this.expect(')');
        }
        decls.push({ k: 'use', name, list, line }); continue;
      }
      if (this.is('fn')) decls.push(this.fnDecl());
      else if (this.is('struct')) decls.push(this.structDecl());
      else if (this.is('enum')) decls.push(this.enumDecl());
      else if (this.is('test')) decls.push(this.testDecl());
      else if (this.is('async')) { this.p++; const d = this.fnDecl(); d.async = true; decls.push(d); }
      else if (this.is('trait')) decls.push(this.traitDecl());
      else if (this.is('impl')) decls.push(this.implDecl());
      else stmts.push(this.stmt());
    }
    return { decls, stmts };
  }
  type() {
    // fn(int, str) -> bool: a function value. No captures yet, so only a named
    // function can become one.
    if (this.is('fn') && this.peek() && this.peek().v === '(') {
      this.p++; this.expect('(');
      const ps = [];
      while (!this.is(')')) { ps.push(this.type()); if (!this.eat(',')) break; }
      this.expect(')');
      let ret = 'void';
      if (this.eat('->')) ret = this.type();
      return 'fn(' + ps.join(',') + ')->' + ret;
    }
    // map[K, V]: K is str or int, V any supported type
    if (this.tok.t === 'id' && this.tok.v === 'map' && this.peek() && this.peek().v === '[') {
      this.p++; this.expect('['); const k = this.type(); this.expect(','); const v = this.type(); this.expect(']');
      return 'map[' + k + ',' + v + ']';
    }
    if (this.eat('[')) { const el = this.type(); this.expect(']'); return '[' + el + ']'; }
    return this.ident();
  }
  traitDecl() {
    const line = this.tok.line; this.expect('trait');
    const name = this.ident(); this.expect('{');
    const methods = [];
    while (!this.is('}')) {
      const ml = this.tok.line; this.expect('fn');
      const mn = this.ident(); this.expect('(');
      const params = []; let hasSelf = false;
      while (!this.is(')')) {
        if (this.is('self')) { this.p++; hasSelf = true; if (!this.eat(',')) break; continue; }
        const n = this.ident(); this.expect(':'); params.push({ n, t: this.type() });
        if (!this.eat(',')) break;
      }
      this.expect(')');
      let ret = 'void';
      if (this.eat('->')) ret = this.type();
      this.eat(';');
      methods.push({ n: mn, params, ret, hasSelf, line: ml });
    }
    this.expect('}');
    return { k: 'trait', name, methods, line };
  }
  implDecl() {
    const line = this.tok.line; this.expect('impl');
    const trait = this.ident(); this.expect('for'); const struct = this.ident(); this.expect('{');
    const methods = [];
    while (!this.is('}')) methods.push(this.fnDecl());
    this.expect('}');
    return { k: 'impl', trait, struct, methods, line };
  }
  fnDecl() {
    const line = this.tok.line; this.expect('fn');
    const name = this.ident();
    const gparams = [];
    if (this.is('<')) {
      this.p++;
      while (!this.is('>')) { gparams.push(this.ident()); if (!this.eat(',')) break; }
      this.expect('>');
    }
    this.expect('(');
    const params = [];
    while (!this.is(')')) {
      if (this.is('self')) { this.p++; params.push({ n: 'self', t: 'SELF' }); if (!this.eat(',')) break; continue; }
      const n = this.ident(); this.expect(':'); params.push({ n, t: this.type() });
      if (!this.eat(',')) break;
    }
    this.expect(')');
    let ret = 'void';
    if (this.eat('->')) ret = this.type();
    return { k: 'fn', name, gparams, params, ret, body: this.block(), line };
  }
  testDecl() {
    const line = this.tok.line; this.expect('test');
    const t = this.tok; if (t.t !== 'str') throw new QError('test needs a name in quotes', line);
    this.p++;
    return { k: 'test', name: t.parts.map(x => x.s || '').join(''), body: this.block(), line };
  }
  structDecl() {
    const line = this.tok.line; this.expect('struct');
    const name = this.ident(); this.expect('{');
    const fields = [];
    while (!this.is('}')) {
      const n = this.ident(); this.expect(':'); fields.push({ n, t: this.type() });
      if (!this.eat(',')) this.eat(';');
    }
    this.expect('}');
    return { k: 'struct', name, fields, line };
  }
  enumDecl() {
    const line = this.tok.line; this.expect('enum');
    const name = this.ident(); this.expect('{');
    const variants = [];
    while (!this.is('}')) {
      const vn = this.ident(); const fields = [];
      if (this.eat('(')) {
        while (!this.is(')')) {
          const n = this.ident(); this.expect(':'); fields.push({ n, t: this.type() });
          if (!this.eat(',')) break;
        }
        this.expect(')');
      }
      variants.push({ n: vn, fields });
      if (!this.eat(',')) this.eat(';');
    }
    this.expect('}');
    return { k: 'enum', name, variants, line };
  }
  block() {
    this.expect('{'); const body = [];
    while (!this.is('}')) {
      if (this.tok.t === 'eof') throw new QError("missing '}'", this.tok.line);
      if (this.eat(';')) continue;
      body.push(this.stmt());
    }
    this.expect('}'); return body;
  }
  cond() { this.noLit++; const e = this.expr(); this.noLit--; return e; }
  stmt() {
    const line = this.tok.line;
    if (this.is('let') || this.is('var')) {
      const mut = this.tok.v === 'var'; this.p++;
      const name = this.ident(); let type = null;
      if (this.eat(':')) type = this.type();
      this.expect('=');
      return { k: 'let', name, mut, type, e: this.expr(), line };
    }
    if (this.eat('if')) {
      const c = this.cond(); const a = this.block(); let b = null;
      if (this.eat('else')) b = this.is('if') ? [this.stmt()] : this.block();
      return { k: 'if', c, a, b, line };
    }
    if (this.eat('while')) { const c = this.cond(); return { k: 'while', c, body: this.block(), line }; }
    if (this.eat('for')) {
      const v = this.ident(); this.expect('in');
      this.noLit++; const first = this.expr();
      if (this.eat('..')) { const to = this.expr(); this.noLit--; return { k: 'forr', v, from: first, to, body: this.block(), line }; }
      this.noLit--;
      return { k: 'fore', v, e: first, body: this.block(), line };
    }
    if (this.eat('return')) {
      let e = null;
      if (!this.is('}') && !this.tok.nl && this.tok.t !== 'eof' && !this.is(';')) e = this.expr();
      return { k: 'ret', e, line };
    }
    if (this.eat('match')) {
      this.noLit++; const subj = this.expr(); this.noLit--;
      this.expect('{'); const arms = [];
      while (!this.is('}')) {
        const al = this.tok.line;
        let wild = false, en = null, variant = null, binds = [];
        if (this.tok.t === 'id' && this.tok.v === '_') { this.p++; wild = true; }
        else {
          en = this.ident(); this.expect('.');
          variant = this.ident();
          if (this.eat('(')) {
            while (!this.is(')')) { binds.push(this.ident()); if (!this.eat(',')) break; }
            this.expect(')');
          }
        }
        this.expect('=>');
        const body = this.block();
        arms.push({ wild, en, variant, binds, body, line: al });
        if (!this.eat(',')) break;
      }
      this.expect('}');
      return { k: 'match', e: subj, arms, line };
    }
    if (this.eat('break')) return { k: 'break', line };
    if (this.eat('continue')) return { k: 'continue', line };
    const e = this.expr();
    const t = this.tok;
    if (t.t === 'op' && ['=', '+=', '-=', '*=', '/=', '%='].includes(t.v) && !t.nl) {
      if (!['id', 'idx', 'fld'].includes(e.k)) throw new QError('cannot assign to this', line);
      this.p++;
      return { k: 'assign', target: e, op: t.v, e: this.expr(), line };
    }
    return { k: 'expr', e, line };
  }
  // A nesting limit, so that a file full of ((((((...)))))) is rejected with a
  // diagnostic naming the line instead of blowing the JS call stack. The limit is
  // far above anything a real program writes and far below the stack limit.
  expr() {
    if (++this.depth > MAX_DEPTH) throw new QError(`expression nests too deeply (limit ${MAX_DEPTH})`, this.tok.line);
    const e = this.or();
    this.depth--;
    return e;
  }
  bin(next, ops) {
    let l = next.call(this);
    let chain = 0;
    while (this.tok.t === 'op' || this.tok.t === 'kw') {
      const t = this.tok;
      // A flat chain a + a + a + ... builds a left-deep tree, so its depth is its
      // length. Past a thousand operators the checker and the emitters would run
      // out of stack, so the chain is rejected here, with the line, instead.
      if (++chain > MAX_CHAIN) throw new QError(`expression has more than ${MAX_CHAIN} chained operators; split it into smaller expressions`, t.line);
      if (t.nl || !ops.includes(t.v)) break;
      this.p++;
      l = { k: 'bin', op: t.v, l, r: next.call(this), line: t.line };
    }
    return l;
  }
  or() {
    let l = this.and();
    while ((this.is('||') || this.is('or')) && !this.tok.nl) { const line = this.tok.line; this.p++; l = { k: 'bin', op: '||', l, r: this.and(), line }; }
    return l;
  }
  and() {
    let l = this.not();
    while ((this.is('&&') || this.is('and')) && !this.tok.nl) { const line = this.tok.line; this.p++; l = { k: 'bin', op: '&&', l, r: this.not(), line }; }
    return l;
  }
  not() {
    if (this.is('!') || this.is('not')) { const line = this.tok.line; this.p++; return { k: 'un', op: '!', e: this.not(), line }; }
    return this.cmp();
  }
  cmp() { return this.bin(this.add, ['==', '!=', '<', '>', '<=', '>=']); }
  add() { return this.bin(this.mul, ['+', '-']); }
  mul() { return this.bin(this.unary, ['*', '/', '%']); }
  unary() {
    // prefix operators are collected in a loop rather than recursed, so a file
    // holding ten thousand '-' is rejected with a diagnostic naming the line
    // instead of overflowing the stack
    const ops = [];
    while (this.is('await') || this.is('-')) {
      const line = this.tok.line, v = this.tok.v;
      this.p++;
      ops.push({ v, line });
      if (ops.length > MAX_DEPTH) throw new QError(`expression nests too deeply (limit ${MAX_DEPTH})`, line);
    }
    let e = this.postfix();
    for (let i = ops.length - 1; i >= 0; i--) {
      const o = ops[i];
      e = o.v === 'await' ? { k: 'await', e, line: o.line } : { k: 'un', op: o.v, e, line: o.line };
    }
    return e;
  }
  postfix() {
    let e = this.primary();
    let chain = 0;
    for (;;) {
      const t = this.tok;
      if (t.nl) break;
      // a.b.b.b / f()()() / a[0][0][0] also build a left-deep tree, one node per
      // step, so the same length limit applies here
      if (++chain > MAX_CHAIN) throw new QError(`expression has more than ${MAX_CHAIN} chained operators; split it into smaller expressions`, t.line);
      if (this.is('(') && e.k === 'id') {
        this.p++; const args = [];
        while (!this.is(')')) { args.push(this.expr()); if (!this.eat(',')) break; }
        this.expect(')'); e = { k: 'call', name: e.name, args, line: t.line };
      } else if (this.is('[')) {
        this.p++; const save = this.noLit; this.noLit = 0; const i = this.expr(); this.noLit = save; this.expect(']');
        e = { k: 'idx', e, i, line: t.line };
      } else if (this.is('.') ) {
        this.p++; const nm = this.ident();
        if (e.k === 'id' && this.enums.has(e.name)) {
          if (this.is('(') && !this.tok.nl) {
            this.p++; const args = [];
            while (!this.is(')')) { args.push(this.expr()); if (!this.eat(',')) break; }
            this.expect(')');
            e = { k: 'ctor', en: e.name, variant: nm, args, line: t.line };
          } else e = { k: 'evariant', en: e.name, variant: nm, line: t.line };
        } else if (this.is('(') && !this.tok.nl) {
          this.p++; const args = [];
          while (!this.is(')')) { args.push(this.expr()); if (!this.eat(',')) break; }
          this.expect(')');
          e = { k: 'mcall', e, name: nm, args, line: t.line };
        } else e = { k: 'fld', e, name: nm, line: t.line };
      } else break;
    }
    return e;
  }
  primary() {
    const t = this.tok; const line = t.line;
    if (t.t === 'num') { this.p++; return { k: 'num', v: t.v, t: t.isF ? 'float' : 'int', line }; }
    if (t.t === 'str') { this.p++; return this.strExpr(t); }
    if (this.is('fn') && this.peek() && this.peek().v === '(') {
      // an anonymous function, and the only way to make a closure
      this.p++; this.expect('(');
      const params = [];
      while (!this.is(')')) { const n = this.ident(); this.expect(':'); params.push({ n, t: this.type() }); if (!this.eat(',')) break; }
      this.expect(')');
      let ret = 'void';
      if (this.eat('->')) ret = this.type();
      return { k: 'closure', params, ret, body: this.block(), line };
    }
    if (this.eat('true')) return { k: 'bool', v: true, t: 'bool', line };
    if (this.eat('false')) return { k: 'bool', v: false, t: 'bool', line };
    if (this.eat('(')) { const save = this.noLit; this.noLit = 0; const e = this.expr(); this.noLit = save; this.expect(')'); return e; }
    if (this.eat('[')) {
      const items = []; const save = this.noLit; this.noLit = 0;
      while (!this.is(']')) { items.push(this.expr()); if (!this.eat(',')) break; }
      this.noLit = save; this.expect(']'); return { k: 'arr', items, line };
    }
    if (t.t === 'id') {
      if (this.structs.has(t.v) && this.peek().v === '{' && this.peek().t === 'op' && !this.noLit) {
        this.p += 2; const fields = []; const save = this.noLit; this.noLit = 0;
        while (!this.is('}')) {
          const n = this.ident(); this.expect(':'); fields.push({ n, e: this.expr() });
          if (!this.eat(',')) break;
        }
        this.noLit = save; this.expect('}');
        return { k: 'slit', name: t.v, fields, line };
      }
      this.p++; return { k: 'id', name: t.v, line };
    }
    if (this.is('self')) { this.p++; return { k: 'id', name: 'self', line }; }
    throw new QError(`unexpected '${t.v}'`, line);
  }
  strExpr(t) {
    const line = t.line; let out = null;
    for (const part of t.parts) {
      let n;
      if (part.s !== undefined) n = { k: 'strlit', v: part.s, t: 'str', line };
      else {
        const sub = new Parser(lex(part.e), this.structs, this.enums);
        const e = sub.expr();
        if (sub.tok.t !== 'eof') throw new QError('bad expression inside {..}', line);
        n = { k: 'call', name: 'str', args: [e], line };
      }
      out = out ? { k: 'bin', op: '+', l: out, r: n, line } : n;
    }
    return out;
  }
}

// ---------------------------------------------------------------- types
const isArr = t => t[0] === '[';
const elOf = t => t.slice(1, -1);
const isMap = t => typeof t === 'string' && t.startsWith('map[');
const isFn = t => typeof t === 'string' && t.startsWith('fn(');
const fnSig = t => { const i = t.indexOf(')'); const ps = t.slice(3, i); return [ps ? ps.split(',') : [], t.slice(i + 3)]; };
const mapKV = t => {
  const inner = t.slice(4, -1); let d = 0;
  for (let i = 0; i < inner.length; i++) {
    if (inner[i] === '[') d++;
    else if (inner[i] === ']') d--;
    else if (inner[i] === ',' && d === 0) return [inner.slice(0, i), inner.slice(i + 1)];
  }
  return null;
};
const isNum = t => t === 'int' || t === 'float';
const BASE = new Set(['int', 'float', 'bool', 'str', 'void']);

const WEB = {
  canvas: { p: ['num', 'num'], r: 'void' }, clear: { p: [], r: 'void' }, fill: { p: ['str'], r: 'void' },
  rgb: { p: ['num', 'num', 'num'], r: 'str' }, rect: { p: ['num', 'num', 'num', 'num'], r: 'void' },
  circle: { p: ['num', 'num', 'num'], r: 'void' }, line: { p: ['num', 'num', 'num', 'num'], r: 'void' },
  text: { p: ['str', 'num', 'num'], r: 'void' }, key: { p: ['str'], r: 'bool' },
  mouse_x: { p: [], r: 'float' }, mouse_y: { p: [], r: 'float' }, gray: { p: [], r: 'void' },
  // the pointer and the text the canvas needs for centering: a click, how wide
  // a string draws, and a hollow rectangle
  mouse_clicked: { p: [], r: 'bool' }, text_width: { p: ['str'], r: 'float' },
  rect_outline: { p: ['num', 'num', 'num', 'num', 'num'], r: 'void' },
  // the text size in canvas pixels: 20 until a program asks for another size
  text_size: { p: ['num'], r: 'void' },
  // a key going down this frame, not every frame it is held
  key_pressed: { p: ['str'], r: 'bool' },
  // a text field: the buffer the canvas is collecting, and its line height
  text_input: { p: [], r: 'str' }, text_set: { p: ['str'], r: 'void' },
  text_clear: { p: [], r: 'void' }, text_height: { p: [], r: 'float' },
  // load a woff/ttf from a URL and draw with it from the frame it finishes on
  // font(url) loads a face and returns a handle; text drawn after the call
  // uses it, so one page can mix a display face and a text face
  font: { p: ['str'], r: 'void' },
  record: { p: ['num'], r: 'void' }, image: { p: ['str', 'num', 'num', 'num', 'num'], r: 'void' },
  frame: { special: true },
};

// AI calls. On JS they are async (the runtime awaits fetch); on the native
// backend they are one blocking request, so the C target gets no async.
const AI = {
  ask: { p: ['str'], r: 'str' }, ask_int: { p: ['str'], r: 'int' },
  ask_float: { p: ['str'], r: 'float' }, ask_bool: { p: ['str'], r: 'bool' },
};

// The image built-ins of the native window (--gui). `image(path,x,y,w,h)` is the
// same call the web canvas has; the rest hand back a loaded image as an int so a
// game can draw the same sprite every frame without re-reading the file.
const GUI_ONLY = {
  image_load: { p: ['str'], r: 'int' },
  image_width: { p: ['int'], r: 'int' },
  image_height: { p: ['int'], r: 'int' },
  image_draw: { p: ['int', 'num', 'num'], r: 'void' },
  image_draw_scaled: { p: ['int', 'num', 'num', 'num', 'num', 'bool', 'bool'], r: 'void' },
  image_draw_part: { p: ['int', 'num', 'num', 'num', 'num', 'num', 'num', 'num', 'num', 'bool', 'bool'], r: 'void' },
  image_draw_rot: { p: ['int', 'num', 'num', 'num', 'num', 'num', 'bool', 'bool'], r: 'void' },
  sound_load: { p: ['str'], r: 'int' },
  sound_play: { p: ['int', 'num'], r: 'void' },
  sound_loop: { p: ['int', 'num'], r: 'void' },
  sound_stop: { p: ['int'], r: 'void' },
  sound_stop_all: { p: [], r: 'void' },
  sound_playing: { p: ['int'], r: 'bool' },
  sound_volume: { p: ['int', 'num'], r: 'void' },
  mouse_down: { p: ['int'], r: 'bool' },
  mouse_clicked: { p: ['int'], r: 'bool' },
  mouse_in: { p: ['num', 'num', 'num', 'num'], r: 'bool' },
  clicked_in: { p: ['num', 'num', 'num', 'num'], r: 'bool' },
  key_pressed: { p: ['str'], r: 'bool' },
  rect_outline: { p: ['num', 'num', 'num', 'num', 'num'], r: 'void' },
  text_width: { p: ['str'], r: 'int' },
  text_height: { p: ['str'], r: 'int' },
  text_input: { p: [], r: 'str' },
  text_set: { p: ['str'], r: 'void' },
  text_clear: { p: [], r: 'void' },
  hit_rect: { p: ['num', 'num', 'num', 'num', 'num', 'num'], r: 'bool' },
  window_title: { p: ['str'], r: 'void' },
  fullscreen: { p: ['bool'], r: 'void' },
  vsync: { p: ['bool'], r: 'void' },
  image_tint: { p: ['int', 'int', 'int', 'num'], r: 'void' },
};

// Download: hand a finished file to the person, on every target. On native it
// writes the file next to the program; in the browser it saves it through the
// page, which is what makes a model or an animation downloadable from the
// playground as well as from an installed build.
const DOWNLOAD = {
  download_text: { p: ['str', 'str'], r: 'bool' },
  download_bytes: { p: ['str', '[int]'], r: 'bool' },
};

// Files: native builds only (the C target, with or without the window).
const NATIVE_FS = {
  file_read: { p: ['str'], r: 'str' },
  file_write: { p: ['str', 'str'], r: 'bool' },
  file_append: { p: ['str', 'str'], r: 'bool' },
  file_exists: { p: ['str'], r: 'bool' },
  file_delete: { p: ['str'], r: 'bool' },
  // the disk beyond one file: what a frame sequence needs
  file_size: { p: ['str'], r: 'int' },
  dir_make: { p: ['str'], r: 'bool' },
  dir_list: { p: ['str'], r: '[str]' },
};

// Media standard library: runs ffmpeg. Works on native (C) and Node JS, not in the browser.
const MEDIA = {
  ffmpeg: { p: ['str'], r: 'int' },
  image_resize: { p: ['str', 'str', 'int', 'int'], r: 'bool' },
  image_gray: { p: ['str', 'str'], r: 'bool' },
  image_blur: { p: ['str', 'str', 'int'], r: 'bool' },
  image_write: { p: ['str', 'int', 'int', '[int]'], r: 'bool', native: true },
  wav_write: { p: ['str', 'int', '[int]'], r: 'bool', native: true },
  video_trim: { p: ['str', 'str', 'float', 'float'], r: 'bool' },
  video_speed: { p: ['str', 'str', 'float'], r: 'bool' },
  video_gif: { p: ['str', 'str'], r: 'bool' },
  video_audio: { p: ['str', 'str'], r: 'bool' },
  video_frame: { p: ['str', 'str', 'float'], r: 'bool' },
  video_title: { p: ['str', 'str', 'str', 'float'], r: 'bool' },
  video_join: { p: ['str', 'str', 'str'], r: 'bool' },
  video_testsrc: { p: ['str', 'float', 'int', 'int'], r: 'bool' },
  video_from_frames: { p: ['str', 'str', 'int'], r: 'bool' },
  ai_image: { p: ['str', 'str'], r: 'bool' },
};

// ---------------------------------------------------------------- checker
function check(prog, opts = {}) {
  const structs = new Map(), enums = new Map(), fns = new Map(), generics = new Map(), types = new Set();
  const target = opts.target || 'js';
  for (const d of prog.decls) {
    if (d.k === 'struct') {
      if (structs.has(d.name)) throw new QError(`struct ${d.name} defined twice`, d.line);
      structs.set(d.name, d);
    }
  }
  for (const d of prog.decls) {
    if (d.k !== 'enum') continue;
    if (enums.has(d.name) || structs.has(d.name)) throw new QError(`${d.name} defined twice`, d.line);
    const seen = new Set();
    for (const v of d.variants) { if (seen.has(v.n)) throw new QError(`${d.name}.${v.n} defined twice`, d.line); seen.add(v.n); }
    enums.set(d.name, d);
  }
  const traits = new Map(), impls = new Map();   // impls: struct -> Map(method -> decl)
  for (const d of prog.decls) {
    if (d.k !== 'trait') continue;
    if (traits.has(d.name) || structs.has(d.name) || enums.has(d.name)) throw new QError(`${d.name} defined twice`, d.line);
    const seen = new Set();
    for (const m of d.methods) { if (seen.has(m.n)) throw new QError(`${d.name}.${m.n} declared twice`, d.line); seen.add(m.n); }
    traits.set(d.name, d);
  }
  for (const d of prog.decls) {
    if (d.k !== 'impl') continue;
    if (!traits.has(d.trait)) throw new QError(`unknown trait '${d.trait}'`, d.line);
    if (!structs.has(d.struct)) throw new QError(`unknown struct '${d.struct}' in impl`, d.line);
    let m = impls.get(d.struct); if (!m) { m = new Map(); impls.set(d.struct, m); }
    for (const f of d.methods) {
      const sig = traits.get(d.trait).methods.find(x => x.n === f.name);
      if (!sig) throw new QError(`${d.trait} has no method '${f.name}'`, f.line);
      if (m.has(f.name)) throw new QError(`${d.struct}.${f.name} is implemented twice`, f.line);
      if (!f.params.length || f.params[0].n !== 'self') throw new QError(`method ${f.name} must take self first`, f.line);
      f.params[0].t = d.struct;
      if (f.params.length - 1 !== sig.params.length) throw new QError(`${d.trait}.${f.name} takes ${sig.params.length} argument(s) after self`, f.line);
      f.params.slice(1).forEach((p, i) => { if (p.t !== sig.params[i].t) throw new QError(`${f.name}: argument ${i + 1} should be ${sig.params[i].t}, got ${p.t}`, f.line); });
      if (f.ret !== sig.ret) throw new QError(`${f.name} returns ${f.ret} but ${d.trait} declares ${sig.ret}`, f.line);
      f.selfType = d.struct; f.traitName = d.trait;
      m.set(f.name, f);
    }
    for (const sig of traits.get(d.trait).methods) if (!m.has(sig.n)) throw new QError(`${d.struct} does not implement ${d.trait}.${sig.n}`, d.line);
  }
  const validType = (t, line) => {
    if (isArr(t)) { validType(elOf(t), line); if (elOf(t) === 'void') throw new QError('array of void', line); types.add(t); return; }
    if (isFn(t)) {
      const [ps, ret] = fnSig(t);
      ps.forEach(p => validType(p, line));
      if (ret !== 'void') validType(ret, line);
      types.add(t); return;
    }
    if (isMap(t)) {
      const [k, v] = mapKV(t);
      if (k !== 'str' && k !== 'int') throw new QError(`map keys must be str or int, got ${k}`, line);
      if (v === 'void') throw new QError('map of void', line);
      validType(v, line); types.add(t); return;
    }
    if (typeof t === 'string' && t.startsWith('Promise<')) throw new QError('a promise cannot be a declared type: assign it to a let, then await it', line);
    if (!BASE.has(t) && !structs.has(t) && !enums.has(t) && !traits.has(t)) throw new QError(`unknown type '${t}'`, line);
  };
  for (const d of structs.values()) for (const f of d.fields) validType(f.t, d.line);
  for (const d of enums.values()) for (const v of d.variants) for (const f of v.fields) validType(f.t, d.line);
  for (const d of prog.decls) {
    if (d.k !== 'fn') continue;
    if (fns.has(d.name) || generics.has(d.name)) throw new QError(`function ${d.name} defined twice`, d.line);
    if (d.gparams && d.gparams.length) {
      const seen = new Set();
      for (const g of d.gparams) { if (seen.has(g)) throw new QError(`${d.name}: ${g} listed twice`, d.line); seen.add(g); }
      generics.set(d.name, d);
      continue;
    }
    d.params.forEach(p => validType(p.t, d.line)); validType(d.ret, d.line);
    fns.set(d.name, d);
  }
  const assignable = (from, to) => from === to || (from === 'int' && to === 'float')
    || (traits.has(to) && structs.has(from) && impls.has(from) && traits.get(to).methods.every(m => impls.get(from).has(m.n)));
  const tstr = t => t;
  let scopes = [new Map()], curFn = null, loop = 0, usesWeb = false;
  const globals = scopes[0];
  let closureN = 0;
  const closures = [];
  const lookup = n => {
    for (let i = scopes.length - 1; i >= 0; i--) {
      if (!scopes[i].has(n)) continue;
      const v = scopes[i].get(n);
      // a closure that reaches a name declared by an enclosing function captures
      // it: var by reference, let by value (the same value either way, since a
      // let cannot change)
      if (curFn && curFn.closure && v.owner && v.owner !== curFn.name && !curFn.params.some(p => p.n === n)) {
        if (!curFn.captures.some(c => c.n === n)) curFn.captures.push({ n, t: v.t, mut: v.mut });
        // a captured var is shared, so it lives in a heap cell the closure and
        // the enclosing function both point at; a let is copied by value
        if (v.mut && v.ownerFn) { if (!v.ownerFn.boxed) v.ownerFn.boxed = new Set(); v.ownerFn.boxed.add(n); }
      }
      return v;
    }
    return null;
  };
  const declare = (n, t, mut, line) => { if (scopes[scopes.length - 1].has(n)) throw new QError(`'${n}' already defined here`, line); scopes[scopes.length - 1].set(n, { t, mut, owner: curFn ? curFn.name : '$main', ownerFn: curFn || null }); };
  const calls = new Map(); // fn -> set of callee names (for async inference)
  const asyncRoots = new Set();
  const note = (callee, isAsyncBuiltin) => {
    const key = curFn ? curFn.name : '$main';
    if (isAsyncBuiltin) asyncRoots.add(key);
    else { if (!calls.has(key)) calls.set(key, new Set()); calls.get(key).add(callee); }
  };

  function expr(e, expect) {
    switch (e.k) {
      case 'num': {
        // ints are int64 on C and WASM, and a float64 in JavaScript. Past 2^53 a
        // JS number cannot hold an int exactly, so the same program would print
        // two different answers on two targets. The literal is refused here
        // instead of being quietly wrong at run time.
        if (e.t === 'int' && target !== 'c' && (e.v > 9007199254740991 || e.v < -9007199254740991))
          throw new QError(`${e.v} is past 2^53 - 1 (9007199254740991), the largest int a JS target holds exactly; build for native, or keep ints below 2^53`, e.line);
        return e.t;
      }
      case 'bool': return 'bool';
      case 'strlit': return e.t = 'str';
      case 'closure': {
        const line = e.line;
        e.params.forEach(p => validType(p.t, line));
        if (e.ret !== 'void') validType(e.ret, line);
        if (curFn && curFn.closure) throw new QError('a closure inside another closure is not supported yet', line);
        const rec = { name: '$cl' + (++closureN), params: e.params, ret: e.ret, closure: true, captures: [], boxed: new Set(), body: e.body };
        e.rec = rec;
        const saveFn = curFn, saveLoop = loop;
        curFn = rec; loop = 0;
        scoped(() => { e.params.forEach(p => declare(p.n, p.t, false, line)); stmts(e.body); });
        curFn = saveFn; loop = saveLoop;
        const ft = 'fn(' + e.params.map(p => p.t).join(',') + ')->' + e.ret;
        types.add(ft);
        closures.push(rec);
        return e.t = ft;
      }
      case 'id': {
        const v = lookup(e.name);
        if (v) return e.t = v.t;
        const f = fns.get(e.name);
        if (f && !f.gparams.length) {
          const ft = 'fn(' + f.params.map(p => p.t).join(',') + ')->' + f.ret;
          types.add(ft); e.fnref = e.name;
          return e.t = ft;
        }
        throw new QError(`unknown name '${e.name}'`, e.line);
      }
      case 'un': {
        const t = expr(e.e);
        if (e.op === '-') { if (!isNum(t)) throw new QError('cannot negate ' + t, e.line); return e.t = t; }
        if (t !== 'bool') throw new QError("'not' needs a bool", e.line); return e.t = 'bool';
      }
      case 'bin': {
        const a = expr(e.l), b = expr(e.r);
        const op = e.op;
        if (enums.has(a) || enums.has(b)) throw new QError(`cannot use '${op}' on ${enums.has(a) ? a : b} - use match`, e.line);
        if (op === '&&' || op === '||') { if (a !== 'bool' || b !== 'bool') throw new QError(`'${op === '&&' ? 'and' : 'or'}' needs bools`, e.line); return e.t = 'bool'; }
        if (op === '+' && a === 'str' && b === 'str') return e.t = 'str';
        if (['==', '!=', '<', '>', '<=', '>='].includes(op)) {
          if (isNum(a) && isNum(b)) return e.t = 'bool';
          if (a === b && (a === 'str' || a === 'bool') && (op === '==' || op === '!=' || a === 'str')) return e.t = 'bool';
          throw new QError(`cannot compare ${a} with ${b}`, e.line);
        }
        if (!isNum(a) || !isNum(b)) throw new QError(`'${op}' does not work on ${a} and ${b}` + (a === 'str' || b === 'str' ? ' (use "{x}" or str(x) to join text with numbers)' : ''), e.line);
        if (op === '%' && (a !== 'int' || b !== 'int')) throw new QError("'%' needs two ints", e.line);
        return e.t = (a === 'float' || b === 'float') ? 'float' : 'int';
      }
      case 'arr': {
        let el = expect && isArr(expect) ? elOf(expect) : null;
        if (!e.items.length) { if (!el) throw new QError('empty array needs a type, e.g. let a: [int] = []', e.line); }
        e.items.forEach((it, i) => {
          const t = expr(it, el);
          if (!el) el = t;
          else if (!assignable(t, el)) {
            if (i > 0 && el === 'int' && t === 'float') { el = 'float'; } else throw new QError(`array item is ${t}, expected ${el}`, it.line);
          }
        });
        if (el === 'void') throw new QError('bad array item', e.line);
        e.t = '[' + el + ']'; types.add(e.t); return e.t;
      }
      case 'slit': {
        const d = structs.get(e.name);
        const seen = new Set();
        for (const f of e.fields) {
          const fd = d.fields.find(x => x.n === f.n);
          if (!fd) throw new QError(`${e.name} has no field '${f.n}'`, e.line);
          const t = expr(f.e, fd.t);
          if (!assignable(t, fd.t)) throw new QError(`field ${f.n} is ${fd.t}, got ${t}`, e.line);
          seen.add(f.n);
        }
        for (const fd of d.fields) if (!seen.has(fd.n)) throw new QError(`missing field '${fd.n}' in ${e.name}`, e.line);
        return e.t = e.name;
      }
      case 'fld': {
        const t = expr(e.e);
        const d = structs.get(t);
        if (!d) throw new QError(`${t} has no fields`, e.line);
        const fd = d.fields.find(x => x.n === e.name);
        if (!fd) throw new QError(`${t} has no field '${e.name}'`, e.line);
        return e.t = fd.t;
      }
      case 'idx': {
        const t = expr(e.e);
        if (!isArr(t)) throw new QError(`cannot index ${t}`, e.line);
        if (expr(e.i) !== 'int') throw new QError('index must be int', e.line);
        return e.t = elOf(t);
      }
      case 'ctor': {
        const d = enums.get(e.en);
        const vi = d.variants.findIndex(v => v.n === e.variant);
        if (vi < 0) throw new QError(`${e.en} has no variant '${e.variant}'`, e.line);
        const v = d.variants[vi];
        if (e.args.length !== v.fields.length) throw new QError(`${e.en}.${v.n} takes ${v.fields.length} value(s), got ${e.args.length}`, e.line);
        e.args.forEach((a, i) => { const t = expr(a, v.fields[i].t); if (!assignable(t, v.fields[i].t)) throw new QError(`${e.en}.${v.n}: argument ${i + 1} should be ${v.fields[i].t}, got ${t}`, e.line); });
        e.vi = vi; e.enum = d; return e.t = e.en;
      }
      case 'evariant': {
        const d = enums.get(e.en);
        const vi = d.variants.findIndex(v => v.n === e.variant);
        if (vi < 0) throw new QError(`${e.en} has no variant '${e.variant}'`, e.line);
        const v = d.variants[vi];
        if (v.fields.length) throw new QError(`${e.en}.${v.n} carries values: write ${e.en}.${v.n}(...)`, e.line);
        e.vi = vi; e.enum = d; return e.t = e.en;
      }
      case 'await': {
        const t = expr(e.e);
        if (e.e.k === 'call') e.e.awaited = true;
        if (e.e.k === 'sleep' || (e.e.k === 'call' && e.e.name === 'sleep')) e.e.awaited = true;
        if (!(typeof t === 'string' && t.startsWith('Promise<'))) throw new QError('await needs a call to an async function', e.line);
        return e.t = t.slice(8, -1);
      }
      case 'mcall': {
        const t = expr(e.e);
        const line = e.line;
        if (structs.has(t)) {
          const im = impls.get(t);
          const fn = im && im.get(e.name);
          if (!fn) throw new QError(`${t} has no method '${e.name}'`, line);
          const ps = fn.params.slice(1);
          if (e.args.length !== ps.length) throw new QError(`${t}.${e.name} takes ${ps.length} argument(s), got ${e.args.length}`, line);
          e.args.forEach((a, i) => { const at = expr(a, ps[i].t); if (!assignable(at, ps[i].t)) throw new QError(`${t}.${e.name}: argument ${i + 1} should be ${ps[i].t}, got ${at}`, line); });
          e.dispatch = 'static'; e.implFn = fn; e.structName = t;
          return e.t = fn.ret;
        }
        if (traits.has(t)) {
          const sig = traits.get(t).methods.find(m => m.n === e.name);
          if (!sig) throw new QError(`${t} has no method '${e.name}'`, line);
          if (e.args.length !== sig.params.length) throw new QError(`${t}.${e.name} takes ${sig.params.length} argument(s), got ${e.args.length}`, line);
          e.args.forEach((a, i) => { const at = expr(a, sig.params[i].t); if (!assignable(at, sig.params[i].t)) throw new QError(`${t}.${e.name}: argument ${i + 1} should be ${sig.params[i].t}, got ${at}`, line); });
          e.dispatch = 'dynamic'; e.traitName = t;
          return e.t = sig.ret;
        }
        throw new QError(`${t} has no methods`, line);
      }
      case 'call': return call(e, expect);
    }
    throw new QError('bad expression ' + e.k, e.line);
  }

  function need(e, n) { if (e.args.length !== n) throw new QError(`${e.name} takes ${n} argument(s), got ${e.args.length}`, e.line); }

  function subst(t, sub) {
    if (sub.has(t)) return sub.get(t);
    if (isArr(t)) return '[' + subst(elOf(t), sub) + ']';
    if (isMap(t)) { const [k, v] = mapKV(t); return 'map[' + subst(k, sub) + ',' + subst(v, sub) + ']'; }
    if (isFn(t)) { const [ps, ret] = fnSig(t); return 'fn(' + ps.map(p => subst(p, sub)).join(',') + ')->' + subst(ret, sub); }
    return t;
  }
  function substTypes(list, sub) {
    for (const st of list) {
      if (!st || typeof st !== 'object') continue;
      if (st.k === 'let' && st.type) st.type = subst(st.type, sub);
      if (st.body) substTypes(st.body, sub);
      if (st.a) substTypes(st.a, sub);
      if (st.b) substTypes(st.b, sub);
      if (st.arms) for (const arm of st.arms) substTypes(arm.body, sub);
    }
  }
  function instantiate(g, argTypes, line) {
    const sub = new Map();
    g.params.forEach((p, i) => {
      const bind = (t, a, pi) => {
        if (g.gparams.includes(t)) {
          if (sub.has(t) && sub.get(t) !== a) throw new QError(`${g.name}: ${t} cannot be both ${sub.get(t)} and ${a}`, line);
          sub.set(t, a); return;
        }
        if (isArr(t) || isArr(a)) {
          if (!isArr(t) || !isArr(a)) throw new QError(`${g.name}: argument ${pi + 1} should be ${subst(t, sub)}, got ${a}`, line);
          bind(elOf(t), elOf(a), pi); return;
        }
        if (t !== a && !(t === 'float' && a === 'int')) throw new QError(`${g.name}: argument ${pi + 1} should be ${t}, got ${a}`, line);
      };
      bind(p.t, argTypes[i], i);
    });
    const missing = g.gparams.filter(t => !sub.has(t));
    if (missing.length) throw new QError(`${g.name}: cannot work out ${missing.join(', ')} from the arguments`, line);
    const key = g.name + '$' + g.gparams.map(t => sub.get(t)).join('_');
    if (fns.has(key)) return fns.get(key);
    const instBody = JSON.parse(JSON.stringify(g.body));
    substTypes(instBody, sub);
    const inst = { k: 'fn', name: key, gparams: [], params: g.params.map(p => ({ n: p.n, t: subst(p.t, sub) })), ret: subst(g.ret, sub), body: instBody, line: g.line, inst: true };
    fns.set(key, inst);
    const saveFn = curFn, saveScopes = scopes, saveLoop = loop;
    curFn = inst; loop = 0; scopes = [globals];
    scoped(() => { for (const p of inst.params) declare(p.n, p.t, false, inst.line); stmts(inst.body); });
    if (inst.ret !== 'void' && !alwaysReturns(inst.body)) inst.needsTail = true;
    curFn = saveFn; scopes = saveScopes; loop = saveLoop;
    return inst;
  }
  function call(e, expect) {
    const n = e.name, line = e.line;
    const g = generics.get(n);
    if (g) {
      need(e, g.params.length);
      const at = e.args.map(a => expr(a));
      const inst = instantiate(g, at, line);
      e.name = inst.name; e.user = true; return e.t = inst.ret;
    }
    const u = fns.get(n);
    if (u) {
      need(e, u.params.length);
      e.args.forEach((a, i) => {
        const t = expr(a, u.params[i].t);
        if (!assignable(t, u.params[i].t)) throw new QError(`${n}: argument ${i + 1} should be ${u.params[i].t}, got ${t}`, line);
      });
      note(n); e.user = true; e.asyncUser = !!u.async; return e.t = u.async ? 'Promise<' + u.ret + '>' : u.ret;
    }
    const lv = lookup(n);
    if (lv) {
      if (!isFn(lv.t)) throw new QError(`'${n}' is not a function (it is ${lv.t})`, line);
      const [ps, ret] = fnSig(lv.t);
      need(e, ps.length);
      e.args.forEach((a, i) => {
        const t = expr(a, ps[i]);
        if (!assignable(t, ps[i])) throw new QError(`${n}: argument ${i + 1} should be ${ps[i]}, got ${t}`, line);
      });
      e.thru = true; e.sig = { params: ps, ret }; return e.t = ret;
    }
    const A = e.args;
    const med = MEDIA[n];
    if (med) {
      need(e, med.p.length);
      if (med.native && target !== 'c') throw new QError(`${n} is native-only (build with --target native)`, line);
      A.forEach((a, i) => { const t = expr(a); const w = med.p[i]; if (w === 'float' ? !isNum(t) : t !== w) throw new QError(`${n}: argument ${i + 1} should be ${w}, got ${t}`, line); });
      e.media = true; return e.t = med.r;
    }
    const ai = AI[n];
    if (ai) {
      need(e, 1);
      const t = expr(A[0]);
      if (t !== 'str') throw new QError(`${n} takes a string prompt, got ${t}`, line);
      if (target === 'wasm') throw new QError(`${n} is not supported by the wasm backend yet`, line);
      e.ai = true;
      if (target !== 'c') note(n, true);   // JS: async; C: one blocking request
      return e.t = ai.r;
    }
    const dl = DOWNLOAD[n];
    if (dl) {
      need(e, 2);
      const t0 = expr(A[0]);
      if (t0 !== 'str') throw new QError(`${n}: argument 1 should be the file name, a str`, line);
      const t1 = expr(A[1]);
      const want = dl.p[1];
      if (want === '[int]' ? t1 !== '[int]' : t1 !== want) throw new QError(`${n}: argument 2 should be ${want === '[int]' ? 'an [int] of bytes' : want}, got ${t1}`, line);
      e.dl = true; return e.t = 'bool';
    }
    const web = WEB[n];
    // the native window has its own version of a few of these (mouse_clicked takes
    // a button there, text_width measures the window's font), so on --target windows
    // --gui the window's definition wins over the web one
    if (web && !(target === 'c' && opts.gui && GUI_ONLY[n])) {
      usesWeb = true;
      if (target === 'c' && !opts.gui) throw new QError(`'${n}' is a web-only built-in. Compile with --target js, or run in the browser`, line);
      if (web.special) { // frame(fnName)
        need(e, 1);
        if (A[0].k !== 'id' || !fns.has(A[0].name)) throw new QError('frame needs the name of a function: frame(update)', line);
        const f = fns.get(A[0].name);
        if (f.params.length !== 1 || f.params[0].t !== 'float' || f.ret !== 'void') throw new QError(`${f.name} must be: fn ${f.name}(dt: float)`, line);
        A[0].t = 'fn'; e.web = true; return e.t = 'void';
      }
      need(e, web.p.length);
      A.forEach((a, i) => { const t = expr(a); const w = web.p[i]; if (w === 'num' ? !isNum(t) : t !== w) throw new QError(`${n}: argument ${i + 1} should be ${w === 'num' ? 'a number' : w}, got ${t}`, line); });
      if (web.async) note(n, true);
      e.web = true; return e.t = web.r;
    }
    const fsOnly = NATIVE_FS[n];
    if (fsOnly) {
      if (target !== 'c') throw new QError(`'${n}' is native-only: build with --target native or --target windows`, line);
      need(e, fsOnly.p.length);
      A.forEach((a, i) => { const t = expr(a); if (t !== 'str') throw new QError(`${n}: argument ${i + 1} should be str, got ${t}`, line); });
      if (isArr(fsOnly.r)) types.add(fsOnly.r);
      e.web = true; return e.t = fsOnly.r;
    }
    const guiOnly = GUI_ONLY[n];
    if (guiOnly) {
      if (target !== 'c' || !opts.gui) throw new QError(`'${n}' is a native-window built-in: build with --target windows --gui or --target c --gui`, line);
      need(e, guiOnly.p.length);
      A.forEach((a, i) => { const t = expr(a); const w = guiOnly.p[i]; if (w === 'num' ? !isNum(t) : t !== w) throw new QError(`${n}: argument ${i + 1} should be ${w === 'num' ? 'a number' : w}, got ${t}`, line); });
      e.web = true; return e.t = guiOnly.r;
    }
    switch (n) {
      case 'print': A.forEach(a => { const t = expr(a); if (!['int', 'float', 'bool', 'str'].includes(t)) throw new QError(`print cannot show ${t} yet`, line); }); return e.t = 'void';
      case 'len': { need(e, 1); const t = expr(A[0]); if (!isArr(t) && !isMap(t) && t !== 'str') throw new QError('len needs an array, map or str', line); return e.t = 'int'; }
      case 'push': {
        need(e, 2); const t = expr(A[0]); if (!isArr(t)) throw new QError('push needs an array', line);
        const v = expr(A[1], elOf(t)); if (!assignable(v, elOf(t))) throw new QError(`push: array holds ${elOf(t)}, got ${v}`, line); return e.t = 'void';
      }
      case 'pop': { need(e, 1); const t = expr(A[0]); if (!isArr(t)) throw new QError('pop needs an array', line); return e.t = elOf(t); }
      case 'map_new': {
        need(e, 0);
        if (!isMap(expect)) throw new QError('map_new needs a type, e.g. let m: map[str, int] = map_new()', line);
        types.add(expect); return e.t = expect;
      }
      case 'map_set': {
        need(e, 3); const t = expr(A[0]); if (!isMap(t)) throw new QError('map_set needs a map', line);
        const [k, v] = mapKV(t);
        const kt = expr(A[1], k); if (!assignable(kt, k)) throw new QError(`map_set: key is ${k}, got ${kt}`, line);
        const vt = expr(A[2], v); if (!assignable(vt, v)) throw new QError(`map_set: value is ${v}, got ${vt}`, line);
        return e.t = 'void';
      }
      case 'map_get': {
        need(e, 2); const t = expr(A[0]); if (!isMap(t)) throw new QError('map_get needs a map', line);
        const [k, v] = mapKV(t);
        const kt = expr(A[1], k); if (!assignable(kt, k)) throw new QError(`map_get: key is ${k}, got ${kt}`, line);
        return e.t = v;
      }
      case 'map_has': case 'map_del': {
        need(e, 2); const t = expr(A[0]); if (!isMap(t)) throw new QError(`${n} needs a map`, line);
        const [k] = mapKV(t);
        const kt = expr(A[1], k); if (!assignable(kt, k)) throw new QError(`${n}: key is ${k}, got ${kt}`, line);
        return e.t = n === 'map_has' ? 'bool' : 'void';
      }
      case 'map_keys': {
        need(e, 1); const t = expr(A[0]); if (!isMap(t)) throw new QError('map_keys needs a map', line);
        const [k] = mapKV(t); types.add('[' + k + ']'); return e.t = '[' + k + ']';
      }
      case 'str': { need(e, 1); const t = expr(A[0]); if (!['int', 'float', 'bool', 'str'].includes(t)) throw new QError(`str cannot convert ${t}`, line); return e.t = 'str'; }
      case 'int': { need(e, 1); const t = expr(A[0]); if (!['int', 'float', 'str'].includes(t)) throw new QError(`int cannot convert ${t}`, line); return e.t = 'int'; }
      case 'float': { need(e, 1); const t = expr(A[0]); if (!['int', 'float', 'str'].includes(t)) throw new QError(`float cannot convert ${t}`, line); return e.t = 'float'; }
      case 'band': case 'bor': case 'bxor': case 'shl': case 'shr': {
        // 32-bit unsigned bitwise: the same answer on C, JS and wasm, which is
        // what a checksum or a PNG header needs
        need(e, 2);
        A.forEach(a => { const t = expr(a); if (t !== 'int') throw new QError(`${n} needs two ints, got ${t}`, line); });
        return e.t = 'int';
      }
      case 'sqrt': case 'sin': case 'cos': case 'tan': case 'asin': case 'acos':
      case 'floor': case 'ceil': case 'round': case 'exp': case 'log': {
        need(e, 1); if (!isNum(expr(A[0]))) throw new QError(`${n} needs a number`, line); return e.t = 'float';
      }
      case 'pow': case 'atan2': { need(e, 2); if (!isNum(expr(A[0])) || !isNum(expr(A[1]))) throw new QError(`${n} needs numbers`, line); return e.t = 'float'; }
      case 'abs': { need(e, 1); const t = expr(A[0]); if (!isNum(t)) throw new QError('abs needs a number', line); return e.t = t; }
      case 'min': case 'max': {
        need(e, 2); const a = expr(A[0]), b = expr(A[1]); if (!isNum(a) || !isNum(b)) throw new QError(`${n} needs numbers`, line);
        return e.t = (a === 'float' || b === 'float') ? 'float' : 'int';
      }
      case 'substr': { need(e, 3); if (expr(A[0]) !== 'str' || expr(A[1]) !== 'int' || expr(A[2]) !== 'int') throw new QError('substr(text, start, end)', line); return e.t = 'str'; }
      case 'fmt': { need(e, 2); if (!isNum(expr(A[0])) || expr(A[1]) !== 'int') throw new QError('fmt(number, decimals)', line); return e.t = 'str'; }
      case 'clock': case 'random': need(e, 0); return e.t = 'float';
      case 'dom_text': {
        need(e, 2);
        if (target === 'c') throw new QError('dom_text is for the web: build with --target js or wasm', line);
        const a = expr(e.args[0]), b = expr(e.args[1]);
        if (a !== 'str' || b !== 'str') throw new QError('dom_text takes an element id and a string', line);
        e.dom = true; return e.t = 'void';
      }
      case 'dom_value': {
        need(e, 1);
        if (target === 'c') throw new QError('dom_value is for the web: build with --target js or wasm', line);
        if (expr(e.args[0]) !== 'str') throw new QError('dom_value takes an element id', line);
        e.dom = true; return e.t = 'str';
      }
      case 'sleep': { need(e, 1); const t = expr(e.args[0]); if (t !== 'int') throw new QError('sleep takes milliseconds as an int', line); note('sleep', true); e.user = false; return e.t = 'Promise<void>'; }
      case 'rss_kb': need(e, 0); return e.t = 'int';
      case 'exit': { need(e, 1); if (expr(A[0]) !== 'int') throw new QError('exit(code)', line); return e.t = 'void'; }
      case 'assert': {
        if (A.length < 1 || A.length > 2) throw new QError('assert(cond) or assert(cond, message)', line);
        if (expr(A[0]) !== 'bool') throw new QError('assert needs a bool', line);
        if (A[1] && expr(A[1]) !== 'str') throw new QError('assert message must be str', line);
        return e.t = 'void';
      }
    }
    throw new QError(`unknown function '${n}'`, line);
  }

  const alwaysReturns = body => {
    const l = body[body.length - 1];
    if (!l) return false;
    if (l.k === 'ret') return true;
    if (l.k === 'if' && l.b) return alwaysReturns(l.a) && alwaysReturns(l.b);
    return false;
  };

  function stmts(list) { for (const s of list) stmt(s); }
  function scoped(fn) { scopes.push(new Map()); try { fn(); } finally { scopes.pop(); } }
  function stmt(s) {
    switch (s.k) {
      case 'match': {
        const t = expr(s.e);
        const d = enums.get(t);
        if (!d) throw new QError(`match needs an enum value, got ${t}`, s.line);
        s.en = t; s.enum = d;
        const covered = new Set(); let wild = -1;
        s.arms.forEach((arm, ai) => {
          if (wild >= 0) throw new QError('this arm is unreachable: _ is already handled above', arm.line);
          if (arm.wild) { wild = ai; return; }
          if (arm.en !== d.name) throw new QError(`this match is on ${d.name}, not ${arm.en}`, arm.line);
          const vi = d.variants.findIndex(v => v.n === arm.variant);
          if (vi < 0) throw new QError(`${d.name} has no variant '${arm.variant}'`, arm.line);
          if (covered.has(vi)) throw new QError(`${d.name}.${arm.variant} is handled twice`, arm.line);
          covered.add(vi);
          const v = d.variants[vi];
          if (arm.binds.length !== v.fields.length) throw new QError(`${d.name}.${arm.variant} binds ${v.fields.length} name(s), got ${arm.binds.length}`, arm.line);
          arm.vi = vi;
          scoped(() => {
            arm.binds.forEach((b, i) => declare(b, v.fields[i].t, false, arm.line));
            stmts(arm.body);
          });
        });
        if (wild < 0) {
          const missing = d.variants.filter((v, i) => !covered.has(i)).map(v => v.n);
          if (missing.length) throw new QError(`match on ${d.name} is not exhaustive: missing ${missing.join(', ')}`, s.line);
        }
        break;
      }
      case 'let': {
        if (s.type) validType(s.type, s.line);
        const t = expr(s.e, s.type);
        if (t === 'void') throw new QError('this has no value', s.line);
        if (s.type) { if (!assignable(t, s.type)) throw new QError(`${s.name} is ${s.type} but the value is ${t}`, s.line); s.t = s.type; }
        else s.t = t;
        declare(s.name, s.t, s.mut, s.line); break;
      }
      case 'assign': {
        const tt = expr(s.target);
        if (s.target.k === 'id' && !lookup(s.target.name).mut) throw new QError(`'${s.target.name}' was made with let. Use var if it must change`, s.line);
        const t = expr(s.e, tt);
        if (s.op === '=') { if (!assignable(t, tt)) throw new QError(`cannot put ${t} into ${tt}`, s.line); }
        else {
          if (tt === 'str' && s.op === '+=' && t === 'str') { /* ok */ }
          else if (isNum(tt) && isNum(t)) { if (tt === 'int' && t === 'float') throw new QError('cannot put float into int (use int(x))', s.line); if (s.op === '%=' && (tt !== 'int' || t !== 'int')) throw new QError("'%=' needs ints", s.line); }
          else throw new QError(`'${s.op}' does not work on ${tt} and ${t}`, s.line);
        }
        s.tt = tt; break;
      }
      case 'if':
        if (expr(s.c) !== 'bool') throw new QError('if needs a bool condition', s.line);
        scoped(() => stmts(s.a)); if (s.b) scoped(() => stmts(s.b)); break;
      case 'while':
        if (expr(s.c) !== 'bool') throw new QError('while needs a bool condition', s.line);
        loop++; scoped(() => stmts(s.body)); loop--; break;
      case 'forr':
        if (expr(s.from) !== 'int' || expr(s.to) !== 'int') throw new QError('range bounds must be int', s.line);
        loop++; scoped(() => { declare(s.v, 'int', false, s.line); stmts(s.body); }); loop--; break;
      case 'fore': {
        const t = expr(s.e);
        if (!isArr(t)) throw new QError('for..in needs an array or a range like 0..10', s.line);
        s.t = elOf(t);
        loop++; scoped(() => { declare(s.v, s.t, false, s.line); stmts(s.body); }); loop--; break;
      }
      case 'ret': {
        if (!curFn) throw new QError('return outside a function', s.line);
        if (s.e) {
          const t = expr(s.e, curFn.ret);
          if (curFn.ret === 'void') throw new QError('this function returns nothing', s.line);
          if (!assignable(t, curFn.ret)) throw new QError(`function returns ${curFn.ret} but this is ${t}`, s.line);
        } else if (curFn.ret !== 'void') throw new QError(`needs a ${curFn.ret} value`, s.line);
        break;
      }
      case 'break': case 'continue': if (!loop) throw new QError(`${s.k} outside a loop`, s.line); break;
      case 'expr': {
        if (s.e.k !== 'call' && s.e.k !== 'await') throw new QError('this expression does nothing', s.line);
        expr(s.e); break;
      }
    }
  }

  // top level lets are globals: check them in order, before function bodies
  // but functions may only use globals declared above them in the file order we process.
  for (const s of prog.stmts) {
    if (s.k === 'let') stmt(s);
  }
  const savedTop = scopes;
  for (const d of prog.decls) {
    if (d.k === 'fn' || d.k === 'test') {
      if (d.k === 'fn' && d.gparams && d.gparams.length) continue;
      curFn = d.k === 'fn' ? d : { name: '$test_' + d.line, ret: 'void', params: [] };
      if (d.k === 'test') d.fname = curFn.name;
      loop = 0;
      scopes = [globals];
      try {
        scoped(() => {
          if (d.k === 'fn') for (const p of d.params) declare(p.n, p.t, false, d.line);
          stmts(d.body);
        });
      } catch (e) {
        // an error inside a module function is not the user's mistake, and
        // blaming the user's file for it is worse than useless
        if (e instanceof QError && d._file && !e._moduleTag) {
          e._moduleTag = true;
          e.moduleFile = d._file; e.moduleUse = d._mod;
        }
        throw e;
      }
      if (d.k === 'fn' && d.ret !== 'void' && !alwaysReturns(d.body)) d.needsTail = true;
      curFn = null;
    }
  }
  for (const [sname, ms] of impls) {
    for (const d of ms.values()) {
      if (d.checked) continue;
      d.checked = true;
      curFn = d; loop = 0; scopes = [globals];
      d.params.forEach(p => validType(p.t, d.line));
      validType(d.ret, d.line);
      scoped(() => { for (const p of d.params) declare(p.n, p.t, false, d.line); stmts(d.body); });
      if (d.ret !== 'void' && !alwaysReturns(d.body)) d.needsTail = true;
      curFn = null;
    }
  }
  scopes = savedTop; curFn = null;
  // top-level non-let statements, in a fresh scope chain that sees globals
  for (const s of prog.stmts) if (s.k !== 'let') stmt(s);
  if (fns.has('main')) { /* allowed; user main is just a function */ }

  // async inference: functions that (transitively) reach an async builtin
  const isAsync = new Set(asyncRoots);
  const explicitAsync = new Set();
  for (const d of fns.values()) if (d.async) { isAsync.add(d.name); explicitAsync.add(d.name); }
  let changed = true;
  while (changed) {
    changed = false;
    for (const [f, cs] of calls) if (!isAsync.has(f)) for (const c of cs) if (isAsync.has(c)) { isAsync.add(f); changed = true; break; }
  }
  for (const d of fns.values()) if (!d.boxed) d.boxed = new Set();
  return { structs, enums, fns, generics, types, traits, impls, isAsync, explicitAsync, usesWeb, globals, closures };
}

// ---------------------------------------------------------------- modules
// A standard module is a .avk file in lib/ that the compiler reads and splices
// in ahead of the program: `use model` puts the whole model library (points,
// faces, the .obj writer, the four primitives, the rig, the animation file) in
// scope with no files to copy and no join step. A module's own test blocks stay
// in the module: they run with `avelrik test lib/model.avk`, not in the program
// that uses it.
const AVELRIK_HOME = (typeof process !== 'undefined' && process.env && process.env.AVELRIK_HOME) || path.join(__dirname, '..');
const MODULE_DIR = path.join(AVELRIK_HOME, 'lib');
function moduleSource(name) {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) throw new QError(`'${name}' is not a module name`);
  const file = path.join(MODULE_DIR, name + '.avk');
  const vfs = globalThis.__AVELRIK_LIB__;
  if (vfs && typeof vfs['lib/' + name + '.avk'] === 'string') return vfs['lib/' + name + '.avk'];
  try { return fs.readFileSync(file, 'utf8'); } catch (e) { throw new QError(`no standard module named '${name}' (looked for ${file})`); }
}
// ---------------------------------------------------------------- the model catalog
// lib/models/ holds the animal library: the shared anatomy, the palettes, and
// eight family files. A builder is a function that takes a few numbers and
// returns a Kit, and every declared builder is named in families.txt. The
// dependency is real and the build order is fixed - anatomy and palettes come
// before a family, and a family's generated half comes after its hand-written
// half - so `use models(name, ...)` pulls exactly the spine plus the families
// those names live in, and nothing else. That is what keeps a program that
// wants one animal from compiling all 507.
const MODELS_DIR = path.join(MODULE_DIR, 'models');
// families.txt names the group the way a biologist would; the file is named
// after the body plan. Both names are real, so the mapping is written down once.
const MODEL_FAMILY_FILE = {
  amphibians: 'amph', arachnids: 'arach', birds: 'bird', crustaceans: 'crust',
  fish: 'fish', reptiles: 'herp', insects: 'insect', mammals: 'quad',
};
const MODEL_FAMILY_ORDER = ['amph', 'arach', 'bird', 'crust', 'fish', 'herp', 'insect', 'quad'];
const MODEL_SPINE = ['anatomy', 'audit', 'palettes', 'palettes_gen'];

function modelsFile(name) {
  const vfs = globalThis.__AVELRIK_LIB__;
  if (vfs && typeof vfs['lib/models/' + name] === 'string') return vfs['lib/models/' + name];
  try { return fs.readFileSync(path.join(MODELS_DIR, name), 'utf8'); }
  catch (e) { throw new QError(`the model catalog is missing lib/models/${name}`); }
}

// name -> family, from families.txt. The file is data: one line per builder.
function modelFamilies() {
  const out = new Map();
  for (const line of modelsFile('families.txt').split('\n')) {
    const t = line.trim();
    if (!t || t.startsWith('#')) continue;
    const [name, fam] = t.split(/\s+/);
    if (name && fam) out.set(name, fam);
  }
  return out;
}

// the arity of every builder in a family file, so the dispatcher calls each
// one with the arguments it declares instead of guessing
function modelArity(src, into) {
  const re = /^fn\s+(g[A-Za-z0-9_]*)\s*\(([^)]*)\)/gm;
  let m;
  while ((m = re.exec(src))) {
    const ps = m[2].trim();
    into.set(m[1], ps ? ps.split(',').length : 0);
  }
  return into;
}

function stripUses(src) {
  return src.split('\n').filter(l => !/^\s*use\s+[A-Za-z_][A-Za-z0-9_]*\s*$/.test(l)).join('\n');
}

function modelCatalogSource(names, target, skip = new Set()) {
  const fams = modelFamilies();
  let picked = [];
  if (names === null) picked = [...fams.keys()];
  else {
    for (const raw of names) {
      const n = fams.has(raw) ? raw : ('g_' + raw);
      if (!fams.has(n)) throw new QError(`no model named '${raw}' in the catalog (families.txt lists ${fams.size})`);
      picked.push(n);
    }
  }
  picked = [...new Set(picked)];
  const need = new Set();
  for (const n of picked) {
    const file = MODEL_FAMILY_FILE[fams.get(n)];
    if (!file) throw new QError(`the catalog names family '${fams.get(n)}' for ${n} but there is no file for it`);
    need.add(file);
  }
  // a program that already wrote `use model` has it spliced above this point,
  // and a module it used may have done the same, so the catalog only brings the
  // model runtime when nobody else has
  let src = skip.has('model') ? '' : moduleSource('model') + '\n';
  for (const f of MODEL_SPINE) if (!skip.has(f)) src += modelsFile(f + '.avk') + '\n';
  const arity = new Map();
  for (const f of MODEL_FAMILY_ORDER) {
    if (!need.has(f)) continue;
    src += modelsFile('fam_' + f + '.avk') + '\n';
    src += modelsFile('fam_' + f + '_gen.avk') + '\n';
    modelArity(modelsFile('fam_' + f + '_gen.avk'), arity);
  }
  // nativefile is the three calls that need a disk. On the native target the
  // library's own copy is used as it stands; on JS and WASM the one function
  // the anatomy calls (the fast PNG encoder) falls back to the portable one,
  // which writes the same pixels through the download path.
  if (skip.has('nativefile')) src += '';
  else if (target === 'c') src += stripUses(moduleSource('nativefile')) + '\n';
  else src += 'fn frame_png_fast(path: str) -> bool { return frame_png(path) }\n';
  // the dispatcher: a name picks a builder, and every builder is called with
  // the arguments it declares. A name may be written with or without "g_".
  const lines = [];
  lines.push('fn model_norm(name: str) -> str {');
  // a name the catalog already spells out is left alone: only mammals start
  // with "g_", so the old rule turned every bird, fish, reptile and insect name
  // into "g_" plus a name that never matched, and the caller got an empty kit
  // instead of an animal
  for (const n of picked) lines.push(`  if name == "${n}" { return "${n}" }`);
  lines.push('  if len(name) > 1 and substr(name, 0, 2) == "g_" { return name }');
  lines.push('  return "g_" + name');
  lines.push('}');
  lines.push('fn model_kit(name: str, size: float, pose: str, spread: float) -> Kit {');
  lines.push('  let n: str = model_norm(name)');
  for (const n of picked) {
    const a = arity.get(n) || 2;
    const call = a >= 3 ? `${n}(size, pose, spread)` : `${n}(size, pose)`;
    lines.push(`  if n == "${n}" { return ${call} }`);
  }
  lines.push('  return kit_new(n, size)');
  lines.push('}');
  lines.push('fn model_parts(name: str, size: float, pose: str, spread: float) -> [Part] {');
  lines.push('  return model_kit(name, size, pose, spread).parts');
  lines.push('}');
  lines.push('fn model_mesh(name: str, size: float, pose: str, spread: float) -> Mesh {');
  lines.push('  return assemble(model_kit(name, size, pose, spread).parts).mesh');
  lines.push('}');
  lines.push('fn model_has(name: str) -> bool {');
  lines.push('  let n: str = model_norm(name)');
  lines.push('  return ' + picked.map(n => `n == "${n}"`).join(' or '));
  lines.push('}');
  lines.push(`fn model_count() -> int { return ${picked.length} }`);
  lines.push('fn model_names() -> [str] {');
  lines.push('  return [' + picked.map(n => `"${n}"`).join(', ') + ']');
  lines.push('}');
  lines.push('fn model_family(name: str) -> str {');
  lines.push('  let n: str = model_norm(name)');
  for (const n of picked) lines.push(`  if n == "${n}" { return "${fams.get(n)}" }`);
  lines.push('  return ""');
  lines.push('}');
  return src + '\n' + lines.join('\n') + '\n';
}

// A module may build a struct that another module declares - `Part { .. }` in a
// module that only uses the model library - so the parser needs every struct and
// enum name from the whole splice, not just the names in one file. expandModules
// scans the closure first and hands the sets in.
function parseModule(name, names, enums) {
  const toks = lex(moduleSource(name));
  return new Parser(toks, names, enums).program();
}
// Names a program declares, so the parser knows `Mesh { .. }` is a struct
// literal. A module's names count too: `use model` has to be understood before
// the program that uses it is parsed.
function scanDeclNames(toks, names, enums) {
  for (let i = 0; i < toks.length - 1; i++) {
    if (toks[i].t !== 'kw' || toks[i + 1].t !== 'id') continue;
    if (toks[i].v === 'struct') names.add(toks[i + 1].v);
    if (toks[i].v === 'enum') enums.add(toks[i + 1].v);
  }
}
function usedModules(toks) {
  const out = [];
  for (let i = 0; i < toks.length - 1; i++) if (toks[i].t === 'kw' && toks[i].v === 'use' && toks[i + 1].t === 'id') out.push(toks[i + 1].v);
  return out;
}
function parseSource(src, opts = {}) {
  const toks = lex(src);
  const names = new Set(), enums = new Set();
  scanDeclNames(toks, names, enums);
  const seen = new Set();
  const addModule = (name) => {
    if (seen.has(name)) return;
    if (name === 'models') return;   // the catalog is not a file: expandModules builds it
    seen.add(name);
    const mtoks = lex(moduleSource(name));
    scanDeclNames(mtoks, names, enums);
    for (const inner of usedModules(mtoks)) addModule(inner);
  };
  for (const name of usedModules(toks)) addModule(name);
  return expandModules(new Parser(toks, names, enums).program(), opts);
}

// A module brings its whole file in, and a program that uses one function of it
// used to pay for every other function in that file: one unused function that
// called a native-only builtin made the program unbuildable for the web, and the
// error blamed the user's file. So the functions a program cannot reach are
// dropped before the checker ever sees them. Every string in the reachable code
// counts as a reference, which is conservative on purpose: a function named in
// an expression is kept whether it is called or passed along.
function pruneModules(decls, stmts) {
  const modFns = new Map();
  for (const d of decls) if (d._mod && d.k === 'fn') modFns.set(d.name, d);
  if (!modFns.size) return;
  const strings = (node, out, seen) => {
    if (node === null || typeof node !== 'object') return;
    if (seen.has(node)) return;
    seen.add(node);
    if (Array.isArray(node)) { for (const x of node) strings(x, out, seen); return; }
    for (const k of Object.keys(node)) {
      const v = node[k];
      if (typeof v === 'string') out.add(v);
      else strings(v, out, seen);
    }
  };
  const keep = new Set();
  const seen = new Set();
  const queue = [];
  const take = (node) => {
    const out = new Set();
    strings(node, out, seen);
    for (const s of out) if (modFns.has(s) && !keep.has(s)) { keep.add(s); queue.push(modFns.get(s)); }
  };
  for (const d of decls) if (!d._mod) take(d);
  for (const st of stmts) take(st);
  while (queue.length) take(queue.pop());
  for (let i = decls.length - 1; i >= 0; i--) {
    const d = decls[i];
    if (d._mod && d.k === 'fn' && !keep.has(d.name)) decls.splice(i, 1);
  }
}

function expandModules(prog, opts = {}) {
  if (!prog.decls.some(d => d.k === 'use')) return prog;
  const seen = new Set(), decls = [], stmts = [];
  // every struct and enum name in the whole splice, so a module can write a
  // literal of a type another module declares
  const names = new Set(), enums = new Set();
  const scanMod = (name, walked) => {
    if (name === 'models' || walked.has(name)) return;
    walked.add(name);
    const toks = lex(moduleSource(name));
    scanDeclNames(toks, names, enums);
    for (const inner of usedModules(toks)) scanMod(inner, walked);
  };
  for (const d of prog.decls) if (d.k === 'use' && d.name !== 'models') scanMod(d.name, new Set());
  const load = (name, line) => {
    if (seen.has(name)) return;
    seen.add(name);
    let mod;
    try { mod = parseModule(name, names, enums); } catch (e) { if (e instanceof QError && e.line) e.message = `${name}.avk, ${e.message}`; throw e; }
    for (const d of mod.decls) if (d.k === 'use') load(d.name, d.line);
    for (const d of mod.decls) if (d.k !== 'use' && d.k !== 'test') { d._file = name + '.avk'; d._mod = name; decls.push(d); }
    for (const st of mod.stmts) stmts.push(st);
  };
  const loadModels = (list, line) => {
    const key = 'models:' + (list === null ? '*' : list.join(','));
    if (seen.has(key)) return;
    seen.add(key);
    // the model runtime first, so the catalog can leave out what is already here
    load('model', line);
    // and its type names, because the catalog's own part starts after it and a
    // struct literal needs its type known before the parser reaches it
    scanDeclNames(lex(moduleSource('model')), names, enums);
    let src;
    try { src = modelCatalogSource(list, opts.target || 'js', seen); }
    catch (e) { if (e instanceof QError && !e.line) e.line = line; throw e; }
    const toks = lex(src);
    scanDeclNames(toks, names, enums);
    const mod = new Parser(toks, names, enums).program();
    for (const d of mod.decls) if (d.k !== 'use' && d.k !== 'test') decls.push(d);
    for (const st of mod.stmts) stmts.push(st);
  };
  for (const d of prog.decls) if (d.k === 'use') { if (d.name === 'models') loadModels(d.list, d.line); else load(d.name, d.line); }
  for (const d of prog.decls) if (d.k !== 'use') decls.push(d);
  for (const st of prog.stmts) stmts.push(st);
  pruneModules(decls, stmts);
  return { decls, stmts };
}

module.exports = { lex, Parser, check, QError, isArr, elOf, isMap, mapKV, isFn, fnSig, isNum, WEB, MEDIA, DOWNLOAD, expandModules, moduleSource, parseSource };

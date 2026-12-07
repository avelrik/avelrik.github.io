// Built by scripts/bundle-compiler.js. Do not edit: run the script.
// The Avelrik compiler, in one script, for the playground page.
(function () {
"use strict";
var FILES = {"runtime/runtime.js":"// Avelrik JS runtime. Works in Node (stdout) and in the browser (canvas, keyboard, AI via fetch).\nconst $isNode = typeof process !== 'undefined' && process.versions && process.versions.node;\nlet $buf = [];\nfunction $flush() {\n  if (!$buf.length) return;\n  const s = $buf.join(''); $buf = [];\n  if ($isNode) process.stdout.write(s);\n  else { const o = document.getElementById('avelrik-out'); if (o) o.textContent += s; console.log(s.replace(/\\n$/, '')); }\n}\nfunction $print(...a) { $buf.push(a.join(' ') + '\\n'); if ($buf.length > 4096) $flush(); }\nfunction $die(e) {\n  $flush();\n  const m = (e && e.message) || String(e);\n  if ($isNode) { process.stderr.write(m.startsWith('runtime error') ? m + '\\n' : 'runtime error: ' + m + '\\n'); process.exit(1); }\n  else { console.error(e); const o = document.getElementById('avelrik-out'); if (o) o.textContent += '\\n' + m; }\n}\nfunction $exit(c) { $flush(); if ($isNode) process.exit(c); else throw new Error('exit ' + c); }\nfunction $ix(a, i) { if (i < 0 || i >= a.length) throw new Error(`runtime error: index ${i} out of range (length ${a.length})`); return i; }\n// map_get on a missing key returns the type's zero value\nfunction $mg(m, k, z) { return m.has(k) ? m.get(k) : z; }\nfunction $pop(a) { if (!a.length) throw new Error('runtime error: pop from empty array'); return a.pop(); }\nfunction $div(a, b) { if (b === 0) throw new Error('runtime error: division by zero'); return Math.trunc(a / b); }\nfunction $mod(a, b) { if (b === 0) throw new Error('runtime error: division by zero'); return a % b; }\n// strings are measured in code points on every target, so an Arabic letter is\n// one and an emoji is one, not two UTF-16 units\nfunction $cp(s) { return Array.from(s); }\nfunction $len(s) { return $cp(s).length; }\nfunction $substr(s, a, b) { const c = $cp(s); if (a < 0) a = 0; if (b > c.length) b = c.length; if (b < a) b = a; return c.slice(a, b).join(''); }\nfunction $pi(s) { const n = parseInt(s, 10); return Number.isNaN(n) ? 0 : n; }\nfunction $pf(s) { const n = parseFloat(s); return Number.isNaN(n) ? 0 : n; }\nfunction $sleep(ms) { return new Promise(r => setTimeout(r, ms)); }\nfunction $clock() { return (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000; }\nfunction $rss() { return $isNode ? Math.floor(process.memoryUsage().rss / 1024) : 0; }\nfunction $assert(c, m) { if (!c) throw new Error('runtime error: ' + (m || 'assertion failed')); }\n\n// ---- web built-ins (canvas, input, AI, recording). Browser only unless noted.\nconst $keys = {}; let $mx = 0, $my = 0, $cv = null, $cx = null, $fillStyle = '#fff', $imgs = {};\n// a click is an edge: set by the event, read once per frame\nlet $clickPending = false, $clicked = false, $font = 20, $family = 'sans-serif', $faceSeq = 0, $currentFace = 0;\nconst $faces = new Map(), $faceByUrl = new Map();\nconst $setFont = () => { if ($cx) $cx.font = $font + 'px ' + $family; };\nconst $applyFace = () => {\n  const f = $faces.get($currentFace);\n  $family = f && f.loaded ? f.name + ', sans-serif' : 'sans-serif';\n  $setFont();\n};\n// the keys that were down at the last frame boundary: a press is the edge\nlet $held = {};\n// the text field: one buffer and a caret, filled by key and composition events\nlet $text = '', $caret = 0, $composing = '', $composingAt = 0;\n// the config object programs and pages set; the old name still works\nconst $cfg = (typeof globalThis !== 'undefined' && (globalThis.AVELRIK || globalThis.QALAM)) || {};\nfunction $need() { if (!$cx) throw new Error('runtime error: call canvas(w, h) first'); }\nasync function $aiText(prompt) {\n  const url = $cfg.url || (typeof AVELRIK_AI_URL !== 'undefined' ? AVELRIK_AI_URL : 'http://localhost:11434/api/generate');\n  const model = $cfg.model || 'llama3.2';\n  const chat = /\\/chat\\/completions$/.test(url);\n  const headers = { 'Content-Type': 'application/json' };\n  if ($cfg.key) headers.Authorization = 'Bearer ' + $cfg.key;\n  const body = chat ? { model, messages: [{ role: 'user', content: prompt }] } : { model, prompt, stream: false };\n  const r = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body) });\n  if (!r.ok) throw new Error('runtime error: AI endpoint answered ' + r.status);\n  const j = await r.json();\n  return String(chat ? j.choices[0].message.content : j.response).trim();\n}\nasync function $askTyped(prompt, kind) {\n  const hint = { int: 'Answer with one integer only.', float: 'Answer with one number only.', bool: 'Answer with exactly true or false.' }[kind];\n  let last = '';\n  for (let i = 0; i < 3; i++) {\n    last = await $aiText(prompt + '\\n' + hint);\n    const t = last.toLowerCase();\n    if (kind === 'int') { const m = t.match(/-?\\d+/); if (m) return parseInt(m[0], 10); }\n    else if (kind === 'float') { const m = t.match(/-?\\d+(\\.\\d+)?/); if (m) return parseFloat(m[0]); }\n    else { if (/\\btrue\\b|\\byes\\b/.test(t)) return true; if (/\\bfalse\\b|\\bno\\b/.test(t)) return false; }\n  }\n  throw new Error(`runtime error: the AI did not return a valid ${kind}: \"${last.slice(0, 60)}\"`);\n}\nconst $w = {\n  canvas(w, h) {\n    $cv = document.createElement('canvas'); $cv.width = w; $cv.height = h; document.body.appendChild($cv); $cx = $cv.getContext('2d');\n    // the caret counts code points, the same unit len() and substr() use\n    const insertText = (t) => { const c = $cp($text), add = $cp(t); $text = c.slice(0, $caret).concat(add, c.slice($caret)).join(''); $caret += add.length; };\n    addEventListener('keydown', e => {\n      $keys[e.key] = true;\n      if (e.key.startsWith('Arrow') || e.key === ' ') e.preventDefault();\n      if (e.ctrlKey || e.metaKey || e.altKey) return;\n      if (e.key === 'Backspace') { if ($caret > 0) { const c = $cp($text); c.splice($caret - 1, 1); $text = c.join(''); $caret--; } e.preventDefault(); return; }\n      if (e.key === 'Delete') { const c = $cp($text); if ($caret < c.length) { c.splice($caret, 1); $text = c.join(''); } e.preventDefault(); return; }\n      if (e.key === 'ArrowLeft') { if ($caret > 0) $caret--; return; }\n      if (e.key === 'ArrowRight') { if ($caret < $cp($text).length) $caret++; return; }\n      if (e.key === 'Home') { $caret = 0; return; }\n      if (e.key === 'End') { $caret = $cp($text).length; return; }\n      if (e.key.length === 1 && !$composing) insertText(e.key);\n    });\n    addEventListener('compositionstart', () => { $composing = ''; $composingAt = $caret; });\n    addEventListener('compositionupdate', e => { $composing = e.data; });\n    addEventListener('compositionend', e => {\n      const t = e.data || $composing;\n      const c = $cp($text), add = $cp(t);\n      $text = c.slice(0, $composingAt).concat(add, c.slice($composingAt)).join('');\n      $caret = $composingAt + add.length;\n      $composing = ''; $composingAt = 0;\n    });\n    $cv.addEventListener('paste', e => {\n      const t = (e.clipboardData && e.clipboardData.getData('text')) || '';\n      if (t) { insertText(t); e.preventDefault(); }\n    });\n    addEventListener('keyup', e => { $keys[e.key] = false; });\n    $cv.addEventListener('mousedown', () => { $clickPending = true; $cv.focus(); });\n    $cv.addEventListener('mousemove', e => { const r = $cv.getBoundingClientRect(); $mx = (e.clientX - r.left) * w / r.width; $my = (e.clientY - r.top) * h / r.height; });\n    $cx.fillStyle = $fillStyle;\n  },\n  clear() { $need(); $cx.clearRect(0, 0, $cv.width, $cv.height); },\n  fill(c) { $fillStyle = c; if ($cx) $cx.fillStyle = c; },\n  rgb(r, g, b) { return `rgb(${r|0},${g|0},${b|0})`; },\n  rect(x, y, w, h) { $need(); $cx.fillRect(x, y, w, h); },\n  circle(x, y, r) { $need(); $cx.beginPath(); $cx.arc(x, y, r, 0, 6.283185307179586); $cx.fill(); },\n  line(a, b, c, d) { $need(); $cx.strokeStyle = $fillStyle; $cx.beginPath(); $cx.moveTo(a, b); $cx.lineTo(c, d); $cx.stroke(); },\n  text(s, x, y) { $need(); $setFont(); $cx.fillText(s, x, y); },\n  font(url) {\n    const key = String(url);\n    let h = $faceByUrl.get(key);\n    if (h === undefined) {\n      h = ++$faceSeq;\n      const name = 'avelrik-face-' + h, rec = { name: name, loaded: false };\n      $faces.set(h, rec);\n      $faceByUrl.set(key, h);\n      try {\n        const face = new FontFace(name, 'url(' + JSON.stringify(key) + ')');\n        document.fonts.add(face);\n        face.load().then(() => { rec.loaded = true; if ($currentFace === h) $applyFace(); }).catch(() => {});\n      } catch (e) { /* the handle exists, it draws the default face */ }\n    }\n    $currentFace = h;\n    $applyFace();\n    return h;\n  },\n  key(k) { return !!$keys[k]; },\n  key_pressed(k) { return !!$keys[k] && !$held[k]; },\n  text_input() { return $text; },\n  text_set(s) { $text = s; $caret = $cp(s).length; },\n  text_clear() { $text = ''; $caret = 0; $composing = ''; $composingAt = 0; },\n  text_height() { return $font; },\n  mouse_clicked() { return !!$clicked; },\n  text_width(s) { $need(); $setFont(); return $cx.measureText(s).width; },\n  text_size(px) { $font = px; $setFont(); },\n  rect_outline(x, y, w, h, t) { $need(); $cx.lineWidth = t; $cx.strokeStyle = $fillStyle; $cx.strokeRect(x, y, w, h); },\n  mouse_x() { return $mx; }, mouse_y() { return $my; },\n  gray() { $need(); const d = $cx.getImageData(0, 0, $cv.width, $cv.height), p = d.data; for (let i = 0; i < p.length; i += 4) { const g = 0.299 * p[i] + 0.587 * p[i + 1] + 0.114 * p[i + 2]; p[i] = p[i + 1] = p[i + 2] = g; } $cx.putImageData(d, 0, 0); },\n  image(url, x, y, w, h) { $need(); let im = $imgs[url]; if (!im) { im = $imgs[url] = new Image(); im.src = url; } if (im.complete) $cx.drawImage(im, x, y, w, h); },\n  record(sec) { $need(); const st = $cv.captureStream(30), rec = new MediaRecorder(st, { mimeType: 'video/webm' }), ch = [];\n    rec.ondataavailable = e => ch.push(e.data);\n    rec.onstop = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(ch, { type: 'video/webm' })); a.download = 'avelrik.webm'; a.click(); };\n    rec.start(); setTimeout(() => rec.stop(), sec * 1000); },\n  ask(p) { return $aiText(p); },\n  ask_int(p) { return $askTyped(p, 'int'); }, ask_float(p) { return $askTyped(p, 'float'); }, ask_bool(p) { return $askTyped(p, 'bool'); },\n};\nfunction $frame(fn) {\n  let last = null;\n  const step = t => { const dt = last === null ? 0 : (t - last) / 1000; last = t; $clicked = $clickPending; $clickPending = false; $held = Object.assign({}, $keys); fn(dt); $flush(); requestAnimationFrame(step); };\n  requestAnimationFrame(step);\n}\n// ---- media library: ffmpeg through the shell (Node only). Same commands as the native backend.\nfunction $q(s) { return \"'\" + String(s).replace(/'/g, \"'\\\\''\") + \"'\"; }\nfunction $sys(cmd) {\n  if (!$isNode) throw new Error('runtime error: media functions need Node or a native build, not the browser');\n  $flush();\n  const r = require('child_process').spawnSync('/bin/sh', ['-c', cmd], { stdio: 'inherit' });\n  return r.status === null ? 1 : r.status;\n}\nconst $FF = 'ffmpeg -y -loglevel error ';\nconst $f3 = x => Number(x).toFixed(3);\nconst $m = {\n  ffmpeg: a => $sys($FF + a),\n  image_resize: (i, o, w, h) => !$sys(`${$FF}-i ${$q(i)} -vf scale=${w}:${h} ${$q(o)}`),\n  image_gray: (i, o) => !$sys(`${$FF}-i ${$q(i)} -vf hue=s=0 ${$q(o)}`),\n  image_blur: (i, o, r) => !$sys(`${$FF}-i ${$q(i)} -vf boxblur=${r} ${$q(o)}`),\n  video_trim: (i, o, a, b) => !$sys(`${$FF}-i ${$q(i)} -ss ${$f3(a)} -to ${$f3(b)} ${$q(o)}`),\n  video_speed: (i, o, f) => !$sys(`${$FF}-i ${$q(i)} -filter:v setpts=PTS/${$f3(f)} -an ${$q(o)}`),\n  video_gif: (i, o) => !$sys(`${$FF}-i ${$q(i)} -vf fps=12,scale=480:-1:flags=lanczos ${$q(o)}`),\n  video_audio: (i, o) => !$sys(`${$FF}-i ${$q(i)} -vn ${$q(o)}`),\n  video_frame: (i, o, t) => !$sys(`${$FF}-ss ${$f3(t)} -i ${$q(i)} -frames:v 1 ${$q(o)}`),\n  video_title: (i, o, t, s) => !$sys(`${$FF}-i ${$q(i)} -vf \"drawtext=text='${String(t).replace(/[^0-9A-Za-z .-]/g, '')}':fontsize=h/12:fontcolor=white:box=1:boxcolor=black@0.5:x=(w-text_w)/2:y=(h-text_h)/2:enable='between(t,0,${$f3(s)})'\" ${$q(o)}`),\n  video_join: (a, b, o) => !$sys(`${$FF}-i ${$q(a)} -i ${$q(b)} -filter_complex \"[0:v][1:v]concat=n=2:v=1:a=0[v]\" -map \"[v]\" -pix_fmt yuv420p ${$q(o)}`),\n  video_testsrc: (o, d, w, h) => !$sys(`${$FF}-f lavfi -i testsrc=duration=${$f3(d)}:size=${w}x${h}:rate=30 -pix_fmt yuv420p ${$q(o)}`),\n  video_from_frames: (p, o, fps) => !$sys(`${$FF}-framerate ${fps} -i ${$q(p)} -pix_fmt yuv420p ${$q(o)}`),\n  ai_image: (p, o) => !$sys(`curl -sfL --max-time 120 -o ${$q(o)} \"https://image.pollinations.ai/prompt/${encodeURIComponent(p).replace(/[!'()*]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase())}\"`),\n};\nif (typeof module !== 'undefined') module.exports = { $w, $aiText, $askTyped, $mg };\n"};
var BUILTINS = {};
BUILTINS["fs"] = (function () { var module = { exports: {} }; var exports = module.exports;
    function norm(p) { return String(p).replace(/\\/g, '/').split('/').reduce((a, part) => {
      if (part === '' || part === '.') return a;
      if (part === '..') return a.slice(0, -1);
      a.push(part); return a; }, []).join('/'); }
    module.exports = {
      readFileSync(p) {
        const k = norm(p);
        if (!(k in FILES)) throw new Error('no such file in the browser bundle: ' + k);
        return FILES[k];
      },
      existsSync(p) { return norm(p) in FILES; },
      writeFileSync() { throw new Error('the browser bundle cannot write files'); },
      mkdtempSync() { throw new Error('the browser bundle cannot make temporary directories'); },
    };
return module.exports; })();
BUILTINS["path"] = (function () { var module = { exports: {} }; var exports = module.exports;
    module.exports = {
      sep: '/',
      join(...parts) { return parts.filter(x => x !== '').join('/').replace(/\/+/g, '/'); },
      resolve(...parts) { return module.exports.join(...parts); },
      dirname(p) { const s = String(p).replace(/\/+/g, '/'); const i = s.lastIndexOf('/'); return i < 0 ? '.' : (i === 0 ? '/' : s.slice(0, i)); },
      basename(p, ext) { const s = String(p).replace(/\/+/g, '/'); let b = s.slice(s.lastIndexOf('/') + 1); if (ext && b.endsWith(ext)) b = b.slice(0, -ext.length); return b; },
      extname(p) { const b = module.exports.basename(p); const i = b.lastIndexOf('.'); return i <= 0 ? '' : b.slice(i); },
    };
return module.exports; })();
var DEFS = {};
DEFS["__entry.js"] = { deps: {"./src/compiler":"src/compiler.js","./src/emit_js":"src/emit_js.js","./src/emit_wasm":"src/emit_wasm.js","./src/emit_c":"src/emit_c.js","./src/opt":"src/opt.js"}, fn: function (module, exports, require, __dirname, __filename) {

const { lex, Parser, check } = require('./src/compiler');
const { emitJS, webPage } = require('./src/emit_js');
const { emitWasm } = require('./src/emit_wasm');
const { emitC } = require('./src/emit_c');
const { optimize } = require('./src/opt');

// the same pipeline bin/avelrik.js runs, minus everything that needs a shell
function compile(source, target, opts) {
  opts = opts || {};
  const toks = lex(source);
  const names = new Set(), enums = new Set();
  for (let i = 0; i < toks.length - 1; i++) {
    if (toks[i].t !== 'kw' || toks[i + 1].t !== 'id') continue;
    if (toks[i].v === 'struct') names.add(toks[i + 1].v);
    if (toks[i].v === 'enum') enums.add(toks[i + 1].v);
  }
  const prog = new Parser(toks, names, enums).program();
  const native = target === 'source' || target === 'native';
  const info = check(prog, { target: native ? 'c' : 'js', gui: !!opts.gui });
  if (target === 'source') { optimize(prog, opts.opt || {}); return emitC(prog, info, opts); }
  if (target === 'module') return emitWasm(prog, info, opts);
  const js = emitJS(prog, info, opts);
  return target === 'web' ? webPage(js, opts.title || 'Avelrik') : js;
}

module.exports = { compile };

} };
DEFS["src/compiler.js"] = { deps: {}, fn: function (module, exports, require, __dirname, __filename) {
'use strict';
// Avelrik compiler: lexer -> parser -> type checker -> C and JavaScript emitters.
// One source, two backends. English keywords only.

const KEYWORDS = new Set(['fn','let','var','if','else','while','for','in','return','break','continue','struct','true','false','and','or','not','test','enum','match','trait','impl','self','async','await']);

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
class Parser {
  constructor(toks, structNames, enumNames) { this.toks = toks; this.p = 0; this.structs = structNames; this.enums = enumNames || new Set(); this.noLit = 0; }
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
  expr() { return this.or(); }
  bin(next, ops) {
    let l = next.call(this);
    while (this.tok.t === 'op' || this.tok.t === 'kw') {
      const t = this.tok;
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
    if (this.is('await')) { const line = this.tok.line; this.p++; return { k: 'await', e: this.unary(), line }; }
    if (this.is('-')) { const line = this.tok.line; this.p++; return { k: 'un', op: '-', e: this.unary(), line }; }
    return this.postfix();
  }
  postfix() {
    let e = this.primary();
    for (;;) {
      const t = this.tok;
      if (t.nl) break;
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
// backend they are one blocking request, so the native target gets no async.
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

// Files: native builds only (the C target, with or without the window).
const NATIVE_FS = {
  file_read: { p: ['str'], r: 'str' },
  file_write: { p: ['str', 'str'], r: 'bool' },
  file_append: { p: ['str', 'str'], r: 'bool' },
  file_exists: { p: ['str'], r: 'bool' },
  file_delete: { p: ['str'], r: 'bool' },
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
      case 'num': return e.t;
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
      if (target === 'wasm') throw new QError(`${n} is not supported by the module backend yet`, line);
      e.ai = true;
      if (target !== 'c') note(n, true);   // page: async; native: one blocking request
      return e.t = ai.r;
    }
    const web = WEB[n];
    // the native window has its own version of a few of these (mouse_clicked takes
    // a button there, text_width measures the window's font), so on --target windows
    // --gui the window's definition wins over the web one
    if (web && !(target === 'c' && opts.gui && GUI_ONLY[n])) {
      usesWeb = true;
      if (target === 'c' && !opts.gui) throw new QError(`'${n}' is a web-only built-in. Compile with --target page, or run in the browser`, line);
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
      e.web = true; return e.t = fsOnly.r;
    }
    const guiOnly = GUI_ONLY[n];
    if (guiOnly) {
      if (target !== 'c' || !opts.gui) throw new QError(`'${n}' is a native-window built-in: build with --target windows --gui or --target native --gui`, line);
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
      case 'sqrt': case 'sin': case 'cos': case 'floor': case 'exp': case 'log': {
        need(e, 1); if (!isNum(expr(A[0]))) throw new QError(`${n} needs a number`, line); return e.t = 'float';
      }
      case 'pow': { need(e, 2); if (!isNum(expr(A[0])) || !isNum(expr(A[1]))) throw new QError('pow needs numbers', line); return e.t = 'float'; }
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
        if (target === 'c') throw new QError('dom_text is for the web: build with --target page or module', line);
        const a = expr(e.args[0]), b = expr(e.args[1]);
        if (a !== 'str' || b !== 'str') throw new QError('dom_text takes an element id and a string', line);
        e.dom = true; return e.t = 'void';
      }
      case 'dom_value': {
        need(e, 1);
        if (target === 'c') throw new QError('dom_value is for the web: build with --target page or module', line);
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
      scoped(() => {
        if (d.k === 'fn') for (const p of d.params) declare(p.n, p.t, false, d.line);
        stmts(d.body);
      });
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

module.exports = { lex, Parser, check, QError, isArr, elOf, isMap, mapKV, isFn, fnSig, isNum, WEB, MEDIA };

} };
DEFS["src/emit_js.js"] = { deps: {"fs":"__builtin:fs","path":"__builtin:path","./compiler":"src/compiler.js"}, fn: function (module, exports, require, __dirname, __filename) {
'use strict';
const fs = require('fs');
const path = require('path');
const { isArr, elOf, isMap, mapKV, QError } = require('./compiler');
const zeroOf = t => (t === 'int' || t === 'bool') ? '0' : t === 'float' ? '0.0' : t === 'str' ? "''" : 'null';

const mangle = n => /^[A-Za-z_][A-Za-z0-9_]*$/.test(n) ? 'v_' + n : 'v_u' + [...n].map(c => c.codePointAt(0).toString(16)).join('_');
const RUNTIME = fs.readFileSync(path.join(__dirname, '..', 'runtime', 'runtime.js'), 'utf8');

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
      case 'sqrt': case 'sin': case 'cos': case 'floor': case 'exp': return `Math.${n}(${ex(A[0])})`;
      case 'log': return `Math.log(${ex(A[0])})`;
      case 'pow': return `Math.pow(${ex(A[0])}, ${ex(A[1])})`;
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
      case 'ret': L(`${I}return${s.e ? ' ' + adapt(s.e, curRet) : ''};`); break;
      case 'break': L(`${I}break;`); break;
      case 'continue': L(`${I}continue;`); break;
      case 'expr': L(`${I}${ex(s.e)};`); break;
    }
  }
  L(RUNTIME);
  L('(async () => {');
  for (const [tn, tr] of traits) {
    for (const [sn, ms] of impls) {
      if (!tr.methods.every(m => ms.has(m.n))) continue;
      L(`const ${vtName(tn, sn)} = [${tr.methods.map(m => mangle(sn + '_' + m.n)).join(', ')}];`);
    }
  }
  for (const d of implFns) {
    curRet = d.ret;
    L(`function ${mangle(d.selfType + '_' + d.name)}(${d.params.map(p => mangle(p.n)).join(', ')}) {`);
    body(d.body, 1);
    if (d.needsTail) L('  throw new Error("runtime error: function ended without return");');
    L('}');
  }
  for (const d of fns.values()) {
    curRet = d.ret;
    L(`${isAsync.has(d.name) ? 'async ' : ''}function ${mangle(d.name)}(${d.params.map(p => mangle(p.n)).join(', ')}) {`);
    body(d.body, 1);
    if (d.needsTail) L('  throw new Error("runtime error: function ended without return");');
    L('}');
  }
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

} };
DEFS["src/emit_wasm.js"] = { deps: {"./compiler":"src/compiler.js"}, fn: function (module, exports, require, __dirname, __filename) {
'use strict';
// Avelrik -> WebAssembly (WAT, assembled with wabt at build time).
// Numbers are i64/f64, bools i32, strings a pointer to [len:i32][bytes] in linear memory.
// Anything this backend cannot do yet is rejected with a clear error instead of emitting broken code.
const { isArr, elOf, isMap, mapKV, isFn, fnSig } = require('./compiler');

const W = t => t === 'int' ? 'i64' : t === 'float' ? 'f64' : t === 'bool' ? 'i32' : 'i32'; // str, arrays, structs, enums are pointers
const mangle = n => /^[A-Za-z_][A-Za-z0-9_]*$/.test(n) ? 'v_' + n : 'v_u' + [...n].map(c => c.codePointAt(0).toString(16)).join('_');
const MATH1 = new Set(['sqrt', 'sin', 'cos', 'floor', 'exp', 'log']);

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

  function bad(what, line) { throw new Error(`${what} is not supported by the module backend yet (line ${line})`); }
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
    throw new Error(`module backend: '${n}' is captured mutably but is not boxed (line ${line})`);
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
  const SUPPORTED = new Set(['print', 'str', 'int', 'float', 'fmt', 'len', 'push', 'pop', 'substr', 'dom_text', 'dom_value', 'sqrt', 'sin', 'cos', 'floor', 'exp', 'log', 'pow', 'abs', 'min', 'max', 'clock', 'random', 'exit', 'assert',
    'map_new', 'map_set', 'map_get', 'map_has', 'map_del', 'map_keys',
    'canvas', 'clear', 'fill', 'rgb', 'rect', 'circle', 'line', 'text', 'key', 'mouse_x', 'mouse_y', 'frame',
    'mouse_clicked', 'text_width', 'rect_outline', 'text_size', 'key_pressed',
    'text_input', 'text_set', 'text_clear', 'text_height', 'font']);
  // ---- function values
  // A function value is a 16-byte cell in linear memory: [table index][environment].
  // Every function that can be held in a variable gets a wrapper whose first
  // parameter is the environment, so a call through a value always has one shape.
  let usesCanvas = false;
  const CANVAS_CALLS = new Set(['canvas', 'clear', 'fill', 'rgb', 'rect', 'circle', 'line', 'text', 'key', 'mouse_x', 'mouse_y', 'frame',
    'mouse_clicked', 'text_width', 'rect_outline', 'text_size', 'key_pressed',
    'text_input', 'text_set', 'text_clear', 'text_height', 'font']);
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
  L('  (import "env" "fail" (func $fail (param i32)))');
  for (const m of ['sin', 'cos', 'exp', 'log', 'pow', 'floor']) L(`  (import "env" "${m}" (func $${m} (param f64${m === 'pow' ? ' f64' : ''}) (result f64)))`);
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

  // helpers
  L('  (func $div_i64 (param $a i64) (param $b i64) (result i64)');
  L('    (if (i64.eqz (local.get $b)) (then (call $fail (i32.const 0))))');
  L('    (i64.div_s (local.get $a) (local.get $b)))');
  L('  (func $mod_i64 (param $a i64) (param $b i64) (result i64)');
  L('    (if (i64.eqz (local.get $b)) (then (call $fail (i32.const 1))))');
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
  const elemAddr = (base, ix) => `(i32.add (i32.add ${base} (i32.const 8)) (i32.wrap_i64 (i64.mul ${ix} (i64.const 8))))`;
  const boundsChk = (base, ix) => `(if (i32.or (i64.lt_s ${ix} (i64.const 0)) (i64.ge_s ${ix} (i64.extend_i32_s (i32.load ${base})))) (then (call $fail (i32.const 90))))`;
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
        return `(block (result i32) (local.set $${t} (call $alloc (i32.const ${8 + 8 * e.items.length})))`
          + ` (i32.store (local.get $${t}) (i32.const ${e.items.length}))`
          + ` (i32.store ${off(`(local.get $${t})`, 4)} (i32.const ${e.items.length}))`
          + e.items.map((it, i) => ` ${sto(off(`(local.get $${t})`, 8 + 8 * i), co(it, W(el)), el)}`).join('')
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
      case 'sqrt': return `(f64.sqrt ${co(e.args[0], 'f64')})`;
      case 'sin': case 'cos': case 'floor': case 'exp': case 'log': return `(call $${e.name} ${co(e.args[0], 'f64')})`;
      case 'pow': return `(call $pow ${co(e.args[0], 'f64')} ${co(e.args[1], 'f64')})`;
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
      case 'exit': return `(call $fail ${A[0]})`;
      case 'assert': return `(if (i32.eqz ${A[0]}) (then (call $fail (i32.const 2))))`;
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
    throw new Error(`module backend: unknown name '${n}' (line ${line})`);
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
  const st = (s, ind) => {
    const I = '  '.repeat(ind);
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
          if (A.wild) { A.body.forEach(x => st(x, d)); return; }
          const flds = s.enum.variants[A.vi].fields;
          L(`${J}(if (i32.eq (i32.load (local.get $${m})) (i32.const ${A.vi})) (then`);
          A.binds.forEach((b, i) => L(`${J}  (local.set $${scopes[0].get(b)} ${ld(off(`(local.get $${m})`, 8 + 8 * i), flds[i].t)})`));
          A.body.forEach(x => st(x, d + 1));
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
        } else L(`${I}${ex(s.e)}`);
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
      if (s.k === 'forr') { const en = `e${used.size}`; while (used.has(en)) en += '_'; used.add(en); localDecl.push(`(local $${en} i64)`); s._end = en; }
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
  for (const d of implFns) emitFn(d.selfType + '_' + d.name, d.params, d.ret, d.body, []);
  for (const d of fns.values()) emitFn(d.name, d.params, d.ret, d.body, [], { boxed: d.boxed });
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
          if (s.k === 'forr') { const en = `e${used.size}`; while (used.has(en)) en += '_'; used.add(en); localDecl.push(`(local $${en} i64)`); s._end = en; }
        }
        if (s.body) walk(s.body); if (s.a) walk(s.a); if (s.b) walk(s.b);
      }
    };
    walk(prog.stmts.filter(s => s.k !== 'let'));
    for (const x of (typeof body !== 'undefined' ? body : prog.stmts)) if (x._loc) scopes[0].set(x.k === 'let' ? x.name : x.v, x._loc);
    for (const [n, ln] of seen) if (!scopes[0].has(n)) scopes[0].set(n, ln);
    temps = [];
    const prevOut2 = out; out = [];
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

} };
DEFS["src/emit_c.js"] = { deps: {"./compiler":"src/compiler.js","./img_c":"src/img_c.js","./ai_c":"src/ai_c.js"}, fn: function (module, exports, require, __dirname, __filename) {
'use strict';
const { isArr, elOf, isMap, mapKV, isFn, fnSig, isNum, QError } = require('./compiler');
const IMG_C = require('./img_c');
const AI_C = require('./ai_c');

const mangle = n => /^[A-Za-z_][A-Za-z0-9_]*$/.test(n) ? 'v_' + n : 'v_u' + [...n].map(c => c.codePointAt(0).toString(16)).join('_');
const fnName = t => { const [ps, ret] = fnSig(t); return 'F_' + (ps.length ? ps.map(tn).join('_') : 'v') + '_' + tn(ret); };
const tn = t => t === 'int' ? 'int' : t === 'float' ? 'float' : t === 'bool' ? 'bool' : t === 'str' ? 'str' : t === 'void' ? 'void' : isArr(t) ? 'A_' + tn(elOf(t)) : isMap(t) ? 'M_' + tn(mapKV(t)[0]) + '_' + tn(mapKV(t)[1]) : isFn(t) ? fnName(t) : 'S_' + mangle(t);
const ct0 = t => t === 'int' ? 'int64_t' : t === 'float' ? 'double' : t === 'bool' ? 'bool' : t === 'str' ? 'Str' : t === 'void' ? 'void' : isArr(t) ? tn(t) + '*' : isMap(t) ? tn(t) + '*' : isFn(t) ? tn(t) : tn(t) + '*';
const cstr = s => {
  const b = Buffer.from(s, 'utf8');
  let o = ''; for (const x of b) o += '\\' + x.toString(8).padStart(3, '0');
  return `((Str){"${o}",${b.length}})`;
};

const PRELUDE = `#include <stdint.h>
#include <stdbool.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <math.h>
#include <time.h>
typedef struct { const char* p; int64_t n; } Str;
static void q_fatal(const char* m){ fflush(stdout); fprintf(stderr, "runtime error: %s\\n", m); exit(1); }
/* Memory: conservative mark-sweep garbage collector (stop-the-world, single thread).
   Roots: the C stack, registers (setjmp) and the program's global variables. Build with --no-gc for the old leak-until-exit mode. */
#ifdef QNOGC
static void* q_gcalloc(size_t n, int atomic){ (void)atomic; void* p = calloc(1, n ? n : 1); if (!p) q_fatal("out of memory"); return p; }
static void q_root(void* p, size_t n){ (void)p; (void)n; }
static char* q_stack_base;
#define q_gc_collect() ((void)0)
#else
#include <setjmp.h>
typedef struct { char* p; size_t n; unsigned char mark, atomic; } QObj;
static QObj* q_objs; static size_t q_nobj, q_capobj;
static size_t q_since, q_thresh = 32u << 20, q_live, q_ncollect;
static char* q_stack_base;
static struct { void* p; size_t n; } q_roots[512]; static int q_nroots;
static void q_root(void* p, size_t n){ if (q_nroots < 512) { q_roots[q_nroots].p = p; q_roots[q_nroots].n = n; q_nroots++; } }
static QObj** q_mstack; static size_t q_msp, q_mcap;
static int q_cmp(const void* a, const void* b){ char* x = ((const QObj*)a)->p; char* y = ((const QObj*)b)->p; return x < y ? -1 : x > y; }
static QObj* q_find(uintptr_t w){
  size_t lo = 0, hi = q_nobj;
  while (lo < hi) { size_t mid = (lo + hi) / 2; if ((uintptr_t)q_objs[mid].p <= w) lo = mid + 1; else hi = mid; }
  if (!lo) return 0;
  QObj* o = &q_objs[lo - 1];
  return (w - (uintptr_t)o->p < o->n) ? o : 0;
}
static void q_markword(uintptr_t w){
  QObj* o = q_find(w); if (!o || o->mark) return; o->mark = 1;
  if (o->atomic) return;
  if (q_msp == q_mcap) { q_mcap = q_mcap ? q_mcap * 2 : 4096; q_mstack = (QObj**)realloc(q_mstack, q_mcap * sizeof(QObj*)); if (!q_mstack) q_fatal("out of memory"); }
  q_mstack[q_msp++] = o;
}
static void q_markrange(void* lo, void* hi){
  uintptr_t a = ((uintptr_t)lo + 7) & ~(uintptr_t)7;
  for (; a + 8 <= (uintptr_t)hi; a += 8) q_markword(*(uintptr_t*)a);
}
static void q_drain(void){ while (q_msp) { QObj* o = q_mstack[--q_msp]; q_markrange(o->p, o->p + o->n); } }
__attribute__((noinline)) static void q_scan_stack(void){ volatile char m = 0; (void)m; q_markrange((void*)&m, q_stack_base + 64); q_drain(); }
__attribute__((noinline)) static void q_gc_collect(void){
  jmp_buf jb; setjmp(jb);
  qsort(q_objs, q_nobj, sizeof(QObj), q_cmp);
  q_scan_stack();
  for (int i = 0; i < q_nroots; i++) { q_markrange(q_roots[i].p, (char*)q_roots[i].p + q_roots[i].n); q_drain(); }
  size_t j = 0, live = 0;
  for (size_t i = 0; i < q_nobj; i++) {
    if (q_objs[i].mark) { q_objs[i].mark = 0; live += q_objs[i].n; q_objs[j++] = q_objs[i]; } else free(q_objs[i].p);
  }
  q_nobj = j; q_live = live; q_since = 0; q_ncollect++;
  q_thresh = live > (32u << 20) ? live : (32u << 20);
  (void)jb;
}
static void* q_gcalloc(size_t n, int atomic){
  if (n == 0) n = 1;
  if (q_since >= q_thresh && q_stack_base) q_gc_collect();
  /* atomic only says "no pointers in here", it never means "leave it uninitialised":
     map slot tables and value arrays rely on zeroed memory for their empty state. */
  void* p = calloc(1, n);
  if (!p) { q_gc_collect(); p = calloc(1, n); if (!p) q_fatal("out of memory"); }
  if (q_nobj == q_capobj) { q_capobj = q_capobj ? q_capobj * 2 : 65536; q_objs = (QObj*)realloc(q_objs, q_capobj * sizeof(QObj)); if (!q_objs) q_fatal("out of memory"); }
  q_objs[q_nobj].p = (char*)p; q_objs[q_nobj].n = n; q_objs[q_nobj].mark = 0; q_objs[q_nobj].atomic = (unsigned char)atomic; q_nobj++;
  q_since += n;
  return p;
}
#endif
#define q_alloc(n) q_gcalloc((n), 0)
#define q_sa(n) ((char*)q_gcalloc((n), 1))
#ifdef _WIN32
#include <windows.h>
#include <psapi.h>
/* Windows: working set of this process, in KB. */
static int64_t q_rss_kb(void){ PROCESS_MEMORY_COUNTERS pmc; if (GetProcessMemoryInfo(GetCurrentProcess(), &pmc, sizeof pmc)) return (int64_t)(pmc.WorkingSetSize / 1024); return 0; }
#else
static int64_t q_rss_kb(void){ FILE* f = fopen("/proc/self/statm", "r"); long a = 0, r = 0; if (f) { if (fscanf(f, "%ld %ld", &a, &r) != 2) r = 0; fclose(f); } return (int64_t)r * 4; }
#endif
static void q_oob(int64_t i, int64_t n){ char b[96]; snprintf(b, sizeof b, "index %lld out of range (length %lld)", (long long)i, (long long)n); q_fatal(b); }
#ifdef QUNSAFE
static inline int64_t q_div(int64_t a, int64_t b){ return a / b; }
static inline int64_t q_mod(int64_t a, int64_t b){ return a % b; }
#else
static inline int64_t q_div(int64_t a, int64_t b){ if (b == 0) q_fatal("division by zero"); return a / b; }
static inline int64_t q_mod(int64_t a, int64_t b){ if (b == 0) q_fatal("division by zero"); return a % b; }
#endif
static inline Str q_cat(Str a, Str b){ char* p = q_sa(a.n + b.n + 1); memcpy(p, a.p, a.n); memcpy(p + a.n, b.p, b.n); p[a.n+b.n]=0; return (Str){p, a.n + b.n}; }
static inline bool q_streq(Str a, Str b){ return a.n == b.n && memcmp(a.p, b.p, a.n) == 0; }
static inline int q_strcmp(Str a, Str b){ int64_t m = a.n < b.n ? a.n : b.n; int c = memcmp(a.p, b.p, m); if (c) return c; return a.n < b.n ? -1 : a.n > b.n; }
static Str q_str_i(int64_t v){ char b[32]; int n = snprintf(b, 32, "%lld", (long long)v); char* p = q_sa(n + 1); memcpy(p, b, n + 1); return (Str){p, n}; }
static Str q_str_f(double v){ char b[400]; int n = snprintf(b, 400, "%.6f", v); char* p = q_sa(n + 1); memcpy(p, b, n + 1); return (Str){p, n}; }
static Str q_fmt(double v, int64_t d){ char b[400]; if (d < 0) d = 0; if (d > 40) d = 40; int n = snprintf(b, 400, "%.*f", (int)d, v); char* p = q_sa(n + 1); memcpy(p, b, n + 1); return (Str){p, n}; }
static inline Str q_str_b(bool v){ return v ? (Str){"true",4} : (Str){"false",5}; }
static int64_t q_cp_len(Str s){ int64_t n = 0; for (int64_t i = 0; i < s.n; i++) if (((unsigned char)s.p[i] & 0xC0) != 0x80) n++; return n; }
// a code-point index to a byte offset: every byte that is not a UTF-8
// continuation byte starts one code point
static int64_t q_cp_off(Str s, int64_t cp){ int64_t seen = 0, i = 0; while (i < s.n && seen < cp) { i++; if (((unsigned char)s.p[i] & 0xC0) != 0x80) seen++; } return i; }
static Str q_substr(Str s, int64_t a, int64_t b){ if (a < 0) a = 0; if (b < a) b = a; int64_t pa = q_cp_off(s, a), pb = q_cp_off(s, b); return (Str){s.p + pa, pb - pa}; }
static int64_t q_parse_i(Str s){ char b[64]; int64_t n = s.n < 63 ? s.n : 63; memcpy(b, s.p, n); b[n]=0; return strtoll(b, 0, 10); }
static double q_parse_f(Str s){ char b[64]; int64_t n = s.n < 63 ? s.n : 63; memcpy(b, s.p, n); b[n]=0; return strtod(b, 0); }
static inline void q_ps(Str s){ fwrite(s.p, 1, s.n, stdout); }
static inline void q_sp(void){ putchar(' '); }
static inline void q_nl(void){ putchar('\\n'); }
#ifdef _WIN32
/* Windows: seconds since the machine booted, from the high-resolution counter. */
static double q_clock(void){ LARGE_INTEGER f, c; QueryPerformanceFrequency(&f); QueryPerformanceCounter(&c); return (double)c.QuadPart / (double)f.QuadPart; }
#else
static double q_clock(void){ struct timespec t; clock_gettime(CLOCK_MONOTONIC, &t); return t.tv_sec + t.tv_nsec * 1e-9; }
#endif
static inline int64_t q_mini(int64_t a, int64_t b){ return a < b ? a : b; }
static inline int64_t q_maxi(int64_t a, int64_t b){ return a > b ? a : b; }
static inline double q_minf(double a, double b){ return a < b ? a : b; }
static inline double q_maxf(double a, double b){ return a > b ? a : b; }
static inline int64_t q_absi(int64_t a){ return a < 0 ? -a : a; }
`;

// The native canvas: implemented in runtime/windows/gui.c, which a gui build links.
const GUI_DECLS = `
/* native canvas (runtime/windows/gui.c) */
void q_canvas(int64_t w, int64_t h);
void q_clear(void);
void q_fill(Str s);
Str q_rgb(int64_t r, int64_t g, int64_t b);
Str q_text_input(void);
void q_text_clear(void);
void q_text_set(Str s);
void q_rect(double x, double y, double w, double h);
void q_rect_outline(double x, double y, double w, double h, double t);
void q_circle(double x, double y, double r);
void q_line(double x1, double y1, double x2, double y2);
void q_text(Str s, double x, double y);
int q_key(Str s);
int q_key_pressed(Str s);
int64_t q_text_width(Str s);
int64_t q_text_height(Str s);
void q_text_size(double px);
double q_mouse_x(void);
double q_mouse_y(void);
void q_frame(void (*update)(double));
int64_t q_mouse_down(int64_t button);
int64_t q_mouse_clicked(int64_t button);
int64_t q_hit_rect(double px, double py, double x, double y, double w, double h);
int64_t q_mouse_in(double x, double y, double w, double h);
int64_t q_clicked_in(double x, double y, double w, double h);
void q_window_title(Str s);
void q_fullscreen(int64_t on);
void q_vsync(int64_t on);
void q_image(Str path, double x, double y, double w, double h);
int64_t q_image_load(Str path);
int64_t q_image_width(int64_t idx);
int64_t q_image_height(int64_t idx);
void q_image_draw(int64_t idx, double x, double y);
void q_image_draw_scaled(int64_t idx, double x, double y, double w, double h, int64_t flip_x, int64_t flip_y);
void q_image_draw_part(int64_t idx, double sx, double sy, double sw, double sh, double x, double y, double w, double h, int64_t flip_x, int64_t flip_y);
void q_image_draw_rot(int64_t idx, double cx, double cy, double w, double h, double deg, int64_t flip_x, int64_t flip_y);
int64_t q_sound_load(Str path);
void q_sound_play(int64_t idx, double volume);
void q_sound_loop(int64_t idx, double volume);
void q_sound_stop(int64_t idx);
void q_sound_stop_all(void);
int64_t q_sound_playing(int64_t idx);
void q_sound_volume(int64_t idx, double volume);
void q_image_tint(int64_t r, int64_t g, int64_t b, double a);
`;

// Files, for a game's settings and its high score. Emitted for every C build;
// the strings come from the same allocator as every other string.
// Assets embedded in the .exe: `avelrik build --embed a.png,b.wav` turns each file
// into a byte table in the program's own C, and q_emb_find() is the name lookup
// the image and sound loaders try before they touch the disk. Emitted for every
// C build, empty when nothing is embedded, so the runtime always links.
function embedC(list) {
  const cstr = t => '"' + String(t).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"';
  let o = '\n/* ---- assets embedded by avelrik build --embed ---- */\n';
  o += 'typedef struct QEmb { const char *name; const char *base; const unsigned char *data; unsigned long len; } QEmb;\n';
  if (!list || !list.length) {
    o += 'const QEmb *q_emb_find(const char *name) { (void)name; return 0; }\n';
    return o;
  }
  list.forEach((a, i) => {
    o += `static const unsigned char q_emb_${i}[] = {\n`;
    for (let j = 0; j < a.data.length; j += 24) o += '  ' + Array.from(a.data.slice(j, j + 24)).join(',') + ',\n';
    o += '};\n';
  });
  o += 'static const QEmb q_emb_tab[] = {\n';
  list.forEach((a, i) => { o += `  { ${cstr(a.name)}, ${cstr(a.base)}, q_emb_${i}, ${a.data.length} },\n`; });
  o += '};\n';
  o += 'const QEmb *q_emb_find(const char *name) {\n';
  o += '  const char *base = strrchr(name, \'/\');\n  base = base ? base + 1 : name;\n';
  o += '  for (unsigned long i = 0; i < sizeof q_emb_tab / sizeof q_emb_tab[0]; i++)\n';
  o += '    if (!strcmp(q_emb_tab[i].name, name) || !strcmp(q_emb_tab[i].base, base)) return &q_emb_tab[i];\n';
  o += '  return 0;\n}\n';
  return o;
}

const FS_C = `
static Str q_file_read(Str path){ FILE* f = fopen(q_z(path), "rb"); if (!f) return (Str){"", 0}; fseek(f, 0, SEEK_END); long n = ftell(f); fseek(f, 0, SEEK_SET); if (n < 0) n = 0; char* b = q_sa((size_t)n + 1); size_t got = n > 0 ? fread(b, 1, (size_t)n, f) : 0; fclose(f); b[got] = 0; return (Str){b, (int64_t)got}; }
static bool q_file_write(Str path, Str text){ FILE* f = fopen(q_z(path), "wb"); if (!f) return false; size_t w = text.n > 0 ? fwrite(text.p, 1, (size_t)text.n, f) : 0; fclose(f); return w == (size_t)text.n; }
static bool q_file_append(Str path, Str text){ FILE* f = fopen(q_z(path), "ab"); if (!f) return false; size_t w = text.n > 0 ? fwrite(text.p, 1, (size_t)text.n, f) : 0; fclose(f); return w == (size_t)text.n; }
static bool q_file_exists(Str path){ FILE* f = fopen(q_z(path), "rb"); if (f) { fclose(f); return true; } return false; }
static bool q_file_delete(Str path){ return remove(q_z(path)) == 0; }
`;

const MEDIA_C = `#include <stdarg.h>
static Str q_q(Str s){ char* p = q_sa(s.n * 4 + 3); int64_t k = 0; p[k++] = '\\''; for (int64_t i = 0; i < s.n; i++) { if (s.p[i] == '\\'') { memcpy(p + k, "'\\\\''", 4); k += 4; } else p[k++] = s.p[i]; } p[k++] = '\\''; p[k] = 0; return (Str){p, k}; }
static const char* q_z(Str s){ char* p = q_sa(s.n + 1); memcpy(p, s.p, s.n); p[s.n] = 0; return p; }
static int q_sys(const char* fmt, ...){ char b[8192]; va_list ap; va_start(ap, fmt); vsnprintf(b, sizeof b, fmt, ap); va_end(ap); fflush(stdout); int r = system(b); return r; }
#define FF "ffmpeg -y -loglevel error "
static int64_t q_m_ffmpeg(Str a){ return q_sys(FF "%s", q_z(a)); }
static bool q_m_image_resize(Str i, Str o, int64_t w, int64_t h){ return !q_sys(FF "-i %s -vf scale=%lld:%lld %s", q_q(i).p, (long long)w, (long long)h, q_q(o).p); }
static bool q_m_image_gray(Str i, Str o){ return !q_sys(FF "-i %s -vf hue=s=0 %s", q_q(i).p, q_q(o).p); }
static bool q_m_image_blur(Str i, Str o, int64_t r){ return !q_sys(FF "-i %s -vf boxblur=%lld %s", q_q(i).p, (long long)r, q_q(o).p); }
static bool q_m_video_trim(Str i, Str o, double a, double b){ return !q_sys(FF "-i %s -ss %.3f -to %.3f %s", q_q(i).p, a, b, q_q(o).p); }
static bool q_m_video_speed(Str i, Str o, double f){ return !q_sys(FF "-i %s -filter:v setpts=PTS/%.3f -an %s", q_q(i).p, f, q_q(o).p); }
static bool q_m_video_gif(Str i, Str o){ return !q_sys(FF "-i %s -vf fps=12,scale=480:-1:flags=lanczos %s", q_q(i).p, q_q(o).p); }
static bool q_m_video_audio(Str i, Str o){ return !q_sys(FF "-i %s -vn %s", q_q(i).p, q_q(o).p); }
static bool q_m_video_frame(Str i, Str o, double t){ return !q_sys(FF "-ss %.3f -i %s -frames:v 1 %s", t, q_q(i).p, q_q(o).p); }
static bool q_m_video_title(Str i, Str o, Str t, double s){ char* c = q_sa(t.n + 1); int64_t k = 0; for (int64_t j = 0; j < t.n; j++) { unsigned char ch = t.p[j]; if ((ch >= '0' && ch <= '9') || (ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || ch == ' ' || ch == '.' || ch == '-') c[k++] = ch; } c[k] = 0;
  return !q_sys(FF "-i %s -vf \\"drawtext=text='%s':fontsize=h/12:fontcolor=white:box=1:boxcolor=black@0.5:x=(w-text_w)/2:y=(h-text_h)/2:enable='between(t,0,%.3f)'\\" %s", q_q(i).p, c, s, q_q(o).p); }
static bool q_m_video_join(Str a, Str b, Str o){ return !q_sys(FF "-i %s -i %s -filter_complex \\"[0:v][1:v]concat=n=2:v=1:a=0[v]\\" -map \\"[v]\\" -pix_fmt yuv420p %s", q_q(a).p, q_q(b).p, q_q(o).p); }
static bool q_m_video_testsrc(Str o, double d, int64_t w, int64_t h){ return !q_sys(FF "-f lavfi -i testsrc=duration=%.3f:size=%lldx%lld:rate=30 -pix_fmt yuv420p %s", d, (long long)w, (long long)h, q_q(o).p); }
static bool q_m_video_from_frames(Str pat, Str o, int64_t fps){ return !q_sys(FF "-framerate %lld -i %s -pix_fmt yuv420p %s", (long long)fps, q_q(pat).p, q_q(o).p); }
static bool q_m_ai_image(Str prompt, Str o){ char* e = q_sa(prompt.n * 3 + 1); int64_t k = 0; for (int64_t j = 0; j < prompt.n; j++) { unsigned char ch = prompt.p[j]; if ((ch >= '0' && ch <= '9') || (ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z')) e[k++] = ch; else k += sprintf(e + k, "%%%02X", ch); } e[k] = 0;
  return !q_sys("curl -sfL --max-time 120 -o %s \\"https://image.pollinations.ai/prompt/%s\\"", q_q(o).p, e); }
`;

function emitC(prog, info, opts = {}) {
  const { structs, enums, fns, types } = info;
  const closures = info.closures || [];
  let curCtx = null, curCl = null;
  const implFns = [];
  if (info.impls) for (const m of info.impls.values()) for (const d of m.values()) implFns.push(d);
  const traits = info.traits || new Map(), impls = info.impls || new Map();
  const isTrait = t => traits.has(t);
  const vtName = (tr, st) => `q_${tr}_${st}_vt`;
  // a struct value going into a trait slot becomes { data pointer, method table }
  const box = (e, want) => `((${want}_box){ (void*)(${ex(e)}), ${vtName(want, e.t)} })`;
  const adapt = (e, want) => (want && isTrait(want) && e.t !== want) ? box(e, want) : ex(e);
  const ct = t => (traits.has(t) ? t + '_box' : ct0(t));
  let curRet = null;
  const EN = enums || new Map();
  let tmp = 0;
  const out = [];
  const L = s => out.push(s);
  out.push((opts.unsafe ? '#define QUNSAFE 1\n' : '') + (opts.nogc ? '#define QNOGC 1\n' : '') + PRELUDE + MEDIA_C + FS_C + AI_C + embedC(opts.embed) + (opts.gui ? GUI_DECLS : ''));

  // forward declarations
  for (const d of structs.values()) L(`typedef struct ${tn(d.name)} ${tn(d.name)};`);
  for (const d of EN.values()) L(`typedef struct ${tn(d.name)} ${tn(d.name)};`);
  const arrTypes = [...types];
  // include element types nested inside
  const all = new Set(); const add = t => { if (isArr(t)) { add(elOf(t)); all.add(t); } };
  arrTypes.forEach(add);
  const mapList = [...types].filter(isMap);
  // map_keys() hands back an array of the key type, so that array type always
  // needs emitting even when the program never builds one itself
  for (const t of mapList) add('[' + mapKV(t)[0] + ']');
  const arrList = [...all];
  for (const t of arrList) L(`typedef struct ${tn(t)} ${tn(t)};`);
  // function values: one typedef per signature, shallow signatures first so a
  // signature that takes a function value still has its own typedef by then
  const fnList = [...types].filter(isFn).sort((a, b) => a.length - b.length);
  for (const t of fnList) L(`typedef struct { void* code; void* env; } ${fnName(t)};`);
  for (const d of structs.values()) {
    L(`struct ${tn(d.name)} {`);
    for (const f of d.fields) L(`  ${ct(f.t)} ${mangle(f.n)};`);
    if (!d.fields.length) L('  char _empty;');
    L('};');
  }
  for (const d of EN.values()) {
    const a = tn(d.name);
    L(`struct ${a} { int32_t tag; union {`);
    d.variants.forEach((v, i) => {
      if (!v.fields.length) L(`  struct { char _e; } v${i};`);
      else L(`  struct { ${v.fields.map(f => `${ct(f.t)} f_${mangle(f.n)};`).join(' ')} } v${i};`);
    });
    L('} u; };');
  }
  for (const t of arrList) {
    const a = tn(t), T = ct(elOf(t));
    L(`struct ${a} { ${T}* d; int64_t n, cap; };`);
    L(`static ${a}* ${a}_new(void){ ${a}* a = (${a}*)q_alloc(sizeof(${a})); a->d = 0; a->n = 0; a->cap = 0; return a; }`);
    L(`static void ${a}_push(${a}* a, ${T} v){ if (a->n == a->cap) { int64_t nc = a->cap ? a->cap * 2 : 8; ${T}* nd = (${T}*)q_gcalloc(nc * sizeof(${T}), ${['int','float','bool'].includes(elOf(t)) ? 1 : 0}); if (a->n) memcpy(nd, a->d, a->n * sizeof(${T})); a->d = nd; a->cap = nc; } a->d[a->n++] = v; }`);
    L(`static ${T} ${a}_pop(${a}* a){ if (!a->n) q_fatal("pop from empty array"); ${T} r = a->d[--a->n]; memset(&a->d[a->n], 0, sizeof(${T})); return r; }`);
    L(`#ifdef QUNSAFE\nstatic inline ${T}* ${a}_at(${a}* a, int64_t i){ return &a->d[i]; }\n#else\nstatic inline ${T}* ${a}_at(${a}* a, int64_t i){ if ((uint64_t)i >= (uint64_t)a->n) q_oob(i, a->n); return &a->d[i]; }\n#endif`);
  }
  for (const t of mapList) {
    const a = tn(t), [k, v] = mapKV(t);
    const K = ct0(k), V = ct0(v);
    const kAtomic = k === 'str' ? 0 : 1;
    const vAtomic = ['int', 'float', 'bool'].includes(v) ? 1 : 0;
    const hash = k === 'str'
      ? `static uint64_t ${a}_hash(${K} s){ uint64_t h = 1469598103934665603ULL; for (int64_t i = 0; i < s.n; i++) { h ^= (unsigned char)s.p[i]; h *= 1099511628211ULL; } return h; }`
      : `static uint64_t ${a}_hash(${K} x){ uint64_t h = (uint64_t)x; h ^= h >> 33; h *= 0xff51afd7ed558ccdULL; h ^= h >> 33; return h; }`;
    const eq = k === 'str'
      ? `static int ${a}_eq(${K} x, ${K} y){ return x.n == y.n && (x.n == 0 || memcmp(x.p, y.p, (size_t)x.n) == 0); }`
      : `static int ${a}_eq(${K} x, ${K} y){ return x == y; }`;
    L(`typedef struct ${a} ${a};`);
    L(`struct ${a} { int64_t n, cap; ${K}* k; unsigned char* used; ${V}* v; };`);
    L(hash);
    L(eq);
    L(`static ${a}* ${a}_new(void){ ${a}* m = (${a}*)q_alloc(sizeof(${a})); memset(m, 0, sizeof *m); return m; }`);
    L(`static void ${a}_put(${a}* m, ${K} key, ${V} val);`);
    L(`static void ${a}_grow(${a}* m){ int64_t oc = m->cap; ${K}* ok = m->k; unsigned char* ou = m->used; ${V}* ov = m->v; m->cap = oc ? oc * 2 : 16; m->n = 0; m->k = (${K}*)q_gcalloc(m->cap * sizeof(${K}), ${kAtomic}); m->used = (unsigned char*)q_gcalloc(m->cap, 1); m->v = (${V}*)q_gcalloc(m->cap * sizeof(${V}), ${vAtomic}); for (int64_t i = 0; i < oc; i++) if (ou[i] == 1) ${a}_put(m, ok[i], ov[i]); }`);
    L(`static void ${a}_put(${a}* m, ${K} key, ${V} val){ uint64_t mask = (uint64_t)(m->cap - 1), i = ${a}_hash(key) & mask; while (m->used[i] == 1) { if (${a}_eq(m->k[i], key)) { m->v[i] = val; return; } i = (i + 1) & mask; } m->used[i] = 1; m->k[i] = key; m->v[i] = val; m->n++; }`);
    L(`static void ${a}_set(${a}* m, ${K} key, ${V} val){ if ((m->n + 1) * 10 >= m->cap * 7) ${a}_grow(m); ${a}_put(m, key, val); }`);
    L(`static int64_t ${a}_find(${a}* m, ${K} key){ if (!m->cap) return -1; uint64_t mask = (uint64_t)(m->cap - 1), i = ${a}_hash(key) & mask; while (m->used[i]) { if (m->used[i] == 1 && ${a}_eq(m->k[i], key)) return (int64_t)i; i = (i + 1) & mask; } return -1; }`);
    L(`static ${V} ${a}_get(${a}* m, ${K} key){ ${V} z; memset(&z, 0, sizeof z); int64_t i = ${a}_find(m, key); return i < 0 ? z : m->v[i]; }`);
    L(`static bool ${a}_has(${a}* m, ${K} key){ return ${a}_find(m, key) >= 0; }`);
    L(`static void ${a}_del(${a}* m, ${K} key){ int64_t i = ${a}_find(m, key); if (i < 0) return; m->used[i] = 2; m->n--; memset(&m->k[i], 0, sizeof(${K})); memset(&m->v[i], 0, sizeof(${V})); }`);
    L(`static ${tn('[' + k + ']')}* ${a}_keys(${a}* m){ ${tn('[' + k + ']')}* a = ${tn('[' + k + ']')}_new(); for (int64_t i = 0; i < m->cap; i++) if (m->used[i] == 1) ${tn('[' + k + ']')}_push(a, m->k[i]); return a; }`);
  }
  if (arrList.includes('[int]')) L(IMG_C);
  // prototypes
  for (const [tn] of traits) L(`typedef struct { void* d; const void** vt; } ${tn}_box;`);
  for (const d of implFns) L(`static ${ct(d.ret)} ${mangle(d.selfType + '_' + d.name)}(${d.params.map(p => ct(p.t) + ' ' + mangle(p.n)).join(', ')});`);
  for (const d of fns.values()) L(`static ${ct(d.ret)} ${mangle(d.name)}(${d.params.length ? d.params.map(p => ct(p.t) + ' ' + mangle(p.n)).join(', ') : 'void'});`);
  // every function value is called as code(env, args), so a plain function needs
  // a thunk that ignores the environment slot
  for (const d of fns.values()) {
    const ps = d.params.map(p => ct(p.t) + ' ' + mangle(p.n)).join(', ');
    const call = `${mangle(d.name)}(${d.params.map(p => mangle(p.n)).join(', ')})`;
    L(`static ${ct(d.ret)} ${mangle(d.name)}__thunk(void* q_env${ps ? ', ' + ps : ''}) { (void)q_env; ${d.ret === 'void' ? call : 'return ' + call}; }`);
  }
  // closures: an environment struct holding one slot per capture, a make
  // function that fills it, and the body itself taking the environment first
  for (const c of closures) {
    c.ft = 'fn(' + c.params.map(p => p.t).join(',') + ')->' + c.ret;
    c.captureMap = new Map(c.captures.map(x => [x.n, x]));
    L(`typedef struct { ${c.captures.length ? c.captures.map(x => `${ct0(x.t)} ${x.mut ? '*' : ''}${mangle(x.n)};`).join(' ') : 'char _empty;'} } env_${c.name};`);
  }
  for (const c of closures) {
    L(`static ${ct0(c.ret)} ${mangle(c.name)}(void* q_env${c.params.map(p => ', ' + ct(p.t) + ' ' + mangle(p.n)).join('')});`);
    L(`static ${fnName(c.ft)} ${mangle(c.name)}_make(${c.captures.map(x => `${ct0(x.t)}${x.mut ? '*' : ''} ${mangle('cap_' + x.n)}`).join(', ') || 'void'}) {`);
    L(`  env_${c.name}* q_e = (env_${c.name}*)q_alloc(sizeof(env_${c.name}));`);
    for (const x of c.captures) L(`  q_e->${mangle(x.n)} = ${mangle('cap_' + x.n)};`);
    L(`  return (${fnName(c.ft)}){ (void*)${mangle(c.name)}, (void*)q_e };`);
    L('}');
  }
  for (const [tn, tr] of traits) {
    for (const [sn, ms] of impls) {
      if (!tr.methods.every(m => ms.has(m.n))) continue;
      L(`static const void* ${vtName(tn, sn)}[] = { ${tr.methods.map(m => `(void*)${mangle(sn + '_' + m.n)}`).join(', ')} };`);
    }
  }
  for (const [n, v] of info.globals) L(`static ${ct(v.t)} ${mangle(n)};`);

  // expressions
  const num = e => e.t === 'float' ? (Number.isInteger(e.v) ? e.v + '.0' : String(e.v)) : (e.v > 9007199254740991 ? `${e.v}ULL` : `${e.v}LL`);
  function ex(e) {
    switch (e.k) {
      case 'num': return num(e);
      case 'bool': return e.v ? 'true' : 'false';
      case 'strlit': return cstr(e.v);
      case 'id': {
        if (curCl && curCl.captureMap && curCl.captureMap.has(e.name)) {
          const c = curCl.captureMap.get(e.name);
          return c.mut ? `(*q_e->${mangle(e.name)})` : `q_e->${mangle(e.name)}`;
        }
        if (curCtx && curCtx.boxed && curCtx.boxed.has(e.name)) return `(*${mangle(e.name)})`;
        if (e.fnref) return `(${tn(e.t)}){ (void*)${mangle(e.name)}__thunk, 0 }`;
        return mangle(e.name);
      }
      case 'un': return e.op === '-' ? `(-${ex(e.e)})` : `(!${ex(e.e)})`;
      case 'bin': {
        const l = ex(e.l), r = ex(e.r), lt = e.l.t, op = e.op;
        if (lt === 'str' && e.r.t === 'str') {
          if (op === '+') return `q_cat(${l}, ${r})`;
          if (op === '==') return `q_streq(${l}, ${r})`;
          if (op === '!=') return `(!q_streq(${l}, ${r}))`;
          return `(q_strcmp(${l}, ${r}) ${op} 0)`;
        }
        if (e.t === 'int' && op === '/') return `q_div(${l}, ${r})`;
        if (op === '%') return `q_mod(${l}, ${r})`;
        return `(${l} ${op} ${r})`;
      }
      case 'arr': {
        const a = tn(e.t), id = '_a' + (tmp++);
        return `({ ${a}* ${id} = ${a}_new(); ${e.items.map(i => `${a}_push(${id}, ${ex(i)});`).join(' ')} ${id}; })`;
      }
      case 'slit': {
        const s = tn(e.name), id = '_s' + (tmp++);
        return `({ ${s}* ${id} = (${s}*)q_alloc(sizeof(${s})); ${e.fields.map(f => `${id}->${mangle(f.n)} = ${ex(f.e)};`).join(' ')} ${id}; })`;
      }
      case 'fld': return `(${ex(e.e)})->${mangle(e.name)}`;
      case 'idx': return `(*${tn(e.e.t)}_at(${ex(e.e)}, ${ex(e.i)}))`;
      case 'ctor': case 'evariant': {
        const a = tn(e.en), id = '_e' + (tmp++);
        const set = (e.args || []).map((x, i) => `${id}->u.v${e.vi}.f_${mangle(e.enum.variants[e.vi].fields[i].n)} = ${ex(x)};`).join(' ');
        return `({ ${a}* ${id} = (${a}*)q_alloc(sizeof(${a})); ${id}->tag = ${e.vi}; ${set} ${id}; })`;
      }
      case 'mcall': {
        if (e.dispatch === 'static') return `${mangle(e.implFn.selfType + '_' + e.name)}(${[e.e, ...e.args].map(ex).join(', ')})`;
        const tr = traits.get(e.traitName);
        const idx = tr.methods.findIndex(m => m.n === e.name);
        const sig = tr.methods[idx];
        const sigT = `${ct(sig.ret)} (*)(void*${sig.params.map(p => ', ' + ct(p.t)).join('')})`;
        const id = '_b' + (tmp++);
        return `({ ${e.traitName}_box ${id} = ${ex(e.e)}; ((${sigT})${id}.vt[${idx}])(${id}.d${e.args.map(a => ', ' + ex(a)).join('')}); })`;
      }
      case 'await': throw new QError('async functions need the page backend: build with --target page');
      case 'shiftl': return `(int64_t)((uint64_t)(${ex(e.e)}) << ${e.n})`;
      case 'closure': {
        const c = closures.find(x => x.body === e.body);
        // a captured var is already a cell pointer in the enclosing function, a
        // captured let is a plain value: both are just the name here. A captured
        // var that is a top-level global is a plain value too, so its address is
        // what the closure needs.
        const args = c.captures.map(x => (x.mut && info.globals && info.globals.has(x.n)) ? '&' + mangle(x.n) : mangle(x.n));
        return `${mangle(c.name)}_make(${args.join(', ')})`;
      }
      case 'call': return call(e);
    }
    throw new Error('emit ' + e.k);
  }
  function call(e) {
    const A = e.args, n = e.name;
    if (e.thru) {
      const sig = e.sig;
      return `((${ct0(sig.ret)} (*)(void*${sig.params.map(p => ', ' + ct0(p)).join('')}))${mangle(n)}.code)(${mangle(n)}.env${A.length ? ', ' + A.map(ex).join(', ') : ''})`;
    }
    if (e.media) return `q_m_${n}(${A.map(ex).join(', ')})`;
    if (e.user) return `${mangle(n)}(${A.map(ex).join(', ')})`;
    if (e.web) {
      if (n === 'frame') return `q_frame(${mangle(A[0].name)})`;
      return `q_${n}(${A.map(ex).join(', ')})`;
    }
    switch (n) {
      case 'print': {
        const parts = [];
        A.forEach((a, i) => { if (i) parts.push('q_sp()'); parts.push(`q_ps(${toStr(a)})`); });
        parts.push('q_nl()'); return `(${parts.join(', ')})`;
      }
      case 'len': return A[0].t === 'str' ? `q_cp_len(${ex(A[0])})` : `(${ex(A[0])})->n`;
      case 'ask': return `q_ai_ask(${ex(A[0])})`;
      case 'ask_int': return `q_ai_int(${ex(A[0])})`;
      case 'ask_float': return `q_ai_float(${ex(A[0])})`;
      case 'ask_bool': return `q_ai_bool(${ex(A[0])})`;
      case 'map_new': return `${tn(e.t)}_new()`;
      case 'map_set': return `${tn(A[0].t)}_set(${ex(A[0])}, ${ex(A[1])}, ${ex(A[2])})`;
      case 'map_get': return `${tn(A[0].t)}_get(${ex(A[0])}, ${ex(A[1])})`;
      case 'map_has': return `${tn(A[0].t)}_has(${ex(A[0])}, ${ex(A[1])})`;
      case 'map_del': return `${tn(A[0].t)}_del(${ex(A[0])}, ${ex(A[1])})`;
      case 'map_keys': return `${tn(A[0].t)}_keys(${ex(A[0])})`;
      case 'push': return `${tn(A[0].t)}_push(${ex(A[0])}, ${ex(A[1])})`;
      case 'pop': return `${tn(A[0].t)}_pop(${ex(A[0])})`;
      case 'str': return toStr(A[0]);
      case 'int': return A[0].t === 'str' ? `q_parse_i(${ex(A[0])})` : `((int64_t)(${ex(A[0])}))`;
      case 'float': return A[0].t === 'str' ? `q_parse_f(${ex(A[0])})` : `((double)(${ex(A[0])}))`;
      case 'sqrt': case 'sin': case 'cos': case 'floor': case 'exp': return `${n}(${ex(A[0])})`;
      case 'log': return `log(${ex(A[0])})`;
      case 'pow': return `pow(${ex(A[0])}, ${ex(A[1])})`;
      case 'abs': return e.t === 'int' ? `q_absi(${ex(A[0])})` : `fabs(${ex(A[0])})`;
      case 'min': case 'max': return `q_${n}${e.t === 'int' ? 'i' : 'f'}(${ex(A[0])}, ${ex(A[1])})`;
      case 'substr': return `q_substr(${ex(A[0])}, ${ex(A[1])}, ${ex(A[2])})`;
      case 'fmt': return `q_fmt(${ex(A[0])}, ${ex(A[1])})`;
      case 'clock': return 'q_clock()';
      case 'rss_kb': return 'q_rss_kb()';
      case 'random': return '(rand() / (double)RAND_MAX)';
      case 'exit': return `(fflush(stdout), exit((int)${ex(A[0])}))`;
      case 'assert': return `((${ex(A[0])}) ? (void)0 : q_fatal(${A[1] ? `(${ex(A[1])}).p` : '"assertion failed"'}))`;
    }
    throw new Error('emit call ' + n);
  }
  function toStr(a) {
    const s = ex(a);
    return a.t === 'str' ? s : a.t === 'int' ? `q_str_i(${s})` : a.t === 'float' ? `q_str_f(${s})` : `q_str_b(${s})`;
  }

  // statements
  const ind = n => '  '.repeat(n);
  function st(s, d, brk) {
    const I = ind(d);
    switch (s.k) {
      case 'let': {
        if (curCtx && curCtx.boxed && curCtx.boxed.has(s.name)) {
          L(`${I}${ct(s.t)}* ${mangle(s.name)} = (${ct(s.t)}*)q_alloc(sizeof(${ct(s.t)})); ${I}*${mangle(s.name)} = ${adapt(s.e, s.t)};`);
        } else L(`${I}${ct(s.t)} ${mangle(s.name)} = ${adapt(s.e, s.t)};`);
        break;
      }
      case 'assign': {
        const t = ex(s.target);
        if (s.tt === 'str' && s.op === '+=') L(`${I}${t} = q_cat(${t}, ${ex(s.e)});`);
        else if (s.tt === 'int' && s.op === '/=') L(`${I}${t} = q_div(${t}, ${ex(s.e)});`);
        else if (s.op === '%=') L(`${I}${t} = q_mod(${t}, ${ex(s.e)});`);
        else L(`${I}${t} ${s.op} ${ex(s.e)};`);
        break;
      }
      case 'if':
        L(`${I}if (${ex(s.c)}) {`); s.a.forEach(x => st(x, d + 1)); 
        if (s.b) { L(`${I}} else {`); s.b.forEach(x => st(x, d + 1)); }
        L(`${I}}`); break;
      case 'while': L(`${I}while (${ex(s.c)}) {`); s.body.forEach(x => st(x, d + 1)); L(`${I}}`); break;
      case 'forr': {
        const e = '_e' + (tmp++), v = mangle(s.v);
        L(`${I}for (int64_t ${v} = ${ex(s.from)}, ${e} = ${ex(s.to)}; ${v} < ${e}; ${v}++) {`);
        s.body.forEach(x => st(x, d + 1)); L(`${I}}`); break;
      }
      case 'fore': {
        const a = '_a' + (tmp++), i = '_i' + (tmp++);
        L(`${I}{ ${tn(s.e.t)}* ${a} = ${ex(s.e)};`);
        L(`${I}for (int64_t ${i} = 0; ${i} < ${a}->n; ${i}++) { ${ct(s.t)} ${mangle(s.v)} = ${a}->d[${i}];`);
        s.body.forEach(x => st(x, d + 1)); L(`${I}} }`); break;
      }
      case 'match': {
        const a = tn(s.en), m = '_m' + (tmp++);
        L(`${I}{ ${a}* ${m} = ${ex(s.e)};`);
        L(`${I}  switch (${m}->tag) {`);
        s.arms.forEach(arm => {
          L(arm.wild ? `${I}  default: {` : `${I}  case ${arm.vi}: {`);
          if (!arm.wild) arm.binds.forEach((b, i) => L(`${I}    ${ct(s.enum.variants[arm.vi].fields[i].t)} ${mangle(b)} = ${m}->u.v${arm.vi}.f_${mangle(s.enum.variants[arm.vi].fields[i].n)};`));
          arm.body.forEach(x => st(x, d + 2));
          L(`${I}  } break;`);
        });
        L(`${I}  }`);
        L(`${I}}`);
        break;
      }
      case 'ret': L(`${I}return${s.e ? ' ' + adapt(s.e, curRet) : ''};`); break;
      case 'break': L(`${I}break;`); break;
      case 'continue': L(`${I}continue;`); break;
      case 'expr': L(`${I}${s.e.name === 'print' || true ? '(void)' : ''}${ex(s.e)};`); break;
    }
  }
  for (const d of implFns) {
    curRet = d.ret;
    L(`static ${ct(d.ret)} ${mangle(d.selfType + '_' + d.name)}(${d.params.map(p => ct(p.t) + ' ' + mangle(p.n)).join(', ')}) {`);
    d.body.forEach(x => st(x, 1));
    if (d.needsTail) L('  q_fatal("function ended without return"); ' + (d.ret === 'void' ? '' : `return ${d.ret === 'float' ? '0.0' : d.ret === 'str' ? '(Str){0,0}' : d.ret === 'bool' ? 'false' : d.ret === 'int' ? '0' : '0'};`));
    L('}');
  }
  for (const c of closures) {
    curRet = c.ret; curCl = c; curCtx = c;
    L(`static ${ct0(c.ret)} ${mangle(c.name)}(void* q_env${c.params.map(p => ', ' + ct(p.t) + ' ' + mangle(p.n)).join('')}) {`);
    L(`  env_${c.name}* q_e = (env_${c.name}*)q_env; (void)q_e;`);
    c.body.forEach(x => st(x, 1));
    if (c.ret !== 'void') L(`  return ${c.ret === 'float' ? '0.0' : c.ret === 'str' ? '(Str){0,0}' : c.ret === 'bool' ? 'false' : c.ret === 'int' ? '0' : '0'};`);
    L('}');
    curCl = null; curCtx = null;
  }
  for (const d of fns.values()) {
    curRet = d.ret; curCtx = d;
    L(`static ${ct(d.ret)} ${mangle(d.name)}(${d.params.length ? d.params.map(p => ct(p.t) + ' ' + mangle(p.n)).join(', ') : 'void'}) {`);
    d.body.forEach(x => st(x, 1));
    if (d.needsTail) L('  q_fatal("function ended without return"); ' + (d.ret === 'void' ? '' : `return ${d.ret === 'float' ? '0.0' : d.ret === 'str' ? '(Str){0,0}' : d.ret === 'bool' ? 'false' : d.ret === 'int' ? '0' : '0'};`));
    L('}');
    curCtx = null;
  }
  const tests = prog.decls.filter(d => d.k === 'test');
  tests.forEach((t, i) => { L(`static void q_test_${i}(void) {`); t.body.forEach(x => st(x, 1)); L('}'); });
  L(`int ${opts.mainName || 'main'}(int argc, char** argv) {`);
  L('  q_stack_base = (char*)__builtin_frame_address(0);');
  for (const [n, v] of info.globals) L(`  q_root(&${mangle(n)}, sizeof ${mangle(n)});`);
  L('  (void)argc; (void)argv; static char obuf[1<<16]; setvbuf(stdout, obuf, _IOFBF, sizeof obuf);');
  if (opts.test) {
    prog.stmts.forEach(s => { if (s.k === 'let') L(`  ${mangle(s.name)} = ${adapt(s.e, s.t)};`); });
    tests.forEach((t, i) => { L(`  q_test_${i}(); printf("ok  %s\\n", ${JSON.stringify(t.name)});`); });
    L(`  printf("${tests.length} test(s) passed\\n"); fflush(stdout); return 0; }`);
  } else {
    // A let the optimizer hoisted out of a loop is not one of the globals the
    // checker declared, so main has to declare it here instead of assigning.
    prog.stmts.forEach(s => {
      if (s.k === 'let') L(info.globals.has(s.name) ? `  ${mangle(s.name)} = ${adapt(s.e, s.t)};` : `  ${ct(s.t)} ${mangle(s.name)} = ${adapt(s.e, s.t)};`);
      else st(s, 1);
    });
    L('  fflush(stdout); return 0; }');
  }
  return out.join('\n') + '\n';
}

module.exports = { emitC };

} };
DEFS["src/img_c.js"] = { deps: {}, fn: function (module, exports, require, __dirname, __filename) {
// C source for image_write: writes a PNG (stored-deflate zlib, CRC32) or a binary PPM
// from an [int] array of RGB triples computed by Avelrik code. No image library, no deps.
module.exports = String.raw`
static uint32_t q_crc32(const unsigned char* b, size_t n, uint32_t c){
  static uint32_t t[256]; static int init = 0;
  if (!init) { for (uint32_t i = 0; i < 256; i++) { uint32_t v = i; for (int k = 0; k < 8; k++) v = (v & 1) ? 0xEDB88320u ^ (v >> 1) : v >> 1; t[i] = v; } init = 1; }
  c = ~c; for (size_t i = 0; i < n; i++) c = t[(c ^ b[i]) & 0xFF] ^ (c >> 8); return ~c;
}
static void q_put32(unsigned char* p, uint32_t v){ p[0] = (unsigned char)(v >> 24); p[1] = (unsigned char)(v >> 16); p[2] = (unsigned char)(v >> 8); p[3] = (unsigned char)v; }
static void q_png_chunk(FILE* f, const char* type, const unsigned char* d, uint32_t n){
  unsigned char h[8]; q_put32(h, n); memcpy(h + 4, type, 4); fwrite(h, 1, 8, f);
  if (n) fwrite(d, 1, n, f);
  unsigned char* b = (unsigned char*)malloc((size_t)n + 4); memcpy(b, type, 4); if (n) memcpy(b + 4, d, n);
  unsigned char c[4]; q_put32(c, q_crc32(b, (size_t)n + 4, 0)); fwrite(c, 1, 4, f); free(b);
}

// ---- a real deflate for the PNG writer
// Row filters (Sub, Up, Paeth) turn a smooth gradient into long runs of zeros,
// then a fixed-Huffman deflate with run-length matches at distance 1 squeezes
// those runs to a few bytes. No LZ77 hash chains: runs are what pixel data has.
typedef struct { unsigned char* p; size_t n, cap; unsigned int bits; int nbits; } q_bw;
static void q_bw_init(q_bw* b, size_t cap){ b->p = (unsigned char*)malloc(cap); b->n = 0; b->cap = cap; b->bits = 0; b->nbits = 0; }
static void q_bw_byte(q_bw* b, unsigned char v){ if (b->n < b->cap) b->p[b->n++] = v; }
// extra bits and block headers go in least-significant bit first
static void q_bw_bits(q_bw* b, unsigned int v, int n){ for (int i = 0; i < n; i++) { b->bits |= ((v >> i) & 1u) << b->nbits; if (++b->nbits == 8) { q_bw_byte(b, (unsigned char)b->bits); b->bits = 0; b->nbits = 0; } } }
// a Huffman code goes in most-significant bit first
static void q_bw_code(q_bw* b, unsigned int c, int n){ for (int i = n - 1; i >= 0; i--) { b->bits |= ((c >> i) & 1u) << b->nbits; if (++b->nbits == 8) { q_bw_byte(b, (unsigned char)b->bits); b->bits = 0; b->nbits = 0; } } }
static void q_bw_done(q_bw* b){ if (b->nbits) { q_bw_byte(b, (unsigned char)b->bits); b->bits = 0; b->nbits = 0; } }
static void q_bw_lit(q_bw* b, int sym){
  if (sym <= 143) q_bw_code(b, 0x30u + (unsigned int)sym, 8);
  else if (sym <= 255) q_bw_code(b, 0x190u + (unsigned int)(sym - 144), 9);
  else if (sym <= 279) q_bw_code(b, (unsigned int)(sym - 256), 7);
  else q_bw_code(b, 0xC0u + (unsigned int)(sym - 280), 8);
}
static const int q_len_base[29] = {3,4,5,6,7,8,9,10,11,13,15,17,19,23,27,31,35,43,51,59,67,83,99,115,131,163,195,227,258};
static const int q_len_extra[29] = {0,0,0,0,0,0,0,0,1,1,1,1,2,2,2,2,3,3,3,3,4,4,4,4,5,5,5,5,0};
static const int q_dst_base[30] = {1,2,3,4,5,7,9,13,17,25,33,49,65,97,129,193,257,385,513,769,1025,1537,2049,3073,4097,6145,8193,12289,16385,24577};
static const int q_dst_extra[30] = {0,0,0,0,1,1,2,2,3,3,4,4,5,5,6,6,7,7,8,8,9,9,10,10,11,11,12,12,13,13};
static void q_bw_match(q_bw* b, int len, int dist){
  int i = 28;
  while (i > 0 && q_len_base[i] > len) i--;
  q_bw_lit(b, 257 + i);
  if (q_len_extra[i]) q_bw_bits(b, (unsigned int)(len - q_len_base[i]), q_len_extra[i]);
  int d = 29;
  while (d > 0 && q_dst_base[d] > dist) d--;
  q_bw_code(b, (unsigned int)d, 5);
  if (q_dst_extra[d]) q_bw_bits(b, (unsigned int)(dist - q_dst_base[d]), q_dst_extra[d]);
}
// LZ77 over a 32 KiB window with a 16-deep hash chain, then fixed Huffman:
// the ordinary shape of a deflate encoder, small enough to live in one file
#define Q_HSIZE 16384
static void q_deflate_rle(q_bw* b, const unsigned char* d, size_t n){
  q_bw_bits(b, 1, 1);   // BFINAL
  q_bw_bits(b, 1, 2);   // fixed Huffman
  int* head = (int*)malloc(sizeof(int) * Q_HSIZE);
  int* prev = (int*)malloc(sizeof(int) * (n ? n : 1));
  if (!head || !prev) { free(head); free(prev); q_bw_lit(b, 256); q_bw_done(b); return; }
  for (int h = 0; h < Q_HSIZE; h++) head[h] = -1;
  size_t i = 0;
  while (i < n) {
    int best_len = 0, best_dist = 0;
    if (i + 2 < n) {
      unsigned h = ((unsigned)d[i] << 10 ^ (unsigned)d[i + 1] << 5 ^ (unsigned)d[i + 2]) & (Q_HSIZE - 1);
      int cand = head[h], chain = 16;
      while (cand >= 0 && chain-- > 0 && (size_t)(i - (size_t)cand) <= 32768) {
        int len = 0;
        while (len < 258 && i + (size_t)len < n && d[(size_t)cand + (size_t)len] == d[i + (size_t)len]) len++;
        if (len > best_len) { best_len = len; best_dist = (int)(i - (size_t)cand); if (len >= 258) break; }
        cand = prev[cand];
      }
      prev[i] = head[h];
      head[h] = (int)i;
    }
    if (best_len >= 3) {
      q_bw_match(b, best_len, best_dist);
      for (int k = 1; k < best_len; k++) {
        size_t at = i + (size_t)k;
        if (at + 2 < n) {
          unsigned h2 = ((unsigned)d[at] << 10 ^ (unsigned)d[at + 1] << 5 ^ (unsigned)d[at + 2]) & (Q_HSIZE - 1);
          prev[at] = head[h2];
          head[h2] = (int)at;
        }
      }
      i += (size_t)best_len;
    } else {
      q_bw_lit(b, d[i]);
      i++;
    }
  }
  q_bw_lit(b, 256);     // end of block
  q_bw_done(b);
  free(head); free(prev);
}
static int q_paeth(int a, int b, int c){ int p = a + b - c, pa = p > a ? p - a : a - p, pb = p > b ? p - b : b - p, pc = p > c ? p - c : c - p; if (pa <= pb && pa <= pc) return a; if (pb <= pc) return b; return c; }
// filter every row with whichever of None/Sub/Up/Paeth leaves the smallest
// signed sum, the usual PNG heuristic
static void q_png_filter(const unsigned char* raw, unsigned char* out, int64_t w, int64_t h, size_t stride){
  const size_t bpp = 3;
  for (int64_t y = 0; y < h; y++) {
    const unsigned char* row = raw + stride * (size_t)y + 1;
    const unsigned char* prev = y ? raw + stride * (size_t)(y - 1) + 1 : 0;
    unsigned char* dst = out + stride * (size_t)y;
    long best = -1; int bestf = 0;
    unsigned char* tmp = (unsigned char*)malloc((size_t)w * bpp);
    // PNG filter types: 0 none, 1 sub, 2 up, 4 paeth (3 is average, unused here)
    static const int q_filters[4] = {0, 1, 2, 4};
    for (int fi = 0; fi < 4; fi++) {
      const int f = q_filters[fi];
      long sum = 0;
      for (int64_t x = 0; x < w * bpp; x++) {
        int a = x >= (int64_t)bpp ? row[x - bpp] : 0;
        int b = prev ? prev[x] : 0;
        int c = (prev && x >= (int64_t)bpp) ? prev[x - bpp] : 0;
        int v;
        if (f == 0) v = row[x];
        else if (f == 1) v = row[x] - a;
        else if (f == 2) v = row[x] - b;
        else v = row[x] - q_paeth(a, b, c);
        unsigned char uv = (unsigned char)(v & 0xFF);
        tmp[x] = uv;
        sum += uv < 128 ? uv : 256 - uv;
      }
      if (best < 0 || sum < best) { best = sum; bestf = f; dst[0] = (unsigned char)f; memcpy(dst + 1, tmp, (size_t)w * bpp); }
    }
    free(tmp);
  }
}

static bool q_m_image_write(Str path, int64_t w, int64_t h, A_int* px){
  if (w <= 0 || h <= 0 || !px || px->n < w * h * 3) { fprintf(stderr, "image_write: needs %lld values for a %lldx%lld RGB image\n", (long long)(w * h * 3), (long long)w, (long long)h); return false; }
  size_t stride = (size_t)w * 3 + 1, raw_n = stride * (size_t)h;
  unsigned char* raw = (unsigned char*)malloc(raw_n); if (!raw) return false;
  for (int64_t y = 0; y < h; y++) {
    unsigned char* row = raw + stride * (size_t)y; row[0] = 0;
    for (int64_t x = 0; x < w; x++) for (int k = 0; k < 3; k++) {
      int64_t v = px->d[(y * w + x) * 3 + k]; if (v < 0) v = 0; if (v > 255) v = 255; row[1 + x * 3 + k] = (unsigned char)v;
    }
  }
  int ppm = path.n > 4 && strcmp(path.p + path.n - 4, ".ppm") == 0;
  FILE* f = fopen(q_z(path), "wb"); if (!f) { free(raw); return false; }
  if (ppm) {
    fprintf(f, "P6\n%lld %lld\n255\n", (long long)w, (long long)h);
    for (int64_t y = 0; y < h; y++) fwrite(raw + stride * (size_t)y + 1, 1, (size_t)w * 3, f);
    fclose(f); free(raw); return true;
  }
  static const unsigned char sig[8] = {137, 80, 78, 71, 13, 10, 26, 10};
  fwrite(sig, 1, 8, f);
  unsigned char ihdr[13]; q_put32(ihdr, (uint32_t)w); q_put32(ihdr + 4, (uint32_t)h);
  ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  q_png_chunk(f, "IHDR", ihdr, 13);
  unsigned char* filt = (unsigned char*)malloc(raw_n);
  if (!filt) { fclose(f); free(raw); return false; }
  q_png_filter(raw, filt, w, h, stride);
  q_bw bw; q_bw_init(&bw, raw_n + raw_n / 2 + 4096);
  if (!bw.p) { fclose(f); free(raw); free(filt); return false; }
  q_deflate_rle(&bw, filt, raw_n);
  size_t k = 2 + bw.n + 4;
  unsigned char* z = (unsigned char*)malloc(k); if (!z) { fclose(f); free(raw); free(filt); free(bw.p); return false; }
  z[0] = 0x78; z[1] = 0x01;
  memcpy(z + 2, bw.p, bw.n);
  uint32_t a = 1, b = 0; for (size_t i = 0; i < raw_n; i++) { a = (a + filt[i]) % 65521; b = (b + a) % 65521; }
  q_put32(z + 2 + bw.n, (b << 16) | a);
  q_png_chunk(f, "IDAT", z, (uint32_t)k);
  q_png_chunk(f, "IEND", 0, 0);
  fclose(f); free(raw); free(filt); free(bw.p); free(z); return true;
}

static void q_put32le(unsigned char* p, uint32_t v){ p[0] = (unsigned char)v; p[1] = (unsigned char)(v >> 8); p[2] = (unsigned char)(v >> 16); p[3] = (unsigned char)(v >> 24); }
static bool q_m_wav_write(Str path, int64_t rate, A_int* s){
  FILE* f = fopen(q_z(path), "wb"); if (!f) return false;
  int64_t n = s->n; uint32_t data = (uint32_t)(n * 2);
  unsigned char h[44]; memcpy(h, "RIFF", 4); q_put32le(h + 4, 36 + data); memcpy(h + 8, "WAVEfmt ", 8);
  q_put32le(h + 16, 16); h[20] = 1; h[21] = 0; h[22] = 1; h[23] = 0;
  q_put32le(h + 24, (uint32_t)rate); q_put32le(h + 28, (uint32_t)(rate * 2)); h[32] = 2; h[33] = 0; h[34] = 16; h[35] = 0;
  memcpy(h + 36, "data", 4); q_put32le(h + 40, data);
  fwrite(h, 1, 44, f);
  for (int64_t i = 0; i < n; i++) {
    int64_t v = s->d[i]; if (v > 32767) v = 32767; if (v < -32768) v = -32768;
    unsigned char b[2]; b[0] = (unsigned char)(v & 0xFF); b[1] = (unsigned char)((v >> 8) & 0xFF); fwrite(b, 1, 2, f);
  }
  fclose(f); return true;
}
`;

} };
DEFS["src/ai_c.js"] = { deps: {}, fn: function (module, exports, require, __dirname, __filename) {
'use strict';
// The native AI call. Windows goes through winhttp (TLS, proxies and certificate
// checks are Windows' own); the plain C build on Linux uses curl, the same
// requirement the media built-ins already have.
//
// The key is read from AVELRIK_AI_KEY at run time. A compiled program must never
// carry a secret, so there is no compiled-in key and no default endpoint that
// takes one from the source.
module.exports = String.raw`
/* ---- AI calls: ask / ask_int / ask_float / ask_bool ---- */
static Str q_ai_esc(Str s){
  char* p = q_sa((size_t)s.n * 6 + 8); int64_t k = 0;
  for (int64_t i = 0; i < s.n; i++) {
    unsigned char c = (unsigned char)s.p[i];
    if (c == '"' || c == '\\') { p[k++] = '\\'; p[k++] = (char)c; }
    else if (c == '\n') { p[k++] = '\\'; p[k++] = 'n'; }
    else if (c == '\r') { p[k++] = '\\'; p[k++] = 'r'; }
    else if (c == '\t') { p[k++] = '\\'; p[k++] = 't'; }
    else if (c < 0x20) { k += snprintf(p + k, 8, "\\u%04x", c); }
    else p[k++] = (char)c;
  }
  p[k] = 0; return (Str){p, k};
}

static Str q_ai_unesc(const char* s, int64_t n){
  char* p = q_sa((size_t)n + 8); int64_t k = 0;
  for (int64_t i = 0; i < n; i++) {
    char c = s[i];
    if (c != '\\' || i + 1 >= n) { p[k++] = c; continue; }
    char d = s[++i];
    if (d == 'n') p[k++] = '\n';
    else if (d == 't') p[k++] = '\t';
    else if (d == 'r') p[k++] = '\r';
    else if (d == 'b') p[k++] = '\b';
    else if (d == 'f') p[k++] = '\f';
    else if (d == 'u') {
      if (i + 4 < n) {
        unsigned v = 0; int ok = 1;
        for (int j = 1; j <= 4; j++) {
          char h = s[i + j];
          v = v * 16 + (unsigned)(h >= '0' && h <= '9' ? h - '0' : h >= 'a' && h <= 'f' ? h - 'a' + 10 : h >= 'A' && h <= 'F' ? h - 'A' + 10 : (ok = 0, 0));
        }
        i += 4;
        if (ok) {
          if (v < 0x80) p[k++] = (char)v;
          else if (v < 0x800) { p[k++] = (char)(0xC0 | (v >> 6)); p[k++] = (char)(0x80 | (v & 0x3F)); }
          else { p[k++] = (char)(0xE0 | (v >> 12)); p[k++] = (char)(0x80 | ((v >> 6) & 0x3F)); p[k++] = (char)(0x80 | (v & 0x3F)); }
        }
      }
    }
    else p[k++] = d;
  }
  p[k] = 0; return (Str){p, k};
}

/* the first "text": "..." in a Gemini response, unescaped */
static Str q_ai_text_of(Str body){
  const char* s = body.p; int64_t n = body.n;
  for (int64_t i = 0; i + 7 < n; i++) {
    if (s[i] != '"' || memcmp(s + i + 1, "text", 4) != 0 || s[i + 5] != '"') continue;
    int64_t j = i + 6;
    while (j < n && (s[j] == ' ' || s[j] == '\t')) j++;
    if (j >= n || s[j] != ':') continue;
    j++;
    while (j < n && (s[j] == ' ' || s[j] == '\t')) j++;
    if (j >= n || s[j] != '"') continue;
    j++;
    int64_t st = j;
    for (; j < n; j++) { if (s[j] == '\\') { j++; continue; } if (s[j] == '"') break; }
    return q_ai_unesc(s + st, j - st);
  }
  return (Str){"", 0};
}

#ifdef _WIN32
#include <winhttp.h>
static wchar_t* q_ai_w(Str s){
  int n = MultiByteToWideChar(CP_UTF8, 0, s.p, (int)s.n, 0, 0);
  wchar_t* w = (wchar_t*)q_sa((size_t)(n + 1) * sizeof(wchar_t));
  if (n > 0) MultiByteToWideChar(CP_UTF8, 0, s.p, (int)s.n, w, n);
  w[n] = 0; return w;
}
static Str q_ai_http(Str url, Str key, Str body){
  Str empty = {"", 0};
  if (url.n < 10) return empty;
  int64_t i = 0;
  while (i < url.n && url.p[i] != ':') i++;
  if (i + 2 >= url.n || url.p[i + 1] != '/' || url.p[i + 2] != '/') return empty;
  int64_t hs = i + 3, he = hs;
  while (he < url.n && url.p[he] != '/' && url.p[he] != '?') he++;
  Str host = {url.p + hs, he - hs};
  Str path = {url.p + he, url.n - he};
  if (path.n == 0) { path.p = (char*)"/"; path.n = 1; }
  int secure = !(url.n > 5 && url.p[4] == ':' && memcmp(url.p, "http:", 5) == 0);
  wchar_t* whost = q_ai_w(host);
  wchar_t* wpath = q_ai_w(path);
  char hb[1024];
  int hn = snprintf(hb, sizeof hb, "content-type: application/json\r\n");
  if (key.n > 0) hn += snprintf(hb + hn, sizeof hb - (size_t)hn, "x-goog-api-key: %.*s\r\n", (int)key.n, key.p);
  wchar_t* whdr = q_ai_w((Str){hb, hn});
  HINTERNET ses = WinHttpOpen(L"Avelrik/1.0", WINHTTP_ACCESS_TYPE_DEFAULT_PROXY, WINHTTP_NO_PROXY_NAME, WINHTTP_NO_PROXY_BYPASS, 0);
  if (!ses) return empty;
  WinHttpSetTimeouts(ses, 15000, 15000, 30000, 60000);
  HINTERNET con = WinHttpConnect(ses, whost, secure ? INTERNET_DEFAULT_HTTPS_PORT : INTERNET_DEFAULT_HTTP_PORT, 0);
  if (!con) { WinHttpCloseHandle(ses); return empty; }
  HINTERNET req = WinHttpOpenRequest(con, L"POST", wpath, 0, WINHTTP_NO_REFERER, WINHTTP_DEFAULT_ACCEPT_TYPES, secure ? WINHTTP_FLAG_SECURE : 0);
  if (!req) { WinHttpCloseHandle(con); WinHttpCloseHandle(ses); return empty; }
  Str out = empty;
  if (WinHttpSendRequest(req, whdr, (DWORD)-1L, (LPVOID)body.p, (DWORD)body.n, (DWORD)body.n, 0) &&
      WinHttpReceiveResponse(req, 0)) {
    char* buf = q_sa(1 << 16); int64_t n = 0, cap = 1 << 16;
    DWORD avail = 0, got = 0;
    do {
      avail = 0;
      if (!WinHttpQueryDataAvailable(req, &avail) || !avail) break;
      if (n + (int64_t)avail + 1 > cap) { int64_t nc = cap * 2; while (nc < n + (int64_t)avail + 1) nc *= 2; char* nb = q_sa((size_t)nc); memcpy(nb, buf, (size_t)n); buf = nb; cap = nc; }
      if (!WinHttpReadData(req, buf + n, avail, &got) || !got) break;
      n += (int64_t)got;
    } while (avail > 0);
    buf[n] = 0;
    out = (Str){buf, n};
  }
  WinHttpCloseHandle(req); WinHttpCloseHandle(con); WinHttpCloseHandle(ses);
  return out;
}
#else
#include <unistd.h>
static Str q_ai_http(Str url, Str key, Str body){
  char bf[64], cf[64], of[64];
  snprintf(bf, sizeof bf, "avelrik_ai_body_%ld.tmp", (long)getpid());
  snprintf(cf, sizeof cf, "avelrik_ai_cfg_%ld.tmp", (long)getpid());
  snprintf(of, sizeof of, "avelrik_ai_out_%ld.tmp", (long)getpid());
  q_file_write((Str){bf, (int64_t)strlen(bf)}, body);
  char cfg[1024];
  int cn = snprintf(cfg, sizeof cfg, "header = \"content-type: application/json\"\n");
  if (key.n > 0) cn += snprintf(cfg + cn, sizeof cfg - (size_t)cn, "header = \"x-goog-api-key: %.*s\"\n", (int)key.n, key.p);
  q_file_write((Str){cf, (int64_t)strlen(cf)}, (Str){cfg, cn});
  q_sys("curl -sS --max-time 60 -X POST -K %s --data-binary @%s -o %s %s", q_q((Str){cf, (int64_t)strlen(cf)}).p, q_q((Str){bf, (int64_t)strlen(bf)}).p, q_q((Str){of, (int64_t)strlen(of)}).p, q_q(url).p);
  Str out = q_file_read((Str){of, (int64_t)strlen(of)});
  remove(cf); remove(bf); remove(of);
  return out;
}
#endif

static Str q_ai_ask(Str prompt){
  /* AVELRIK_* with the old QALAM_* names as a temporary fallback */
  const char* key = getenv("AVELRIK_AI_KEY"); if (!key) key = getenv("QALAM_AI_KEY");
  const char* model = getenv("AVELRIK_AI_MODEL"); if (!model) model = getenv("QALAM_AI_MODEL");
  const char* urlenv = getenv("AVELRIK_AI_URL"); if (!urlenv) urlenv = getenv("QALAM_AI_URL");
  if (!model) model = "gemini-3.1-flash-lite";
  char url[512];
  if (urlenv && *urlenv) snprintf(url, sizeof url, "%s", urlenv);
  else snprintf(url, sizeof url, "https://generativelanguage.googleapis.com/v1beta/models/%s:generateContent", model);
  Str e = q_ai_esc(prompt);
  char* b = q_sa((size_t)e.n + 128);
  int64_t k = snprintf(b, (size_t)e.n + 128, "{\"contents\":[{\"parts\":[{\"text\":\"");
  memcpy(b + k, e.p, (size_t)e.n); k += e.n;
  k += snprintf(b + k, 64, "\"}]}]}");
  Str resp = q_ai_http((Str){url, (int64_t)strlen(url)}, (Str){(char*)(key ? key : ""), (int64_t)(key ? strlen(key) : 0)}, (Str){b, k});
  if (!resp.n) q_fatal("the AI endpoint answered nothing (is AVELRIK_AI_KEY set, and is curl installed?)");
  return q_ai_text_of(resp);
}

static Str q_ai_hint(Str prompt, const char* hint){
  int64_t n = prompt.n + (int64_t)strlen(hint) + 2;
  char* p = q_sa((size_t)n);
  memcpy(p, prompt.p, (size_t)prompt.n);
  p[prompt.n] = '\n';
  memcpy(p + prompt.n + 1, hint, strlen(hint));
  return (Str){p, prompt.n + 1 + (int64_t)strlen(hint)};
}

static int64_t q_ai_int(Str prompt){
  Str a = {"", 0};
  for (int t = 0; t < 3; t++) {
    a = q_ai_ask(q_ai_hint(prompt, "Answer with one integer only."));
    const char* s = q_z(a);
    for (const char* p = s; *p; p++) {
      if (*p == '-' || (*p >= '0' && *p <= '9')) {
        char* end = 0; long long v = strtoll(p, &end, 10);
        if (end && end != p) return (int64_t)v;
      }
    }
  }
  q_fatal("the AI did not return a valid int");
  return 0;
}

static double q_ai_float(Str prompt){
  Str a = {"", 0};
  for (int t = 0; t < 3; t++) {
    a = q_ai_ask(q_ai_hint(prompt, "Answer with one number only."));
    const char* s = q_z(a);
    for (const char* p = s; *p; p++) {
      if (*p == '-' || (*p >= '0' && *p <= '9')) {
        char* end = 0; double v = strtod(p, &end);
        if (end && end != p) return v;
      }
    }
  }
  q_fatal("the AI did not return a valid float");
  return 0;
}

static bool q_ai_bool(Str prompt){
  Str a = {"", 0};
  for (int t = 0; t < 3; t++) {
    a = q_ai_ask(q_ai_hint(prompt, "Answer with exactly true or false."));
    char low[512]; int64_t n = a.n < 511 ? a.n : 511;
    for (int64_t i = 0; i < n; i++) { char c = a.p[i]; low[i] = (c >= 'A' && c <= 'Z') ? (char)(c - 'A' + 'a') : c; }
    low[n] = 0;
    if (strstr(low, "true") || strstr(low, "yes")) return true;
    if (strstr(low, "false") || strstr(low, "no")) return false;
  }
  q_fatal("the AI did not return a valid bool");
  return false;
}
`;

} };
DEFS["src/opt.js"] = { deps: {}, fn: function (module, exports, require, __dirname, __filename) {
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

} };

var CACHE = {};
function load(id) {
  if (CACHE[id]) return CACHE[id].exports;
  var def = DEFS[id];
  if (!def) throw new Error('module not in the bundle: ' + id);
  var module = { exports: {} };
  CACHE[id] = module;
  var slash = id.lastIndexOf('/');
  var dir = slash < 0 ? '.' : id.slice(0, slash);
  def.fn(module, module.exports, function (req) {
    var dep = def.deps[req];
    if (!dep) throw new Error('unresolved require ' + req + ' in ' + id);
    if (dep.slice(0, 10) === '__builtin:') return BUILTINS[dep.slice(10)];
    return load(dep);
  }, dir, id);
  return module.exports;
}
var api = load('__entry.js');
if (typeof window !== 'undefined') window.AvelrikPlayground = api;
if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();

(function (global) {

  // ---- in-memory filesystem and path shim: the compiler reads one asset,
  // ---- runtime/runtime.js, which is embedded in this bundle.
  var __VFS = { 'runtime/runtime.js': "// Avelrik JS runtime. Works in Node (stdout) and in the browser (canvas, keyboard, AI via fetch).\nconst $isNode = typeof process !== 'undefined' && process.versions && process.versions.node;\nlet $buf = [];\nfunction $flush() {\n  if (!$buf.length) return;\n  const s = $buf.join(''); $buf = [];\n  if ($isNode) process.stdout.write(s);\n  else { const o = document.getElementById('avelrik-out'); if (o) o.textContent += s; console.log(s.replace(/\\n$/, '')); }\n}\nfunction $print(...a) { $buf.push(a.join(' ') + '\\n'); if ($buf.length > 4096) $flush(); }\nfunction $die(e) {\n  $flush();\n  const m = (e && e.message) || String(e);\n  // a message that already says where it happened - \"shape.avk: line 400: ...\" -\n  // is passed through as it is, so the file name is not buried after a prefix\n  const placed = m.startsWith('runtime error') || /\\.avk: line \\d+:/.test(m);\n  if ($isNode) { process.stderr.write(placed ? m + '\\n' : 'runtime error: ' + m + '\\n'); process.exit(1); }\n  else { console.error(e); const o = document.getElementById('avelrik-out'); if (o) o.textContent += '\\n' + m; }\n}\nfunction $exit(c) { $flush(); if ($isNode) process.exit(c); else throw new Error('exit ' + c); }\n// ---- recursion depth: the same limit the native runtime uses, so a program\n// that recurses too deep fails the same way in the playground as it does when\n// installed. $leave runs before a return, so a tail-recursive loop stays flat.\nlet $line = 0;   // the line the program is on, set by every statement\nlet $fl = -1;    // which module that line is in: an index into $files, -1 for the program\nlet $files = [];\n// where the failure happened: a module's own name and line, because its line\n// numbers do not exist in the file the person wrote, or the program's line\nfunction $where() { return ($fl >= 0 && $files[$fl]) ? $files[$fl] + ': line ' + $line : 'runtime error at line ' + $line; }\nlet $depth = 0;\nconst $MAX_DEPTH = 5000;\nfunction $enter() { if (++$depth > $MAX_DEPTH) throw new Error('runtime error: recursion too deep (limit ' + $MAX_DEPTH + ')'); }\nfunction $leave() { if ($depth > 0) $depth--; }\nfunction $ix(a, i) { if (i < 0 || i >= a.length) throw new Error(`${$where()}: index ${i} out of range (length ${a.length})`); return i; }\n// map_get on a missing key returns the type's zero value\nfunction $mg(m, k, z) { return m.has(k) ? m.get(k) : z; }\nfunction $pop(a) { if (!a.length) throw new Error($where() + ': pop from empty array'); return a.pop(); }\nfunction $div(a, b) { if (b === 0) throw new Error($where() + ': division by zero'); return Math.trunc(a / b); }\nfunction $mod(a, b) { if (b === 0) throw new Error($where() + ': division by zero'); return a % b; }\n// round() takes a half away from zero on every target, which is what C's round()\n// does: round(-1.5) is -2. JavaScript's Math.round would say -1, so the rule is\n// written out here instead of borrowed, and --wasm does the same in its host.\nfunction $round(x) { return x < 0 ? -Math.round(-x) : Math.round(x); }\n// how a number becomes text: the same rule as C and wasm - a half away from\n// zero, a zero without a sign, and nan / inf / -inf spelled the same way\nfunction $fmtNum(x, d) {\n  const n = Number(x); let k = Number(d) | 0; if (k < 0) k = 0; if (k > 40) k = 40;\n  if (!isFinite(n)) return n !== n ? 'nan' : (n < 0 ? '-inf' : 'inf');\n  const s = Math.pow(10, k); const y = n * s;\n  const r = Math.abs(y) < 1e15 ? (y < 0 ? -Math.round(-y) : Math.round(y)) : y;\n  return (r / s).toFixed(k);\n}\nfunction $fs(x) { return $fmtNum(x, 6); }\n// strings are measured in code points on every target, so an Arabic letter is\n// one and an emoji is one, not two UTF-16 units\n// decoding a string to code points is a pass over the whole string, and substr\n// and len are usually called in a walk over one string, so the last few decoded\n// strings are kept. Keyed by the string value, which is safe here because a JS\n// string is an immutable value, not a buffer that can be handed back and reused.\nconst $cpRing = new Array(4), $cpRingC = new Array(4); let $cpNext = 0;\nfunction $cp(s) {\n  for (let i = 0; i < 4; i++) if ($cpRing[i] === s) return $cpRingC[i];\n  const c = Array.from(s);\n  $cpRing[$cpNext] = s; $cpRingC[$cpNext] = c; $cpNext = ($cpNext + 1) % 4;\n  return c;\n}\nfunction $len(s) { return $cp(s).length; }\nfunction $substr(s, a, b) { const c = $cp(s); if (a < 0) a = 0; if (b > c.length) b = c.length; if (b < a) b = a; return c.slice(a, b).join(''); }\n// an empty separator is not a character split: it returns the whole string as\n// one element, so a caller that means \"one character at a time\" has to say so.\nfunction $split(s, sep) { if (sep === '') return [s]; return s.split(sep); }\n// the code points of a string as numbers, and its utf-8 bytes as numbers: what a\n// binary reader and a binary writer need, and neither can be done cheaply by\n// walking with substr\nfunction $chars(s) { const out = []; for (const ch of s) out.push(ch.codePointAt(0)); return out; }\nfunction $bytesOf(s) { return Array.from(new TextEncoder().encode(s)); }\n// one rule for a code point that cannot be a character: negative, past the last\n// plane, or a surrogate, on every target\nfunction $chr(n) { const k = Math.floor(Number(n)); if (!(k >= 0) || k > 0x10FFFF || (k >= 0xD800 && k <= 0xDFFF)) return '\\uFFFD'; return String.fromCodePoint(k); }\nfunction $ord(s) { if (s === '') return 0xFFFD; return s.codePointAt(0); }\nfunction $pi(s) { const n = parseInt(s, 10); return Number.isNaN(n) ? 0 : n; }\nfunction $pf(s) { const n = parseFloat(s); return Number.isNaN(n) ? 0 : n; }\nfunction $sleep(ms) { return new Promise(r => setTimeout(r, ms)); }\nfunction $clock() { return (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000; }\nfunction $rss() { return $isNode ? Math.floor(process.memoryUsage().rss / 1024) : 0; }\n// an assert says where it fired, the same way an index error does: a module's\n// own name and line when the check lives in a module, the program's line when it\n// does not. Before this, JS dropped the location that native and wasm print.\nfunction $assert(c, m) {\n  if (c) return;\n  const w = m || 'assertion failed';\n  throw new Error($line > 0 ? $where() + ': ' + w : 'runtime error: ' + w);\n}\n\n// ---- web built-ins (canvas, input, AI, recording). Browser only unless noted.\nconst $keys = {}; let $mx = 0, $my = 0, $cv = null, $cx = null, $fillStyle = '#fff', $imgs = {};\n// a click is an edge: set by the event, read once per frame\nlet $clickPending = false, $clicked = false, $font = 20, $family = 'sans-serif', $faceSeq = 0, $currentFace = 0;\nconst $faces = new Map(), $faceByUrl = new Map();\nconst $setFont = () => { if ($cx) $cx.font = $font + 'px ' + $family; };\nconst $applyFace = () => {\n  const f = $faces.get($currentFace);\n  $family = f && f.loaded ? f.name + ', sans-serif' : 'sans-serif';\n  $setFont();\n};\n// the keys that were down at the last frame boundary: a press is the edge\nlet $held = {};\n// the text field: one buffer and a caret, filled by key and composition events\nlet $text = '', $caret = 0, $composing = '', $composingAt = 0;\n// the config object programs and pages set; the old name still works\nconst $cfg = (typeof globalThis !== 'undefined' && (globalThis.AVELRIK || globalThis.QALAM)) || {};\nfunction $need() { if (!$cx) throw new Error('runtime error: call canvas(w, h) first'); }\nasync function $aiText(prompt) {\n  const url = $cfg.url || (typeof AVELRIK_AI_URL !== 'undefined' ? AVELRIK_AI_URL : 'http://localhost:11434/api/generate');\n  const model = $cfg.model || 'llama3.2';\n  const chat = /\\/chat\\/completions$/.test(url);\n  const headers = { 'Content-Type': 'application/json' };\n  if ($cfg.key) headers.Authorization = 'Bearer ' + $cfg.key;\n  const body = chat ? { model, messages: [{ role: 'user', content: prompt }] } : { model, prompt, stream: false };\n  const r = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body) });\n  if (!r.ok) throw new Error('runtime error: AI endpoint answered ' + r.status);\n  const j = await r.json();\n  return String(chat ? j.choices[0].message.content : j.response).trim();\n}\nasync function $askTyped(prompt, kind) {\n  const hint = { int: 'Answer with one integer only.', float: 'Answer with one number only.', bool: 'Answer with exactly true or false.' }[kind];\n  let last = '';\n  for (let i = 0; i < 3; i++) {\n    last = await $aiText(prompt + '\\n' + hint);\n    const t = last.toLowerCase();\n    if (kind === 'int') { const m = t.match(/-?\\d+/); if (m) return parseInt(m[0], 10); }\n    else if (kind === 'float') { const m = t.match(/-?\\d+(\\.\\d+)?/); if (m) return parseFloat(m[0]); }\n    else { if (/\\btrue\\b|\\byes\\b/.test(t)) return true; if (/\\bfalse\\b|\\bno\\b/.test(t)) return false; }\n  }\n  throw new Error(`runtime error: the AI did not return a valid ${kind}: \"${last.slice(0, 60)}\"`);\n}\n// A file the program made, handed to the person: a download in a page, a file\n// on disk when the JS target runs under node. Same call either way, so a model\n// exported from the playground and from an installed build are the same bytes.\nfunction $mimeOf(name) {\n  const n = String(name).toLowerCase();\n  if (n.endsWith('.png')) return 'image/png';\n  if (n.endsWith('.obj')) return 'text/plain';\n  if (n.endsWith('.json')) return 'application/json';\n  if (n.endsWith('.wav')) return 'audio/wav';\n  return 'application/octet-stream';\n}\nfunction $save(name, bytes) {\n  try {\n    if (typeof document !== 'undefined' && typeof Blob !== 'undefined' && typeof URL !== 'undefined') {\n      const url = URL.createObjectURL(new Blob([bytes], { type: $mimeOf(name) }));\n      const a = document.createElement('a');\n      a.href = url; a.download = String(name); a.rel = 'noopener';\n      document.body.appendChild(a); a.click();\n      setTimeout(() => { URL.revokeObjectURL(url); if (a.parentNode) a.parentNode.removeChild(a); }, 1000);\n      return true;\n    }\n    if (typeof require === 'function') { require('fs').writeFileSync(String(name), Buffer.from(bytes)); return true; }\n    return false;\n  } catch (e) { return false; }\n}\n\nconst $w = {\n  download_text(name, body) { return $save(name, new TextEncoder().encode(String(body))); },\n  download_bytes(name, arr) {\n    const bytes = new Uint8Array(arr.length);\n    for (let i = 0; i < arr.length; i++) { const v = arr[i] | 0; bytes[i] = v < 0 ? 0 : v > 255 ? 255 : v; }\n    return $save(name, bytes);\n  },\n  canvas(w, h) {\n    $cv = document.createElement('canvas'); $cv.width = w; $cv.height = h; document.body.appendChild($cv); $cx = $cv.getContext('2d');\n    // the caret counts code points, the same unit len() and substr() use\n    const insertText = (t) => { const c = $cp($text), add = $cp(t); $text = c.slice(0, $caret).concat(add, c.slice($caret)).join(''); $caret += add.length; };\n    addEventListener('keydown', e => {\n      $keys[e.key] = true;\n      if (e.key.startsWith('Arrow') || e.key === ' ') e.preventDefault();\n      if (e.ctrlKey || e.metaKey || e.altKey) return;\n      if (e.key === 'Backspace') { if ($caret > 0) { const c = $cp($text); c.splice($caret - 1, 1); $text = c.join(''); $caret--; } e.preventDefault(); return; }\n      if (e.key === 'Delete') { const c = $cp($text); if ($caret < c.length) { c.splice($caret, 1); $text = c.join(''); } e.preventDefault(); return; }\n      if (e.key === 'ArrowLeft') { if ($caret > 0) $caret--; return; }\n      if (e.key === 'ArrowRight') { if ($caret < $cp($text).length) $caret++; return; }\n      if (e.key === 'Home') { $caret = 0; return; }\n      if (e.key === 'End') { $caret = $cp($text).length; return; }\n      if (e.key.length === 1 && !$composing) insertText(e.key);\n    });\n    addEventListener('compositionstart', () => { $composing = ''; $composingAt = $caret; });\n    addEventListener('compositionupdate', e => { $composing = e.data; });\n    addEventListener('compositionend', e => {\n      const t = e.data || $composing;\n      const c = $cp($text), add = $cp(t);\n      $text = c.slice(0, $composingAt).concat(add, c.slice($composingAt)).join('');\n      $caret = $composingAt + add.length;\n      $composing = ''; $composingAt = 0;\n    });\n    $cv.addEventListener('paste', e => {\n      const t = (e.clipboardData && e.clipboardData.getData('text')) || '';\n      if (t) { insertText(t); e.preventDefault(); }\n    });\n    addEventListener('keyup', e => { $keys[e.key] = false; });\n    $cv.addEventListener('mousedown', () => { $clickPending = true; $cv.focus(); });\n    $cv.addEventListener('mousemove', e => { const r = $cv.getBoundingClientRect(); $mx = (e.clientX - r.left) * w / r.width; $my = (e.clientY - r.top) * h / r.height; });\n    $cx.fillStyle = $fillStyle;\n  },\n  clear() { $need(); $cx.clearRect(0, 0, $cv.width, $cv.height); },\n  fill(c) { $fillStyle = c; if ($cx) $cx.fillStyle = c; },\n  rgb(r, g, b) { return `rgb(${r|0},${g|0},${b|0})`; },\n  rect(x, y, w, h) { $need(); $cx.fillRect(x, y, w, h); },\n  circle(x, y, r) { $need(); $cx.beginPath(); $cx.arc(x, y, r, 0, 6.283185307179586); $cx.fill(); },\n  line(a, b, c, d) { $need(); $cx.strokeStyle = $fillStyle; $cx.beginPath(); $cx.moveTo(a, b); $cx.lineTo(c, d); $cx.stroke(); },\n  text(s, x, y) { $need(); $setFont(); $cx.fillText(s, x, y); },\n  font(url) {\n    const key = String(url);\n    let h = $faceByUrl.get(key);\n    if (h === undefined) {\n      h = ++$faceSeq;\n      const name = 'avelrik-face-' + h, rec = { name: name, loaded: false };\n      $faces.set(h, rec);\n      $faceByUrl.set(key, h);\n      try {\n        const face = new FontFace(name, 'url(' + JSON.stringify(key) + ')');\n        document.fonts.add(face);\n        face.load().then(() => { rec.loaded = true; if ($currentFace === h) $applyFace(); }).catch(() => {});\n      } catch (e) { /* the handle exists, it draws the default face */ }\n    }\n    $currentFace = h;\n    $applyFace();\n    return h;\n  },\n  key(k) { return !!$keys[k]; },\n  key_pressed(k) { return !!$keys[k] && !$held[k]; },\n  text_input() { return $text; },\n  text_set(s) { $text = s; $caret = $cp(s).length; },\n  text_clear() { $text = ''; $caret = 0; $composing = ''; $composingAt = 0; },\n  text_height() { return $font; },\n  mouse_clicked() { return !!$clicked; },\n  text_width(s) { $need(); $setFont(); return $cx.measureText(s).width; },\n  text_size(px) { $font = px; $setFont(); },\n  rect_outline(x, y, w, h, t) { $need(); $cx.lineWidth = t; $cx.strokeStyle = $fillStyle; $cx.strokeRect(x, y, w, h); },\n  mouse_x() { return $mx; }, mouse_y() { return $my; },\n  gray() { $need(); const d = $cx.getImageData(0, 0, $cv.width, $cv.height), p = d.data; for (let i = 0; i < p.length; i += 4) { const g = 0.299 * p[i] + 0.587 * p[i + 1] + 0.114 * p[i + 2]; p[i] = p[i + 1] = p[i + 2] = g; } $cx.putImageData(d, 0, 0); },\n  image(url, x, y, w, h) { $need(); let im = $imgs[url]; if (!im) { im = $imgs[url] = new Image(); im.src = url; } if (im.complete) $cx.drawImage(im, x, y, w, h); },\n  record(sec) { $need(); const st = $cv.captureStream(30), rec = new MediaRecorder(st, { mimeType: 'video/webm' }), ch = [];\n    rec.ondataavailable = e => ch.push(e.data);\n    rec.onstop = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(ch, { type: 'video/webm' })); a.download = 'avelrik.webm'; a.click(); };\n    rec.start(); setTimeout(() => rec.stop(), sec * 1000); },\n  ask(p) { return $aiText(p); },\n  ask_int(p) { return $askTyped(p, 'int'); }, ask_float(p) { return $askTyped(p, 'float'); }, ask_bool(p) { return $askTyped(p, 'bool'); },\n};\nfunction $frame(fn) {\n  let last = null;\n  const step = t => { const dt = last === null ? 0 : (t - last) / 1000; last = t; $clicked = $clickPending; $clickPending = false; $held = Object.assign({}, $keys); fn(dt); $flush(); requestAnimationFrame(step); };\n  requestAnimationFrame(step);\n}\n// ---- media library: ffmpeg through the shell (Node only). Same commands as the native backend.\nfunction $q(s) { return \"'\" + String(s).replace(/'/g, \"'\\\\''\") + \"'\"; }\nfunction $sys(cmd) {\n  if (!$isNode) throw new Error('runtime error: media functions need Node or a native build, not the browser');\n  $flush();\n  const r = require('child_process').spawnSync('/bin/sh', ['-c', cmd], { stdio: 'inherit' });\n  return r.status === null ? 1 : r.status;\n}\nconst $FF = 'ffmpeg -y -loglevel error ';\nconst $f3 = x => Number(x).toFixed(3);\nconst $m = {\n  ffmpeg: a => $sys($FF + a),\n  image_resize: (i, o, w, h) => !$sys(`${$FF}-i ${$q(i)} -vf scale=${w}:${h} ${$q(o)}`),\n  image_gray: (i, o) => !$sys(`${$FF}-i ${$q(i)} -vf hue=s=0 ${$q(o)}`),\n  image_blur: (i, o, r) => !$sys(`${$FF}-i ${$q(i)} -vf boxblur=${r} ${$q(o)}`),\n  video_trim: (i, o, a, b) => !$sys(`${$FF}-i ${$q(i)} -ss ${$f3(a)} -to ${$f3(b)} ${$q(o)}`),\n  video_speed: (i, o, f) => !$sys(`${$FF}-i ${$q(i)} -filter:v setpts=PTS/${$f3(f)} -an ${$q(o)}`),\n  video_gif: (i, o) => !$sys(`${$FF}-i ${$q(i)} -vf fps=12,scale=480:-1:flags=lanczos ${$q(o)}`),\n  video_audio: (i, o) => !$sys(`${$FF}-i ${$q(i)} -vn ${$q(o)}`),\n  video_frame: (i, o, t) => !$sys(`${$FF}-ss ${$f3(t)} -i ${$q(i)} -frames:v 1 ${$q(o)}`),\n  video_title: (i, o, t, s) => !$sys(`${$FF}-i ${$q(i)} -vf \"drawtext=text='${String(t).replace(/[^0-9A-Za-z .-]/g, '')}':fontsize=h/12:fontcolor=white:box=1:boxcolor=black@0.5:x=(w-text_w)/2:y=(h-text_h)/2:enable='between(t,0,${$f3(s)})'\" ${$q(o)}`),\n  video_join: (a, b, o) => !$sys(`${$FF}-i ${$q(a)} -i ${$q(b)} -filter_complex \"[0:v][1:v]concat=n=2:v=1:a=0[v]\" -map \"[v]\" -pix_fmt yuv420p ${$q(o)}`),\n  video_testsrc: (o, d, w, h) => !$sys(`${$FF}-f lavfi -i testsrc=duration=${$f3(d)}:size=${w}x${h}:rate=30 -pix_fmt yuv420p ${$q(o)}`),\n  video_from_frames: (p, o, fps) => !$sys(`${$FF}-framerate ${fps} -i ${$q(p)} -pix_fmt yuv420p ${$q(o)}`),\n  ai_image: (p, o) => !$sys(`curl -sfL --max-time 120 -o ${$q(o)} \"https://image.pollinations.ai/prompt/${encodeURIComponent(p).replace(/[!'()*]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase())}\"`),\n};\nif (typeof module !== 'undefined') module.exports = { $w, $aiText, $askTyped, $mg };\n", "lib/film.avk": "# film.avk - a frame sequence and the video that comes out of it.\n#\n# Before this module \"making a film\" was a shell script: the program wrote\n# frame_0001.png by hand, then something outside the language called ffmpeg with\n# a printf pattern. Nothing in the language knew what a frame was, how many\n# there were, whether the folder was clean, or whether the encode worked.\n#\n# This module makes the sequence part of the program. A Film is a folder, a\n# frame size, a frame rate and a count. film_begin() sizes the buffer and seeds\n# the frame, film_end() writes it, film_encode() runs ffmpeg through the\n# language's own builtin and returns whether it worked, and film_clean() takes\n# the frames away again. A film is a for loop over frames.\n#\n#   use film\n#   let f: Film = film_new(\"out/summit\", \"f\", 480, 270, 24, 96)\n#   var i: int = 0\n#   while i < f.frames {\n#     film_begin(f, i)\n#     ... paint the frame ...\n#     film_end(f, i)\n#     i = i + 1\n#   }\n#   film_encode(f, \"out/summit.mp4\")\n#\n# film_new() also sizes the frame buffer, so a program may work out its lens\n# (focal_for(H, ...)) before its first film_begin() and still get the height it\n# asked the film for, instead of the model default of 900.\n#\n# It needs a disk and ffmpeg, so it is for an installed build: the disk calls\n# below are the native-only ones, and a --js build stops with a clear message\n# instead of writing nothing.\n\nuse model\nuse shape\nuse str\n\nstruct Film {\n  dir: str, name: str, w: int, h: int, fps: int, frames: int,\n  written: int,\n}\n\n# a film also sizes the frame buffer here, not only in film_begin(). The lens a\n# program asks for with focal_for(H, ...) reads H, and H starts at the model\n# default of 900; a program that worked out its focal before its first\n# film_begin() used to get a lens 1.2x too wide for a 1080 frame, so a\n# single-frame render did not match the same frame taken out of the film.\nfn film_new(dir: str, name: str, w: int, h: int, fps: int, frames: int) -> Film {\n  W = w\n  H = h\n  return Film { dir: dir, name: name, w: w, h: h, fps: fps, frames: frames, written: 0 }\n}\n\n# the folder this film writes into, created if it is not there\nfn film_dir(f: Film) -> bool { return dir_make(f.dir) }\n\n# start a frame: the buffer is this film's size, and the frame has its own seed,\n# so the same frame number draws the same picture on every run and a re-render\n# of frame 40 is frame 40 and not something new\nfn film_begin(f: Film, i: int) {\n  clear_frame(f.w, f.h, 0, 0, 0)\n}\n\nfn film_seed(f: Film, i: int) -> float {\n  let h: float = hash2(float(i) * 0.7317 + 11.0, float(f.frames) * 0.013)\n  return h\n}\n\n# a seed for a sub-part of the frame: two independent streams per frame\nfn film_seed2(f: Film, i: int, k: float) -> float {\n  return hash2(float(i) * 0.3179 + k * 7.13, k * 3.71 + 5.0)\n}\n\nfn film_path(f: Film, i: int) -> str {\n  return f.dir + \"/\" + f.name + \"_\" + str_zeros(i, 4) + \".png\"\n}\n\nfn film_end(f: Film, i: int) -> bool {\n  let ok: bool = frame_png(film_path(f, i))\n  if ok { f.written = f.written + 1 }\n  return ok\n}\n\nfn film_seconds(f: Film) -> float { return float(f.frames) / float(f.fps) }\n\n# the ffmpeg line the language used to have to write by hand. -crf keeps the\n# file small enough to send from a phone, +faststart lets it play before it has\n# finished downloading, yuv420p is what every player understands.\nfn film_encode(f: Film, out: str) -> bool {\n  let pattern: str = f.dir + \"/\" + f.name + \"_%04d.png\"\n  var cmd: str = \"-framerate \" + str(f.fps) + \" -i \" + pattern\n  cmd = cmd + \" -c:v libx264 -pix_fmt yuv420p -crf 24 -movflags +faststart \" + out\n  let rc: int = ffmpeg(cmd)\n  return rc == 0\n}\n\n# the same, with a soundtrack: the wav is written by the program (wav_write) and\n# muxed here, so sound is part of the film and not a second command to remember\nfn film_encode_audio(f: Film, out: str, wav: str) -> bool {\n  let pattern: str = f.dir + \"/\" + f.name + \"_%04d.png\"\n  var cmd: str = \"-framerate \" + str(f.fps) + \" -i \" + pattern + \" -i \" + wav\n  cmd = cmd + \" -c:v libx264 -pix_fmt yuv420p -crf 24 -c:a aac -b:a 96k -shortest -movflags +faststart \" + out\n  let rc: int = ffmpeg(cmd)\n  return rc == 0\n}\n\n# how many frames are actually on disk with this film's name\nfn film_count(f: Film) -> int {\n  let names: [str] = dir_list(f.dir)\n  let prefix: str = f.name + \"_\"\n  var n: int = 0\n  for name in names {\n    if str_starts(name, prefix) and str_ends(name, \".png\") { n = n + 1 }\n  }\n  return n\n}\n\n# delete the frames this film wrote, so the next run cannot pick up a stale\n# frame from a longer one\nfn film_clean(f: Film) -> int {\n  let names: [str] = dir_list(f.dir)\n  let prefix: str = f.name + \"_\"\n  var n: int = 0\n  for name in names {\n    if str_starts(name, prefix) and str_ends(name, \".png\") {\n      if file_delete(f.dir + \"/\" + name) { n = n + 1 }\n    }\n  }\n  return n\n}\n\nfn film_size(f: Film, out: str) -> int { return file_size(out) }\n\n# ---------------------------------------------------------------------------\n# camera moves: a shot is where the camera is and what it looks at, and a move\n# between two shots is one number\n# ---------------------------------------------------------------------------\nstruct Shot { eye: V3, target: V3, fov: float }\n\nfn shot(eye: V3, target: V3, fov: float) -> Shot {\n  return Shot { eye: eye, target: target, fov: fov }\n}\n\nfn shot_cam(a: Shot, b: Shot, t: float) -> Cam {\n  let k: float = clampf(t, 0.0, 1.0)\n  let eye: V3 = sv_mix(a.eye, b.eye, k)\n  let target: V3 = sv_mix(a.target, b.target, k)\n  return make_cam(eye, target, v3(0.0, 1.0, 0.0))\n}\n\nfn shot_focal(a: Shot, b: Shot, t: float, h: int) -> float {\n  let k: float = clampf(t, 0.0, 1.0)\n  return focal_for(h, a.fov + (b.fov - a.fov) * k)\n}\n\n# easing: the four curves a camera move needs, so a move does not start and stop\n# like a machine\nfn ease_linear(t: float) -> float { return clampf(t, 0.0, 1.0) }\nfn ease_in(t: float) -> float {\n  let k: float = clampf(t, 0.0, 1.0)\n  return k * k * k\n}\nfn ease_out(t: float) -> float {\n  let k: float = clampf(t, 0.0, 1.0)\n  let u: float = 1.0 - k\n  return 1.0 - u * u * u\n}\nfn ease_in_out(t: float) -> float {\n  let k: float = clampf(t, 0.0, 1.0)\n  if k < 0.5 { return 4.0 * k * k * k }\n  let u: float = 1.0 - k\n  return 1.0 - 4.0 * u * u * u\n}\nfn ease_smooth(t: float) -> float {\n  let k: float = clampf(t, 0.0, 1.0)\n  return k * k * (3.0 - 2.0 * k)\n}\n\n# where a frame sits in a shot, with the ease applied\nfn shot_t(f: Film, i: int, ease: str) -> float {\n  let raw: float = float(i) / float(max(1, f.frames - 1))\n  if ease == \"in\" { return ease_in(raw) }\n  if ease == \"out\" { return ease_out(raw) }\n  if ease == \"smooth\" { return ease_smooth(raw) }\n  return ease_in_out(raw)\n}\n\n# ---------------------------------------------------------------------------\n# tests: `avelrik test lib/film.avk`  (native only: a film needs a disk)\n# ---------------------------------------------------------------------------\ntest \"a film knows its paths, its length and its seeds\" {\n  let f: Film = film_new(\"out/t\", \"f\", 64, 36, 24, 48)\n  assert(film_path(f, 7) == \"out/t/f_0007.png\", \"the path is zero padded\")\n  assert(film_path(f, 1234) == \"out/t/f_1234.png\", \"and a wide number is not cut\")\n  assert(abs(film_seconds(f) - 2.0) < 0.0001, \"48 frames at 24 fps is 2 seconds\")\n  let a: float = film_seed(f, 5)\n  let b: float = film_seed(f, 5)\n  let c: float = film_seed(f, 6)\n  assert(a == b, \"the same frame has the same seed\")\n  assert(a != c, \"and a different frame does not\")\n  assert(a >= 0.0 and a <= 1.0, \"the seed is in 0..1\")\n}\n\ntest \"the easing curves start at zero, end at one and move monotonically\" {\n  assert(ease_in(0.0) == 0.0 and abs(ease_in(1.0) - 1.0) < 0.0001, \"in ends\")\n  assert(ease_out(0.0) == 0.0 and abs(ease_out(1.0) - 1.0) < 0.0001, \"out ends\")\n  assert(abs(ease_in_out(0.5) - 0.5) < 0.0001, \"in_out is symmetric\")\n  assert(ease_smooth(0.25) < 0.25, \"smooth starts slowly\")\n  assert(ease_in(0.5) < ease_out(0.5), \"in lags out in the middle\")\n  let f: Film = film_new(\"out/t\", \"f\", 64, 36, 24, 21)\n  assert(abs(shot_t(f, 0, \"in\")) < 0.0001, \"frame 0 is the start of the move\")\n  assert(abs(shot_t(f, 20, \"in\") - 1.0) < 0.0001, \"the last frame is the end\")\n}\n\ntest \"a shot between two cameras lands where it was asked to\" {\n  let a: Shot = shot(v3(0.0, 2.0, 8.0), v3(0.0, 1.0, 0.0), 40.0)\n  let b: Shot = shot(v3(3.0, 3.0, 4.0), v3(0.0, 1.5, 0.0), 30.0)\n  let mid: Cam = shot_cam(a, b, 0.5)\n  assert(abs(mid.ex - 1.5) < 0.0001 and abs(mid.ey - 2.5) < 0.0001, \"the eye is halfway\")\n  let f0: float = shot_focal(a, b, 0.0, 270)\n  let f1: float = shot_focal(a, b, 1.0, 270)\n  assert(f1 > f0, \"a narrower fov is a longer lens\")\n}\n\ntest \"film_new sizes the frame buffer, so a lens asked for first is the right lens\" {\n  let ow: int = W\n  let oh: int = H\n  let f: Film = film_new(\"out/t\", \"f\", 640, 360, 24, 2)\n  assert(W == 640 and H == 360, \"film_new sets the frame size it was given\")\n  let before: float = focal_for(H, 45.0)\n  film_begin(f, 0)\n  assert(abs(focal_for(H, 45.0) - before) < 0.0001, \"and the lens before the first frame is the lens after it\")\n  W = ow\n  H = oh\n}\n", "lib/model.avk": "# objlib.avk - the Avelrik 3D model factory, as a library.\n#\n# A model is not a picture. It is a set of points called vertices, and each\n# point is three numbers: v x y z. Points alone make no shape: every 3 or 4\n# points are joined into a face, f 1 2 3, and the faces make the shape.\n# Every shape is broken into basic parts (blade, box, cylinder, sphere). Each\n# part keeps its own vertex list and its own faces; assemble() joins the parts\n# by adding the offset of each part's first vertex to that part's face indices.\n#\n# This file holds no model. Avelrik has no imports yet, so a model program is\n# this file followed by a short program: models/build.sh does that.\n#\n\n# ---------------------------------------------------------------------------\n# which tree is this: the release the library came from. make-release.sh refuses\n# to build when this does not match package.json, and any program can print it\n# with lib_version(), so a tree that has been patched locally says so instead of\n# passing for the release.\n# ---------------------------------------------------------------------------\nlet LIB_NAME: str = \"avelrik model\"\nlet LIB_VERSION: str = \"1.3.9\"\n\nfn lib_version() -> str { return LIB_NAME + \" \" + LIB_VERSION }\n#   models/build.sh sword     # -> models/sword.obj, models/sword_preview.png, models/sword_frame.png\n#\n# What a model program gets:\n#   blade, box, cylinder, sphere   the four primitives, each returning a Part\n#   move_part, spin_y              place a part without touching its own list\n#   assemble(parts)                the assembly, with each part's offset\n#   export_and_check(asm, path)    write the .obj, read it back, check it, return the mesh\n#   paint_studio / paint_dusk      two scenes to draw into\n#   make_cam, project, draw_model  the 3D to 2D projection and the shaded draw\n#   frame_png(path)                save the frame\n\nlet PI2: float = 6.283185307179586\nlet D2R: float = 0.017453292519943295\n\n# ---------------------------------------------------------------------------\n# types\n# ---------------------------------------------------------------------------\nstruct V3 { x: float, y: float, z: float }\n\n# a part: its own points and its own faces, indices counted from 1 inside the part\n# a material: the colour a face is drawn in and how it answers the light.\n# roughness 0 is a mirror, 1 is chalk; metallic tints the highlight with the\n# colour, which is what makes gold look like metal instead of yellow paint.\nstruct Material {\n  name: str,\n  r: int,\n  g: int,\n  b: int,\n  roughness: float,\n  metallic: float,\n}\n\n# A part built without a material gets one named \"unset\" in magenta, not a\n# plausible grey. 1.3.0 shipped transforms that rebuilt parts with the default\n# material and every painted model drew grey, which nobody noticed until it\n# reached a render; a default that looks like a colour hides that, and a default\n# that cannot be a colour reports it. assemble() refuses a part that still has\n# it, so the omission is a message and not a picture.\nstruct Part {\n  name: str,\n  verts: [V3],\n  faces: [[int]],\n  mat: Material = Material { name: \"unset\", r: 255, g: 0, b: 255, roughness: 1.0, metallic: 0.0 },\n  # per-face materials, the same pair the Mesh carries. A part painted with one\n  # colour leaves these empty and uses mat; a part that carries several fills\n  # both, and face_mat runs parallel to faces with -1 meaning NO OVERRIDE rather\n  # than \"the default material\", which is what keeps every existing frame the\n  # same pixel for pixel.\n  mats: [Material] = [],\n  face_mat: [int] = [],\n}\n\n# an assembled model: every part's points in one list, faces counted from 1.\n# face_mat runs parallel to faces: -1 means \"draw this face in the colour the\n# draw call was given\", which is what every unpainted part gets, so a mesh that\n# nobody painted renders exactly as it did before materials existed.\nstruct Mesh { verts: [V3], faces: [[int]], mats: [Material], face_mat: [int] }\n\n# a mid grey, matte, not metal: the material every builder starts on\nfn default_mat() -> Material {\n  return Material { name: \"default\", r: 150, g: 150, b: 150, roughness: 0.65, metallic: 0.0 }\n}\n\nfn mat_new(name: str, r: int, g: int, b: int, roughness: float, metallic: float) -> Material {\n  assert(r >= 0 and r <= 255, \"mat_new: r must be 0..255, got \" + str(r))\n  assert(g >= 0 and g <= 255, \"mat_new: g must be 0..255, got \" + str(g))\n  assert(b >= 0 and b <= 255, \"mat_new: b must be 0..255, got \" + str(b))\n  assert(roughness >= 0.0 and roughness <= 1.0, \"mat_new: roughness must be 0..1, got \" + fmt(roughness, 2))\n  assert(metallic >= 0.0 and metallic <= 1.0, \"mat_new: metallic must be 0..1, got \" + fmt(metallic, 2))\n  return Material { name: name, r: r, g: g, b: b, roughness: roughness, metallic: metallic }\n}\n\n# a plain painted surface: the colour, the default finish\nfn mat_rgb(r: int, g: int, b: int) -> Material { return mat_new(\"rgb\", r, g, b, 0.65, 0.0) }\n\nfn mat_same(a: Material, b: Material) -> bool {\n  return a.name == b.name and a.r == b.r and a.g == b.g and a.b == b.b and a.roughness == b.roughness and a.metallic == b.metallic\n}\n\nfn mat_is_default(m: Material) -> bool { return mat_same(m, default_mat()) }\n\n# the materials a part carries: the per-face list when it has one, otherwise the\n# single material it was painted with, which is the convenience every builder uses\nfn part_mats(p: Part) -> [Material] {\n  if len(p.mats) > 0 { return p.mats }\n  var one: [Material] = []\n  if mat_is_default(p.mat) == false { push(one, p.mat) }\n  return one\n}\n\n# one slot per face: the per-face list when it has one, otherwise every face on\n# the part's single material, or -1 for a part nobody painted\nfn part_face_slots(p: Part) -> [int] {\n  if len(p.face_mat) == len(p.faces) { return p.face_mat }\n  var s: int = 0\n  if mat_is_default(p.mat) { s = -1 }\n  var out: [int] = []\n  var i: int = 0\n  while i < len(p.faces) {\n    push(out, s)\n    i = i + 1\n  }\n  return out\n}\n\n# colour is applied by these three, never by a new parameter on a builder, so\n# every existing call site keeps working until someone paints something\nfn paint(p: Part, m: Material) -> Part {\n  # painting a part paints all of it: one material, every face on it, and the\n  # default material is written as no override so the palette stays empty\n  var fm: [int] = []\n  var s: int = 0\n  if mat_is_default(m) { s = -1 }\n  var i: int = 0\n  while i < len(p.faces) {\n    push(fm, s)\n    i = i + 1\n  }\n  var ms: [Material] = []\n  if s >= 0 { push(ms, m) }\n  return Part { name: p.name, verts: p.verts, faces: p.faces, mat: m, mats: ms, face_mat: fm }\n}\n\nfn paint_rgb(p: Part, r: int, g: int, b: int) -> Part { return paint(p, mat_rgb(r, g, b)) }\n\n# one face of an assembled mesh, for an eye or a marking\nfn paint_face(m: Mesh, index: int, mat: Material) -> Mesh {\n  assert(index >= 0 and index < len(m.faces), \"paint_face: face \" + str(index) + \" is outside a mesh of \" + str(len(m.faces)) + \" faces\")\n  var fm: [int] = m.face_mat\n  while len(fm) < len(m.faces) { push(fm, -1) }\n  var ms: [Material] = m.mats\n  var slot: int = -1\n  var k: int = 0\n  while k < len(ms) {\n    if mat_same(ms[k], mat) { slot = k }\n    k = k + 1\n  }\n  if slot < 0 {\n    push(ms, mat)\n    slot = len(ms) - 1\n  }\n  fm[index] = slot\n  return Mesh { verts: m.verts, faces: m.faces, mats: ms, face_mat: fm }\n}\n\n# the two constructors, so nobody has to write a struct literal by hand\nfn part_new(name: str, verts: [V3], faces: [[int]]) -> Part {\n  return Part { name: name, verts: verts, faces: faces, mat: default_mat() }\n}\n\nfn mesh_new(verts: [V3], faces: [[int]]) -> Mesh {\n  return Mesh { verts: verts, faces: faces, mats: [], face_mat: [] }\n}\n\n# A builder checks its own input before it builds anything: one assert per\n# argument, in a block at the top of the function, so that when Result lands\n# each one becomes an Err return in place, one function at a time.\n\nfn v3(x: float, y: float, z: float) -> V3 {\n  var r: V3 = V3 { x: x, y: y, z: z }\n  return r\n}\n\nfn clamp255(v: int) -> int {\n  if v < 0 { return 0 }\n  if v > 255 { return 255 }\n  return v\n}\nfn clampf(v: float, lo: float, hi: float) -> float {\n  if v < lo { return lo }\n  if v > hi { return hi }\n  return v\n}\nfn mix(a: int, b: int, t: float) -> int {\n  return int(float(a) + (float(b) - float(a)) * t)\n}\nfn hash2(x: float, y: float) -> float {\n  let v: float = sin(x * 127.1 + y * 311.7) * 43758.5453\n  return v - float(int(v))\n}\nfn norm3(x: float, y: float, z: float) -> V3 {\n  let n: float = sqrt(x * x + y * y + z * z)\n  if n < 0.000001 { return v3(0.0, 0.0, 0.0) }\n  return v3(x / n, y / n, z / n)\n}\n\n# ---------------------------------------------------------------------------\n# the .obj writer. Two line forms only: \"v x y z\" and \"f i j k\". Do not change\n# this: the format is the contract, and everything else reads it back.\n# ---------------------------------------------------------------------------\nfn obj_vertex_line(p: V3) -> str {\n  return \"v \" + fmt(p.x, 6) + \" \" + fmt(p.y, 6) + \" \" + fmt(p.z, 6)\n}\nfn obj_face_line(f: [int]) -> str {\n  var s: str = \"f\"\n  var i: int = 0\n  while i < len(f) {\n    s = s + \" \" + str(f[i])\n    i = i + 1\n  }\n  return s\n}\nfn obj_text(m: Mesh) -> str {\n  var out: str = \"\"\n  for p in m.verts { out = out + obj_vertex_line(p) + \"\\n\" }\n  for f in m.faces { out = out + obj_face_line(f) + \"\\n\" }\n  return out\n}\nfn obj_write(path: str, m: Mesh) -> bool { return download_text(path, obj_text(m)) }\n\n# ---------------------------------------------------------------------------\n# the primitives, each one a part with its own points\n# ---------------------------------------------------------------------------\n\n# A blade, or anything long: two wide points at the bottom, two narrow points\n# at the top, narrowing to the tip, and a shallow ridge down the centre so each\n# side is two planes meeting at an edge instead of one flat sheet.\n# The outline is his five points: wide bottom pair, narrow top pair, tip.\nfn blade(wide: float, narrow: float, length: float, thick: float) -> Part {\n  let shoulder: float = length * 0.94\n  let edge: float = thick * 0.34           # the cutting edge is thin\n  var vs: [V3] = []\n  # the front side: bottom pair, shoulder pair, the ridge above and below them, the tip\n  push(vs, v3(-wide, 0.0, edge))           # 1 wide, bottom left\n  push(vs, v3(0.0, 0.0, thick))            # 2 the ridge at the bottom\n  push(vs, v3(wide, 0.0, edge))            # 3 wide, bottom right\n  push(vs, v3(-narrow, shoulder, edge))    # 4 narrow, top left\n  push(vs, v3(0.0, shoulder, thick))       # 5 the ridge at the shoulder\n  push(vs, v3(narrow, shoulder, edge))     # 6 narrow, top right\n  push(vs, v3(0.0, length, 0.0))           # 7 the tip\n  # the back side: the same six, mirrored in z, and it shares the tip\n  var i: int = 0\n  while i < 6 {\n    push(vs, v3(vs[i].x, vs[i].y, -vs[i].z))\n    i = i + 1\n  }\n  var fs: [[int]] = []\n  # front: two planes meeting at the ridge, then two triangles to the tip\n  push(fs, [1, 2, 5, 4])\n  push(fs, [2, 3, 6, 5])\n  push(fs, [4, 5, 7])\n  push(fs, [5, 6, 7])\n  # back: the same, wound the other way\n  push(fs, [8, 11, 12, 9])\n  push(fs, [9, 12, 13, 10])\n  push(fs, [11, 7, 12])\n  push(fs, [12, 7, 13])\n  # the rim: the bottom edge in two, the two sides, the two edges to the tip\n  push(fs, [1, 8, 9, 2])\n  push(fs, [2, 9, 10, 3])\n  push(fs, [1, 4, 11, 8])\n  push(fs, [3, 10, 13, 6])\n  push(fs, [4, 7, 11])\n  push(fs, [6, 13, 7])\n  return Part { name: \"blade\", verts: vs, faces: fs, mat: default_mat() }\n}\n\n# A sheet: the shape a fin, a wing membrane, a leaf and an ear all are. A blade\n# ends in a point, which is right for a feather and wrong for a fin: a fin is a\n# broad surface that keeps a chord all the way out. The sheet spans +Y from a\n# root at y=0, keeps a chord on X, has a camber in Z and can end on a scalloped\n# edge. Two surfaces and a rim make it a closed solid, so it exports clean.\nfn sheet(chord: float, span: float, thick: float, curl: float, tip: float,\n         waves: int, segs: int, across: int) -> Part {\n  var vs: [V3] = []\n  let nf: int = (segs + 1) * (across + 1)\n  var side: int = 0\n  while side < 2 {\n    var i: int = 0\n    while i <= segs {\n      let u: float = float(i) / float(segs)\n      var j: int = 0\n      while j <= across {\n        let v: float = -1.0 + 2.0 * float(j) / float(across)\n        var half: float = chord * (0.55 + 0.45 * sin(u * 2.9))\n        half = half * (1.0 + (tip - 1.0) * u * u)\n        if waves > 0 and i == segs {\n          half = half * (1.0 - 0.14 * abs(sin(v * 3.14159265 * float(waves) * 0.5)))\n        }\n        let zc: float = curl * u * u + thick * (1.0 - v * v) * (1.0 - 0.55 * u)\n        if side == 0 { push(vs, v3(v * half, span * u, zc)) }\n        if side == 1 { push(vs, v3(v * half, span * u, -zc)) }\n        j = j + 1\n      }\n      i = i + 1\n    }\n    side = side + 1\n  }\n  var fs: [[int]] = []\n  var i2: int = 0\n  while i2 < segs {\n    var j2: int = 0\n    while j2 < across {\n      let a: int = i2 * (across + 1) + j2 + 1\n      let b: int = a + 1\n      let c: int = a + across + 2\n      let d: int = a + across + 1\n      push(fs, [a, b, c, d])\n      push(fs, [nf + a, nf + d, nf + c, nf + b])\n      j2 = j2 + 1\n    }\n    let l0: int = i2 * (across + 1) + 1\n    let l1: int = l0 + across + 1\n    push(fs, [l0, l1, nf + l1, nf + l0])\n    let r0: int = i2 * (across + 1) + across + 1\n    let r1: int = r0 + across + 1\n    push(fs, [r0, nf + r0, nf + r1, r1])\n    i2 = i2 + 1\n  }\n  var j3: int = 0\n  while j3 < across {\n    let a: int = j3 + 1\n    push(fs, [a, nf + a, nf + a + 1, a + 1])\n    let t0: int = segs * (across + 1) + j3 + 1\n    push(fs, [t0, t0 + 1, nf + t0 + 1, nf + t0])\n    j3 = j3 + 1\n  }\n  return Part { name: \"sheet\", verts: vs, faces: fs, mat: default_mat() }\n}\n\n# A guard, or any box: a cube of 8 points, six faces.\nfn box(hx: float, hy: float, hz: float) -> Part {\n  var vs: [V3] = []\n  push(vs, v3(-hx, -hy, -hz))\n  push(vs, v3(hx, -hy, -hz))\n  push(vs, v3(hx, hy, -hz))\n  push(vs, v3(-hx, hy, -hz))\n  push(vs, v3(-hx, -hy, hz))\n  push(vs, v3(hx, -hy, hz))\n  push(vs, v3(hx, hy, hz))\n  push(vs, v3(-hx, hy, hz))\n  var fs: [[int]] = []\n  push(fs, [1, 4, 3, 2])\n  push(fs, [5, 6, 7, 8])\n  push(fs, [1, 2, 6, 5])\n  push(fs, [2, 3, 7, 6])\n  push(fs, [3, 4, 8, 7])\n  push(fs, [4, 1, 5, 8])\n  return Part { name: \"box\", verts: vs, faces: fs, mat: default_mat() }\n}\n\n# A handle, or any cylinder: a circle on top and a circle on the bottom, `seg`\n# points each, joined side by side, with a centre point closing each circle.\nfn cylinder(radius: float, y_top: float, y_bot: float, seg: int) -> Part {\n  assert(seg >= 3, \"cylinder: seg must be at least 3, got \" + str(seg))\n  var vs: [V3] = []\n  var i: int = 0\n  while i < seg {\n    let a: float = PI2 * float(i) / float(seg)\n    push(vs, v3(radius * cos(a), y_top, radius * sin(a)))\n    i = i + 1\n  }\n  i = 0\n  while i < seg {\n    let a: float = PI2 * float(i) / float(seg)\n    push(vs, v3(radius * cos(a), y_bot, radius * sin(a)))\n    i = i + 1\n  }\n  let ct: int = len(vs) + 1\n  push(vs, v3(0.0, y_top, 0.0))\n  let cb: int = len(vs) + 1\n  push(vs, v3(0.0, y_bot, 0.0))\n  var fs: [[int]] = []\n  i = 0\n  while i < seg {\n    let j: int = (i + 1) % seg\n    push(fs, [i + 1, j + 1, seg + j + 1, seg + i + 1])\n    push(fs, [ct, j + 1, i + 1])\n    push(fs, [cb, seg + i + 1, seg + j + 1])\n    i = i + 1\n  }\n  return Part { name: \"cylinder\", verts: vs, faces: fs, mat: default_mat() }\n}\n\n# A sphere: circles stacked on top of each other, each smaller than the one\n# before, closed with a point at the bottom and a point at the top.\n# a tapered tube: a circle at the bottom, a circle at the top, and as many\n# circles in between as the bend needs. A cylinder is the case where the two\n# radii are equal; a cone is the case where one of them is zero. The circles in\n# between are what stop an elbow or a knee pinching when it bends.\nfn frustum(r_bot: float, r_top: float, y_bot: float, y_top: float, seg: int, loops: int) -> Part {\n  assert(seg >= 3, \"frustum: seg must be at least 3, got \" + str(seg))\n  var lp: int = loops\n  if lp < 1 { lp = 1 }\n  var vs: [V3] = []\n  var k: int = 0\n  while k <= lp {\n    let t: float = float(k) / float(lp)\n    let y: float = y_bot + (y_top - y_bot) * t\n    let r: float = r_bot + (r_top - r_bot) * t\n    var i: int = 0\n    while i < seg {\n      let a: float = PI2 * float(i) / float(seg)\n      push(vs, v3(r * cos(a), y, r * sin(a)))\n      i = i + 1\n    }\n    k = k + 1\n  }\n  let cb: int = len(vs) + 1\n  push(vs, v3(0.0, y_bot, 0.0))\n  let ct: int = len(vs) + 1\n  push(vs, v3(0.0, y_top, 0.0))\n  var fs: [[int]] = []\n  k = 0\n  while k < lp {\n    let b0: int = k * seg\n    var i: int = 0\n    while i < seg {\n      let j: int = (i + 1) % seg\n      push(fs, [b0 + seg + i + 1, b0 + seg + j + 1, b0 + j + 1, b0 + i + 1])\n      i = i + 1\n    }\n    k = k + 1\n  }\n  let t0: int = lp * seg\n  var i: int = 0\n  while i < seg {\n    let j: int = (i + 1) % seg\n    push(fs, [cb, i + 1, j + 1])\n    push(fs, [ct, t0 + j + 1, t0 + i + 1])\n    i = i + 1\n  }\n  return Part { name: \"frustum\", verts: vs, faces: fs, mat: default_mat() }\n}\n\n# a part stretched along each axis, so a sphere can become a skull and a box a\n# palm without a new primitive for every shape\nfn scale_part(p: Part, sx: float, sy: float, sz: float) -> Part {\n  var vs: [V3] = []\n  for v in p.verts { push(vs, v3(v.x * sx, v.y * sy, v.z * sz)) }\n  var fs: [[int]] = []\n  for f in p.faces { push(fs, f) }\n  var r: Part = Part { name: p.name, verts: vs, faces: fs, mat: p.mat, mats: p.mats, face_mat: p.face_mat }\n  return r\n}\n\nfn sphere(radius: float, cy: float, seg: int, rings: int) -> Part {\n  assert(seg >= 3, \"sphere: seg must be at least 3, got \" + str(seg))\n  assert(rings >= 2, \"sphere: rings must be at least 2, got \" + str(rings))\n  var vs: [V3] = []\n  let span: float = 75.0 * D2R\n  var k: int = 0\n  while k < rings {\n    let lat: float = -span + (2.0 * span) * float(k) / float(rings - 1)\n    let r: float = radius * cos(lat)\n    let y: float = cy + radius * sin(lat)\n    var i: int = 0\n    while i < seg {\n      let a: float = PI2 * float(i) / float(seg)\n      push(vs, v3(r * cos(a), y, r * sin(a)))\n      i = i + 1\n    }\n    k = k + 1\n  }\n  let bot: int = len(vs) + 1\n  push(vs, v3(0.0, cy - radius, 0.0))\n  let top: int = len(vs) + 1\n  push(vs, v3(0.0, cy + radius, 0.0))\n  var fs: [[int]] = []\n  k = 0\n  while k < rings - 1 {\n    let b0: int = k * seg\n    var i: int = 0\n    while i < seg {\n      let j: int = (i + 1) % seg\n      push(fs, [b0 + seg + i + 1, b0 + seg + j + 1, b0 + j + 1, b0 + i + 1])\n      i = i + 1\n    }\n    k = k + 1\n  }\n  let t0: int = (rings - 1) * seg\n  var i: int = 0\n  while i < seg {\n    let j: int = (i + 1) % seg\n    push(fs, [bot, i + 1, j + 1])\n    push(fs, [top, t0 + j + 1, t0 + i + 1])\n    i = i + 1\n  }\n  return Part { name: \"sphere\", verts: vs, faces: fs, mat: default_mat() }\n}\n\n# ---------------------------------------------------------------------------\n# placing a part: the part keeps its own list, the copy is moved or turned\n# ---------------------------------------------------------------------------\nfn move_part(p: Part, dx: float, dy: float, dz: float) -> Part {\n  var vs: [V3] = []\n  for v in p.verts { push(vs, v3(v.x + dx, v.y + dy, v.z + dz)) }\n  var fs: [[int]] = []\n  for f in p.faces {\n    var g: [int] = []\n    for i in f { push(g, i) }\n    push(fs, g)\n  }\n  return Part { name: p.name, verts: vs, faces: fs, mat: p.mat, mats: p.mats, face_mat: p.face_mat }\n}\n\nfn spin_y(p: Part, deg: float) -> Part {\n  let a: float = deg * D2R\n  var vs: [V3] = []\n  for v in p.verts {\n    push(vs, v3(v.x * cos(a) + v.z * sin(a), v.y, -v.x * sin(a) + v.z * cos(a)))\n  }\n  var fs: [[int]] = []\n  for f in p.faces {\n    var g: [int] = []\n    for i in f { push(g, i) }\n    push(fs, g)\n  }\n  return Part { name: p.name, verts: vs, faces: fs, mat: p.mat, mats: p.mats, face_mat: p.face_mat }\n}\n\n# ---------------------------------------------------------------------------\n# assembly: each part keeps its own vertex list, then the parts are joined\n# ---------------------------------------------------------------------------\nstruct Assembly {\n  mesh: Mesh,\n  names: [str],\n  first: [int],\n  counts: [int],\n  faces_per_part: [int],\n  # where each part's own materials ended up after assemble merged equal ones.\n  # remap[i] is the index in mesh.mats of the i-th material across the parts, in\n  # part order, so a caller that stored a slot before assembling follows it\n  # through here instead of guessing. Twelve entries that are six colours twice\n  # come back as six, and this is what says so.\n  mat_remap: [int] = [],\n}\n\nfn assemble(parts: [Part]) -> Assembly {\n  var verts: [V3] = []\n  var faces: [[int]] = []\n  var names: [str] = []\n  var first: [int] = []\n  var counts: [int] = []\n  var fcount: [int] = []\n  var mats: [Material] = []\n  var face_mat: [int] = []\n  var remap: [int] = []\n  for p in parts {\n    # a part is painted either by a part-level mat or by a slot on every face. A\n    # part that carries a full palette needs no mat at all: forcing one would put\n    # a colour in the data that no face ever draws, and a tool counting palette\n    # entries would count one more than the model has. The omission is only an\n    # error when a face genuinely resolves to nothing.\n    let psl0: [int] = part_face_slots(p)\n    var bare: int = -1\n    if p.mat.name == \"unset\" {\n      # a face is covered when face_mat names a real entry for it. A part whose\n      # palette covers every face is covered and needs no mat; a part with neither\n      # is the omission the guard is for, and it is named by its first bare face\n      # rather than by the part, because the rest of the part may be painted.\n      var fq0: int = 0\n      while fq0 < len(p.faces) {\n        var cov: bool = false\n        if fq0 < len(p.face_mat) {\n          if p.face_mat[fq0] >= 0 {\n            if p.face_mat[fq0] < len(p.mats) { cov = true }\n          }\n        }\n        if not cov and bare < 0 { bare = fq0 }\n        fq0 = fq0 + 1\n      }\n    }\n    assert(bare < 0, \"part \" + p.name + \" leaves face \" + str(bare + 1) + \" with no material: give it a face_mat slot or a part mat\")\n    let off: int = len(verts)            # how many points came before this part\n    push(names, p.name)\n    push(first, off + 1)                 # 1-based index of this part's first point\n    push(counts, len(p.verts))\n    push(fcount, len(p.faces))\n    for v in p.verts { push(verts, v) }\n    for f in p.faces {\n      # the mesh is checked as it is assembled: a face with two points, an index\n      # outside the part, or the same index twice is the caller's mistake and is\n      # named here instead of arriving in the model\n      assert(len(f) >= 3, \"assemble: part \" + p.name + \" has a face with \" + str(len(f)) + \" vertices; a face needs at least 3\")\n      var a: int = 0\n      while a < len(f) {\n        let ix: int = f[a]\n        assert(ix >= 1 and ix <= len(p.verts), \"assemble: part \" + p.name + \" has a face index \" + str(ix) + \" outside its \" + str(len(p.verts)) + \" points\")\n        var b: int = a + 1\n        while b < len(f) {\n          assert(ix != f[b], \"assemble: part \" + p.name + \" has a face that repeats index \" + str(ix))\n          b = b + 1\n        }\n        a = a + 1\n      }\n      var g: [int] = []\n      var i: int = 0\n      while i < len(f) {\n        push(g, f[i] + off)              # the offset: part index -> model index\n        i = i + 1\n      }\n      push(faces, g)\n    }\n    # the palette: one entry per distinct material, and -1 for a part nobody\n    # painted, so an unpainted model draws in the caller's colour as before\n    let pm: [Material] = part_mats(p)\n    let psl: [int] = psl0\n    var pslot: [int] = []\n    var q: int = 0\n    while q < len(pm) {\n      var slot: int = -1\n      var mi: int = 0\n      while mi < len(mats) {\n        if mat_same(mats[mi], pm[q]) { slot = mi }\n        mi = mi + 1\n      }\n      if slot < 0 {\n        push(mats, pm[q])\n        slot = len(mats) - 1\n      }\n      push(pslot, slot)\n      push(remap, slot)\n      q = q + 1\n    }\n    var fq: int = 0\n    while fq < len(p.faces) {\n      let s2: int = psl[fq]\n      if s2 < 0 { push(face_mat, -1) } else { push(face_mat, pslot[s2]) }\n      fq = fq + 1\n    }\n  }\n  return Assembly {\n    mesh: Mesh { verts: verts, faces: faces, mats: mats, face_mat: face_mat },\n    names: names, first: first, counts: counts, faces_per_part: fcount,\n    mat_remap: remap\n  }\n}\n\n# ---------------------------------------------------------------------------\n# loading a .obj back in: only \"v\" and \"f\" lines are read\n# ---------------------------------------------------------------------------\nstruct Cursor { i: int }\n\nfn digit_of(ch: str) -> int {\n  if ch == \"0\" { return 0 }\n  if ch == \"1\" { return 1 }\n  if ch == \"2\" { return 2 }\n  if ch == \"3\" { return 3 }\n  if ch == \"4\" { return 4 }\n  if ch == \"5\" { return 5 }\n  if ch == \"6\" { return 6 }\n  if ch == \"7\" { return 7 }\n  if ch == \"8\" { return 8 }\n  if ch == \"9\" { return 9 }\n  return -1\n}\n\nfn next_num(s: str, c: Cursor) -> float {\n  while c.i < len(s) and substr(s, c.i, c.i + 1) == \" \" { c.i = c.i + 1 }\n  var sign: float = 1.0\n  if c.i < len(s) and substr(s, c.i, c.i + 1) == \"-\" {\n    sign = -1.0\n    c.i = c.i + 1\n  }\n  var v: float = 0.0\n  var frac: float = 0.1\n  var dot: bool = false\n  while c.i < len(s) {\n    let ch: str = substr(s, c.i, c.i + 1)\n    if ch == \".\" {\n      dot = true\n      c.i = c.i + 1\n      continue\n    }\n    let d: int = digit_of(ch)\n    if d < 0 { break }\n    if dot {\n      v = v + float(d) * frac\n      frac = frac / 10.0\n    } else {\n      v = v * 10.0 + float(d)\n    }\n    c.i = c.i + 1\n  }\n  return sign * v\n}\n\n# the point number in a face token: \"12\", \"12/7\", \"12//3\" and \"12/7/3\" all\n# mean point 12, which is how almost every .obj file in the world writes a face\nfn obj_index(tok: str) -> int {\n  var s: str = \"\"\n  var i: int = 0\n  while i < len(tok) {\n    let ch: str = substr(tok, i, i + 1)\n    if ch == \"/\" { i = len(tok) } else { s = s + ch; i = i + 1 }\n  }\n  if len(s) == 0 { return 0 }\n  return int(s)\n}\n\n# read a .obj back. Points are `v` lines and faces are `f` lines; a face token\n# may carry a texture and a normal number after slashes, and those are read and\n# dropped, because a mesh here is points and faces. `vt`, `vn`, `mtllib`,\n# `usemtl`, `o`, `g` and `s` lines are skipped, so a file written by Blender or\n# by any other tool loads as it is.\nfn obj_parse(text: str) -> Mesh {\n  var verts: [V3] = []\n  var faces: [[int]] = []\n  for line in lines(text) {\n    let w: [str] = words(line)\n    if len(w) == 0 { continue }\n    if w[0] == \"v\" and len(w) >= 4 {\n      push(verts, v3(float(w[1]), float(w[2]), float(w[3])))\n    } else if w[0] == \"f\" and len(w) >= 4 {\n      var f: [int] = []\n      var k: int = 1\n      while k < len(w) {\n        var idx: int = obj_index(w[k])\n        if idx < 0 { idx = len(verts) + idx + 1 }\n        if idx > 0 { push(f, idx) }\n        k = k + 1\n      }\n      if len(f) >= 3 { push(faces, f) }\n    }\n  }\n  return Mesh { verts: verts, faces: faces, mats: [], face_mat: [] }\n}\n\n# ---------------------------------------------------------------------------\n# validation: the file that was written is read back and checked\n# ---------------------------------------------------------------------------\nfn face_normal(m: Mesh, f: [int]) -> V3 {\n  var nx: float = 0.0\n  var ny: float = 0.0\n  var nz: float = 0.0\n  var k: int = 0\n  while k < len(f) {\n    let a: V3 = m.verts[f[k] - 1]\n    let b: V3 = m.verts[f[(k + 1) % len(f)] - 1]\n    nx += (a.y - b.y) * (a.z + b.z)\n    ny += (a.z - b.z) * (a.x + b.x)\n    nz += (a.x - b.x) * (a.y + b.y)\n    k = k + 1\n  }\n  return v3(nx, ny, nz)\n}\n\nfn face_centre(m: Mesh, f: [int]) -> V3 {\n  var x: float = 0.0\n  var y: float = 0.0\n  var z: float = 0.0\n  for i in f {\n    x += m.verts[i - 1].x\n    y += m.verts[i - 1].y\n    z += m.verts[i - 1].z\n  }\n  let n: float = float(len(f))\n  return v3(x / n, y / n, z / n)\n}\n\nfn mesh_centre(m: Mesh) -> V3 {\n  var x: float = 0.0\n  var y: float = 0.0\n  var z: float = 0.0\n  for v in m.verts {\n    x += v.x\n    y += v.y\n    z += v.z\n  }\n  let n: float = float(len(m.verts))\n  return v3(x / n, y / n, z / n)\n}\n\nfn face_key(f: [int]) -> str {\n  var a: [int] = []\n  for i in f { push(a, i) }\n  var k: int = 1\n  while k < len(a) {\n    let v: int = a[k]\n    var j: int = k - 1\n    while j >= 0 and a[j] > v {\n      a[j + 1] = a[j]\n      j = j - 1\n    }\n    a[j + 1] = v\n    k = k + 1\n  }\n  var s: str = \"\"\n  for i in a { s = s + str(i) + \",\" }\n  return s\n}\n\nstruct Check {\n  vertices: int,\n  faces: int,\n  bad_index: int,\n  bad_size: int,\n  repeated_index: int,\n  zero_area: int,\n  duplicate_face: int,\n}\n\nfn check_mesh(m: Mesh) -> Check {\n  var bad_index: int = 0\n  var bad_size: int = 0\n  var repeated: int = 0\n  var zero_area: int = 0\n  var duplicate: int = 0\n  var seen_faces: map[str, int] = map_new()\n  for f in m.faces {\n    if len(f) != 3 and len(f) != 4 { bad_size = bad_size + 1 }\n    var in_range: bool = true\n    var seen: map[int, int] = map_new()\n    for i in f {\n      if i < 1 or i > len(m.verts) {\n        bad_index = bad_index + 1\n        in_range = false\n      } else if map_has(seen, i) {\n        repeated = repeated + 1\n      } else {\n        map_set(seen, i, 1)\n      }\n    }\n    if in_range {\n      let n: V3 = face_normal(m, f)\n      if sqrt(n.x * n.x + n.y * n.y + n.z * n.z) < 0.000000000001 { zero_area = zero_area + 1 }\n    }\n    let key: str = face_key(f)\n    if map_has(seen_faces, key) {\n      duplicate = duplicate + 1\n    } else {\n      map_set(seen_faces, key, 1)\n    }\n  }\n  return Check {\n    vertices: len(m.verts), faces: len(m.faces), bad_index: bad_index,\n    bad_size: bad_size, repeated_index: repeated, zero_area: zero_area,\n    duplicate_face: duplicate\n  }\n}\n\nfn check_passes(c: Check) -> bool {\n  # nothing here is a model. Five zeroes is not a clean mesh, it is an empty one:\n  # a missing file read as an empty string parses to an empty mesh, and this\n  # function used to call that valid, which is how a table of zeros looked like a\n  # measurement.\n  if c.vertices == 0 or c.faces == 0 { return false }\n  let ok: bool = c.bad_index == 0 and c.bad_size == 0 and c.repeated_index == 0\n  if not ok { return false }\n  return c.zero_area == 0 and c.duplicate_face == 0\n}\n\n# write the .obj, read it back from disk, check the copy on disk, print the report\nfn export_and_check(asm: Assembly, path: str) -> Mesh {\n  print(\"parts:\", len(asm.names))\n  var pi: int = 0\n  while pi < len(asm.names) {\n    print(\"  \", asm.names[pi], \" points\", asm.first[pi], \"..\",\n          asm.first[pi] + asm.counts[pi] - 1, \" (\", asm.counts[pi], \"points,\",\n          asm.faces_per_part[pi], \"faces )\")\n    pi = pi + 1\n  }\n  print(\"model:\", len(asm.mesh.verts), \"points,\", len(asm.mesh.faces), \"faces\")\n  print(\"wrote\", path, obj_write(path, asm.mesh))\n  let back: Mesh = obj_parse(obj_text(asm.mesh))\n  let c: Check = check_mesh(back)\n  print(\"read back:\", c.vertices, \"points,\", c.faces, \"faces\")\n  print(\"check: bad indices\", c.bad_index, \"| bad face sizes\", c.bad_size,\n        \"| repeated indices\", c.repeated_index, \"| zero area faces\", c.zero_area,\n        \"| duplicate faces\", c.duplicate_face)\n  var verdict: str = \"FAIL\"\n  if check_passes(c) { verdict = \"PASS\" }\n  print(\"validation:\", verdict)\n  # the check runs on what came back from the file, which is the point of it,\n  # but the mesh handed to the caller is the assembled one: the re-parsed copy\n  # has no materials, so returning it dropped every colour the model was built\n  # with. The two are the same geometry when the check passes.\n  return asm.mesh\n}\n\n# ---------------------------------------------------------------------------\n# 3D to 2D: a camera, a projection, and a shaded z-buffered draw\n# ---------------------------------------------------------------------------\nstruct P2 { x: float, y: float, z: float }\nstruct Cam {\n  ex: float, ey: float, ez: float,\n  fx: float, fy: float, fz: float,\n  rx: float, ry: float, rz: float,\n  ux: float, uy: float, uz: float,\n}\n\n# the camera is an eye point, a point it looks at, and an up vector\nfn make_cam(eye: V3, target: V3, up: V3) -> Cam {\n  let f: V3 = norm3(target.x - eye.x, target.y - eye.y, target.z - eye.z)\n  let r: V3 = norm3(f.y * up.z - f.z * up.y, f.z * up.x - f.x * up.z, f.x * up.y - f.y * up.x)\n  let u: V3 = v3(r.y * f.z - r.z * f.y, r.z * f.x - r.x * f.z, r.x * f.y - r.y * f.x)\n  return Cam {\n    ex: eye.x, ey: eye.y, ez: eye.z,\n    fx: f.x, fy: f.y, fz: f.z,\n    rx: r.x, ry: r.y, rz: r.z,\n    ux: u.x, uy: u.y, uz: u.z,\n  }\n}\n\n# one 3D point -> one 2D pixel, with the camera depth kept for the z-buffer\nfn project(p: V3, cam: Cam, w: int, h: int, focal: float) -> P2 {\n  let dx: float = p.x - cam.ex\n  let dy: float = p.y - cam.ey\n  let dz: float = p.z - cam.ez\n  let zc: float = dx * cam.fx + dy * cam.fy + dz * cam.fz\n  if zc < 0.001 { return P2 { x: 0.0, y: 0.0, z: -1.0 } }\n  let xc: float = dx * cam.rx + dy * cam.ry + dz * cam.rz\n  let yc: float = dx * cam.ux + dy * cam.uy + dz * cam.uz\n  return P2 {\n    x: float(w) * 0.5 + (xc / zc) * focal,\n    y: float(h) * 0.5 - (yc / zc) * focal,\n    z: zc,\n  }\n}\n\nfn focal_for(h: int, fov_deg: float) -> float {\n  return (float(h) * 0.5) / (sin(fov_deg * 0.5 * D2R) / cos(fov_deg * 0.5 * D2R))\n}\n\n# --- the frame buffer: a flat [int] of w*h*3 and a put_g()\nvar W: int = 900\nvar H: int = 900\nvar px: [int] = []\nvar zb: [float] = []\n\nfn put_g(x: int, y: int, r: int, g: int, b: int) {\n  if x < 0 or y < 0 or x >= W or y >= H { return }\n  let i: int = (y * W + x) * 3\n  px[i] = clamp255(r)\n  px[i + 1] = clamp255(g)\n  px[i + 2] = clamp255(b)\n}\nfn getc(x: int, y: int, c: int) -> int {\n  if x < 0 or y < 0 or x >= W or y >= H { return 0 }\n  return px[(y * W + x) * 3 + c]\n}\nfn shade(x: int, y: int, k: float) {\n  if x < 0 or y < 0 or x >= W or y >= H { return }\n  let i: int = (y * W + x) * 3\n  px[i] = clamp255(int(float(px[i]) * k))\n  px[i + 1] = clamp255(int(float(px[i + 1]) * k))\n  px[i + 2] = clamp255(int(float(px[i + 2]) * k))\n}\nfn clear_frame(w: int, h: int, r: int, g: int, b: int) {\n  W = w\n  H = h\n  px = []\n  zb = []\n  let n: int = W * H\n  var i: int = 0\n  while i < n {\n    push(px, r)\n    push(px, g)\n    push(px, b)\n    push(zb, 1000000.0)\n    i = i + 1\n  }\n}\n\n# a filled triangle with a depth test: the nearest point wins the pixel\nfn tri(a: P2, b: P2, cc: P2, r: int, g: int, bcol: int) {\n  if a.z < 0.0 or b.z < 0.0 or cc.z < 0.0 { return }\n  var p0: P2 = a\n  var p1: P2 = b\n  var p2: P2 = cc\n  var area: float = (p1.x - p0.x) * (p2.y - p0.y) - (p2.x - p0.x) * (p1.y - p0.y)\n  if area < 0.0 {\n    let t: P2 = p1\n    p1 = p2\n    p2 = t\n    area = -area\n  }\n  if area < 0.0001 { return }\n  var minx: int = int(floor(min(p0.x, min(p1.x, p2.x))))\n  var maxx: int = int(floor(max(p0.x, max(p1.x, p2.x)))) + 1\n  var miny: int = int(floor(min(p0.y, min(p1.y, p2.y))))\n  var maxy: int = int(floor(max(p0.y, max(p1.y, p2.y)))) + 1\n  # a point sitting almost on the camera plane projects a very long way off\n  # screen, so the box is cut to the frame before it is walked: without this a\n  # sliver of a face costs as much as its distance off screen says, which on a\n  # ground plane that reaches the lens is the whole run\n  if maxx < 0 or maxy < 0 or minx > W - 1 or miny > H - 1 { return }\n  if minx < 0 { minx = 0 }\n  if miny < 0 { miny = 0 }\n  if maxx > W - 1 { maxx = W - 1 }\n  if maxy > H - 1 { maxy = H - 1 }\n  var y: int = miny\n  while y <= maxy {\n    var x: int = minx\n    while x <= maxx {\n      let sxp: float = float(x) + 0.5\n      let syp: float = float(y) + 0.5\n      let w0: float = ((p1.x - sxp) * (p2.y - syp) - (p2.x - sxp) * (p1.y - syp)) / area\n      let w1: float = ((p2.x - sxp) * (p0.y - syp) - (p0.x - sxp) * (p2.y - syp)) / area\n      let w2: float = 1.0 - w0 - w1\n      if w0 >= 0.0 and w1 >= 0.0 and w2 >= 0.0 {\n        let inv: float = w0 / p0.z + w1 / p1.z + w2 / p2.z\n        if inv > 0.0 {\n          let z: float = 1.0 / inv\n          if x >= 0 and y >= 0 and x < W and y < H {\n            let idx: int = y * W + x\n            if z < zb[idx] {\n              zb[idx] = z\n              put_g(x, y, r, g, bcol)\n            }\n          }\n        }\n      }\n      x = x + 1\n    }\n    y = y + 1\n  }\n}\n\n# draw a model: every point is projected, every face is lit by its own normal\n# against one key light and one fill, so each plane gets its own tone.\n# The key light, on the camera side of the surface.\n#\n# cam.fx/fy/fz points from the eye INTO the scene. A key built as cam.f*0.72 +\n# cam.r*0.60 + cam.u*0.35 therefore sits behind every surface that faces the\n# camera: n.key goes negative, max(0, n.key) is zero, and the surface falls to\n# the ambient term and renders almost black. Two modules fell into exactly that\n# tonight, in different files, and both then looked for a geometry fault. Build\n# the key from -cam.f instead: key_for returns a unit vector on the camera side,\n# three quarters toward the viewer and a little up and to the right.\nfn key_for(cam: Cam) -> V3 {\n  return norm3(-cam.fx * 0.72 + cam.rx * 0.55 + cam.ux * 0.30,\n               -cam.fy * 0.72 + cam.ry * 0.55 + cam.uy * 0.30,\n               -cam.fz * 0.72 + cam.rz * 0.55 + cam.uz * 0.30)\n}\n\n# The fill, on the other side of the camera axis and lower, so the two do not\n# cancel. On the camera side for the same reason as the key.\nfn fill_for(cam: Cam) -> V3 {\n  return norm3(-cam.fx * 0.45 - cam.rx * 0.80 - cam.ux * 0.15,\n               -cam.fy * 0.45 - cam.ry * 0.80 - cam.uy * 0.15,\n               -cam.fz * 0.45 - cam.rz * 0.80 - cam.uz * 0.15)\n}\n\n# How many segments a curved surface needs.\n#\n# A facet spanning 1/n of a full turn sits inside the true arc by\n# r*(1 - cos(pi/n)) at its middle. That is the sagitta, and it is the number that\n# decides whether a curve reads as a curve. At a reference scale of about 180 mm,\n# n = 16 leaves 3.46 mm of flat, which is 3.7 pixels at 720p and reads as a\n# polygon ball, while n = 30 leaves 0.99 mm, under a pixel. Two defects tonight\n# were this and nothing else - a helmet shell at 16 segments and a band hem at\n# five stations across 104 degrees - and both looked like shading faults, because\n# a luminance probe measures tone and this fault is an edge.\n#\n# This gives the number and the formula. The segment count stays the module's\n# call, since every one of them costs triangles.\nlet SAG_TOL: float = 1.0\n\nfn sagitta(r: float, n: int) -> float {\n  return r * (1.0 - cos(3.141592653589793 / float(n)))\n}\n\n# the smallest segment count whose sagitta at radius r is under tol\nfn segs_for_tol(r: float, tol: float) -> int {\n  var n: int = 3\n  while n < 4096 {\n    if sagitta(r, n) <= tol { return n }\n    n = n + 1\n  }\n  return 4096\n}\n\nfn segs_for(r: float) -> int { return segs_for_tol(r, SAG_TOL) }\n\nfn draw_model(m: Mesh, cam: Cam, focal: float, key: V3, fill: V3,\n              base_r: int, base_g: int, base_b: int, tint: [int], shine: float) {\n  # an empty tint array means no tint: nothing is added to the face colour\n  var tr: int = 0\n  var tg: int = 0\n  var tb: int = 0\n  if len(tint) >= 3 { tr = tint[0]; tg = tint[1]; tb = tint[2] }\n  var scr: [P2] = []\n  for v in m.verts { push(scr, project(v, cam, W, H, focal)) }\n  var fi: int = -1\n  for f in m.faces {\n    fi = fi + 1\n    # the colour and finish this face is drawn with: its own material when the\n    # mesh carries one for it, otherwise the colour the caller passed\n    var br: int = base_r\n    var bg: int = base_g\n    var bb: int = base_b\n    var shine_exp: float = 26.0\n    var spec_amt: float = 210.0\n    var spec_amt_g: float = 215.0\n    var spec_amt_b: float = 225.0\n    if fi < len(m.face_mat) {\n      let mi: int = m.face_mat[fi]\n      if mi >= 0 and mi < len(m.mats) {\n        let mm: Material = m.mats[mi]\n        br = mm.r\n        bg = mm.g\n        bb = mm.b\n        # a rough surface spreads its highlight: the exponent drops and the\n        # amount with it; metal tints the highlight with its own colour\n        shine_exp = 26.0 - 20.0 * mm.roughness\n        spec_amt = 210.0 - 140.0 * mm.roughness + float(mm.r) * 0.5 * mm.metallic\n        spec_amt_g = 210.0 - 140.0 * mm.roughness + float(mm.g) * 0.5 * mm.metallic\n        spec_amt_b = 210.0 - 140.0 * mm.roughness + float(mm.b) * 0.5 * mm.metallic\n      }\n    }\n    let n0: V3 = face_normal(m, f)\n    let nl: float = sqrt(n0.x * n0.x + n0.y * n0.y + n0.z * n0.z)\n    if nl < 0.000001 { continue }\n    var nx: float = n0.x / nl\n    var ny: float = n0.y / nl\n    var nz: float = n0.z / nl\n    # turn the normal towards the camera, so the plane we can see is the one\n    # that gets lit, whichever way the face happened to be wound\n    let fc: V3 = face_centre(m, f)\n    let tx: float = cam.ex - fc.x\n    let ty: float = cam.ey - fc.y\n    let tz: float = cam.ez - fc.z\n    if nx * tx + ny * ty + nz * tz < 0.0 {\n      nx = -nx\n      ny = -ny\n      nz = -nz\n    }\n    let dk: float = nx * key.x + ny * key.y + nz * key.z\n    let df: float = nx * fill.x + ny * fill.y + nz * fill.z\n    let kl: float = max(0.0, dk)\n    let fl: float = max(0.0, df)\n    var tone: float = 0.15 + 0.86 * kl + 0.20 * fl\n    # a tight highlight where the face looks back along the key light\n    var spec: float = 0.0\n    if shine > 0.0 and kl > 0.0 {\n      let vx: float = cam.ex - fc.x\n      let vy: float = cam.ey - fc.y\n      let vz: float = cam.ez - fc.z\n      let vl: float = sqrt(vx * vx + vy * vy + vz * vz)\n      if vl > 0.0001 {\n        let hx: float = (key.x + vx / vl) * 0.5\n        let hy: float = (key.y + vy / vl) * 0.5\n        let hz: float = (key.z + vz / vl) * 0.5\n        let hl: float = sqrt(hx * hx + hy * hy + hz * hz)\n        if hl > 0.0001 {\n          let hd: float = (nx * hx + ny * hy + nz * hz) / hl\n          if hd > 0.0 { spec = pow(hd, shine_exp) * shine }\n        }\n      }\n    }\n    let cr: int = clamp255(int(float(br) * tone + float(tr) + spec * spec_amt))\n    let cg: int = clamp255(int(float(bg) * tone + float(tg) + spec * spec_amt_g))\n    let cb: int = clamp255(int(float(bb) * tone + float(tb) + spec * spec_amt_b))\n    var k: int = 1\n    while k < len(f) - 1 {                 # a quad is two triangles\n      tri(scr[f[0] - 1], scr[f[k] - 1], scr[f[k + 1] - 1], cr, cg, cb)\n      k = k + 1\n    }\n  }\n}\n\n# the frame on disk, encoded here in the language so it also works in a page\nfn frame_png(path: str) -> bool { return download_bytes(path, png_bytes(W, H, px)) }\n\n# ---------------------------------------------------------------------------\n# two scenes to draw a model into\n# ---------------------------------------------------------------------------\nfn paint_studio(w: int, h: int) {\n  clear_frame(w, h, 16, 18, 24)\n  var y: int = 0\n  while y < H {\n    let t: float = float(y) / float(H)\n    var x: int = 0\n    while x < W {\n      put_g(x, y, mix(16, 30, t), mix(18, 34, t), mix(24, 46, t))\n      x = x + 1\n    }\n    y = y + 1\n  }\n}\n\nfn paint_dusk(w: int, h: int) {\n  clear_frame(w, h, 0, 0, 0)\n  var y: int = 0\n  while y < H {\n    let t: float = clampf(float(y) / float(H), 0.0, 1.0)\n    var x: int = 0\n    while x < W {\n      put_g(x, y, mix(18, 96, t * t), mix(22, 104, t * t), mix(40, 140, t * t))\n      x = x + 1\n    }\n    y = y + 1\n  }\n  # stars, only in the upper sky\n  y = 0\n  while y < int(float(H) * 0.42) {\n    var x: int = 0\n    while x < W {\n      let n: float = hash2(float(x) * 0.37, float(y) * 0.61)\n      if n > 0.9975 {\n        put_g(x, y, 220, 228, 240)\n        put_g(x + 1, y, 180, 190, 210)\n      }\n      x = x + 2\n    }\n    y = y + 2\n  }\n  # two ridges, the far one lighter, and the ground under them\n  let horizon: int = int(float(H) * 0.54)\n  var x: int = 0\n  while x < W {\n    let h1: float = float(horizon) - 68.0 + 30.0 * sin(float(x) * 0.004) + 16.0 * sin(float(x) * 0.011 + 1.7)\n    var yy: int = int(h1)\n    while yy < H {\n      put_g(x, yy, 58, 62, 88)\n      yy = yy + 1\n    }\n    let h2: float = float(horizon) - 12.0 + 22.0 * sin(float(x) * 0.006 + 2.1) + 10.0 * sin(float(x) * 0.019)\n    yy = int(h2)\n    while yy < H {\n      put_g(x, yy, 34, 40, 58)\n      yy = yy + 1\n    }\n    x = x + 1\n  }\n  y = horizon\n  while y < H {\n    let t: float = clampf(float(y - horizon) / float(H - horizon), 0.0, 1.0)\n    var x: int = 0\n    while x < W {\n      let n: float = hash2(float(x) * 0.9, float(y) * 1.7) * 10.0\n      put_g(x, y, int(mix(40, 22, t) + n), int(mix(48, 26, t) + n), int(mix(46, 24, t) + n))\n      x = x + 1\n    }\n    y = y + 1\n  }\n}\n\n# a soft shadow on the ground under a model, before the model is drawn\nfn ground_shadow(cam: Cam, focal: float, cx: float, cz: float, rx: int, ry: int, strength: float) {\n  let base: P2 = project(v3(cx, 0.0, cz), cam, W, H, focal)\n  var sy: int = int(base.y) - ry\n  while sy < int(base.y) + ry {\n    var sx: int = int(base.x) - rx\n    while sx < int(base.x) + rx {\n      let dxs: float = (float(sx) - base.x) / float(rx)\n      let dys: float = (float(sy) - base.y) / float(ry)\n      let ds: float = dxs * dxs + dys * dys\n      if ds < 1.0 { shade(sx, sy, 1.0 - strength * (1.0 - ds)) }\n      sx = sx + 1\n    }\n    sy = sy + 1\n  }\n}\n\n# a vignette, so a frame reads like a film still\nfn vignette(strength: float) {\n  var y: int = 0\n  while y < H {\n    var x: int = 0\n    while x < W {\n      let dx: float = (float(x) - float(W) * 0.5) / (float(W) * 0.5)\n      let dy: float = (float(y) - float(H) * 0.5) / (float(H) * 0.5)\n      let d: float = clampf(sqrt(dx * dx + dy * dy) - 0.55, 0.0, 1.0)\n      if d > 0.0 { shade(x, y, 1.0 - strength * d) }\n      x = x + 1\n    }\n    y = y + 1\n  }\n}\n\n# ---------------------------------------------------------------------------\n# tests: models/build.sh test\n# ---------------------------------------------------------------------------\n# ---------------------------------------------------------------- smooth shading\n# a mesh with one normal per point instead of one per face. Points that meet at\n# a crease are split into one point per side, so a hard edge stays hard.\nstruct Smooth { verts: [V3], faces: [[int]], nrm: [V3] }\n\nfn dot3(a: V3, b: V3) -> float { return a.x * b.x + a.y * b.y + a.z * b.z }\n\nfn unit3(a: V3) -> V3 {\n  let l: float = sqrt(a.x * a.x + a.y * a.y + a.z * a.z)\n  if l < 0.000001 { return v3(0.0, 0.0, 0.0) }\n  return v3(a.x / l, a.y / l, a.z / l)\n}\n\nfn add3(a: V3, b: V3) -> V3 { return v3(a.x + b.x, a.y + b.y, a.z + b.z) }\n\nfn smooth_to_mesh(s: Smooth) -> Mesh {\n  var r: Mesh = Mesh { verts: s.verts, faces: s.faces, mats: [], face_mat: [] }\n  return r\n}\n\n# every face corner gets its own normal: the average of the faces round that\n# point whose normal is inside the crease angle of this face's normal. A box\n# corner is 90 degrees, so with the usual 45 it stays three hard faces; a\n# sphere's neighbours are a few degrees apart and average into a smooth ball.\n# Two parts of one assembly never share a point number, so a seam between parts\n# (a blade and its hilt) is always hard, with no extra work.\nfn smooth(m: Mesh, crease_deg: float) -> Smooth {\n  let cc: float = cos(crease_deg * D2R)\n  var fnorm: [V3] = []\n  for f in m.faces { push(fnorm, unit3(face_normal(m, f))) }\n  # which faces touch each point\n  var adj: [[int]] = []\n  var i: int = 0\n  while i < len(m.verts) {\n    var e: [int] = []\n    push(adj, e)\n    i = i + 1\n  }\n  var fi: int = 0\n  while fi < len(m.faces) {\n    for q in m.faces[fi] {\n      let lst: [int] = adj[q - 1]\n      push(lst, fi)\n      adj[q - 1] = lst\n    }\n    fi = fi + 1\n  }\n  # a slot per corner of every face, to be filled with the point it will use\n  var cnew: [[int]] = []\n  for f in m.faces {\n    var e: [int] = []\n    for q in f {\n      push(e, 0)\n    }\n    push(cnew, e)\n  }\n  var ov: [V3] = []\n  var on: [V3] = []\n  # at each point, split its faces into groups that are within the crease of\n  # each other, transitively, and give every face in a group the same averaged\n  # normal. Two neighbouring faces always land in the same group and therefore\n  # share one normal: without that they each average a slightly different set,\n  # and the seam between them shows up as a facet all over again.\n  var p: int = 0\n  while p < len(m.verts) {\n    let inc: [int] = adj[p]\n    let n: int = len(inc)\n    var gid: [int] = []\n    var k: int = 0\n    while k < n {\n      push(gid, -1)\n      k = k + 1\n    }\n    var groups: int = 0\n    k = 0\n    while k < n {\n      if gid[k] < 0 {\n        gid[k] = groups\n        var stack: [int] = []\n        push(stack, k)\n        while len(stack) > 0 {\n          let a: int = pop(stack)\n          var j: int = 0\n          while j < n {\n            if gid[j] < 0 and dot3(fnorm[inc[a]], fnorm[inc[j]]) >= cc {\n              gid[j] = groups\n              push(stack, j)\n            }\n            j = j + 1\n          }\n        }\n        groups = groups + 1\n      }\n      k = k + 1\n    }\n    var gout: [int] = []\n    var gg: int = 0\n    while gg < groups {\n      var sx: float = 0.0\n      var sy: float = 0.0\n      var sz: float = 0.0\n      var c: int = 0\n      k = 0\n      while k < n {\n        if gid[k] == gg {\n          let fnn: V3 = fnorm[inc[k]]\n          sx = sx + fnn.x\n          sy = sy + fnn.y\n          sz = sz + fnn.z\n          c = c + 1\n        }\n        k = k + 1\n      }\n      let nn: V3 = unit3(v3(sx, sy, sz))\n      push(ov, m.verts[p])\n      push(on, nn)\n      push(gout, len(ov))\n      # every corner of this point that belongs to a face in this group\n      k = 0\n      while k < n {\n        if gid[k] == gg {\n          let face: [int] = m.faces[inc[k]]\n          var cn: [int] = cnew[inc[k]]\n          var t: int = 0\n          while t < len(face) {\n            if face[t] == p + 1 { cn[t] = len(ov) }\n            t = t + 1\n          }\n          cnew[inc[k]] = cn\n        }\n        k = k + 1\n      }\n      gg = gg + 1\n    }\n    p = p + 1\n  }\n  var of: [[int]] = []\n  for f in cnew { push(of, f) }\n  var res: Smooth = Smooth { verts: ov, faces: of, nrm: on }\n  return res\n}\n\n# ------------------------------------------------------- smooth shading, by position\n# smooth() keys its adjacency by point NUMBER. A triangle soup - one set of\n# three points per face, which is what an unwelded mesh from any other tool\n# looks like - has no two faces sharing a point number, so smooth() finds no\n# neighbours, averages nothing, and hands the mesh back unchanged. That is a\n# silent no-op: a soup cannot be smoothed by it at all.\n#\n# smooth_pos() keys adjacency by the point's POSITION instead. Two faces that\n# meet at a corner weld because their points sit in the same place, whatever\n# their numbers are, so a soup smooths. It returns the points and the faces it\n# was given, unchanged and in order, with one normal per point, so a buffer\n# that already uploads this mesh takes the normals without re-indexing.\n#\n# The crease window works as in smooth(): a point averages the faces at its\n# position whose normal is inside crease_deg of its own face's normal. In a soup\n# a point belongs to one face, so every corner of a hard edge keeps its own\n# normal and the edge stays hard, with none of the splitting smooth() has to do\n# by hand.\n#\n# What it cannot do is represent a crease at a WELDED point, where one point is\n# shared by faces on both sides of the edge: one point carries one normal, so\n# that edge rounds. pos_report() counts those points, so a caller can find out\n# before it renders that this mesh wants smooth() instead.\n\nfn pos_key(q: V3, eps: float) -> str {\n  return str(int(floor(q.x / eps + 0.5))) + \"_\" + str(int(floor(q.y / eps + 0.5))) + \"_\" + str(int(floor(q.z / eps + 0.5)))\n}\n\n# the points that sit in the same place, one list per position\nfn pos_groups(m: Mesh, eps: float) -> [[int]] {\n  var ids: map[str, int] = map_new()\n  var groups: [[int]] = []\n  var i: int = 0\n  while i < len(m.verts) {\n    let k: str = pos_key(m.verts[i], eps)\n    var g: int = map_get(ids, k)\n    if g == 0 {\n      var e: [int] = []\n      push(groups, e)\n      g = len(groups)\n      map_set(ids, k, g)\n    }\n    let lst: [int] = groups[g - 1]\n    push(lst, i)\n    groups[g - 1] = lst\n    i = i + 1\n  }\n  return groups\n}\n\n# the faces that touch each point number\nfn faces_at_points(m: Mesh) -> [[int]] {\n  var adj: [[int]] = []\n  var i: int = 0\n  while i < len(m.verts) {\n    var e: [int] = []\n    push(adj, e)\n    i = i + 1\n  }\n  var fi: int = 0\n  while fi < len(m.faces) {\n    for q in m.faces[fi] {\n      let lst: [int] = adj[q - 1]\n      push(lst, fi)\n      adj[q - 1] = lst\n    }\n    fi = fi + 1\n  }\n  return adj\n}\n\n# the faces meeting at one position, each counted once\nfn faces_at_position(pts: [int], vadj: [[int]]) -> [int] {\n  var fs: [int] = []\n  for p in pts {\n    for f in vadj[p] {\n      var seen: int = 0\n      for g in fs {\n        if g == f { seen = 1 }\n      }\n      if seen == 0 { push(fs, f) }\n    }\n  }\n  return fs\n}\n\nfn smooth_pos_eps(m: Mesh, crease_deg: float, eps: float, accept_rounding: bool) -> Smooth {\n  let cc: float = cos(crease_deg * D2R)\n  var fnorm: [V3] = []\n  for f in m.faces { push(fnorm, unit3(face_normal(m, f))) }\n  let vadj: [[int]] = faces_at_points(m)\n  let groups: [[int]] = pos_groups(m, eps)\n  # a position with ONE point whose faces sit further apart than the crease wants\n  # two normals and has one. Rounding that edge is invisible in the way a winding\n  # defect is: the mesh still renders, it just renders soft, and nobody looks at a\n  # soft edge and concludes that a function failed. So it is a failure, counted,\n  # unless the call itself says that rounding is what the caller means.\n  var unrep: int = 0\n  var wide: [int] = []\n  for pts in groups {\n    let fs: [int] = faces_at_position(pts, vadj)\n    var w: int = 0\n    if len(pts) == 1 {\n      var a: int = 0\n      while a < len(fs) {\n        var b: int = 0\n        while b < len(fs) {\n          if a != b and dot3(fnorm[fs[a]], fnorm[fs[b]]) < cc { w = 1 }\n          b = b + 1\n        }\n        a = a + 1\n      }\n    }\n    push(wide, w)\n    if w == 1 { unrep = unrep + 1 }\n  }\n  assert(accept_rounding or unrep == 0, \"smooth_pos: \" + str(unrep) + \" of \" + str(len(groups)) + \" positions are creases one normal cannot carry at crease_deg \" + str(crease_deg) + \"; smooth() splits them, or pass accept_rounding true to round them on purpose\")\n  var nrm: [V3] = []\n  var i: int = 0\n  while i < len(m.verts) {\n    push(nrm, v3(0.0, 1.0, 0.0))\n    i = i + 1\n  }\n  var gi: int = 0\n  while gi < len(groups) {\n    let pts: [int] = groups[gi]\n    let fs: [int] = faces_at_position(pts, vadj)\n    for p in pts {\n      var ref: V3 = v3(0.0, 1.0, 0.0)\n      if len(vadj[p]) > 0 { ref = fnorm[vadj[p][0]] }\n      var sx: float = 0.0\n      var sy: float = 0.0\n      var sz: float = 0.0\n      for f in fs {\n        # accepted rounding at a welded crease: one normal serves both sides, so\n        # it is the average of all of them rather than one side winning\n        if wide[gi] == 1 or dot3(fnorm[f], ref) >= cc {\n          sx = sx + fnorm[f].x\n          sy = sy + fnorm[f].y\n          sz = sz + fnorm[f].z\n        }\n      }\n      var n: V3 = unit3(v3(sx, sy, sz))\n      if n.x == 0.0 and n.y == 0.0 and n.z == 0.0 { n = ref }\n      nrm[p] = n\n    }\n    gi = gi + 1\n  }\n  return Smooth { verts: m.verts, faces: m.faces, nrm: nrm }\n}\n\n# a tenth of a millimetre on a mesh a metre across: far finer than any feature,\n# far coarser than the last bits of a float, so two copies of a corner that were\n# computed down different paths still land in one bucket\nfn smooth_pos(m: Mesh, crease_deg: float, accept_rounding: bool) -> Smooth {\n  return smooth_pos_eps(m, crease_deg, 0.0001, accept_rounding)\n}\n\n# one point per face corner: the shape a mesh takes when nothing is welded\nfn soup(m: Mesh) -> Mesh {\n  var vs: [V3] = []\n  var fs: [[int]] = []\n  for f in m.faces {\n    var g: [int] = []\n    for q in f {\n      push(vs, m.verts[q - 1])\n      push(g, len(vs))\n    }\n    push(fs, g)\n  }\n  return mesh_new(vs, fs)\n}\n\nstruct PosRep { points: int, positions: int, shared: int, most_points: int, most_faces: int, unrepresentable: int }\n\n# what position-keyed adjacency finds in this mesh, and where it cannot hold a\n# crease: a position with one point whose faces are further apart than the crease\n# wants two normals and has one.\nfn pos_report_eps(m: Mesh, crease_deg: float, eps: float) -> PosRep {\n  let cc: float = cos(crease_deg * D2R)\n  var fnorm: [V3] = []\n  for f in m.faces { push(fnorm, unit3(face_normal(m, f))) }\n  let vadj: [[int]] = faces_at_points(m)\n  let groups: [[int]] = pos_groups(m, eps)\n  var shared: int = 0\n  var most_points: int = 0\n  var most_faces: int = 0\n  var unrep: int = 0\n  for pts in groups {\n    let fs: [int] = faces_at_position(pts, vadj)\n    if len(pts) > 1 { shared = shared + 1 }\n    if len(pts) > most_points { most_points = len(pts) }\n    if len(fs) > most_faces { most_faces = len(fs) }\n    if len(pts) == 1 {\n      var wide: int = 0\n      var a: int = 0\n      while a < len(fs) {\n        var b: int = 0\n        while b < len(fs) {\n          if a != b and dot3(fnorm[fs[a]], fnorm[fs[b]]) < cc { wide = 1 }\n          b = b + 1\n        }\n        a = a + 1\n      }\n      if wide == 1 { unrep = unrep + 1 }\n    }\n  }\n  return PosRep { points: len(m.verts), positions: len(groups), shared: shared,\n                  most_points: most_points, most_faces: most_faces, unrepresentable: unrep }\n}\n\nfn pos_report(m: Mesh, crease_deg: float) -> PosRep {\n  return pos_report_eps(m, crease_deg, 0.0001)\n}\n\nfn pos_report_text(r: PosRep) -> str {\n  var out: str = \"points \" + str(r.points) + \" positions \" + str(r.positions)\n  out = out + \" shared \" + str(r.shared) + \" most_points \" + str(r.most_points)\n  out = out + \" most_faces \" + str(r.most_faces) + \" unrepresentable \" + str(r.unrepresentable)\n  return out\n}\n\n# ---------------------------------------------------------------- winding, by geometry\n# A builder that winds its faces by the order the author wrote its input comes out\n# inside out the first time the author writes it the other way round: a lathe\n# profile that runs the other way round the section, a polygon that runs clockwise\n# instead of anticlockwise. That is the third instance of one class in one night,\n# after the aim() basis and a bone band, so the library answers it the same way\n# every time: the solid's own signed volume says which way its faces ended up.\n\nfn part_volume(p: Part) -> float {\n  var vol: float = 0.0\n  for f in p.faces {\n    let a: V3 = p.verts[f[0] - 1]\n    var k: int = 1\n    while k < len(f) - 1 {\n      let b: V3 = p.verts[f[k] - 1]\n      let c: V3 = p.verts[f[k + 1] - 1]\n      let cx: float = b.y * c.z - b.z * c.y\n      let cy: float = b.z * c.x - b.x * c.z\n      let cz: float = b.x * c.y - b.y * c.x\n      vol = vol + (a.x * cx + a.y * cy + a.z * cz) / 6.0\n      k = k + 1\n    }\n  }\n  return vol\n}\n\nfn part_flip(p: Part) -> Part {\n  var fs: [[int]] = []\n  for f in p.faces {\n    var g: [int] = []\n    var k: int = len(f) - 1\n    while k >= 0 {\n      push(g, f[k])\n      k = k - 1\n    }\n    push(fs, g)\n  }\n  return Part { name: p.name, verts: p.verts, faces: fs, mat: p.mat, mats: p.mats, face_mat: p.face_mat }\n}\n\n# the same solid, guaranteed outward: a closed solid's volume is positive when its\n# faces point out of it, whatever direction the author's input ran\nfn part_outward(p: Part) -> Part {\n  if part_volume(p) < 0.0 { return part_flip(p) }\n  return p\n}\n\n# structural, not a centroid heuristic: a closed, consistently wound mesh has every\n# directed edge exactly once and its opposite exactly once. A centroid test is a\n# coin flip on a concave part - the pot's inner wall points at the centroid and is\n# correct - which is why this counts edges instead.\n# two points at the same place are one point: a seam a builder closed by repeating\n# a ring is closed in the render and open in the topology, and only the topology\n# matters to a winding count or a smoothing pass\nfn part_weld(p: Part, eps: float) -> Part {\n  let m: Mesh = mesh_new(p.verts, p.faces)\n  let groups: [[int]] = pos_groups(m, eps)\n  var remap: [int] = []\n  var i: int = 0\n  while i < len(p.verts) {\n    push(remap, 0)\n    i = i + 1\n  }\n  var vs: [V3] = []\n  for pts in groups {\n    push(vs, p.verts[pts[0]])\n    for q in pts { remap[q] = len(vs) }\n  }\n  var fs: [[int]] = []\n  for f in p.faces {\n    var g: [int] = []\n    for q in f { push(g, remap[q - 1]) }\n    push(fs, g)\n  }\n  return Part { name: p.name, verts: vs, faces: fs, mat: p.mat, mats: p.mats, face_mat: p.face_mat }\n}\n\nfn part_open_edges(p: Part) -> int {\n  var dir: map[str, int] = map_new()\n  for f in p.faces {\n    var k: int = 0\n    while k < len(f) {\n      let a: int = f[k]\n      let b: int = f[(k + 1) % len(f)]\n      let key: str = str(a) + \">\" + str(b)\n      map_set(dir, key, map_get(dir, key) + 1)\n      k = k + 1\n    }\n  }\n  var open: int = 0\n  for f in p.faces {\n    var k: int = 0\n    while k < len(f) {\n      let a: int = f[k]\n      let b: int = f[(k + 1) % len(f)]\n      let opp: str = str(b) + \">\" + str(a)\n      if map_get(dir, opp) != map_get(dir, str(a) + \">\" + str(b)) { open = open + 1 }\n      k = k + 1\n    }\n  }\n  return open\n}\n\n# ---------------------------------------------------------------- subdivision\nfn edge_key(a: int, b: int) -> str {\n  if a < b { return str(a) + \"_\" + str(b) }\n  return str(b) + \"_\" + str(a)\n}\n\n# every face splits into four: a triangle into three corner triangles and one\n# in the middle, a quad through its centre. Points on a shared edge are made\n# once, so two faces never come apart. `round_amt` from 0 to 1 then pulls the\n# points this level created toward the average of their neighbours, which is\n# what actually makes the surface rounder: at 0 the silhouette does not move.\nfn subdivide_once(m: Mesh, round_amt: float) -> Mesh {\n  var vs: [V3] = []\n  for v in m.verts { push(vs, v) }\n  let old_count: int = len(vs)\n  var mids: map[str, int] = map_new()\n  var fs: [[int]] = []\n  # the palette has to survive a subdivision, and the slot has to follow the face:\n  # every child of a face is that face, so it carries that face's slot. Without\n  # this a 12-face two-material mesh came back as 48 faces with no materials at\n  # all, which is the worst place to lose colour - the moment someone asks for\n  # more detail.\n  var fmat: [int] = []\n  var fi: int = 0\n  for f in m.faces {\n    var pslot: int = -1\n    if fi < len(m.face_mat) { pslot = m.face_mat[fi] }\n    let n: int = len(f)\n    if n < 3 {\n      push(fs, f)\n      push(fmat, pslot)\n    } else if n > 4 {\n      push(fs, f)\n      push(fmat, pslot)\n    } else {\n      var mp: [int] = []\n      var k: int = 0\n      while k < n {\n        let a: int = f[k]\n        let b: int = f[(k + 1) % n]\n        let key: str = edge_key(a, b)\n        var idx: int = map_get(mids, key)\n        if idx == 0 {\n          let pa: V3 = m.verts[a - 1]\n          let pb: V3 = m.verts[b - 1]\n          push(vs, v3((pa.x + pb.x) * 0.5, (pa.y + pb.y) * 0.5, (pa.z + pb.z) * 0.5))\n          idx = len(vs)\n          map_set(mids, key, idx)\n        }\n        push(mp, idx)\n        k = k + 1\n      }\n      if n == 3 {\n        push(fs, [f[0], mp[0], mp[2]])\n        push(fs, [mp[0], f[1], mp[1]])\n        push(fs, [mp[2], mp[1], f[2]])\n        push(fs, [mp[0], mp[1], mp[2]])\n        push(fmat, pslot)\n        push(fmat, pslot)\n        push(fmat, pslot)\n        push(fmat, pslot)\n      } else {\n        let p0: V3 = m.verts[f[0] - 1]\n        let p1: V3 = m.verts[f[1] - 1]\n        let p2: V3 = m.verts[f[2] - 1]\n        let p3: V3 = m.verts[f[3] - 1]\n        push(vs, v3((p0.x + p1.x + p2.x + p3.x) * 0.25,\n                    (p0.y + p1.y + p2.y + p3.y) * 0.25,\n                    (p0.z + p1.z + p2.z + p3.z) * 0.25))\n        let c: int = len(vs)\n        push(fs, [f[0], mp[0], c, mp[3]])\n        push(fs, [mp[0], f[1], mp[1], c])\n        push(fs, [c, mp[1], f[2], mp[2]])\n        push(fs, [mp[3], c, mp[2], f[3]])\n        push(fmat, pslot)\n        push(fmat, pslot)\n        push(fmat, pslot)\n        push(fmat, pslot)\n      }\n    }\n    fi = fi + 1\n  }\n  if round_amt > 0.0 {\n    var nb: [[int]] = []\n    var i: int = 0\n    while i < len(vs) {\n      var e: [int] = []\n      push(nb, e)\n      i = i + 1\n    }\n    for f in fs {\n      var k: int = 0\n      while k < len(f) {\n        let a: int = f[k]\n        let b: int = f[(k + 1) % len(f)]\n        let la: [int] = nb[a - 1]\n        push(la, b)\n        nb[a - 1] = la\n        k = k + 1\n      }\n    }\n    # an edge used by one face is a rim, and a point on a rim must not move:\n    # the parts of an assembly are open shells, so pulling their rims in tears\n    # the silhouette into teeth\n    # rounding stops at a sharp edge: an edge whose two faces meet at more than\n    # 45 degrees (a cylinder rim against its cap, the corner of a box) keeps its\n    # points where they are, so the silhouette does not tear into teeth\n    let cos_sharp: float = cos(45.0 * D2R)\n    let submesh: Mesh = Mesh { verts: vs, faces: fs, mats: [], face_mat: [] }\n    var fnorms: [V3] = []\n    for f in fs { push(fnorms, unit3(face_normal(submesh, f))) }\n    var e_face: map[str, int] = map_new()\n    var fixed: map[int, int] = map_new()\n    var sfi: int = 0\n    while sfi < len(fs) {\n      let f: [int] = fs[sfi]\n      var k: int = 0\n      while k < len(f) {\n        let a: int = f[k]\n        let b: int = f[(k + 1) % len(f)]\n        let key: str = edge_key(a, b)\n        let other: int = map_get(e_face, key)\n        if other == 0 {\n          map_set(e_face, key, sfi + 1)\n        } else if dot3(fnorms[sfi], fnorms[other - 1]) < cos_sharp {\n          map_set(fixed, a, 1)\n          map_set(fixed, b, 1)\n        }\n        k = k + 1\n      }\n      sfi = sfi + 1\n    }\n    i = old_count\n    while i < len(vs) {\n      let lst: [int] = nb[i]\n      let held: bool = map_has(fixed, i + 1)\n      if len(lst) > 0 and not held {\n        var sx: float = 0.0\n        var sy: float = 0.0\n        var sz: float = 0.0\n        for j in lst {\n          sx = sx + vs[j - 1].x\n          sy = sy + vs[j - 1].y\n          sz = sz + vs[j - 1].z\n        }\n        let cnt: float = float(len(lst))\n        let pt: V3 = vs[i]\n        vs[i] = v3(pt.x + (sx / cnt - pt.x) * round_amt,\n                   pt.y + (sy / cnt - pt.y) * round_amt,\n                   pt.z + (sz / cnt - pt.z) * round_amt)\n      }\n      i = i + 1\n    }\n  }\n  var out: Mesh = Mesh { verts: vs, faces: fs, mats: m.mats, face_mat: fmat }\n  return out\n}\n\n# the shape most callers want: one level of real rounding, not a plain split\nfn subdivide_round(m: Mesh, n: int) -> Mesh { return subdivide(m, n, 0.65) }\n\nfn subdivide(m: Mesh, n: int, round_amt: float) -> Mesh {\n  var cur: Mesh = m\n  var i: int = 0\n  while i < n {\n    cur = subdivide_once(cur, round_amt)\n    i = i + 1\n  }\n  return cur\n}\n\n# the budget warns and never refuses: a still frame can afford what a phone\n# cannot, so the program decides\nfn budget_check(faces: int, target: int) -> str {\n  if faces <= target { return \"\" }\n  return \"over budget: target \" + str(target) + \" faces, actual \" + str(faces) + \" faces\"\n}\n\n# a smoothed mesh written with normals, so another tool opens it smooth. The\n# plain obj_write is untouched and still writes v and f lines only.\nfn obj_text_smooth(s: Smooth) -> str {\n  var out: str = \"\"\n  for v in s.verts { out = out + obj_vertex_line(v) + \"\\n\" }\n  for n in s.nrm { out = out + \"vn \" + fmt(n.x, 6) + \" \" + fmt(n.y, 6) + \" \" + fmt(n.z, 6) + \"\\n\" }\n  for f in s.faces {\n    var line: str = \"f\"\n    for i in f { line = line + \" \" + str(i) + \"//\" + str(i) }\n    out = out + line + \"\\n\"\n  }\n  return out\n}\n\nfn obj_write_smooth(path: str, s: Smooth) -> bool { return download_text(path, obj_text_smooth(s)) }\n\nfn draw_smooth(s: Smooth, cam: Cam, focal: float, key: V3, fill: V3,\n               base_r: int, base_g: int, base_b: int, tint: [int], shine: float) {\n  # an empty tint array means no tint: nothing is added to the face colour\n  var tr: int = 0\n  var tg: int = 0\n  var tb: int = 0\n  if len(tint) >= 3 { tr = tint[0]; tg = tint[1]; tb = tint[2] }\n  var scr: [P2] = []\n  for v in s.verts { push(scr, project(v, cam, W, H, focal)) }\n  for f in s.faces {\n    var k: int = 1\n    while k < len(f) - 1 {\n      let i0: int = f[0] - 1\n      let i1: int = f[k] - 1\n      let i2: int = f[k + 1] - 1\n      tri_smooth(scr[i0], scr[i1], scr[i2],\n                 s.verts[i0], s.verts[i1], s.verts[i2],\n                 s.nrm[i0], s.nrm[i1], s.nrm[i2],\n                 base_r, base_g, base_b, tr, tg, tb,\n                 key, fill, shine, cam.ex, cam.ey, cam.ez)\n      k = k + 1\n    }\n  }\n}\n\n# one triangle with a normal at each corner, lit per pixel: the same barycentric\n# weights the depth test already needs interpolate the normal, the point and the\n# view direction, so a curved surface reads as curved instead of as flat facets.\nfn tri_smooth(a: P2, b: P2, cc: P2, wa: V3, wb: V3, wc: V3, na: V3, nb: V3, nc: V3,\n              br: int, bg: int, bb: int, tr: int, tg: int, tb: int,\n              key: V3, fill: V3, shine: float, ex: float, ey: float, ez: float) {\n  if a.z < 0.0 or b.z < 0.0 or cc.z < 0.0 { return }\n  var p0: P2 = a\n  var p1: P2 = b\n  var p2: P2 = cc\n  # the normal and the point that go with each corner travel with it when the\n  # winding is flipped, or the weights below would light the wrong corner\n  var w1v: V3 = wb\n  var w2v: V3 = wc\n  var n1v: V3 = nb\n  var n2v: V3 = nc\n  var area: float = (p1.x - p0.x) * (p2.y - p0.y) - (p2.x - p0.x) * (p1.y - p0.y)\n  if area < 0.0 {\n    let t: P2 = p1\n    p1 = p2\n    p2 = t\n    let tv: V3 = w1v\n    w1v = w2v\n    w2v = tv\n    let tn: V3 = n1v\n    n1v = n2v\n    n2v = tn\n    area = -area\n  }\n  if area < 0.0001 { return }\n  var minx: int = int(floor(min(p0.x, min(p1.x, p2.x))))\n  var maxx: int = int(floor(max(p0.x, max(p1.x, p2.x)))) + 1\n  var miny: int = int(floor(min(p0.y, min(p1.y, p2.y))))\n  var maxy: int = int(floor(max(p0.y, max(p1.y, p2.y)))) + 1\n  # a point sitting almost on the camera plane projects a very long way off\n  # screen, so the box is cut to the frame before it is walked: without this a\n  # sliver of a face costs as much as its distance off screen says, which on a\n  # ground plane that reaches the lens is the whole run\n  if maxx < 0 or maxy < 0 or minx > W - 1 or miny > H - 1 { return }\n  if minx < 0 { minx = 0 }\n  if miny < 0 { miny = 0 }\n  if maxx > W - 1 { maxx = W - 1 }\n  if maxy > H - 1 { maxy = H - 1 }\n  var y: int = miny\n  while y <= maxy {\n    var x: int = minx\n    while x <= maxx {\n      let sxp: float = float(x) + 0.5\n      let syp: float = float(y) + 0.5\n      let w0: float = ((p1.x - sxp) * (p2.y - syp) - (p2.x - sxp) * (p1.y - syp)) / area\n      let w1: float = ((p2.x - sxp) * (p0.y - syp) - (p0.x - sxp) * (p2.y - syp)) / area\n      let w2: float = 1.0 - w0 - w1\n      if w0 >= 0.0 and w1 >= 0.0 and w2 >= 0.0 {\n        let inv: float = w0 / p0.z + w1 / p1.z + w2 / p2.z\n        if inv > 0.0 {\n          let z: float = 1.0 / inv\n          if x >= 0 and y >= 0 and x < W and y < H {\n            let idx: int = y * W + x\n            if z < zb[idx] {\n              zb[idx] = z\n              var nx: float = na.x * w0 + n1v.x * w1 + n2v.x * w2\n              var ny: float = na.y * w0 + n1v.y * w1 + n2v.y * w2\n              var nz: float = na.z * w0 + n1v.z * w1 + n2v.z * w2\n              let wx: float = wa.x * w0 + w1v.x * w1 + w2v.x * w2\n              let wy: float = wa.y * w0 + w1v.y * w1 + w2v.y * w2\n              let wz: float = wa.z * w0 + w1v.z * w1 + w2v.z * w2\n              let vx: float = ex - wx\n              let vy: float = ey - wy\n              let vz: float = ez - wz\n              if nx * vx + ny * vy + nz * vz < 0.0 {\n                nx = -nx\n                ny = -ny\n                nz = -nz\n              }\n              let nl: float = sqrt(nx * nx + ny * ny + nz * nz)\n              if nl > 0.000001 {\n                nx = nx / nl\n                ny = ny / nl\n                nz = nz / nl\n              }\n              let kl: float = max(0.0, nx * key.x + ny * key.y + nz * key.z)\n              let fl: float = max(0.0, nx * fill.x + ny * fill.y + nz * fill.z)\n              let tone: float = 0.15 + 0.86 * kl + 0.20 * fl\n              var spec: float = 0.0\n              if shine > 0.0 and kl > 0.0 {\n                let vl: float = sqrt(vx * vx + vy * vy + vz * vz)\n                if vl > 0.0001 {\n                  let hx: float = (key.x + vx / vl) * 0.5\n                  let hy: float = (key.y + vy / vl) * 0.5\n                  let hz: float = (key.z + vz / vl) * 0.5\n                  let hl: float = sqrt(hx * hx + hy * hy + hz * hz)\n                  if hl > 0.0001 {\n                    let hd: float = (nx * hx + ny * hy + nz * hz) / hl\n                    if hd > 0.0 { spec = pow(hd, 26.0) * shine }\n                  }\n                }\n              }\n              put_g(x, y,\n                    clamp255(int(float(br) * tone + float(tr) + spec * 210.0)),\n                    clamp255(int(float(bg) * tone + float(tg) + spec * 215.0)),\n                    clamp255(int(float(bb) * tone + float(tb) + spec * 225.0)))\n            }\n          }\n        }\n      }\n      x = x + 1\n    }\n    y = y + 1\n  }\n}\n\ntest \"the writer emits only the two line forms\" {\n  var vs: [V3] = []\n  push(vs, v3(0.0, 0.0, 0.0))\n  push(vs, v3(1.0, 0.0, 0.0))\n  push(vs, v3(1.0, 1.0, 0.0))\n  var fs: [[int]] = []\n  push(fs, [1, 2, 3])\n  let m: Mesh = Mesh { verts: vs, faces: fs, mats: [], face_mat: [] }\n  let text: str = obj_text(m)\n  assert(substr(text, 0, 2) == \"v \", \"the first line is not a vertex\")\n  assert(substr(text, len(text) - 1, len(text)) == \"\\n\", \"no trailing newline\")\n  var lines: int = 0\n  var i: int = 0\n  while i < len(text) {\n    if substr(text, i, i + 1) == \"\\n\" { lines = lines + 1 }\n    i = i + 1\n  }\n  assert(lines == 4, \"expected 3 vertex lines and 1 face line\")\n}\n\ntest \"the primitives match their descriptions\" {\n  let b: Part = box(1.0, 1.0, 1.0)\n  assert(len(b.verts) == 8, \"a box is a cube of 8 points\")\n  assert(len(b.faces) == 6, \"a box has 6 faces\")\n  let bl: Part = blade(0.1, 0.02, 1.0, 0.02)\n  assert(len(bl.verts) == 13, \"a blade is 2 wide + 2 narrow + tip + 2 ridge, front and back\")\n  assert(len(bl.faces) == 14, \"a blade is 4 planes a side plus 6 rim faces\")\n  let cy: Part = cylinder(0.1, 0.0, -0.3, 16)\n  assert(len(cy.verts) == 34, \"a cylinder is two circles of 16 plus two centres\")\n  let sp: Part = sphere(0.1, 0.0, 12, 7)\n  assert(len(sp.verts) == 86, \"a sphere is 7 circles of 12 plus two poles\")\n}\n\ntest \"assembly adds the offset of each part\" {\n  var ps: [Part] = []\n  push(ps, box(0.1, 0.1, 0.1))\n  push(ps, box(0.2, 0.2, 0.2))\n  let a: Assembly = assemble(ps)\n  assert(len(a.mesh.verts) == 16, \"two boxes are 16 points\")\n  assert(a.first[0] == 1, \"the first part starts at point 1\")\n  assert(a.first[1] == 9, \"the second part starts at point 9\")\n  let f: [int] = a.mesh.faces[6]\n  assert(f[0] == 9, \"the second part's first face starts at point 9\")\n}\n\ntest \"a written model reads back clean\" {\n  var ps: [Part] = []\n  push(ps, blade(0.1, 0.02, 1.0, 0.02))\n  push(ps, box(0.1, 0.02, 0.02))\n  let a: Assembly = assemble(ps)\n  let path: str = \"/tmp/avelrik_roundtrip.obj\"\n  assert(obj_write(path, a.mesh), \"could not write the test model\")\n  let m: Mesh = obj_parse(obj_text(a.mesh))\n  let c: Check = check_mesh(m)\n  assert(check_passes(c), \"the file read back fails its check\")\n  assert(c.vertices == 21, \"21 points expected back\")\n  assert(c.faces == 20, \"20 faces expected back\")\n}\n\n# ---------------------------------------------------------------------------\n# joining two parts into one, and turning a part about an axis\n# ---------------------------------------------------------------------------\nfn join(a: Part, b: Part) -> Part {\n  var vs: [V3] = []\n  for v in a.verts { push(vs, v) }\n  for v in b.verts { push(vs, v) }\n  let off: int = len(a.verts)\n  var fs: [[int]] = []\n  for f in a.faces {\n    var g: [int] = []\n    for i in f { push(g, i) }\n    push(fs, g)\n  }\n  for f in b.faces {\n    var g: [int] = []\n    for i in f { push(g, i + off) }\n    push(fs, g)\n  }\n    # materials travel with the faces: b's slots move up by however many a brought,\n  # and -1 stays -1, because a face nobody painted must keep drawing the way the\n  # caller asked rather than acquiring a default material of its own\n  let am: [Material] = part_mats(a)\n  let bm: [Material] = part_mats(b)\n  let asl: [int] = part_face_slots(a)\n  let bsl: [int] = part_face_slots(b)\n  var ms: [Material] = []\n  for m in am { push(ms, m) }\n  for m in bm { push(ms, m) }\n  let offm: int = len(am)\n  var fm: [int] = []\n  for sl in asl { push(fm, sl) }\n  for sl in bsl {\n    if sl < 0 { push(fm, -1) } else { push(fm, sl + offm) }\n  }\n  var firstm: Material = default_mat()\n  if len(ms) > 0 { firstm = ms[0] }\n  return Part { name: a.name, verts: vs, faces: fs, mat: firstm, mats: ms, face_mat: fm }\n}\n\n# ---------------------------------------------------------------------------\n# turning a part about any axis, and about any point. The three spin_ helpers\n# cover the world axes; a quaternion covers the rest, and it is plain float\n# maths with no matrix and no trig beyond one sin and one cos per turn, so all\n# three backends compute the same numbers.\n# ---------------------------------------------------------------------------\nstruct Quat { x: float, y: float, z: float, w: float }\n\nfn quat_id() -> Quat { return Quat { x: 0.0, y: 0.0, z: 0.0, w: 1.0 } }\n\n# a turn of deg degrees about axis, normalised so the quaternion has length 1.\n# A zero axis is not a turn, so it gives the identity instead of a division.\nfn quat_axis(axis: V3, deg: float) -> Quat {\n  let l: float = sqrt(axis.x * axis.x + axis.y * axis.y + axis.z * axis.z)\n  if l < 0.0000001 { return quat_id() }\n  let h: float = deg * 0.5 * D2R\n  let s: float = sin(h) / l\n  return Quat { x: axis.x * s, y: axis.y * s, z: axis.z * s, w: cos(h) }\n}\n\nfn quat_len(q: Quat) -> float {\n  return sqrt(q.x * q.x + q.y * q.y + q.z * q.z + q.w * q.w)\n}\n\nfn quat_norm(q: Quat) -> Quat {\n  let l: float = quat_len(q)\n  if l < 0.0000001 { return quat_id() }\n  return Quat { x: q.x / l, y: q.y / l, z: q.z / l, w: q.w / l }\n}\n\n# a then b, as one turn\nfn quat_mul(a: Quat, b: Quat) -> Quat {\n  return Quat {\n    x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,\n    y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,\n    z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,\n    w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,\n  }\n}\n\n# v turned by q, without building a matrix: v + 2 * u x (u x v + w * v)\nfn quat_rotate(q: Quat, v: V3) -> V3 {\n  # t = u x v + w * v, then v + 2 * (u x t)\n  let tx: float = q.y * v.z - q.z * v.y + q.w * v.x\n  let ty: float = q.z * v.x - q.x * v.z + q.w * v.y\n  let tz: float = q.x * v.y - q.y * v.x + q.w * v.z\n  return v3(\n    v.x + 2.0 * (q.y * tz - q.z * ty),\n    v.y + 2.0 * (q.z * tx - q.x * tz),\n    v.z + 2.0 * (q.x * ty - q.y * tx))\n}\n\nfn rot_part(p: Part, axis: V3, deg: float) -> Part {\n  let q: Quat = quat_axis(axis, deg)\n  var vs: [V3] = []\n  for v in p.verts { push(vs, quat_rotate(q, v)) }\n  var fs: [[int]] = []\n  for f in p.faces {\n    var g: [int] = []\n    for i in f { push(g, i) }\n    push(fs, g)\n  }\n  return Part { name: p.name, verts: vs, faces: fs, mat: p.mat, mats: p.mats, face_mat: p.face_mat }\n}\n\n# the same turn, but about a point instead of the origin: take the point to the\n# origin, turn, and put it back\nfn rot_part_about(p: Part, axis: V3, deg: float, about: V3) -> Part {\n  let q: Quat = quat_axis(axis, deg)\n  var vs: [V3] = []\n  for v in p.verts {\n    let d: V3 = v3(v.x - about.x, v.y - about.y, v.z - about.z)\n    let r: V3 = quat_rotate(q, d)\n    push(vs, v3(r.x + about.x, r.y + about.y, r.z + about.z))\n  }\n  var fs: [[int]] = []\n  for f in p.faces {\n    var g: [int] = []\n    for i in f { push(g, i) }\n    push(fs, g)\n  }\n  return Part { name: p.name, verts: vs, faces: fs, mat: p.mat, mats: p.mats, face_mat: p.face_mat }\n}\n\nfn spin_x(p: Part, deg: float) -> Part {\n  let a: float = deg * D2R\n  let c: float = cos(a)\n  let s: float = sin(a)\n  var vs: [V3] = []\n  for v in p.verts { push(vs, v3(v.x, v.y * c - v.z * s, v.y * s + v.z * c)) }\n  var fs: [[int]] = []\n  for f in p.faces {\n    var g: [int] = []\n    for i in f { push(g, i) }\n    push(fs, g)\n  }\n  return Part { name: p.name, verts: vs, faces: fs, mat: p.mat, mats: p.mats, face_mat: p.face_mat }\n}\n\nfn spin_z(p: Part, deg: float) -> Part {\n  let a: float = deg * D2R\n  let c: float = cos(a)\n  let s: float = sin(a)\n  var vs: [V3] = []\n  for v in p.verts { push(vs, v3(v.x * c - v.y * s, v.x * s + v.y * c, v.z)) }\n  var fs: [[int]] = []\n  for f in p.faces {\n    var g: [int] = []\n    for i in f { push(g, i) }\n    push(fs, g)\n  }\n  return Part { name: p.name, verts: vs, faces: fs, mat: p.mat, mats: p.mats, face_mat: p.face_mat }\n}\n\n# draw one part in its own colour: a part is already a mesh, so this is the\n# same z-buffered shaded draw with the part's own base colour\nfn draw_part(p: Part, cam: Cam, focal: float, key: V3, fill: V3,\n             base_r: int, base_g: int, base_b: int, tint: [int], shine: float) {\n  let m: Mesh = Mesh { verts: p.verts, faces: p.faces, mats: [], face_mat: [] }\n  draw_model(m, cam, focal, key, fill, base_r, base_g, base_b, tint, shine)\n}\n\n# ---------------------------------------------------------------------------\n# the skeleton: joints, a parent for each joint, a bind pose, and the model's\n# points bound to joints, so the mesh deforms when the skeleton moves.\n# A joint is a name, a parent (-1 for the root), and a bind position. A pose is\n# three angles per joint. rig_solve() walks the chain parents-first; deform()\n# turns each bound point about its own joint.\n# ---------------------------------------------------------------------------\nstruct Rig {\n  names: [str],\n  parent: [int],\n  bx: [float], by: [float], bz: [float],\n  ax: [float], ay: [float], az: [float],\n}\n\nfn rig_new() -> Rig {\n  return Rig {\n    names: [], parent: [], bx: [], by: [], bz: [], ax: [], ay: [], az: []\n  }\n}\n\nfn rig_add(r: Rig, name: str, parent: int, x: float, y: float, z: float) -> int {\n  var names: [str] = r.names\n  var parents: [int] = r.parent\n  var bx: [float] = r.bx\n  var by: [float] = r.by\n  var bz: [float] = r.bz\n  var ax: [float] = r.ax\n  var ay: [float] = r.ay\n  var az: [float] = r.az\n  push(names, name)\n  push(parents, parent)\n  push(bx, x)\n  push(by, y)\n  push(bz, z)\n  push(ax, 0.0)\n  push(ay, 0.0)\n  push(az, 0.0)\n  r.names = names\n  r.parent = parents\n  r.bx = bx\n  r.by = by\n  r.bz = bz\n  r.ax = ax\n  r.ay = ay\n  r.az = az\n  return len(r.names) - 1\n}\n\nfn rig_set(r: Rig, j: int, rx: float, ry: float, rz: float) {\n  var ax: [float] = r.ax\n  var ay: [float] = r.ay\n  var az: [float] = r.az\n  ax[j] = rx\n  ay[j] = ry\n  az[j] = rz\n  r.ax = ax\n  r.ay = ay\n  r.az = az\n}\n\nfn rig_clear(r: Rig) {\n  var j: int = 0\n  var ax: [float] = r.ax\n  var ay: [float] = r.ay\n  var az: [float] = r.az\n  while j < len(r.names) {\n    ax[j] = 0.0\n    ay[j] = 0.0\n    az[j] = 0.0\n    j = j + 1\n  }\n  r.ax = ax\n  r.ay = ay\n  r.az = az\n}\n\nfn rig_index(r: Rig, name: str) -> int {\n  var i: int = 0\n  while i < len(r.names) {\n    if r.names[i] == name { return i }\n    i = i + 1\n  }\n  return -1\n}\n\n# a 3x3 rotation, row major, from three angles in degrees (Rz * Ry * Rx)\nfn euler_mat(rx: float, ry: float, rz: float) -> [float] {\n  let a: float = rx * D2R\n  let b: float = ry * D2R\n  let c: float = rz * D2R\n  let sa: float = sin(a)\n  let ca: float = cos(a)\n  let sb: float = sin(b)\n  let cb: float = cos(b)\n  let sc: float = sin(c)\n  let cc: float = cos(c)\n  var m: [float] = []\n  push(m, cb * cc)\n  push(m, cc * sa * sb - ca * sc)\n  push(m, ca * cc * sb + sa * sc)\n  push(m, cb * sc)\n  push(m, ca * cc + sa * sb * sc)\n  push(m, -cc * sa + ca * sb * sc)\n  push(m, -sb)\n  push(m, cb * sa)\n  push(m, ca * cb)\n  return m\n}\n\nfn mat_mul(a: [float], b: [float]) -> [float] {\n  var m: [float] = []\n  var i: int = 0\n  while i < 3 {\n    var j: int = 0\n    while j < 3 {\n      push(m, a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j])\n      j = j + 1\n    }\n    i = i + 1\n  }\n  return m\n}\n\nstruct Skeleton {\n  tx: [float], ty: [float], tz: [float],\n  bx: [float], by: [float], bz: [float],   # the bind position of each joint\n  m: [float],          # nine numbers per joint\n}\n\nfn rig_solve(r: Rig) -> Skeleton {\n  var tx: [float] = []\n  var ty: [float] = []\n  var tz: [float] = []\n  var m: [float] = []\n  var j: int = 0\n  while j < len(r.names) {\n    let local: [float] = euler_mat(r.ax[j], r.ay[j], r.az[j])\n    let p: int = r.parent[j]\n    if p < 0 {\n      push(tx, r.bx[j])\n      push(ty, r.by[j])\n      push(tz, r.bz[j])\n      var k: int = 0\n      while k < 9 { push(m, local[k]); k = k + 1 }\n    } else {\n      # the joint's bind offset from its parent, carried by the parent's rotation\n      let ox: float = r.bx[j] - r.bx[p]\n      let oy: float = r.by[j] - r.by[p]\n      let oz: float = r.bz[j] - r.bz[p]\n      let q: int = p * 9\n      let wx: float = m[q] * ox + m[q + 1] * oy + m[q + 2] * oz\n      let wy: float = m[q + 3] * ox + m[q + 4] * oy + m[q + 5] * oz\n      let wz: float = m[q + 6] * ox + m[q + 7] * oy + m[q + 8] * oz\n      push(tx, tx[p] + wx)\n      push(ty, ty[p] + wy)\n      push(tz, tz[p] + wz)\n      var pm: [float] = []\n      var k: int = 0\n      while k < 9 { push(pm, m[q + k]); k = k + 1 }\n      let wm: [float] = mat_mul(pm, local)\n      k = 0\n      while k < 9 { push(m, wm[k]); k = k + 1 }\n    }\n    j = j + 1\n  }\n  var bx: [float] = []\n  var by: [float] = []\n  var bz: [float] = []\n  j = 0\n  while j < len(r.names) {\n    push(bx, r.bx[j])\n    push(by, r.by[j])\n    push(bz, r.bz[j])\n    j = j + 1\n  }\n  return Skeleton { tx: tx, ty: ty, tz: tz, bx: bx, by: by, bz: bz, m: m }\n}\n\n# one vertex list per part, one joint per part: the bind list says which joint\n# each point belongs to, in the same order the points were assembled\nfn bind_parts(parts: [Part], joints: [int]) -> [int] {\n  var bind: [int] = []\n  var pi: int = 0\n  while pi < len(parts) {\n    var k: int = 0\n    while k < len(parts[pi].verts) {\n      push(bind, joints[pi])\n      k = k + 1\n    }\n    pi = pi + 1\n  }\n  return bind\n}\n\nfn deform(m: Mesh, bind: [int], sk: Skeleton) -> Mesh {\n  var vs: [V3] = []\n  var i: int = 0\n  while i < len(m.verts) {\n    let j: int = bind[i]\n    let v: V3 = m.verts[i]\n    let q: int = j * 9\n    # turn the point about its joint: take the joint's bind position off, spin,\n    # then put the joint back where the skeleton says it is now\n    let ox: float = v.x - sk.bx[j]\n    let oy: float = v.y - sk.by[j]\n    let oz: float = v.z - sk.bz[j]\n    push(vs, v3(\n      sk.tx[j] + sk.m[q] * ox + sk.m[q + 1] * oy + sk.m[q + 2] * oz,\n      sk.ty[j] + sk.m[q + 3] * ox + sk.m[q + 4] * oy + sk.m[q + 5] * oz,\n      sk.tz[j] + sk.m[q + 6] * ox + sk.m[q + 7] * oy + sk.m[q + 8] * oz))\n    i = i + 1\n  }\n  var fs: [[int]] = []\n  for f in m.faces {\n    var g: [int] = []\n    for k2 in f { push(g, k2) }\n    push(fs, g)\n  }\n  return Mesh { verts: vs, faces: fs, mats: [], face_mat: [] }\n}\n\n# ---------------------------------------------------------------------------\n# a PNG made by the program itself\n# ---------------------------------------------------------------------------\n# The image encoder is here, in the language, not in a native call: a frame\n# drawn in the playground downloads the same way a frame drawn by an installed\n# build does. The compression is the simplest one a PNG allows (stored\n# deflate blocks), so the bytes are bigger than the native encoder's and just\n# as valid.\nvar CRC_TABLE: [int] = []\n\nfn crc_table() -> [int] {\n  if len(CRC_TABLE) == 0 {\n    var table: [int] = CRC_TABLE\n    var n: int = 0\n    while n < 256 {\n      var c: int = n\n      var k: int = 0\n      while k < 8 {\n        if band(c, 1) == 1 {\n          c = bxor(3988292384, shr(c, 1))\n        } else {\n          c = shr(c, 1)\n        }\n        k = k + 1\n      }\n      push(table, c)\n      n = n + 1\n    }\n    CRC_TABLE = table\n  }\n  return CRC_TABLE\n}\n\nfn crc32(data: [int], from: int, to: int) -> int {\n  let t: [int] = crc_table()\n  var c: int = 4294967295\n  var i: int = from\n  while i < to {\n    c = bxor(t[band(bxor(c, data[i]), 255)], shr(c, 8))\n    i = i + 1\n  }\n  return bxor(c, 4294967295)\n}\n\nfn adler32(data: [int], from: int, to: int) -> int {\n  var a: int = 1\n  var b: int = 0\n  var i: int = from\n  while i < to {\n    a = (a + band(data[i], 255)) % 65521\n    b = (b + a) % 65521\n    i = i + 1\n  }\n  return bor(shl(b, 16), a)\n}\n\n# one number, biggest byte first: a PNG header is all big-endian\n#\n# These four helpers hand the array back instead of only pushing into it. On the\n# native and JS targets an array argument is a pointer, so a push inside a\n# function is visible to the caller either way; on wasm an array is a pointer to\n# [length][capacity][elements] and a push that runs out of capacity reallocates,\n# which rebinds only the callee's copy. Returning the array and assigning it at\n# the call site is what makes the same code correct on all three targets.\nfn put_be(out: [int], v: int, n: int) -> [int] {\n  var k: int = n - 1\n  while k >= 0 {\n    push(out, band(shr(v, k * 8), 255))\n    k = k - 1\n  }\n  return out\n}\n\nfn put_bytes(out: [int], more: [int]) -> [int] {\n  var i: int = 0\n  while i < len(more) {\n    push(out, more[i])\n    i = i + 1\n  }\n  return out\n}\n\n# a PNG chunk: length, the four-letter name, the data, then the CRC of both\nfn png_chunk(out0: [int], kind: [int], data: [int]) -> [int] {\n  var out: [int] = out0\n  out = put_be(out, len(data), 4)\n  let start: int = len(out)\n  out = put_bytes(out, kind)\n  out = put_bytes(out, data)\n  out = put_be(out, crc32(out, start, len(out)), 4)\n  return out\n}\n\n# the picture as PNG wants it: every row is a filter byte then the pixels\nfn png_raw(w: int, h: int, pix: [int]) -> [int] {\n  var out: [int] = []\n  var y: int = 0\n  while y < h {\n    push(out, 0)\n    var x: int = 0\n    while x < w {\n      let i: int = (y * w + x) * 3\n      push(out, clamp255(pix[i]))\n      push(out, clamp255(pix[i + 1]))\n      push(out, clamp255(pix[i + 2]))\n      x = x + 1\n    }\n    y = y + 1\n  }\n  return out\n}\n\n# the zlib wrapper, with the data stored instead of compressed\nfn zlib_store(out0: [int], data: [int]) -> [int] {\n  var out: [int] = out0\n  push(out, 120)\n  push(out, 1)\n  var i: int = 0\n  while i < len(data) {\n    var n: int = 65535\n    if len(data) - i < n { n = len(data) - i }\n    var last: int = 0\n    if i + n >= len(data) { last = 1 }\n    push(out, last)\n    push(out, n % 256)\n    push(out, n / 256)\n    let inv: int = 65535 - n\n    push(out, inv % 256)\n    push(out, inv / 256)\n    var k: int = 0\n    while k < n {\n      push(out, band(data[i + k], 255))\n      k = k + 1\n    }\n    i = i + n\n  }\n  out = put_be(out, adler32(data, 0, len(data)), 4)\n  return out\n}\n\nfn png_bytes(w: int, h: int, pix: [int]) -> [int] {\n  # the picture has to exist before it can be written: without this the\n  # failure is an index error inside this file, which says nothing to the\n  # person who never asked for a canvas\n  assert(len(pix) >= w * h * 3, \"no picture to save: \" + str(len(pix)) + \" pixel numbers for \" + str(w) + \"x\" + str(h) + \", which needs \" + str(w * h * 3) + \". Call paint_studio(w, h) or film_begin(f, i) before save_frame\")\n  var out: [int] = []\n  # the eight bytes that say \"this is a PNG\"\n  push(out, 137)\n  push(out, 80)\n  push(out, 78)\n  push(out, 71)\n  push(out, 13)\n  push(out, 10)\n  push(out, 26)\n  push(out, 10)\n  var ihdr: [int] = []\n  ihdr = put_be(ihdr, w, 4)\n  ihdr = put_be(ihdr, h, 4)\n  push(ihdr, 8)      # eight bits a channel\n  push(ihdr, 2)      # red, green, blue\n  push(ihdr, 0)      # deflate\n  push(ihdr, 0)      # the only filter method there is\n  push(ihdr, 0)      # not interlaced\n  out = png_chunk(out, [73, 72, 68, 82], ihdr)\n  let raw: [int] = png_raw(w, h, pix)\n  var z: [int] = []\n  z = zlib_store(z, raw)\n  out = png_chunk(out, [73, 68, 65, 84], z)\n  out = png_chunk(out, [73, 69, 78, 68], [])\n  return out\n}\n\n# ---------------------------------------------------------------------------\n# handing a file to the person\n# ---------------------------------------------------------------------------\n# These three are the download path: on native the file lands next to the\n# program, in the playground the page saves it. Same call, same bytes.\nfn save_model(path: str, m: Mesh) -> bool { return download_text(path, obj_text(m)) }\nfn save_frame(path: str) -> bool { return download_bytes(path, png_bytes(W, H, px)) }\nfn save_anim(path: str, a: Anim) -> bool { return download_text(path, anim_text(a)) }\n\n# ---------------------------------------------------------------------------\n# an animation file: a skeleton, and the angles of its joints over time\n# ---------------------------------------------------------------------------\n# Plain text, one record a line, so a person can read it and a program can\n# write it:\n#\n#   avelrik-anim 1\n#   name walk\n#   fps 30\n#   frames 48\n#   joint 0 root -1 0.000 0.800 0.000\n#   joint 1 spine 0 0.000 0.960 0.000\n#   key 0 1 0.000 0.000 0.000\n#   key 12 1 2.000 0.000 -5.000\n#\n# `joint <number> <name> <parent> <x> <y> <z>` is the skeleton in its bind\n# pose, the same numbers rig_add takes. `key <frame> <joint> <rx> <ry> <rz>`\n# turns one joint at one frame, in degrees, the same numbers rig_set takes.\n# Between two keys the angle is blended, so a pose can be read at any frame.\nstruct Anim {\n  name: str,\n  fps: int,\n  frames: int,\n  names: [str],\n  parent: [int],\n  bx: [float], by: [float], bz: [float],\n  kf: [int], kj: [int],\n  krx: [float], kry: [float], krz: [float],\n}\n\nfn anim_new(name: str, fps: int, frames: int) -> Anim {\n  var a: Anim = Anim {\n    name: name, fps: fps, frames: frames,\n    names: [], parent: [], bx: [], by: [], bz: [],\n    kf: [], kj: [], krx: [], kry: [], krz: [],\n  }\n  return a\n}\n\nfn anim_add_joint(a: Anim, name: str, parent: int, x: float, y: float, z: float) -> int {\n  var names: [str] = a.names\n  var parents: [int] = a.parent\n  var bx: [float] = a.bx\n  var by: [float] = a.by\n  var bz: [float] = a.bz\n  push(names, name)\n  push(parents, parent)\n  push(bx, x)\n  push(by, y)\n  push(bz, z)\n  a.names = names\n  a.parent = parents\n  a.bx = bx\n  a.by = by\n  a.bz = bz\n  return len(names) - 1\n}\n\n# a skeleton copied out of a rig, so the model and the animation share joints\nfn anim_from_rig(a: Anim, r: Rig) {\n  var j: int = 0\n  while j < len(r.names) {\n    anim_add_joint(a, r.names[j], r.parent[j], r.bx[j], r.by[j], r.bz[j])\n    j = j + 1\n  }\n}\n\nfn anim_key(a: Anim, frame: int, joint: int, rx: float, ry: float, rz: float) {\n  var kf: [int] = a.kf\n  var kj: [int] = a.kj\n  var krx: [float] = a.krx\n  var kry: [float] = a.kry\n  var krz: [float] = a.krz\n  push(kf, frame)\n  push(kj, joint)\n  push(krx, rx)\n  push(kry, ry)\n  push(krz, rz)\n  a.kf = kf\n  a.kj = kj\n  a.krx = krx\n  a.kry = kry\n  a.krz = krz\n}\n\nfn anim_joint_at(a: Anim, joint: int, frame: float) -> [float] {\n  var pf: int = -1\n  var nf: int = -1\n  var prx: float = 0.0\n  var pry: float = 0.0\n  var prz: float = 0.0\n  var nrx: float = 0.0\n  var nry: float = 0.0\n  var nrz: float = 0.0\n  var i: int = 0\n  while i < len(a.kf) {\n    if a.kj[i] == joint {\n      if float(a.kf[i]) <= frame and a.kf[i] > pf {\n        pf = a.kf[i]\n        prx = a.krx[i]\n        pry = a.kry[i]\n        prz = a.krz[i]\n      }\n      if float(a.kf[i]) > frame and (nf < 0 or a.kf[i] < nf) {\n        nf = a.kf[i]\n        nrx = a.krx[i]\n        nry = a.kry[i]\n        nrz = a.krz[i]\n      }\n    }\n    i = i + 1\n  }\n  var out: [float] = [prx, pry, prz]\n  if pf < 0 or nf < 0 { return out }\n  let span: float = float(nf - pf)\n  if span < 0.0001 { return out }\n  let t: float = (frame - float(pf)) / span\n  out[0] = prx + (nrx - prx) * t\n  out[1] = pry + (nry - pry) * t\n  out[2] = prz + (nrz - prz) * t\n  return out\n}\n\n# the pose at a frame: the skeleton with every joint turned to where the keys\n# say it is at that moment\nfn anim_pose(a: Anim, frame: float) -> Skeleton {\n  var r: Rig = rig_new()\n  var j: int = 0\n  while j < len(a.names) {\n    rig_add(r, a.names[j], a.parent[j], a.bx[j], a.by[j], a.bz[j])\n    j = j + 1\n  }\n  j = 0\n  while j < len(a.names) {\n    let ang: [float] = anim_joint_at(a, j, frame)\n    rig_set(r, j, ang[0], ang[1], ang[2])\n    j = j + 1\n  }\n  return rig_solve(r)\n}\n\nfn anim_text(a: Anim) -> str {\n  var s: str = \"avelrik-anim 1\\n\"\n  s = s + \"name \" + a.name + \"\\n\"\n  s = s + \"fps \" + str(a.fps) + \"\\n\"\n  s = s + \"frames \" + str(a.frames) + \"\\n\"\n  var j: int = 0\n  while j < len(a.names) {\n    s = s + \"joint \" + str(j) + \" \" + a.names[j] + \" \" + str(a.parent[j]) + \" \"\n    s = s + fmt(a.bx[j], 4) + \" \" + fmt(a.by[j], 4) + \" \" + fmt(a.bz[j], 4) + \"\\n\"\n    j = j + 1\n  }\n  var k: int = 0\n  while k < len(a.kf) {\n    s = s + \"key \" + str(a.kf[k]) + \" \" + str(a.kj[k]) + \" \"\n    s = s + fmt(a.krx[k], 3) + \" \" + fmt(a.kry[k], 3) + \" \" + fmt(a.krz[k], 3) + \"\\n\"\n    k = k + 1\n  }\n  return s\n}\n\n# split() is one pass over the string. The old body walked it one character at\n# a time with substr(), and substr() counts code points from the start of the\n# string on every call, so parsing a file was quadratic in its size.\nfn words(s: str) -> [str] {\n  var out: [str] = []\n  for w in split(s, \" \") {\n    if len(w) > 0 { push(out, w) }\n  }\n  return out\n}\n\nfn lines(s: str) -> [str] { return split(s, \"\\n\") }\n\n# reading the file back: the same skeleton and keys the writer had\nfn anim_parse(text: str) -> Anim {\n  var a: Anim = anim_new(\"\", 30, 0)\n  for line in lines(text) {\n    let w: [str] = words(line)\n    if len(w) == 0 { continue }\n    if w[0] == \"name\" and len(w) > 1 { a.name = w[1] }\n    if w[0] == \"fps\" and len(w) > 1 { a.fps = int(w[1]) }\n    if w[0] == \"frames\" and len(w) > 1 { a.frames = int(w[1]) }\n    if w[0] == \"joint\" and len(w) >= 7 {\n      let idx: int = int(w[1])\n      var names: [str] = a.names\n      var parents: [int] = a.parent\n      var bx: [float] = a.bx\n      var by: [float] = a.by\n      var bz: [float] = a.bz\n      # keep the joint numbers in order even if a file lists them out of order\n      while len(names) < idx {\n        push(names, \"\")\n        push(parents, -1)\n        push(bx, 0.0)\n        push(by, 0.0)\n        push(bz, 0.0)\n      }\n      push(names, w[2])\n      push(parents, int(w[3]))\n      push(bx, float(w[4]))\n      push(by, float(w[5]))\n      push(bz, float(w[6]))\n      a.names = names\n      a.parent = parents\n      a.bx = bx\n      a.by = by\n      a.bz = bz\n    }\n    if w[0] == \"key\" and len(w) >= 6 {\n      anim_key(a, int(w[1]), int(w[2]), float(w[3]), float(w[4]), float(w[5]))\n    }\n  }\n  return a\n}\n\n# ---------------------------------------------------------------------------\n# the polygon budget: a target face count, and the detail that fits under it\n# ---------------------------------------------------------------------------\n# A model is described as a list of specs, each one a primitive and where it\n# goes. build_specs picks the finest tessellation (4) that keeps the whole\n# model at or under the target, and reports what it settled on, so a program\n# can say \"keep this under 400 faces\" and then print target against actual.\nstruct Spec {\n  kind: str,\n  a: float, b: float, c: float, d: float,\n  x: float, y: float, z: float,\n  seg: int,\n}\n\nstruct Built {\n  asm: Assembly,\n  level: int,\n  target: int,\n}\n\nfn spec_box(w: float, h: float, d: float, x: float, y: float, z: float) -> Spec {\n  var s: Spec = Spec { kind: \"box\", a: w, b: h, c: d, d: 0.0, x: x, y: y, z: z, seg: 4 }\n  return s\n}\n\nfn spec_cyl(r: float, y_top: float, y_bot: float, seg: int, x: float, y: float, z: float) -> Spec {\n  var s: Spec = Spec { kind: \"cyl\", a: r, b: y_top, c: y_bot, d: 0.0, x: x, y: y, z: z, seg: seg }\n  return s\n}\n\nfn spec_sphere(r: float, seg: int, rings: int, x: float, y: float, z: float) -> Spec {\n  var s: Spec = Spec { kind: \"sphere\", a: r, b: float(rings), c: 0.0, d: 0.0, x: x, y: y, z: z, seg: seg }\n  return s\n}\n\nfn spec_blade(wide: float, narrow: float, length: float, thick: float, x: float, y: float, z: float) -> Spec {\n  var s: Spec = Spec { kind: \"blade\", a: wide, b: narrow, c: length, d: thick, x: x, y: y, z: z, seg: 4 }\n  return s\n}\n\n# how many cuts a level asks for: level 4 is the full detail the spec was\n# written with, 1 is the coarsest shape that still reads as the same thing\nfn level_seg(base: int, level: int) -> int {\n  var n: int = base * level / 4\n  if n < 4 { n = 4 }\n  return n\n}\n\nfn spec_part(s: Spec, level: int) -> Part {\n  if s.kind == \"box\" { return move_part(box(s.a, s.b, s.c), s.x, s.y, s.z) }\n  if s.kind == \"cyl\" { return move_part(cylinder(s.a, s.b, s.c, level_seg(s.seg, level)), s.x, s.y, s.z) }\n  if s.kind == \"sphere\" {\n    var rings: int = int(s.b) * level / 4\n    if rings < 3 { rings = 3 }\n    return move_part(sphere(s.a, 0.0, level_seg(s.seg, level), rings), s.x, s.y, s.z)\n  }\n  return move_part(blade(s.a, s.b, s.c, s.d), s.x, s.y, s.z)\n}\n\nfn spec_faces(s: Spec, level: int) -> int {\n  return len(spec_part(s, level).faces)\n}\n\nfn model_faces(specs: [Spec], level: int) -> int {\n  var n: int = 0\n  var i: int = 0\n  while i < len(specs) {\n    n = n + spec_faces(specs[i], level)\n    i = i + 1\n  }\n  return n\n}\n\nfn build_specs(specs: [Spec], target: int) -> Built {\n  var level: int = 4\n  var fits: bool = false\n  while level >= 1 {\n    if model_faces(specs, level) <= target {\n      fits = true\n      break\n    }\n    level = level - 1\n  }\n  if not fits { level = 1 }\n  var parts: [Part] = []\n  var i: int = 0\n  while i < len(specs) {\n    push(parts, spec_part(specs[i], level))\n    i = i + 1\n  }\n  var b: Built = Built { asm: assemble(parts), level: level, target: target }\n  return b\n}\n\nfn budget_report(b: Built) -> str {\n  return \"target \" + str(b.target) + \" faces, actual \" + str(len(b.asm.mesh.faces)) + \" faces at detail \" + str(b.level) + \" of 4\"\n}\n\ntest \"a joined part keeps both materials, face by face\" {\n  # The fault this test was written against, and its inversion. join() used to\n  # return Part { ... mat: default_mat() }, so a red box joined to a green box\n  # came back as one grey part, 150,150,150, over a mesh of 0 materials and 12\n  # faces at face_mat -1: both colours lost, not just the second. The test\n  # asserted that loss so the fix could not land without changing what the test\n  # measures. It is now inverted rather than deleted, which is the point: the\n  # same twelve faces must come back six red and six green.\n  let red: Part = Part { name: \"body\", verts: box(0.4, 0.4, 0.4).verts, faces: box(0.4, 0.4, 0.4).faces, mat: mat_rgb(200, 40, 40) }\n  let green: Part = Part { name: \"leaf\", verts: box(0.2, 0.2, 0.2).verts, faces: box(0.2, 0.2, 0.2).faces, mat: mat_rgb(40, 180, 60) }\n  let j: Part = join(red, green)\n  assert(len(j.faces) == 12, \"a join of two boxes is twelve faces\")\n  assert(len(j.mats) == 2, \"and it carries both materials, not one\")\n  assert(len(j.face_mat) == 12, \"with one material index per face\")\n  var ps: [Part] = []\n  push(ps, j)\n  let a: Assembly = assemble(ps)\n  assert(len(a.mesh.mats) == 2, \"the assembled mesh has both materials\")\n  assert(len(a.mesh.face_mat) == 12, \"and one slot per face\")\n  var redn: int = 0\n  var greenn: int = 0\n  var k: int = 0\n  while k < len(a.mesh.face_mat) {\n    let slot: int = a.mesh.face_mat[k]\n    assert(slot >= 0 and slot < len(a.mesh.mats), \"every face points at a real material, never at nothing\")\n    let mm: Material = a.mesh.mats[slot]\n    if mm.r == 200 and mm.g == 40 { redn = redn + 1 }\n    if mm.r == 40 and mm.g == 180 { greenn = greenn + 1 }\n    k = k + 1\n  }\n  assert(redn == 6 and greenn == 6, \"six faces red and six green, in that order: \" + str(redn) + \" and \" + str(greenn))\n}\n\ntest \"a box keeps its corners sharp when smoothed\" {\n  var ps: [Part] = []\n  push(ps, box(0.5, 0.5, 0.5))\n  let m: Mesh = assemble(ps).mesh\n  let s: Smooth = smooth(m, 45.0)\n  assert(len(s.verts) == 24, \"a box smooths to 24 corner normals, not 8 shared ones\")\n  assert(len(s.faces) == 6, \"and keeps its six faces\")\n  var axis: int = 0\n  for n in s.nrm {\n    if max(abs(n.x), max(abs(n.y), abs(n.z))) > 0.99 { axis = axis + 1 }\n  }\n  assert(axis == 24, \"every box normal still points straight down an axis\")\n}\n\ntest \"a sphere smooths without splitting a single point\" {\n  var ps: [Part] = []\n  push(ps, sphere(1.0, 0.0, 12, 6))\n  let m: Mesh = assemble(ps).mesh\n  let s: Smooth = smooth(m, 60.0)\n  assert(len(s.verts) == len(m.verts), \"a sphere needs no new points\")\n}\n\ntest \"position-keyed smoothing welds a triangle soup and keeps its points\" {\n  var ps: [Part] = []\n  push(ps, sphere(1.0, 0.0, 12, 6))\n  let welded: Mesh = assemble(ps).mesh\n  let sp: Mesh = soup(welded)\n  var corners: int = 0\n  for f in sp.faces { corners = corners + len(f) }\n  assert(len(sp.verts) == corners, \"a soup carries one point per face corner\")\n  let plain: Smooth = smooth(sp, 60.0)\n  let bypos: Smooth = smooth_pos(sp, 60.0, false)\n  assert(len(bypos.verts) == len(sp.verts), \"position-keyed smoothing adds no points\")\n  assert(len(bypos.nrm) == len(sp.verts), \"and writes one normal per point\")\n  assert(len(bypos.faces) == len(sp.faces), \"and keeps every face\")\n  var same: int = 1\n  var i: int = 0\n  while i < len(sp.faces) {\n    var k: int = 0\n    while k < len(sp.faces[i]) {\n      if bypos.faces[i][k] != sp.faces[i][k] { same = 0 }\n      k = k + 1\n    }\n    i = i + 1\n  }\n  assert(same == 1, \"every face keeps the point numbers it came in with\")\n  var moved: int = 0\n  var j: int = 0\n  while j < len(bypos.nrm) {\n    if dot3(bypos.nrm[j], plain.nrm[j]) < 0.999 { moved = moved + 1 }\n    j = j + 1\n  }\n  assert(moved > len(bypos.nrm) / 2, \"position-keyed normals move on a soup, where index-keyed ones cannot\")\n}\n\ntest \"a soup box keeps its hard edges when smoothed by position\" {\n  var ps: [Part] = []\n  push(ps, box(0.5, 0.5, 0.5))\n  let sp: Mesh = soup(assemble(ps).mesh)\n  let s: Smooth = smooth_pos(sp, 45.0, false)\n  var axis: int = 0\n  for n in s.nrm {\n    if max(abs(n.x), max(abs(n.y), abs(n.z))) > 0.99 { axis = axis + 1 }\n  }\n  assert(axis == len(s.nrm), \"every corner of a soup box still points straight down an axis\")\n}\n\ntest \"a welded crease is a failure unless the caller accepts the rounding\" {\n  var ps: [Part] = []\n  push(ps, box(0.5, 0.5, 0.5))\n  let welded: Mesh = assemble(ps).mesh\n  let r: PosRep = pos_report(welded, 45.0)\n  assert(r.unrepresentable == 8, \"this box is the case the guard exists for\")\n  # accepted on purpose, the edge rounds: one normal serves both sides, so it is\n  # the average of every face at the corner and no normal points down an axis\n  let s: Smooth = smooth_pos(welded, 45.0, true)\n  var axis: int = 0\n  for n in s.nrm {\n    if max(abs(n.x), max(abs(n.y), abs(n.z))) > 0.99 { axis = axis + 1 }\n  }\n  assert(axis == 0, \"with rounding accepted the box comes back rounded, which is what the flag means\")\n  assert(len(s.verts) == len(welded.verts), \"and still adds no points\")\n}\n\ntest \"the position report counts the creases one point cannot carry\" {\n  var ps: [Part] = []\n  push(ps, box(0.5, 0.5, 0.5))\n  let welded: Mesh = assemble(ps).mesh\n  let rw: PosRep = pos_report(welded, 45.0)\n  assert(rw.points == 8 and rw.positions == 8, \"a welded box is eight points in eight places\")\n  assert(rw.shared == 0, \"and not one of its places holds two points\")\n  assert(rw.unrepresentable == 8, \"and all eight are creases one normal cannot carry\")\n  let rs: PosRep = pos_report(soup(welded), 45.0)\n  assert(rs.points == 24 and rs.positions == 8, \"the soup is 24 points in the same eight places\")\n  assert(rs.shared == 8, \"every one of those places now holds several points\")\n  assert(rs.unrepresentable == 0, \"and every corner can keep its own normal\")\n}\n\ntest \"materials survive a weld and a turn\" {\n  # a per-face material is only worth having if it survives the operations that\n  # follow the join, so the same twelve faces are pushed through the two that\n  # rebuild a part's geometry and required to come back with both colours intact\n  let red: Part = Part { name: \"body\", verts: box(0.4, 0.4, 0.4).verts, faces: box(0.4, 0.4, 0.4).faces, mat: mat_rgb(200, 40, 40) }\n  let green: Part = Part { name: \"leaf\", verts: box(0.2, 0.2, 0.2).verts, faces: box(0.2, 0.2, 0.2).faces, mat: mat_rgb(40, 180, 60) }\n  let j: Part = join(red, green)\n  let welded: Part = part_weld(j, 0.0001)\n  let turned: Part = spin_y(j, 35.0)\n  assert(len(welded.mats) == 2 and len(welded.face_mat) == 12, \"a weld keeps both materials and one slot per face\")\n  assert(len(turned.mats) == 2 and len(turned.face_mat) == 12, \"a turn keeps both materials and one slot per face\")\n  var ps: [Part] = []\n  push(ps, welded)\n  let a: Assembly = assemble(ps)\n  var redn: int = 0\n  var greenn: int = 0\n  var k: int = 0\n  while k < len(a.mesh.face_mat) {\n    let slot: int = a.mesh.face_mat[k]\n    if slot >= 0 {\n      let mm: Material = a.mesh.mats[slot]\n      if mm.r == 200 and mm.g == 40 { redn = redn + 1 }\n      if mm.r == 40 and mm.g == 180 { greenn = greenn + 1 }\n    }\n    k = k + 1\n  }\n  assert(redn == 6 and greenn == 6, \"after the weld the mesh still reads six red and six green\")\n}\n\ntest \"subdivision splits every face into four\" {\n  var vs: [V3] = []\n  push(vs, v3(0.0, 0.0, 0.0))\n  push(vs, v3(1.0, 0.0, 0.0))\n  push(vs, v3(0.0, 1.0, 0.0))\n  var fs: [[int]] = []\n  push(fs, [1, 2, 3])\n  let m: Mesh = Mesh { verts: vs, faces: fs, mats: [], face_mat: [] }\n  let d: Mesh = subdivide(m, 1, 0.0)\n  assert(len(d.faces) == 4, \"one triangle becomes four\")\n  assert(len(d.verts) == 6, \"three points and three midpoints\")\n  let d2: Mesh = subdivide(m, 2, 0.0)\n  assert(len(d2.faces) == 16, \"two levels is sixteen faces\")\n}\n\ntest \"a smooth obj carries normals and slash faces\" {\n  var ps: [Part] = []\n  push(ps, box(0.5, 0.5, 0.5))\n  let s: Smooth = smooth(assemble(ps).mesh, 45.0)\n  let t: str = obj_text_smooth(s)\n  let ls: [str] = lines(t)\n  assert(len(ls) == len(s.verts) + len(s.nrm) + len(s.faces) + 1, \"one line per point, normal and face\")\n  assert(substr(ls[len(s.verts)], 0, 2) == \"vn\", \"the normals follow the points\")\n}\n\ntest \"a quaternion turns a point about an axis, and rot_part agrees with spin_y\" {\n  let q: Quat = quat_axis(v3(0.0, 1.0, 0.0), 90.0)\n  let v: V3 = quat_rotate(q, v3(1.0, 0.0, 0.0))\n  assert(abs(v.x) < 0.0001 and abs(v.z + 1.0) < 0.0001, \"x turns to -z about +y\")\n  assert(abs(quat_len(q) - 1.0) < 0.0001, \"a turn of an axis has length 1\")\n  let p: Part = part_new(\"t\", [v3(1.0, 0.0, 0.0), v3(0.0, 1.0, 0.0), v3(0.0, 0.0, 1.0)], [[1, 2, 3]])\n  let a: Part = rot_part(p, v3(0.0, 1.0, 0.0), 90.0)\n  let b: Part = spin_y(p, 90.0)\n  assert(abs(a.verts[0].x - b.verts[0].x) < 0.0001 and abs(a.verts[0].z - b.verts[0].z) < 0.0001, \"rot_part matches spin_y\")\n  assert(abs(a.verts[0].y - 0.0) < 0.0001, \"and leaves y alone\")\n}\n\ntest \"rot_part_about turns about a point and leaves that point where it is\" {\n  let p: Part = part_new(\"t\", [v3(1.0, 0.0, 0.0), v3(2.0, 0.0, 0.0), v3(1.0, 1.0, 0.0)], [[1, 2, 3]])\n  let painted: Part = paint_rgb(p, 200, 30, 30)\n  let r: Part = rot_part_about(painted, v3(0.0, 0.0, 1.0), 90.0, v3(1.0, 0.0, 0.0))\n  assert(abs(r.verts[0].x - 1.0) < 0.0001 and abs(r.verts[0].y) < 0.0001, \"the pivot does not move\")\n  assert(abs(r.verts[1].x - 1.0) < 0.0001 and abs(r.verts[1].y - 1.0) < 0.0001, \"and the other point swings round it\")\n  assert(mat_same(r.mat, painted.mat), \"the material comes through the turn\")\n}\n\ntest \"quat_mul composes two turns into one\" {\n  let a: Quat = quat_axis(v3(0.0, 1.0, 0.0), 90.0)\n  let b: Quat = quat_axis(v3(0.0, 1.0, 0.0), 45.0)\n  let c: Quat = quat_norm(quat_mul(a, b))\n  let d: Quat = quat_axis(v3(0.0, 1.0, 0.0), 135.0)\n  assert(abs(c.w - d.w) < 0.0001 and abs(c.y - d.y) < 0.0001, \"90 then 45 is 135\")\n  assert(abs(quat_len(c) - 1.0) < 0.0001, \"and the result is still a unit turn\")\n}\n\ntest \"a sheet is a closed solid that spans its chord and its span\" {\n  let p: Part = sheet(1.0, 2.0, 0.1, 0.0, 1.0, 3, 8, 6)\n  assert(len(p.verts) == 2 * 9 * 7, \"two sides of a grid\")\n  var bad: int = 0\n  for f in p.faces {\n    if len(f) < 3 { bad = bad + 1 }\n    for i in f { if i < 1 or i > len(p.verts) { bad = bad + 1 } }\n  }\n  assert(bad == 0, \"every face points at a point that exists\")\n  var top: float = 0.0\n  var bottom: float = 0.0\n  var zmin: float = 0.0\n  var zmax: float = 0.0\n  for v in p.verts {\n    if v.y > top { top = v.y }\n    if v.y < bottom { bottom = v.y }\n    if v.z < zmin { zmin = v.z }\n    if v.z > zmax { zmax = v.z }\n  }\n  assert(abs(top - 2.0) < 0.0001, \"the sheet reaches its span\")\n  assert(abs(bottom) < 0.0001, \"and starts at its root\")\n  assert(zmax > 0.0 and zmin < 0.0, \"there is a surface on both sides of the chord\")\n  let painted: Part = paint_rgb(p, 58, 96, 120)\n  assert(not mat_same(painted.mat, p.mat), \"paint gives it its own colour\")\n}\n", "lib/nativefile.avk": "use model\n\n# nativefile.avk - the calls that need a disk.\n#\n# `use model` is portable: it draws, encodes PNG and writes .obj through the\n# download path, so the same program runs in the playground. These three read\n# or write a file directly, which only an installed build can do, so they live\n# in their own module: a program that needs them says `use nativefile`.\n\n# read a .obj from disk, as the text it is\nfn load_obj(path: str) -> Mesh { return obj_parse(file_read(path)) }\n\n# read an animation file from disk\nfn anim_load(path: str) -> Anim { return anim_parse(file_read(path)) }\n\n# the native PNG encoder: the same pixels, compressed, for a long render\nfn frame_png_fast(path: str) -> bool { return image_write(path, W, H, px) }\n", "lib/palette.avk": "use model\n\n# palette.avk - the colours a scanned mesh already carries, turned into a Part.\n#\n# A TRELLIS .obj writes three extra floats on every v line: that point's colour.\n# load_obj drops them, because a Mesh has no per-vertex colour and - see the note\n# at the bottom of this file - never will. This module reads the colours from the\n# same text, groups them into k flat regions, gives each face the region its\n# points agree on, and hands back ONE Part carrying a palette and a slot per face.\n# The whole route from a scan to a painted model lives in this version:\n#\n#   let text: str = file_read(\"boxer.obj\")\n#   let p: Part = palette_part(\"boxer\", text, 6, 14)\n#   let asm: Assembly = assemble([p])\n#   draw_model(asm.mesh, cam, focal, key, fill, 120, 110, 100, no_tint, 0.18)\n#\n# The Part has no mat: every face carries a slot, so the palette is the whole\n# story and there is no colour in the data that no face draws.\n\n# one colour float as 0..255. TRELLIS writes 0..1; a file that writes 0..255 is\n# read as it is, so both kinds of .obj give the same colours back.\nfn col255(s: str) -> int {\n  let v: float = float(s)\n  if v <= 1.0 { return clamp255(int(v * 255.0 + 0.5)) }\n  return clamp255(int(v + 0.5))\n}\n\n# every vertex's colour, 0..255, in the order the v lines appear. A file whose v\n# lines carry three floats has no colours and gives an empty list, which is what\n# palette_part refuses.\nfn obj_cols(text: str) -> [[int]] {\n  var out: [[int]] = []\n  for line in lines(text) {\n    let w: [str] = words(line)\n    # nested rather than `len(w) >= 7 and w[0] == \"v\"`: this was written when the\n    # wasm backend evaluated both sides of `and` and an index guard written with\n    # and was not a guard there. That is fixed (1.3.9 short-circuits on all three\n    # backends, and tests/programs/short_circuit.avk holds it), so the nested form\n    # is now a habit rather than a requirement - kept, because it reads as a guard\n    if len(w) >= 7 {\n      if w[0] == \"v\" { push(out, [col255(w[4]), col255(w[5]), col255(w[6])]) }\n    }\n  }\n  return out\n}\n\n# squared distance between two colours, in integers, so the clustering is exact\n# and gives the same answer on every backend\nfn col_dist2(a: [int], b: [int]) -> int {\n  let dr: int = a[0] - b[0]\n  let dg: int = a[1] - b[1]\n  let db: int = a[2] - b[2]\n  return dr * dr + dg * dg + db * db\n}\n\n# the luminance a palette is reported in order of, darkest first\nfn col_lum(c: [int]) -> int { return (c[0] * 30 + c[1] * 59 + c[2] * 11) / 100 }\n\n# the mean colour of each region, from the vertex colours and their labels\nfn region_means(cols: [[int]], labels: [int], k: int) -> [[int]] {\n  var sr: [int] = []\n  var sg: [int] = []\n  var sb: [int] = []\n  var n: [int] = []\n  var c: int = 0\n  while c < k { push(sr, 0); push(sg, 0); push(sb, 0); push(n, 0); c = c + 1 }\n  var i: int = 0\n  while i < len(cols) {\n    let r: int = labels[i]\n    sr[r] = sr[r] + cols[i][0]\n    sg[r] = sg[r] + cols[i][1]\n    sb[r] = sb[r] + cols[i][2]\n    n[r] = n[r] + 1\n    i = i + 1\n  }\n  var out: [[int]] = []\n  c = 0\n  while c < k {\n    if n[c] > 0 { push(out, [sr[c] / n[c], sg[c] / n[c], sb[c] / n[c]]) }\n    else { push(out, [0, 0, 0]) }\n    c = c + 1\n  }\n  return out\n}\n\n# k flat regions over the vertex colours, one label per vertex.\n#\n# Seeded farthest-first from the darkest colour and then refined by Lloyd\n# iterations in integer arithmetic, so the same file gives the same clusters on\n# every run and every backend and a test can pin the result. No random numbers:\n# a palette that changes between runs is a palette nobody can check.\nfn kmeans_cols(cols: [[int]], k: int, iters: int) -> [int] {\n  var labels: [int] = []\n  if len(cols) == 0 or k <= 0 { return labels }\n  var seeds: [[int]] = []\n  var best: int = 0\n  var bestlum: int = 1000000\n  var i: int = 0\n  while i < len(cols) {\n    let l: int = col_lum(cols[i])\n    if l < bestlum { bestlum = l; best = i }\n    i = i + 1\n  }\n  push(seeds, cols[best])\n  while len(seeds) < k {\n    # the colour whose nearest seed is farthest away\n    var far: int = 0\n    var fard: int = -1\n    i = 0\n    while i < len(cols) {\n      var nd: int = 1000000\n      for s in seeds {\n        let d: int = col_dist2(cols[i], s)\n        if d < nd { nd = d }\n      }\n      if nd > fard { fard = nd; far = i }\n      i = i + 1\n    }\n    push(seeds, cols[far])\n  }\n  i = 0\n  while i < len(cols) { push(labels, 0); i = i + 1 }\n  var it: int = 0\n  while it < iters {\n    i = 0\n    while i < len(cols) {\n      var bi: int = 0\n      var bd: int = 1000000\n      var c: int = 0\n      while c < len(seeds) {\n        let d: int = col_dist2(cols[i], seeds[c])\n        if d < bd { bd = d; bi = c }\n        c = c + 1\n      }\n      labels[i] = bi\n      i = i + 1\n    }\n    let means: [[int]] = region_means(cols, labels, k)\n    var c2: int = 0\n    while c2 < len(seeds) { seeds[c2] = means[c2]; c2 = c2 + 1 }\n    it = it + 1\n  }\n  return labels\n}\n\n# the region each face belongs to: the label most of its points agree on, with a\n# tie going to the lowest label. Per face and not per vertex, because a face is\n# drawn in one colour - a face whose points disagree has to pick one of them, and\n# a gradient inside a single face is the one thing this route cannot express.\nfn face_labels(m: Mesh, vlabels: [int], k: int) -> [int] {\n  var out: [int] = []\n  for f in m.faces {\n    var cnt: [int] = []\n    var c: int = 0\n    while c < k { push(cnt, 0); c = c + 1 }\n    for ix in f {\n      let v: int = ix - 1\n      if v >= 0 and v < len(vlabels) { cnt[vlabels[v]] = cnt[vlabels[v]] + 1 }\n    }\n    var bi: int = 0\n    var bc: int = -1\n    c = 0\n    while c < k {\n      if cnt[c] > bc { bc = cnt[c]; bi = c }\n      c = c + 1\n    }\n    push(out, bi)\n  }\n  return out\n}\n\n# the whole route: obj text in, a Part with a palette and a slot per face out\nfn palette_part(name: str, obj_text: str, k: int, iters: int) -> Part {\n  let m: Mesh = obj_parse(obj_text)\n  let cols: [[int]] = obj_cols(obj_text)\n  assert(len(cols) == len(m.verts), \"palette_part: \" + str(len(cols)) + \" colours for \" + str(len(m.verts)) + \" points; this file carries no per-vertex colour\")\n  assert(k > 0, \"palette_part: k must be at least 1\")\n  let vlab: [int] = kmeans_cols(cols, k, iters)\n  let pal: [[int]] = region_means(cols, vlab, k)\n  let flab: [int] = face_labels(m, vlab, k)\n  var mats: [Material] = []\n  var c: int = 0\n  while c < k {\n    let q: [int] = pal[c]\n    push(mats, mat_new(\"region\" + str(c), q[0], q[1], q[2], 0.85, 0.0))\n    c = c + 1\n  }\n  return Part { name: name, verts: m.verts, faces: m.faces, mats: mats, face_mat: flab }\n}\n\n# the palette a part carries, darkest first, as colour and face count - the\n# report a caller wants before it draws anything\nfn palette_report(p: Part) -> str {\n  var out: str = \"palette \" + p.name + \": \" + str(len(p.mats)) + \" regions, \" + str(len(p.faces)) + \" faces\"\n  var cnt: [int] = []\n  var c: int = 0\n  while c < len(p.mats) { push(cnt, 0); c = c + 1 }\n  for s in p.face_mat {\n    if s >= 0 and s < len(cnt) { cnt[s] = cnt[s] + 1 }\n  }\n  c = 0\n  while c < len(p.mats) {\n    let q: Material = p.mats[c]\n    out = out + \"\\n  region \" + str(c) + \" \" + str(q.r) + \" \" + str(q.g) + \" \" + str(q.b) + \" faces \" + str(cnt[c])\n    c = c + 1\n  }\n  return out\n}\n\n# A note on what the representation cannot say: face_mat gives every FACE one\n# material. A gradient inside a single face - a toenail highlight on an otherwise\n# dark paw, say - has nowhere to go, and the honest answer to a model that wants\n# one is that the mesh has to be split until each face is flat. Measured on the\n# boxer: 18 faces carry one near-white point and two dark ones, and each of them\n# had to pick one colour.\n\ntest \"obj_cols reads 0..1 colours\" {\n  let t: str = \"v 0.0 0.0 0.0 1.0 0.0 0.0\\nv 1.0 0.0 0.0 0.0 1.0 0.0\\nf 1 2 3\\n\"\n  let c: [[int]] = obj_cols(t)\n  assert(len(c) == 2, \"two colours\")\n  assert(c[0][0] == 255 and c[0][1] == 0 and c[0][2] == 0, \"first is red\")\n  assert(c[1][0] == 0 and c[1][1] == 255, \"second is green\")\n}\n\ntest \"obj_cols reads 0..255 colours\" {\n  let t: str = \"v 0 0 0 255 128 0\\nv 1 0 0 10 20 30\\nf 1 2 3\\n\"\n  let c: [[int]] = obj_cols(t)\n  assert(c[0][0] == 255 and c[0][1] == 128 and c[0][2] == 0, \"255 style\")\n  assert(c[1][0] == 10 and c[1][1] == 20 and c[1][2] == 30, \"255 style dark\")\n}\n\ntest \"obj_cols gives nothing for a file with no colours\" {\n  let t: str = \"v 0 0 0\\nv 1 0 0\\nv 0 1 0\\nf 1 2 3\\n\"\n  assert(len(obj_cols(t)) == 0, \"no colours\")\n}\n\ntest \"kmeans splits two blobs and is deterministic\" {\n  var cols: [[int]] = []\n  var i: int = 0\n  while i < 4 { push(cols, [10 + i, 12, 14]); push(cols, [200, 198 + i, 190]); i = i + 1 }\n  let a: [int] = kmeans_cols(cols, 2, 8)\n  let b: [int] = kmeans_cols(cols, 2, 8)\n  var same: bool = true\n  i = 0\n  while i < len(a) { if a[i] != b[i] { same = false }; i = i + 1 }\n  assert(same, \"same labels twice\")\n  # the colours were pushed alternately, so even indices are the dark blob and\n  # odd indices the light one\n  var even_all: bool = true\n  var odd_all: bool = true\n  i = 2\n  while i < 8 { if a[i] != a[0] { even_all = false }; i = i + 2 }\n  i = 3\n  while i < 8 { if a[i] != a[1] { odd_all = false }; i = i + 2 }\n  assert(even_all, \"the dark four share a label\")\n  assert(odd_all, \"the light four share a label\")\n  assert(a[0] != a[1], \"the two blobs differ\")\n}\n\ntest \"face_labels takes the majority of a face\" {\n  let m: Mesh = obj_parse(\"v 0 0 0\\nv 1 0 0\\nv 0 1 0\\nf 1 2 3\\n\")\n  let lab: [int] = face_labels(m, [0, 0, 1], 2)\n  assert(len(lab) == 1 and lab[0] == 0, \"two to one\")\n}\n\ntest \"palette_part carries a palette and needs no mat\" {\n  let t: str = \"v 0 0 0 0.0 0.0 0.0\\nv 1 0 0 0.0 0.0 0.0\\nv 0 1 0 1.0 1.0 1.0\\nf 1 2 3\\n\"\n  let p: Part = palette_part(\"tri\", t, 2, 4)\n  assert(len(p.mats) == 2, \"two regions\")\n  assert(len(p.face_mat) == 1, \"one slot\")\n  assert(p.face_mat[0] >= 0 and p.face_mat[0] < 2, \"a real slot\")\n  let asm: Assembly = assemble([p])\n  assert(len(asm.mesh.mats) == 2, \"assembled palette\")\n  assert(len(asm.mesh.face_mat) == 1 and asm.mesh.face_mat[0] >= 0, \"assembled slot\")\n}\n", "lib/shape.avk": "# shape.avk - models from mathematics.\n#\n# The factory in model.avk builds a model from primitives that were placed by\n# hand: a box here, a sphere there. This module is the other way round. A shape\n# is a function of a few numbers - a profile, a path, a height field - and the\n# mesh falls out of it, so a whole family of bodies is one expression and a\n# parameter that moves.\n#\n#   use shape\n#   let vase: Part = lathe(prof_from(fn(t: float) -> float { return 0.20 + 0.10 * sin(t * 9.0) }, 0.0, 1.0, 40), 48, true, true)\n#\n# Everything here returns a Part or a Mesh, so a shape is placed, joined,\n# rigged, drawn and exported by the same calls that handle a box. The one rule\n# kept throughout: no face with zero area and no repeated point, because\n# check_mesh counts both and a model that fails it is not finished.\n\nuse model\n\n# ---------------------------------------------------------------------------\n# vectors on V3, the same three numbers the factory uses\n# ---------------------------------------------------------------------------\nfn sv_add(a: V3, b: V3) -> V3 { return v3(a.x + b.x, a.y + b.y, a.z + b.z) }\nfn sv_sub(a: V3, b: V3) -> V3 { return v3(a.x - b.x, a.y - b.y, a.z - b.z) }\nfn sv_mul(a: V3, k: float) -> V3 { return v3(a.x * k, a.y * k, a.z * k) }\nfn sv_len(a: V3) -> float { return sqrt(a.x * a.x + a.y * a.y + a.z * a.z) }\nfn sv_dot(a: V3, b: V3) -> float { return a.x * b.x + a.y * b.y + a.z * b.z }\nfn sv_cross(a: V3, b: V3) -> V3 {\n  return v3(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x)\n}\nfn sv_norm(a: V3) -> V3 {\n  let n: float = sv_len(a)\n  if n < 0.000001 { return v3(0.0, 0.0, 0.0) }\n  return v3(a.x / n, a.y / n, a.z / n)\n}\nfn sv_mix(a: V3, b: V3, t: float) -> V3 {\n  return v3(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t)\n}\nfn sf_mix(a: float, b: float, t: float) -> float { return a + (b - a) * t }\nfn sf_clamp(v: float, lo: float, hi: float) -> float {\n  if v < lo { return lo }\n  if v > hi { return hi }\n  return v\n}\nfn sf_smooth(t: float) -> float { return t * t * (3.0 - 2.0 * t) }\n\n# ---------------------------------------------------------------------------\n# curves: a path is a list of points, and every builder below takes one\n# ---------------------------------------------------------------------------\nfn curve_line(a: V3, b: V3, steps: int) -> [V3] {\n  var out: [V3] = []\n  var i: int = 0\n  while i <= steps {\n    push(out, sv_mix(a, b, float(i) / float(steps)))\n    i = i + 1\n  }\n  return out\n}\n\n# one cubic Bezier: p0 and p3 are on the curve, p1 and p2 pull it\nfn curve_bezier(p0: V3, p1: V3, p2: V3, p3: V3, steps: int) -> [V3] {\n  var out: [V3] = []\n  var i: int = 0\n  while i <= steps {\n    let t: float = float(i) / float(steps)\n    let u: float = 1.0 - t\n    let a: float = u * u * u\n    let b: float = 3.0 * u * u * t\n    let c: float = 3.0 * u * t * t\n    let d: float = t * t * t\n    push(out, v3(\n      p0.x * a + p1.x * b + p2.x * c + p3.x * d,\n      p0.y * a + p1.y * b + p2.y * c + p3.y * d,\n      p0.z * a + p1.z * b + p2.z * c + p3.z * d))\n    i = i + 1\n  }\n  return out\n}\n\n# a Catmull-Rom spline through every point: the curve passes through them and\n# the tension says how tightly it turns. This is the one to reach for when a\n# spine, a horn or a tail is a handful of places it has to reach.\nfn curve_rom(points: [V3], steps: int, tension: float) -> [V3] {\n  let n: int = len(points)\n  if n < 2 { return points }\n  var out: [V3] = []\n  var s: int = 0\n  while s < n - 1 {\n    let p0: V3 = points[max(0, s - 1)]\n    let p1: V3 = points[s]\n    let p2: V3 = points[s + 1]\n    let p3: V3 = points[min(n - 1, s + 2)]\n    var i: int = 0\n    while i < steps {\n      let t: float = float(i) / float(steps)\n      let t2: float = t * t\n      let t3: float = t2 * t\n      # the standard uniform Catmull-Rom basis, with tension as the tangent scale\n      let m1: V3 = sv_mul(sv_sub(p2, p0), tension)\n      let m2: V3 = sv_mul(sv_sub(p3, p1), tension)\n      let h1: float = 2.0 * t3 - 3.0 * t2 + 1.0\n      let h2: float = -2.0 * t3 + 3.0 * t2\n      let h3: float = t3 - 2.0 * t2 + t\n      let h4: float = t3 - t2\n      push(out, v3(\n        p1.x * h1 + p2.x * h2 + m1.x * h3 + m2.x * h4,\n        p1.y * h1 + p2.y * h2 + m1.y * h3 + m2.y * h4,\n        p1.z * h1 + p2.z * h2 + m1.z * h3 + m2.z * h4))\n      i = i + 1\n    }\n    s = s + 1\n  }\n  push(out, points[n - 1])\n  return out\n}\n\n# an arc around the Y axis, angles in degrees, so a horn can sweep\nfn curve_arc(r: float, y: float, a0: float, a1: float, steps: int) -> [V3] {\n  var out: [V3] = []\n  var i: int = 0\n  while i <= steps {\n    let a: float = (a0 + (a1 - a0) * float(i) / float(steps)) * D2R\n    push(out, v3(r * cos(a), y, r * sin(a)))\n    i = i + 1\n  }\n  return out\n}\n\n# a rising spiral: r is the radius, turns the number of turns\nfn curve_helix(r: float, y0: float, y1: float, turns: float, steps: int) -> [V3] {\n  var out: [V3] = []\n  var i: int = 0\n  while i <= steps {\n    let t: float = float(i) / float(steps)\n    let a: float = t * turns * PI2\n    push(out, v3(r * cos(a), y0 + (y1 - y0) * t, r * sin(a)))\n    i = i + 1\n  }\n  return out\n}\n\n# ---------------------------------------------------------------------------\n# noise: the smallest thing that makes a surface look like it was not made by a\n# machine. Two octaves of value noise and a ridge variant are enough for rock,\n# bark and cloud; they are deterministic, so a seed is a number, not a state.\n# ---------------------------------------------------------------------------\nfn vnoise(x: float, y: float) -> float {\n  let xi: float = floor(x)\n  let yi: float = floor(y)\n  let fx: float = sf_smooth(x - xi)\n  let fy: float = sf_smooth(y - yi)\n  let a: float = hash2(xi, yi)\n  let b: float = hash2(xi + 1.0, yi)\n  let c: float = hash2(xi, yi + 1.0)\n  let d: float = hash2(xi + 1.0, yi + 1.0)\n  return sf_mix(sf_mix(a, b, fx), sf_mix(c, d, fx), fy)\n}\n\nfn fbm(x: float, y: float, oct: int, lac: float, gain: float) -> float {\n  var amp: float = 0.5\n  var freq: float = 1.0\n  var sum: float = 0.0\n  var norm: float = 0.0\n  var i: int = 0\n  while i < oct {\n    sum = sum + amp * vnoise(x * freq, y * freq)\n    norm = norm + amp\n    amp = amp * gain\n    freq = freq * lac\n    i = i + 1\n  }\n  if norm <= 0.0 { return 0.0 }\n  return sum / norm\n}\n\n# ridged noise: the folds of a mountain rather than its lumps\nfn noise_ridge(x: float, y: float, oct: int) -> float {\n  var amp: float = 0.5\n  var freq: float = 1.0\n  var sum: float = 0.0\n  var norm: float = 0.0\n  var i: int = 0\n  while i < oct {\n    let n: float = vnoise(x * freq, y * freq)\n    let r: float = 1.0 - abs(n * 2.0 - 1.0)\n    sum = sum + amp * r * r\n    norm = norm + amp\n    amp = amp * 0.5\n    freq = freq * 2.0\n    i = i + 1\n  }\n  if norm <= 0.0 { return 0.0 }\n  return sum / norm\n}\n\n# ---------------------------------------------------------------------------\n# profiles: the outline a lathe turns. r is the distance from the Y axis.\n# ---------------------------------------------------------------------------\nstruct Prof { r: float, y: float }\n\nfn prof(r: float, y: float) -> Prof { return Prof { r: r, y: y } }\n\n# a profile from a radius function of t in 0..1: one expression, any silhouette\nfn prof_from(f: fn(float) -> float, y0: float, y1: float, steps: int) -> [Prof] {\n  var out: [Prof] = []\n  var i: int = 0\n  while i <= steps {\n    let t: float = float(i) / float(steps)\n    push(out, prof(max(0.0, f(t)), y0 + (y1 - y0) * t))\n    i = i + 1\n  }\n  return out\n}\n\nfn prof_scale(ps: [Prof], k: float) -> [Prof] {\n  var out: [Prof] = []\n  for p in ps { push(out, prof(p.r * k, p.y)) }\n  return out\n}\n\n# ---------------------------------------------------------------------------\n# lathe: turn a profile around the Y axis. A profile point with radius 0 is a\n# pole, so a cone or a sphere closes to a point instead of a ring of\n# zero-area faces.\n# ---------------------------------------------------------------------------\nfn lathe(ps: [Prof], seg: int, cap_bottom: bool, cap_top: bool) -> Part {\n  assert(seg >= 3, \"lathe: seg must be at least 3, got \" + str(seg))\n  assert(len(ps) >= 2, \"lathe: a profile needs at least two points, got \" + str(len(ps)))\n  var verts: [V3] = []\n  var start: [int] = []\n  var pole: [bool] = []\n  for p in ps {\n    push(start, len(verts))\n    if p.r <= 0.0001 {\n      push(pole, true)\n      push(verts, v3(0.0, p.y, 0.0))\n    } else {\n      push(pole, false)\n      var j: int = 0\n      while j < seg {\n        let a: float = PI2 * float(j) / float(seg)\n        push(verts, v3(p.r * cos(a), p.y, p.r * sin(a)))\n        j = j + 1\n      }\n    }\n  }\n  var faces: [[int]] = []\n  var i: int = 0\n  while i < len(ps) - 1 {\n    if pole[i] and not pole[i + 1] {\n      var j: int = 0\n      while j < seg {\n        let j2: int = (j + 1) % seg\n        push(faces, [start[i] + 1, start[i + 1] + j2 + 1, start[i + 1] + j + 1])\n        j = j + 1\n      }\n    } else if not pole[i] and pole[i + 1] {\n      var j: int = 0\n      while j < seg {\n        let j2: int = (j + 1) % seg\n        push(faces, [start[i] + j + 1, start[i] + j2 + 1, start[i + 1] + 1])\n        j = j + 1\n      }\n    } else if not pole[i] and not pole[i + 1] {\n      var j: int = 0\n      while j < seg {\n        let j2: int = (j + 1) % seg\n        push(faces, [start[i] + j + 1, start[i] + j2 + 1, start[i + 1] + j2 + 1, start[i + 1] + j + 1])\n        j = j + 1\n      }\n    }\n    i = i + 1\n  }\n  # a flat cap: one centre point and a fan, only where the ring is not a pole\n  if cap_bottom and not pole[0] {\n    let c: int = len(verts) + 1\n    push(verts, v3(0.0, ps[0].y, 0.0))\n    var j: int = 0\n    while j < seg {\n      let j2: int = (j + 1) % seg\n      push(faces, [c, start[0] + j2 + 1, start[0] + j + 1])\n      j = j + 1\n    }\n  }\n  if cap_top and not pole[len(ps) - 1] {\n    let c: int = len(verts) + 1\n    push(verts, v3(0.0, ps[len(ps) - 1].y, 0.0))\n    var j: int = 0\n    while j < seg {\n      let j2: int = (j + 1) % seg\n      push(faces, [c, start[len(ps) - 1] + j + 1, start[len(ps) - 1] + j2 + 1])\n      j = j + 1\n    }\n  }\n  # the profile may run either way round the section, so the faces may come out\n  # facing in; the solid's own volume decides, not the direction the author wrote\n  return part_outward(Part { name: \"lathe\", verts: verts, faces: faces, mat: default_mat() })\n}\n\n# ---------------------------------------------------------------------------\n# a wall: two profiles, one outer and one inner, closed into a single loop so a\n# lathe of it is a shell with a cavity. Both run bottom to top and must share\n# their ends; a tube needs that at both ends, a pot needs it only at the rim,\n# because its inner profile stops above the floor and the floor closes the loop.\n# No boolean anywhere: the cavity is part of the profile.\n# ---------------------------------------------------------------------------\nfn lathe_wall(outer: [Prof], inner: [Prof], seg: int) -> Part {\n  assert(len(outer) >= 2 and len(inner) >= 2, \"lathe_wall: each profile needs at least two points\")\n  assert(len(outer) == len(inner), \"lathe_wall: outer has \" + str(len(outer)) + \" points and inner has \" + str(len(inner)) + \"; they must match, one inner point per outer point\")\n  assert(abs(outer[0].y - inner[0].y) < 0.000001 and abs(outer[len(outer) - 1].y - inner[len(inner) - 1].y) < 0.000001, \"lathe_wall: the two profiles must start and end at the same heights; use lathe_pot when the inner one stops above the floor\")\n  var loop: [Prof] = []\n  for p in outer { push(loop, p) }\n  var k: int = len(inner) - 1\n  while k >= 0 {\n    push(loop, inner[k])\n    k = k - 1\n  }\n  push(loop, outer[0])\n  # the closing point repeats the first ring, so the seam is welded: closed in the\n  # render either way, but only the welded one is closed to a winding count\n  return part_weld(lathe(loop, seg, false, false), 0.0001)\n}\n\n# a pot: the same wall, with the inner profile stopping at the floor and the loop\n# closed across the floor and down the axis. The floor thickness is the distance\n# between the two profiles' bottoms.\nfn lathe_pot(outer: [Prof], inner: [Prof], seg: int) -> Part {\n  assert(len(outer) >= 2 and len(inner) >= 2, \"lathe_pot: each profile needs at least two points\")\n  assert(len(outer) == len(inner), \"lathe_pot: outer has \" + str(len(outer)) + \" points and inner has \" + str(len(inner)) + \"; they must match, one inner point per outer point\")\n  assert(abs(outer[len(outer) - 1].y - inner[len(inner) - 1].y) < 0.000001, \"lathe_pot: the two profiles must meet at the rim\")\n  assert(inner[0].y > outer[0].y, \"lathe_pot: the inner profile must stop above the floor; use lathe_wall for a tube\")\n  var loop: [Prof] = []\n  for p in outer { push(loop, p) }\n  var k: int = len(inner) - 1\n  while k >= 0 {\n    push(loop, inner[k])\n    k = k - 1\n  }\n  push(loop, prof(0.0, inner[0].y))\n  push(loop, prof(0.0, outer[0].y))\n  push(loop, outer[0])\n  return part_weld(lathe(loop, seg, false, false), 0.0001)\n}\n\n# ---------------------------------------------------------------------------\n# rings and loft: skin a stack of closed loops. Every ring must have the same\n# number of points; that is the whole contract, and it is what makes a body\n# from a table of cross-sections.\n# ---------------------------------------------------------------------------\nfn ring(n: int, rx: float, rz: float, y: float) -> [V3] {\n  var out: [V3] = []\n  var j: int = 0\n  while j < n {\n    let a: float = PI2 * float(j) / float(n)\n    push(out, v3(rx * cos(a), y, rz * sin(a)))\n    j = j + 1\n  }\n  return out\n}\n\nfn ring_off(n: int, rx: float, rz: float, y: float, ox: float, oz: float) -> [V3] {\n  var out: [V3] = []\n  var j: int = 0\n  while j < n {\n    let a: float = PI2 * float(j) / float(n)\n    push(out, v3(ox + rx * cos(a), y, oz + rz * sin(a)))\n    j = j + 1\n  }\n  return out\n}\n\nfn loft(rings: [[V3]], cap_bottom: bool, cap_top: bool) -> Part {\n  assert(len(rings) >= 2, \"loft: needs at least two rings, got \" + str(len(rings)))\n  assert(len(rings[0]) >= 3, \"loft: ring 0 needs at least three points, got \" + str(len(rings[0])))\n  var gi: int = 1\n  while gi < len(rings) {\n    assert(len(rings[gi]) == len(rings[0]), \"loft: ring \" + str(gi) + \" has \" + str(len(rings[gi])) + \" points but ring 0 has \" + str(len(rings[0])) + \"; every ring must have the same count\")\n    gi = gi + 1\n  }\n  var verts: [V3] = []\n  var start: [int] = []\n  for r in rings {\n    push(start, len(verts))\n    for v in r { push(verts, v) }\n  }\n  var faces: [[int]] = []\n  let n: int = len(rings[0])\n  var i: int = 0\n  while i < len(rings) - 1 {\n    var j: int = 0\n    while j < n {\n      let j2: int = (j + 1) % n\n      push(faces, [start[i] + j + 1, start[i] + j2 + 1, start[i + 1] + j2 + 1, start[i + 1] + j + 1])\n      j = j + 1\n    }\n    i = i + 1\n  }\n  if cap_bottom {\n    let c: int = len(verts) + 1\n    push(verts, ring_centre(rings[0]))\n    var j: int = 0\n    while j < n {\n      let j2: int = (j + 1) % n\n      push(faces, [c, start[0] + j2 + 1, start[0] + j + 1])\n      j = j + 1\n    }\n  }\n  if cap_top {\n    let last: int = len(rings) - 1\n    let c: int = len(verts) + 1\n    push(verts, ring_centre(rings[last]))\n    var j: int = 0\n    while j < n {\n      let j2: int = (j + 1) % n\n      push(faces, [c, start[last] + j + 1, start[last] + j2 + 1])\n      j = j + 1\n    }\n  }\n  return Part { name: \"loft\", verts: verts, faces: faces, mat: default_mat() }\n}\n\nfn ring_centre(r: [V3]) -> V3 {\n  var sx: float = 0.0\n  var sy: float = 0.0\n  var sz: float = 0.0\n  for v in r { sx = sx + v.x\n    sy = sy + v.y\n    sz = sz + v.z }\n  let k: float = 1.0 / float(len(r))\n  return v3(sx * k, sy * k, sz * k)\n}\n\n# ---------------------------------------------------------------------------\n# sweep: push a circle along a path. The frame is carried from one point to the\n# next instead of being rebuilt from a fixed up vector, so a path that turns\n# through vertical does not flip and pinch halfway along.\n# ---------------------------------------------------------------------------\nfn sweep(path: [V3], radii: [float], seg: int, cap: bool) -> Part {\n  assert(len(path) >= 2, \"sweep: a path needs at least two points, got \" + str(len(path)))\n  assert(len(radii) >= len(path), \"sweep: radii has \" + str(len(radii)) + \" entries for a path of \" + str(len(path)) + \" points; give one radius per point\")\n  assert(seg >= 3, \"sweep: seg must be at least 3, got \" + str(seg))\n  let n: int = len(path)\n  var verts: [V3] = []\n  var t0: V3 = sv_norm(sv_sub(path[1], path[0]))\n  var up: V3 = v3(0.0, 1.0, 0.0)\n  if abs(sv_dot(t0, up)) > 0.9 { up = v3(1.0, 0.0, 0.0) }\n  var nrm: V3 = sv_norm(sv_sub(up, sv_mul(t0, sv_dot(up, t0))))\n  var i: int = 0\n  while i < n {\n    var t: V3 = t0\n    if i > 0 and i < n - 1 { t = sv_norm(sv_sub(path[i + 1], path[i - 1])) }\n    if i == n - 1 { t = sv_norm(sv_sub(path[n - 1], path[n - 2])) }\n    # re-project the carried normal onto the plane across the tangent\n    nrm = sv_norm(sv_sub(nrm, sv_mul(t, sv_dot(nrm, t))))\n    if sv_len(nrm) < 0.0001 {\n      nrm = sv_norm(sv_cross(t, v3(0.0, 1.0, 0.0)))\n      if sv_len(nrm) < 0.0001 { nrm = sv_norm(sv_cross(t, v3(1.0, 0.0, 0.0))) }\n    }\n    let bin: V3 = sv_cross(t, nrm)\n    let r: float = radii[i]\n    var j: int = 0\n    while j < seg {\n      let a: float = PI2 * float(j) / float(seg)\n      push(verts, v3(\n        path[i].x + (nrm.x * cos(a) + bin.x * sin(a)) * r,\n        path[i].y + (nrm.y * cos(a) + bin.y * sin(a)) * r,\n        path[i].z + (nrm.z * cos(a) + bin.z * sin(a)) * r))\n      j = j + 1\n    }\n    i = i + 1\n  }\n  var faces: [[int]] = []\n  var s: int = 0\n  while s < n - 1 {\n    var j: int = 0\n    while j < seg {\n      let j2: int = (j + 1) % seg\n      push(faces, [s * seg + j + 1, s * seg + j2 + 1, (s + 1) * seg + j2 + 1, (s + 1) * seg + j + 1])\n      j = j + 1\n    }\n    s = s + 1\n  }\n  if cap {\n    let cb: int = len(verts) + 1\n    push(verts, path[0])\n    var j: int = 0\n    while j < seg {\n      let j2: int = (j + 1) % seg\n      push(faces, [cb, j2 + 1, j + 1])\n      j = j + 1\n    }\n    let ct: int = len(verts) + 1\n    push(verts, path[n - 1])\n    j = 0\n    while j < seg {\n      let j2: int = (j + 1) % seg\n      push(faces, [ct, (n - 1) * seg + j + 1, (n - 1) * seg + j2 + 1])\n      j = j + 1\n    }\n  }\n  return Part { name: \"sweep\", verts: verts, faces: faces, mat: default_mat() }\n}\n\n# radii for a sweep: a taper from one end to the other\nfn radii_taper(r0: float, r1: float, n: int) -> [float] {\n  var out: [float] = []\n  var i: int = 0\n  while i < n {\n    push(out, r0 + (r1 - r0) * float(i) / float(max(1, n - 1)))\n    i = i + 1\n  }\n  return out\n}\n\n# radii from a function of t in 0..1: a bone that swells in the middle, a horn\n# that thins to a point\nfn radii_from(f: fn(float) -> float, n: int) -> [float] {\n  var out: [float] = []\n  var i: int = 0\n  while i < n {\n    push(out, max(0.0005, f(float(i) / float(max(1, n - 1)))))\n    i = i + 1\n  }\n  return out\n}\n\n# ---------------------------------------------------------------------------\n# extrude: a flat outline given depth. The outline is a closed loop in the XY\n# plane; the depth runs along Z.\n# ---------------------------------------------------------------------------\nfn extrude(poly: [V3], depth: float, cap: bool) -> Part {\n  let n: int = len(poly)\n  let z0: float = -depth * 0.5\n  let z1: float = depth * 0.5\n  var verts: [V3] = []\n  for v in poly { push(verts, v3(v.x, v.y, z0)) }\n  for v in poly { push(verts, v3(v.x, v.y, z1)) }\n  var faces: [[int]] = []\n  var j: int = 0\n  while j < n {\n    let j2: int = (j + 1) % n\n    push(faces, [j + 1, j2 + 1, n + j2 + 1, n + j + 1])\n    j = j + 1\n  }\n  if cap {\n    let c0: int = len(verts) + 1\n    push(verts, v3(0.0, 0.0, z0))\n    let c1: int = len(verts) + 1\n    push(verts, v3(0.0, 0.0, z1))\n    j = 0\n    while j < n {\n      let j2: int = (j + 1) % n\n      push(faces, [c0, j2 + 1, j + 1])\n      push(faces, [c1, n + j + 1, n + j2 + 1])\n      j = j + 1\n    }\n  }\n  # same rule as lathe: a polygon may run clockwise, and a clockwise polygon used\n  # to give a slab wound inside out\n  return part_outward(Part { name: \"extrude\", verts: verts, faces: faces, mat: default_mat() })\n}\n\n# Signed area of a ring seen from +Z, in the xy plane. Only the sign is used, but\n# the value is exact and is what the annulus test checks its own square against.\nfn ring_area2(poly: [V3]) -> float {\n  var a: float = 0.0\n  var i: int = 0\n  while i < len(poly) {\n    let j: int = (i + 1) % len(poly)\n    a = a + (poly[i].x * poly[j].y - poly[j].x * poly[i].y)\n    i = i + 1\n  }\n  return a * 0.5\n}\n\n# A ring the other way round is the same ring, and the caps below pair point i of\n# one ring with point i of the other, so both rings are turned counter-clockwise\n# first. Reversing keeps the pairing: point i still faces point i, mirrored.\nfn ring_ccw(poly: [V3]) -> [V3] {\n  if ring_area2(poly) >= 0.0 { return poly }\n  var out: [V3] = []\n  var i: int = len(poly) - 1\n  while i >= 0 {\n    push(out, poly[i])\n    i = i - 1\n  }\n  return out\n}\n\n# A slab with a hole straight through it, for the case where both rings carry the\n# same number of points. Every cap face is then one quad between corresponding\n# points, so there is no triangulation to get wrong and nothing to clip. The two\n# rings must be given in corresponding order (point i of the hole facing point i\n# of the outer ring); a square in a square given from the same corner is.\n#\n# Mismatched counts need a bridge from the hole to the outer ring and an ear clip\n# inside it. That is deliberately not built: this asserts instead of quietly\n# returning a solid with open edges, which is what a fan from one ring to the\n# other did.\nfn extrude_ring(outer: [V3], hole: [V3], depth: float) -> Part {\n  assert(len(outer) >= 3, \"extrude_ring: the outer ring needs three points, got \" + str(len(outer)))\n  assert(len(hole) >= 3, \"extrude_ring: the hole needs three points, got \" + str(len(hole)))\n  assert(len(outer) == len(hole), \"extrude_ring: \" + str(len(outer)) + \" outer points against \" + str(len(hole)) + \" hole points do not correspond; the bridge and ear clip are not built yet\")\n  let n: int = len(outer)\n  let o: [V3] = ring_ccw(outer)\n  let h: [V3] = ring_ccw(hole)\n  let z0: float = -depth * 0.5\n  let z1: float = depth * 0.5\n  var verts: [V3] = []\n  for v in o { push(verts, v3(v.x, v.y, z0)) }\n  for v in o { push(verts, v3(v.x, v.y, z1)) }\n  for v in h { push(verts, v3(v.x, v.y, z0)) }\n  for v in h { push(verts, v3(v.x, v.y, z1)) }\n  var faces: [[int]] = []\n  var j: int = 0\n  while j < n {\n    let j2: int = (j + 1) % n\n    # the outside wall, wound as extrude winds it\n    push(faces, [j + 1, j2 + 1, n + j2 + 1, n + j + 1])\n    # the wall of the hole faces into the hole, so it runs the other way\n    push(faces, [2 * n + j + 1, 3 * n + j + 1, 3 * n + j2 + 1, 2 * n + j2 + 1])\n    # the top cap, outer point to hole point, counter-clockwise seen from above\n    push(faces, [n + j + 1, n + j2 + 1, 3 * n + j2 + 1, 3 * n + j + 1])\n    # and the bottom cap, the same quad the other way round\n    push(faces, [j + 1, 2 * n + j + 1, 2 * n + j2 + 1, j2 + 1])\n    j = j + 1\n  }\n  let slab: Part = part_outward(Part { name: \"extrude_ring\", verts: verts, faces: faces, mat: default_mat() })\n  return part_weld(slab, 0.0001)\n}\n\n# ---------------------------------------------------------------------------\n# surface: a mesh from a function of two parameters. This is the plainest form\n# of the idea in this file - give it f(u, v) and it gives you the shape.\n# ---------------------------------------------------------------------------\nfn surface(f: fn(float, float) -> V3, nu: int, nv: int, wrap_u: bool, wrap_v: bool) -> Part {\n  let cu: int = if_true(wrap_u, nu, nu + 1)\n  let cv: int = if_true(wrap_v, nv, nv + 1)\n  var verts: [V3] = []\n  var i: int = 0\n  while i < cu {\n    var j: int = 0\n    while j < cv {\n      push(verts, f(float(i) / float(nu), float(j) / float(nv)))\n      j = j + 1\n    }\n    i = i + 1\n  }\n  var faces: [[int]] = []\n  i = 0\n  while i < cu {\n    let i2: int = (i + 1) % cu\n    var j: int = 0\n    while j < cv {\n      let j2: int = (j + 1) % cv\n      if (i2 != 0 or wrap_u) and (j2 != 0 or wrap_v) {\n        push(faces, [i * cv + j + 1, i2 * cv + j + 1, i2 * cv + j2 + 1, i * cv + j2 + 1])\n      }\n      j = j + 1\n    }\n    i = i + 1\n  }\n  return Part { name: \"surface\", verts: verts, faces: faces, mat: default_mat() }\n}\n\nfn if_true(b: bool, a: int, c: int) -> int { if b { return a } return c }\n\n# ---------------------------------------------------------------------------\n# terrain: a height field. hf is called with x and z and returns the height, so\n# the same ridge line can be a mountain, a sea floor or a field.\n# ---------------------------------------------------------------------------\nfn terrain(nx: int, nz: int, w: float, d: float, hf: fn(float, float) -> float) -> Part {\n  var verts: [V3] = []\n  var i: int = 0\n  while i <= nx {\n    let x: float = -w * 0.5 + w * float(i) / float(nx)\n    var j: int = 0\n    while j <= nz {\n      let z: float = -d * 0.5 + d * float(j) / float(nz)\n      push(verts, v3(x, hf(x, z), z))\n      j = j + 1\n    }\n    i = i + 1\n  }\n  var faces: [[int]] = []\n  i = 0\n  while i < nx {\n    var j: int = 0\n    while j < nz {\n      let a: int = i * (nz + 1) + j + 1\n      let b: int = (i + 1) * (nz + 1) + j + 1\n      push(faces, [a, b, b + 1, a + 1])\n      j = j + 1\n    }\n    i = i + 1\n  }\n  return Part { name: \"terrain\", verts: verts, faces: faces, mat: default_mat() }\n}\n\n# ---------------------------------------------------------------------------\n# deformers: they keep the topology and move the points, which is how a straight\n# tube becomes a leg that bends\n# ---------------------------------------------------------------------------\nfn bend_part(p: Part, k: float) -> Part {\n  var out: [V3] = []\n  for v in p.verts { push(out, v3(v.x + k * v.y * v.y, v.y, v.z)) }\n  return Part { name: p.name, verts: out, faces: p.faces, mat: p.mat, mats: p.mats, face_mat: p.face_mat }\n}\n\nfn taper_part(p: Part, k: float) -> Part {\n  var out: [V3] = []\n  for v in p.verts {\n    let s: float = max(0.02, 1.0 - k * v.y)\n    push(out, v3(v.x * s, v.y, v.z * s))\n  }\n  return Part { name: p.name, verts: out, faces: p.faces, mat: p.mat, mats: p.mats, face_mat: p.face_mat }\n}\n\nfn twist_part(p: Part, deg_per_unit: float) -> Part {\n  var out: [V3] = []\n  for v in p.verts {\n    let a: float = deg_per_unit * v.y * D2R\n    push(out, v3(v.x * cos(a) - v.z * sin(a), v.y, v.x * sin(a) + v.z * cos(a)))\n  }\n  return Part { name: p.name, verts: out, faces: p.faces, mat: p.mat, mats: p.mats, face_mat: p.face_mat }\n}\n\n# ---------------------------------------------------------------------------\n# small helpers a caller needs once a shape exists\n# ---------------------------------------------------------------------------\n# an empty part with a name, for a builder that fills it in as it goes. It was\n# called part_new until 1.3.0; that name now belongs to the constructor that\n# takes points and faces, which is what a person writing a part by hand needs.\nfn part_empty(name: str) -> Part { return Part { name: name, verts: [], faces: [], mat: default_mat() } }\n\nfn part_join_all(parts: [Part]) -> Part {\n  var verts: [V3] = []\n  var faces: [[int]] = []\n  for p in parts {\n    let off: int = len(verts)\n    for v in p.verts { push(verts, v) }\n    for f in p.faces {\n      var g: [int] = []\n      for i in f { push(g, i + off) }\n      push(faces, g)\n    }\n  }\n  return Part { name: \"joined\", verts: verts, faces: faces, mat: default_mat() }\n}\n\nfn part_faces(p: Part) -> int { return len(p.faces) }\nfn part_points(p: Part) -> int { return len(p.verts) }\n\n# the height of a shape at its top and bottom, for placing it on the ground\nfn part_top(p: Part) -> float {\n  var t: float = -1000000.0\n  for v in p.verts { if v.y > t { t = v.y } }\n  return t\n}\n\nfn part_bottom(p: Part) -> float {\n  var b: float = 1000000.0\n  for v in p.verts { if v.y < b { b = v.y } }\n  return b\n}\n\nfn part_to_ground(p: Part) -> Part {\n  let dy: float = -part_bottom(p)\n  var out: [V3] = []\n  for v in p.verts { push(out, v3(v.x, v.y + dy, v.z)) }\n  return Part { name: p.name, verts: out, faces: p.faces, mat: p.mat, mats: p.mats, face_mat: p.face_mat }\n}\n\n# ---------------------------------------------------------------------------\n# tests: `avelrik test lib/shape.avk`\n# ---------------------------------------------------------------------------\ntest \"a lathe of a 3-point profile has the rings it was asked for\" {\n  var ps: [Prof] = []\n  push(ps, prof(0.5, 0.0))\n  push(ps, prof(0.4, 1.0))\n  push(ps, prof(0.2, 2.0))\n  let p: Part = lathe(ps, 12, true, true)\n  assert(part_points(p) == 3 * 12 + 2, \"points {part_points(p)}\")\n  assert(part_faces(p) == 2 * 12 + 24, \"faces {part_faces(p)}\")\n  let c: Check = check_mesh(assemble([p]).mesh)\n  assert(check_passes(c), \"a lathe is a clean mesh\")\n}\n\ntest \"a lathe profile that reaches zero radius closes to a point\" {\n  var ps: [Prof] = []\n  push(ps, prof(0.5, 0.0))\n  push(ps, prof(0.0, 1.0))\n  let p: Part = lathe(ps, 8, true, true)\n  assert(part_points(p) == 8 + 1 + 1, \"points {part_points(p)}\")\n  assert(check_passes(check_mesh(assemble([p]).mesh)), \"a cone is a clean mesh\")\n}\n\ntest \"a sweep follows its path and keeps its radius\" {\n  let path: [V3] = curve_arc(0.6, 0.0, 0.0, 90.0, 8)\n  let rs: [float] = radii_taper(0.08, 0.02, len(path))\n  let p: Part = sweep(path, rs, 8, true)\n  assert(part_points(p) == 9 * 8 + 2, \"points {part_points(p)}\")\n  assert(check_passes(check_mesh(assemble([p]).mesh)), \"a swept tube is clean\")\n  # the arc runs from (0.6, 0, 0) to (0, 0, 0.6) at y = 0, so the tube's own\n  # radius is the whole height and its reach is the arc radius\n  var reach: float = 0.0\n  for v in p.verts {\n    let d: float = sqrt(v.x * v.x + v.z * v.z)\n    if d > reach { reach = d }\n  }\n  assert(reach > 0.6 and reach < 0.72, \"the arc keeps its radius, reach {fmt(reach, 3)}\")\n  assert(part_top(p) < 0.12, \"and the tube is a tube, top {fmt(part_top(p), 3)}\")\n}\n\ntest \"loft skins rings of the same length\" {\n  var rs: [[V3]] = []\n  push(rs, ring(10, 0.5, 0.5, 0.0))\n  push(rs, ring(10, 0.3, 0.6, 1.0))\n  push(rs, ring(10, 0.1, 0.2, 2.0))\n  let p: Part = loft(rs, true, true)\n  assert(part_points(p) == 32, \"points {part_points(p)}\")\n  assert(check_passes(check_mesh(assemble([p]).mesh)), \"a loft is clean\")\n}\n\ntest \"a surface is a grid of quads\" {\n  let s: Part = surface(fn(u: float, v: float) -> V3 { return v3(u, sin(u * 3.0) * 0.2, v) }, 6, 4, false, false)\n  assert(part_points(s) == 7 * 5, \"points {part_points(s)}\")\n  assert(part_faces(s) == 6 * 4, \"faces {part_faces(s)}\")\n  assert(check_passes(check_mesh(assemble([s]).mesh)), \"a surface is clean\")\n}\n\ntest \"terrain samples the height function it was given\" {\n  let t: Part = terrain(8, 6, 4.0, 3.0, fn(x: float, z: float) -> float { return x * 0.5 })\n  assert(part_points(t) == 9 * 7, \"points {part_points(t)}\")\n  assert(part_faces(t) == 8 * 6, \"faces {part_faces(t)}\")\n  var lo: float = 1000.0\n  var hi: float = -1000.0\n  for v in t.verts { if v.y < lo { lo = v.y }\n    if v.y > hi { hi = v.y } }\n  # x runs -2..2 and the height is x/2, so the field spans -1..1\n  assert(lo < -0.99 and hi > 0.99, \"the slope spans {fmt(lo, 2)}..{fmt(hi, 2)}\")\n}\n\ntest \"noise is deterministic, in range, and smooth between samples\" {\n  let a: float = fbm(1.5, 2.5, 4, 2.0, 0.5)\n  let b: float = fbm(1.5, 2.5, 4, 2.0, 0.5)\n  assert(a == b, \"the same point is the same number\")\n  assert(a >= 0.0 and a <= 1.0, \"fbm stays in 0..1, got {fmt(a, 3)}\")\n  let near: float = fbm(1.51, 2.5, 4, 2.0, 0.5)\n  assert(abs(near - a) < 0.2, \"a small step is a small change\")\n  let r: float = noise_ridge(3.0, 1.0, 4)\n  assert(r >= 0.0 and r <= 1.0, \"ridge stays in 0..1, got {fmt(r, 3)}\")\n}\n\ntest \"a Catmull-Rom curve passes through the points it was given\" {\n  var pts: [V3] = []\n  push(pts, v3(0.0, 0.0, 0.0))\n  push(pts, v3(0.0, 1.0, 0.0))\n  push(pts, v3(0.0, 2.0, 0.5))\n  let c: [V3] = curve_rom(pts, 8, 0.5)\n  assert(len(c) == 17, \"points {len(c)}\")\n  assert(abs(c[0].y) < 0.0001, \"starts on the first point\")\n  assert(abs(c[16].y - 2.0) < 0.0001, \"ends on the last point\")\n  assert(abs(c[8].y - 1.0) < 0.0001, \"passes through the middle one\")\n}\n\ntest \"deformers keep the points and faces and move the points\" {\n  let p: Part = cylinder(0.2, 2.0, 0.0, 10)\n  let n: int = part_points(p)\n  let f: int = part_faces(p)\n  let b: Part = bend_part(p, 0.3)\n  assert(part_points(b) == n and part_faces(b) == f, \"bend keeps the topology\")\n  var before: float = 0.0\n  var after: float = 0.0\n  var i: int = 0\n  while i < n {\n    before = before + p.verts[i].x\n    after = after + b.verts[i].x\n    i = i + 1\n  }\n  assert(after > before, \"bend moves the points above the base\")\n  let t: Part = twist_part(p, 90.0)\n  assert(part_points(t) == n, \"twist keeps the points\")\n  let g: Part = part_to_ground(p)\n  assert(abs(part_bottom(g)) < 0.0001, \"to_ground puts the bottom on zero\")\n}\n\ntest \"an extruded outline is a closed solid\" {\n  var poly: [V3] = []\n  push(poly, v3(-0.5, -0.5, 0.0))\n  push(poly, v3(0.5, -0.5, 0.0))\n  push(poly, v3(0.5, 0.5, 0.0))\n  push(poly, v3(-0.5, 0.5, 0.0))\n  let p: Part = extrude(poly, 0.3, true)\n  assert(part_points(p) == 10, \"points {part_points(p)}\")\n  assert(check_passes(check_mesh(assemble([p]).mesh)), \"an extrusion is clean\")\n}\n\ntest \"a shape writes to the obj format and reads back clean\" {\n  var ps: [Prof] = []\n  push(ps, prof(0.4, 0.0))\n  push(ps, prof(0.3, 0.6))\n  push(ps, prof(0.15, 1.2))\n  let p: Part = lathe(ps, 10, true, true)\n  let m: Mesh = assemble([p]).mesh\n  let text: str = obj_text(m)\n  let back: Mesh = obj_parse(text)\n  assert(len(back.verts) == len(m.verts), \"verts survive the round trip\")\n  assert(len(back.faces) == len(m.faces), \"faces survive the round trip\")\n  assert(check_passes(check_mesh(back)), \"and the result is clean\")\n}\n", "lib/sky.avk": "# sky.avk - the plate a model stands in.\n#\n# Before this module a render had two backdrops to choose from: a vertical\n# gradient called paint_studio and a vertical gradient with stars and two sine\n# ridges called paint_dusk. The model was drawn on top of that, lit by its own\n# key light, and the two never met: no horizon the model could stand on, no\n# distance between the near ground and the far hills, no air.\n#\n# This module builds the plate from the camera instead of from the screen. Every\n# pixel casts a ray, the ray decides what it hits - sky, sun, cloud, a ridge at a\n# known distance - and then fog_depth() hazes the model per pixel by its own\n# depth, so the subject sits inside the scene rather than pasted on it.\n#\n#   use sky\n#   let s: Sky = sky_dusk()\n#   scene_begin(s, cam, focal)\n#   draw_smooth(model, cam, focal, key, fill, ...)\n#   fog_depth(s)\n#\n# The cost is the cost of a ray per pixel: at 480x270 with cloud on it is a few\n# milliseconds a frame on the C backend, which is why the film demo renders at\n# that size.\n\nuse model\nuse shape\n\nstruct Sky {\n  zenith: [int], horizon: [int], ground: [int],\n  sun: V3, sun_col: [int], sun_size: float, sun_glow: float, sun_strength: float,\n  haze: float, cloud: float, cloud_scale: float, cloud_light: [int], cloud_dark: [int],\n  stars: float,\n  fog_col: [int], fog_near: float, fog_far: float,\n}\n\nfn sky_col(r: int, g: int, b: int) -> [int] {\n  var c: [int] = []\n  push(c, r)\n  push(c, g)\n  push(c, b)\n  return c\n}\n\n# a clear high sky, sun behind the camera's right shoulder\nfn sky_day() -> Sky {\n  return Sky {\n    zenith: sky_col(64, 118, 190), horizon: sky_col(196, 214, 226), ground: sky_col(96, 100, 96),\n    sun: v3(0.4, 0.55, 0.72), sun_col: sky_col(255, 248, 226), sun_size: 0.9, sun_glow: 26.0, sun_strength: 0.9,\n    haze: 0.55, cloud: 0.35, cloud_scale: 0.9, cloud_light: sky_col(250, 250, 252), cloud_dark: sky_col(168, 178, 194),\n    stars: 0.0,\n    fog_col: sky_col(186, 202, 214), fog_near: 6.0, fog_far: 60.0,\n  }\n}\n\n# low sun, warm band at the horizon, cold blue overhead: the one a title shot wants\nfn sky_dusk() -> Sky {\n  return Sky {\n    zenith: sky_col(28, 34, 66), horizon: sky_col(232, 146, 92), ground: sky_col(58, 48, 46),\n    sun: v3(-0.42, 0.30, -0.86), sun_col: sky_col(255, 224, 168), sun_size: 1.7, sun_glow: 18.0, sun_strength: 1.0,\n    haze: 0.75, cloud: 0.44, cloud_scale: 0.7, cloud_light: sky_col(255, 206, 168), cloud_dark: sky_col(104, 88, 116),\n    stars: 0.0,\n    fog_col: sky_col(196, 132, 104), fog_near: 5.0, fog_far: 46.0,\n  }\n}\n\n# after dark: stars, a moon-bright sun, everything blue\nfn sky_night() -> Sky {\n  return Sky {\n    zenith: sky_col(6, 10, 26), horizon: sky_col(28, 40, 74), ground: sky_col(16, 18, 28),\n    sun: v3(0.3, 0.42, 0.86), sun_col: sky_col(226, 236, 255), sun_size: 0.8, sun_glow: 12.0, sun_strength: 0.35,\n    haze: 0.5, cloud: 0.18, cloud_scale: 0.8, cloud_light: sky_col(120, 138, 178), cloud_dark: sky_col(38, 48, 74),\n    stars: 1.0,\n    fog_col: sky_col(24, 34, 62), fog_near: 5.0, fog_far: 40.0,\n  }\n}\n\n# a sky with no sun and no cloud: a flat plate for a diagram\nfn sky_flat(top: [int], bottom: [int]) -> Sky {\n  return Sky {\n    zenith: top, horizon: bottom, ground: bottom,\n    sun: v3(0.0, 1.0, 0.0), sun_col: sky_col(255, 255, 255), sun_size: 0.0, sun_glow: 1.0, sun_strength: 0.0,\n    haze: 0.0, cloud: 0.0, cloud_scale: 1.0, cloud_light: bottom, cloud_dark: top,\n    stars: 0.0,\n    fog_col: bottom, fog_near: 10.0, fog_far: 100.0,\n  }\n}\n\n# the three numbers a ray needs for one pixel, in world space\nfn sky_ray(cam: Cam, focal: float, x: int, y: int) -> V3 {\n  let ux: float = (float(x) + 0.5 - float(W) * 0.5) / focal\n  let uy: float = -(float(y) + 0.5 - float(H) * 0.5) / focal\n  return sv_norm(v3(\n    cam.fx + cam.rx * ux + cam.ux * uy,\n    cam.fy + cam.ry * ux + cam.uy * uy,\n    cam.fz + cam.rz * ux + cam.uz * uy))\n}\n\n# the colour of the sky alone, with no ground: the gradient, the sun and its\n# glow, the cloud layer, the stars\nfn sky_colour(s: Sky, d: V3, cam: Cam, wind: float) -> [int] {\n  var up: float = clampf(d.y, 0.0, 1.0)\n  # the gradient is steep near the horizon and slow overhead, which is what air\n  # actually does\n  let t: float = pow(up, 0.42)\n  var r: int = mix(s.horizon[0], s.zenith[0], t)\n  var g: int = mix(s.horizon[1], s.zenith[1], t)\n  var b: int = mix(s.horizon[2], s.zenith[2], t)\n\n  # the sun: a disc, and a wide falloff round it\n  let sd: float = sv_dot(d, sv_norm(s.sun))\n  if s.sun_strength > 0.0 and sd > 0.0 {\n    let glow: float = pow(sd, s.sun_glow) * s.sun_strength\n    r = clamp255(int(float(r) + float(s.sun_col[0] - r) * glow))\n    g = clamp255(int(float(g) + float(s.sun_col[1] - g) * glow))\n    b = clamp255(int(float(b) + float(s.sun_col[2] - b) * glow))\n    let disc: float = cos(s.sun_size * D2R)\n    if sd > disc {\n      let edge: float = clampf((sd - disc) / max(0.0001, 1.0 - disc), 0.0, 1.0)\n      let k: float = 0.35 + 0.65 * edge\n      r = clamp255(int(float(r) + float(s.sun_col[0] - r) * k))\n      g = clamp255(int(float(g) + float(s.sun_col[1] - g) * k))\n      b = clamp255(int(float(b) + float(s.sun_col[2] - b) * k))\n    }\n  }\n\n  # the cloud layer: a flat sheet a fixed height above the camera, sampled by\n  # where the ray crosses it, so the clouds move with the camera instead of\n  # with the screen\n  if s.cloud > 0.0 and d.y > 0.035 {\n    let h: float = 40.0\n    let tt: float = (h - cam.ey) / d.y\n    let cx: float = cam.ex + d.x * tt\n    let cz: float = cam.ez + d.z * tt\n    let n: float = fbm(cx * s.cloud_scale * 0.02 + wind, cz * s.cloud_scale * 0.02, 4, 2.1, 0.5)\n    let cover: float = s.cloud\n    let lo: float = 0.62 - cover * 0.35\n    let k: float = clampf((n - lo) / 0.18, 0.0, 1.0)\n    if k > 0.0 {\n      # lit from the sun side: the same fbm a step towards the sun says how thick\n      let lit: float = fbm((cx + s.sun.x * 6.0) * s.cloud_scale * 0.02 + wind, (cz + s.sun.z * 6.0) * s.cloud_scale * 0.02, 3, 2.1, 0.5)\n      let shade: float = clampf(0.35 + (lit - n) * 3.2 + 0.35 * max(0.0, sv_dot(d, sv_norm(s.sun))), 0.0, 1.0)\n      let cr: int = mix(s.cloud_dark[0], s.cloud_light[0], shade)\n      let cg: int = mix(s.cloud_dark[1], s.cloud_light[1], shade)\n      let cb: int = mix(s.cloud_dark[2], s.cloud_light[2], shade)\n      let a: float = k * clampf(1.0 - up * 0.15, 0.0, 1.0)\n      r = clamp255(int(float(r) + float(cr - r) * a))\n      g = clamp255(int(float(g) + float(cg - g) * a))\n      b = clamp255(int(float(b) + float(cb - b) * a))\n    }\n  }\n\n  # stars: a hash on the ray direction, so they stay put while the camera turns\n  if s.stars > 0.0 and d.y > 0.06 {\n    let qx: float = floor(d.x * 900.0)\n    let qy: float = floor(d.y * 900.0)\n    let qz: float = floor(d.z * 900.0)\n    let h: float = hash2(qx * 0.013 + qz * 0.71, qy * 0.017 + qz * 0.29)\n    if h > 0.9985 {\n      let bright: float = 0.35 + 0.65 * (h - 0.9985) / 0.0015\n      let a: float = s.stars * bright * clampf(d.y * 3.0, 0.0, 1.0)\n      r = clamp255(int(float(r) + (255.0 - float(r)) * a))\n      g = clamp255(int(float(g) + (250.0 - float(g)) * a))\n      b = clamp255(int(float(b) + (255.0 - float(b)) * a))\n    }\n  }\n  return sky_col(r, g, b)\n}\n\n# paint the whole plate: sky above the horizon, ground haze below it\nfn sky_paint(s: Sky, cam: Cam, focal: float, wind: float) {\n  var y: int = 0\n  while y < H {\n    var x: int = 0\n    while x < W {\n      let d: V3 = sky_ray(cam, focal, x, y)\n      var c: [int] = sky_colour(s, d, cam, wind)\n      if d.y < 0.0 {\n        # below the horizon: the ground colour, faded into the haze with depth,\n        # so the two do not meet at a hard line\n        let k: float = clampf(-d.y * 6.0, 0.0, 1.0)\n        let hz: float = s.haze * (1.0 - k)\n        let gr: int = mix(s.ground[0], s.horizon[0], hz)\n        let gg: int = mix(s.ground[1], s.horizon[1], hz)\n        let gb: int = mix(s.ground[2], s.horizon[2], hz)\n        c = sky_col(gr, gg, gb)\n      }\n      put_g(x, y, c[0], c[1], c[2])\n      x = x + 1\n    }\n    y = y + 1\n  }\n}\n\n# the row the horizon sits on for this camera, in pixels\nfn sky_horizon_row(cam: Cam, focal: float) -> float {\n  let flat: float = sqrt(cam.fx * cam.fx + cam.fz * cam.fz)\n  if flat < 0.0001 { return float(H) * 0.5 }\n  let dx: float = cam.fx / flat\n  let dz: float = cam.fz / flat\n  let yc: float = dx * cam.ux + dz * cam.uz\n  let zc: float = dx * cam.fx + dz * cam.fz\n  if zc < 0.0001 { return float(H) * 0.5 }\n  return float(H) * 0.5 - (yc / zc) * focal\n}\n\n# the compass angle of a column, so a ridge is a direction in the world and the\n# camera can pan past it\nfn sky_azimuth(cam: Cam, focal: float, x: int) -> float {\n  let ux: float = (float(x) + 0.5 - float(W) * 0.5) / focal\n  let dx: float = cam.fx + cam.rx * ux\n  let dz: float = cam.fz + cam.rz * ux\n  return atan2(dx, dz)\n}\n\n# ridge lines at increasing distance: each one is a height field in the azimuth,\n# filled to the bottom of the frame and faded towards the sky colour by its\n# distance, which is what gives a flat plate its depth\nfn terrain_layers(s: Sky, cam: Cam, focal: float, layers: int, amp: float, seed: float, wind: float) {\n  let horizon: float = sky_horizon_row(cam, focal)\n  var k: int = 0\n  while k < layers {\n    let depth: float = float(k + 1) / float(layers)      # 1 is nearest\n    let haze: float = clampf(s.haze * (1.0 - depth * 0.85), 0.0, 0.95)\n    let scale: float = 0.55 + 1.65 * (1.0 - depth)       # far ridges are lower\n    let freq: float = 1.6 + 2.6 * depth\n    var x: int = 0\n    while x < W {\n      let az: float = sky_azimuth(cam, focal, x)\n      let n: float = noise_ridge(az * freq + seed + wind * 0.02, seed * 3.7 + float(k) * 11.3, 4)\n      let h: float = amp * scale * (0.25 + 0.75 * n)\n      let row: int = int(horizon - h)\n      var y: int = row\n      while y < H {\n        # a little vertical falloff inside each ridge so it is not one flat tone\n        let f: float = clampf(float(y - row) / max(1.0, float(H) - horizon), 0.0, 1.0)\n        let base: int = 34 + k * 6\n        let r: int = mix(mix(base, 22, f), s.horizon[0], haze)\n        let g: int = mix(mix(base + 8, 26, f), s.horizon[1], haze)\n        let b: int = mix(mix(base + 18, 34, f), s.horizon[2], haze)\n        put_g(x, y, r, g, b)\n        y = y + 1\n      }\n      x = x + 1\n    }\n    k = k + 1\n  }\n}\n\n# the model is already in the frame buffer with a depth in zb; this hazes every\n# pixel of it by that depth, so a mountain twenty metres away is not as sharp as\n# the thing in front of the camera\nfn fog_depth(s: Sky) {\n  let near: float = s.fog_near\n  let far: float = s.fog_far\n  var y: int = 0\n  while y < H {\n    var x: int = 0\n    while x < W {\n      let i: int = y * W + x\n      let z: float = zb[i]\n      if z < 999999.0 {\n        let t: float = clampf((z - near) / max(0.001, far - near), 0.0, 1.0)\n        let f: float = t * t * (3.0 - 2.0 * t)\n        if f > 0.0 {\n          let j: int = i * 3\n          px[j] = clamp255(int(float(px[j]) + float(s.fog_col[0] - px[j]) * f))\n          px[j + 1] = clamp255(int(float(px[j + 1]) + float(s.fog_col[1] - px[j + 1]) * f))\n          px[j + 2] = clamp255(int(float(px[j + 2]) + float(s.fog_col[2] - px[j + 2]) * f))\n        }\n      }\n      x = x + 1\n    }\n    y = y + 1\n  }\n}\n\n# one call for the top of a frame: size the buffer, paint the plate, lay the\n# ridges, and leave the depth buffer empty for the model\nfn scene_begin(s: Sky, cam: Cam, focal: float, layers: int, amp: float, seed: float, wind: float) {\n  clear_frame(W, H, s.horizon[0], s.horizon[1], s.horizon[2])\n  sky_paint(s, cam, focal, wind)\n  if layers > 0 { terrain_layers(s, cam, focal, layers, amp, seed, wind) }\n}\n\n# a sun-facing key light and a sky-facing fill, from the sky itself, so the model\n# is lit by the same scene it stands in\nfn sky_key(s: Sky) -> V3 { return sv_norm(s.sun) }\nfn sky_fill(s: Sky) -> V3 { return sv_norm(v3(-s.sun.x, 0.75, -s.sun.z)) }\n\n# ---------------------------------------------------------------------------\n# tests: `avelrik test lib/sky.avk`\n# ---------------------------------------------------------------------------\ntest \"the sky is darker overhead than at the horizon\" {\n  let s: Sky = sky_dusk()\n  let cam: Cam = make_cam(v3(0.0, 1.6, 6.0), v3(0.0, 1.6, 0.0), v3(0.0, 1.0, 0.0))\n  let focal: float = focal_for(H, 40.0)\n  scene_begin(s, cam, focal, 0, 0.0, 0.0, 0.0)\n  let top: int = getc(W / 2, 2, 2)\n  let mid: int = getc(W / 2, int(float(H) * 0.52), 2)\n  assert(top < mid, \"top {top} should be darker than the horizon {mid}\")\n  let up: V3 = sky_ray(cam, focal, W / 2, 2)\n  assert(up.y > 0.0, \"the top of the frame looks up, got {fmt(up.y, 2)}\")\n}\n\ntest \"the sun puts a bright disc where it is aimed\" {\n  let s: Sky = sky_dusk()\n  let dir: V3 = sv_norm(s.sun)\n  let cam: Cam = make_cam(v3(0.0, 1.6, 0.0), v3(dir.x * 10.0, 1.6 + dir.y * 10.0, dir.z * 10.0), v3(0.0, 1.0, 0.0))\n  clear_frame(160, 90, 0, 0, 0)\n  let focal: float = focal_for(H, 40.0)\n  sky_paint(s, cam, focal, 0.0)\n  let centre: int = getc(W / 2, H / 2, 0)\n  let corner: int = getc(2, 2, 0)\n  assert(centre > 200, \"the sun is bright, got {centre}\")\n  assert(centre > corner + 40, \"away from the sun it is not: {corner} against {centre}\")\n}\n\ntest \"the horizon row follows the camera pitch\" {\n  let level: Cam = make_cam(v3(0.0, 1.6, 6.0), v3(0.0, 1.6, 0.0), v3(0.0, 1.0, 0.0))\n  let up: Cam = make_cam(v3(0.0, 1.6, 6.0), v3(0.0, 3.2, 0.0), v3(0.0, 1.0, 0.0))\n  clear_frame(320, 180, 0, 0, 0)\n  let f: float = focal_for(H, 40.0)\n  let a: float = sky_horizon_row(level, f)\n  let b: float = sky_horizon_row(up, f)\n  assert(abs(a - float(H) * 0.5) < 1.0, \"level camera puts the horizon in the middle, got {fmt(a, 1)}\")\n  assert(b > a, \"looking up pushes the horizon down the frame, got {fmt(b, 1)}\")\n}\n\ntest \"ridges sit above the horizon and get lighter with distance\" {\n  let s: Sky = sky_dusk()\n  let cam: Cam = make_cam(v3(0.0, 1.6, 6.0), v3(0.0, 1.6, 0.0), v3(0.0, 1.0, 0.0))\n  clear_frame(320, 180, 0, 0, 0)\n  let focal: float = focal_for(H, 40.0)\n  scene_begin(s, cam, focal, 3, 40.0, 2.5, 0.0)\n  let near_row: int = int(sky_horizon_row(cam, focal)) - 4\n  let far_row: int = int(sky_horizon_row(cam, focal)) - 26\n  # the nearest ridge is the last one painted, so it owns the low rows\n  let low: int = getc(W / 2, near_row, 0)\n  let high: int = getc(W / 2, far_row, 0)\n  assert(low >= 0 and high >= 0, \"both rows are in the frame\")\n  assert(high > low, \"the far ridge is lighter than the near one: {high} vs {low}\")\n}\n\ntest \"fog fades a far pixel towards the fog colour and leaves the sky alone\" {\n  let s: Sky = sky_dusk()\n  clear_frame(64, 32, 0, 0, 0)\n  # two pixels of model at two depths\n  put_g(4, 16, 255, 255, 255)\n  zb[16 * W + 4] = s.fog_far * 2.0\n  put_g(40, 16, 255, 255, 255)\n  zb[16 * W + 40] = s.fog_near\n  let sky_px: int = getc(20, 2, 0)\n  fog_depth(s)\n  let far_px: int = getc(4, 16, 0)\n  let near_px: int = getc(40, 16, 0)\n  assert(near_px == 255, \"the near pixel keeps its colour, got {near_px}\")\n  assert(far_px < 255 and far_px > s.fog_col[0] - 1, \"the far pixel moves towards the fog, got {far_px}\")\n  assert(getc(20, 2, 0) == sky_px, \"a pixel with no depth is untouched\")\n}\n", "lib/str.avk": "# str.avk - the string handling the language left out.\n#\n# `len`, `substr`, `str`, `int`, `float`, `fmt`, `==` and `<` are built in, and\n# interpolation is built in. Everything else a program needs to read text - cut\n# it at a separator, join it back, trim it, find a piece, replace a piece, pad a\n# number into a file name - was missing, and the model library worked around it\n# by hand-rolling words() and lines() to read its own animation file.\n#\n# These are written in Avelrik, not in the compiler, so they behave the same on\n# C, JS and WASM for free and cost nothing to keep in step. Every index here\n# counts code points, the same unit len() and substr() use, so an Arabic letter\n# is one character and a split never cuts one in half.\n#\n#   use str\n#   let parts: [str] = str_split(\"walk,run,idle\", \",\")\n#   let name: str = \"frame_\" + str_zeros(7, 4) + \".png\"\n\nfn str_is_space(ch: str) -> bool {\n  return ch == \" \" or ch == \"\\t\" or ch == \"\\n\" or ch == \"\\r\"\n}\n\nfn str_find(s: str, sub: str) -> int {\n  let n: int = len(s)\n  let m: int = len(sub)\n  if m == 0 { return 0 }\n  if m > n { return -1 }\n  var i: int = 0\n  while i <= n - m {\n    if substr(s, i, i + m) == sub { return i }\n    i = i + 1\n  }\n  return -1\n}\n\nfn str_find_from(s: str, sub: str, from: int) -> int {\n  let n: int = len(s)\n  let m: int = len(sub)\n  if m == 0 { return max(0, from) }\n  var i: int = max(0, from)\n  while i <= n - m {\n    if substr(s, i, i + m) == sub { return i }\n    i = i + 1\n  }\n  return -1\n}\n\nfn str_contains(s: str, sub: str) -> bool { return str_find(s, sub) >= 0 }\n\nfn str_starts(s: str, pre: str) -> bool {\n  if len(pre) > len(s) { return false }\n  return substr(s, 0, len(pre)) == pre\n}\n\nfn str_ends(s: str, suf: str) -> bool {\n  let n: int = len(s)\n  let m: int = len(suf)\n  if m > n { return false }\n  return substr(s, n - m, n) == suf\n}\n\nfn str_at(s: str, i: int) -> str {\n  if i < 0 or i >= len(s) { return \"\" }\n  return substr(s, i, i + 1)\n}\n\n# split at a separator: one pass, the builtin, not a substr walk that re-counts\n# code points per call. An empty separator returns the whole string as one\n# element, the same rule as split() itself.\nfn str_split(s: str, sep: str) -> [str] { return split(s, sep) }\n\n# split on any whitespace, dropping empty pieces: the one a reader of a text\n# format actually wants\nfn str_words(s: str) -> [str] {\n  var out: [str] = []\n  var cur: str = \"\"\n  var i: int = 0\n  while i < len(s) {\n    let ch: str = substr(s, i, i + 1)\n    if str_is_space(ch) {\n      if len(cur) > 0 { push(out, cur)\n        cur = \"\" }\n    } else {\n      cur = cur + ch\n    }\n    i = i + 1\n  }\n  if len(cur) > 0 { push(out, cur) }\n  return out\n}\n\nfn str_lines(s: str) -> [str] {\n  var raw: [str] = str_split(s, \"\\n\")\n  var out: [str] = []\n  for line in raw {\n    var t: str = line\n    if len(t) > 0 and substr(t, len(t) - 1, len(t)) == \"\\r\" { t = substr(t, 0, len(t) - 1) }\n    push(out, t)\n  }\n  return out\n}\n\nfn str_join(parts: [str], sep: str) -> str {\n  var out: str = \"\"\n  var i: int = 0\n  while i < len(parts) {\n    if i > 0 { out = out + sep }\n    out = out + parts[i]\n    i = i + 1\n  }\n  return out\n}\n\nfn str_trim(s: str) -> str {\n  var a: int = 0\n  var b: int = len(s)\n  while a < b and str_is_space(substr(s, a, a + 1)) { a = a + 1 }\n  while b > a and str_is_space(substr(s, b - 1, b)) { b = b - 1 }\n  return substr(s, a, b)\n}\n\nlet STR_LOWER: str = \"abcdefghijklmnopqrstuvwxyz\"\nlet STR_UPPER: str = \"ABCDEFGHIJKLMNOPQRSTUVWXYZ\"\n\nfn str_lower(s: str) -> str {\n  var out: str = \"\"\n  var i: int = 0\n  while i < len(s) {\n    let ch: str = substr(s, i, i + 1)\n    let k: int = str_find(STR_UPPER, ch)\n    if k >= 0 {\n      out = out + substr(STR_LOWER, k, k + 1)\n    } else {\n      out = out + ch\n    }\n    i = i + 1\n  }\n  return out\n}\n\nfn str_upper(s: str) -> str {\n  var out: str = \"\"\n  var i: int = 0\n  while i < len(s) {\n    let ch: str = substr(s, i, i + 1)\n    let k: int = str_find(STR_LOWER, ch)\n    if k >= 0 {\n      out = out + substr(STR_UPPER, k, k + 1)\n    } else {\n      out = out + ch\n    }\n    i = i + 1\n  }\n  return out\n}\n\nfn str_replace(s: str, from: str, to: str) -> str {\n  if len(from) == 0 { return s }\n  var out: str = \"\"\n  var i: int = 0\n  var at: int = str_find_from(s, from, 0)\n  while at >= 0 {\n    out = out + substr(s, i, at) + to\n    i = at + len(from)\n    at = str_find_from(s, from, i)\n  }\n  out = out + substr(s, i, len(s))\n  return out\n}\n\nfn str_repeat(s: str, n: int) -> str {\n  var out: str = \"\"\n  var i: int = 0\n  while i < n {\n    out = out + s\n    i = i + 1\n  }\n  return out\n}\n\n# a number padded with leading zeros: frame_0007.png, and the reason a frame\n# sequence sorts in order when a program lists it\nfn str_zeros(n: int, width: int) -> str {\n  var s: str = str(n)\n  while len(s) < width { s = \"0\" + s }\n  return s\n}\n\nfn str_pad_left(s: str, width: int, fill: str) -> str {\n  var out: str = s\n  while len(out) < width { out = fill + out }\n  return out\n}\n\nfn str_pad_right(s: str, width: int, fill: str) -> str {\n  var out: str = s\n  while len(out) < width { out = out + fill }\n  return out\n}\n\n# a float written with a fixed number of decimals and no sign surprises, for\n# text that another program has to read back\nfn str_num(v: float, decimals: int) -> str { return fmt(v, decimals) }\n\n# ---------------------------------------------------------------------------\n# tests: `avelrik test lib/str.avk`\n# ---------------------------------------------------------------------------\ntest \"split keeps the empty ends, and joins back to the same text\" {\n  let parts: [str] = str_split(\"a,b,,c\", \",\")\n  assert(len(parts) == 4, \"four pieces, got {len(parts)}\")\n  assert(parts[0] == \"a\" and parts[1] == \"b\" and parts[2] == \"\" and parts[3] == \"c\", \"the pieces are kept\")\n  assert(str_join(parts, \",\") == \"a,b,,c\", \"join is split backwards\")\n}\n\ntest \"split on an empty separator gives characters, including Arabic\" {\n  let ch: [str] = str_split(\"نص\", \"\")\n  assert(len(ch) == 2, \"two code points, got {len(ch)}\")\n  assert(ch[0] == \"ن\", \"the first is the first letter\")\n}\n\ntest \"trim takes whitespace off both ends only\" {\n  assert(str_trim(\"  a b  \") == \"a b\", \"inner spaces stay\")\n  assert(str_trim(\"\\n\\t x \\r\\n\") == \"x\", \"tabs and newlines go too\")\n  assert(str_trim(\"\") == \"\", \"empty stays empty\")\n}\n\ntest \"find, starts, ends and contains agree with each other\" {\n  assert(str_find(\"model.avk\", \".avk\") == 5, \"find gives the code point index\")\n  assert(str_find(\"model.avk\", \".obj\") == -1, \"a miss is -1\")\n  assert(str_starts(\"model.avk\", \"mod\"), \"starts\")\n  assert(not str_starts(\"model.avk\", \"avk\"), \"starts is not contains\")\n  assert(str_ends(\"model.avk\", \".avk\"), \"ends\")\n  assert(str_contains(\"model.avk\", \"del\"), \"contains\")\n}\n\ntest \"replace changes every occurrence and leaves the rest alone\" {\n  assert(str_replace(\"a.b.c\", \".\", \"/\") == \"a/b/c\", \"every dot\")\n  assert(str_replace(\"aaa\", \"aa\", \"b\") == \"ba\", \"left to right, no rescan\")\n  assert(str_replace(\"abc\", \"\", \"x\") == \"abc\", \"an empty needle changes nothing\")\n}\n\ntest \"words drops the empty pieces a split would keep\" {\n  let w: [str] = str_words(\"  avelrik-anim 1\\n 24 8 \")\n  assert(len(w) == 4, \"four words, got {len(w)}\")\n  assert(w[0] == \"avelrik-anim\" and w[1] == \"1\" and w[3] == \"8\", \"in order\")\n}\n\ntest \"lines handles a trailing carriage return\" {\n  let l: [str] = str_lines(\"one\\r\\ntwo\\nthree\")\n  assert(len(l) == 3, \"three lines, got {len(l)}\")\n  assert(l[0] == \"one\", \"the \\\\r is not part of the line\")\n}\n\ntest \"case conversion is ASCII and leaves other letters alone\" {\n  assert(str_upper(\"avk 1.2\") == \"AVK 1.2\", \"upper\")\n  assert(str_lower(\"AVK\") == \"avk\", \"lower\")\n  assert(str_upper(\"نص\") == \"نص\", \"Arabic is untouched\")\n}\n\ntest \"padding a number makes a file name that sorts\" {\n  assert(str_zeros(7, 4) == \"0007\", \"zeros\")\n  assert(str_zeros(1234, 2) == \"1234\", \"a wider number is not cut\")\n  assert(str_pad_left(\"x\", 3, \".\") == \"..x\", \"pad left\")\n  assert(str_pad_right(\"x\", 3, \".\") == \"x..\", \"pad right\")\n  assert(str_repeat(\"ab\", 3) == \"ababab\", \"repeat\")\n}\n\ntest \"a line of a text file reads back as numbers\" {\n  let line: str = \"joint 3 0.5 -1.25 2\"\n  let w: [str] = str_words(line)\n  assert(w[0] == \"joint\", \"the tag\")\n  assert(int(w[1]) == 3, \"an int\")\n  assert(abs(float(w[2]) - 0.5) < 0.0001, \"a float\")\n  assert(abs(float(w[3]) + 1.25) < 0.0001, \"a negative float\")\n}\n" };
  function __norm(p) {
    var parts = String(p).split('/'), out = [];
    for (var i = 0; i < parts.length; i++) {
      var s = parts[i];
      if (!s || s === '.') continue;
      if (s === '..') { out.pop(); continue; }
      out.push(s);
    }
    return out.join('/');
  }
  var __path = {
    sep: '/',
    join: function () { return __norm(Array.prototype.slice.call(arguments).join('/')); },
    resolve: function () { return __norm(Array.prototype.slice.call(arguments).join('/')); },
    dirname: function (p) { var n = __norm(p).split('/'); n.pop(); return n.join('/'); },
    basename: function (p) { var n = __norm(p).split('/'); return n[n.length - 1]; },
    isAbsolute: function (p) { return String(p).charAt(0) === '/'; }
  };
  var __fs = {
    readFileSync: function (p) {
      var k = __norm(p);
      if (__VFS[k] === undefined) throw new Error('fs shim: no such file in the virtual fs: ' + p);
      return __VFS[k];
    },
    existsSync: function (p) { return __VFS[__norm(p)] !== undefined; },
    statSync: function (p) { if (__VFS[__norm(p)] === undefined) throw new Error('fs shim: no such file: ' + p); return { isFile: function () { return true; } }; }
  };
  // ---- Buffer shim: the C and WASM emitters turn strings into UTF-8 bytes and
  // ---- write one little-endian int32. That is the whole of what they use.
  var __Buffer = {
    from: function (s, enc) { return new TextEncoder().encode(String(s)); },
    alloc: function (n) {
      var u = new Uint8Array(n);
      u.writeInt32LE = function (v, o) { new DataView(u.buffer).setInt32(o, v | 0, true); return o + 4; };
      return u;
    },
    isBuffer: function () { return false; }
  };
  var __shims = { fs: __fs, path: __path, buffer: { Buffer: __Buffer } };

  global.Buffer = __Buffer;
  var defs = {};
  // ---- src/browser_entry.js (22 lines)
  defs[0] = { file: "src/browser_entry.js", deps: [{"spec":"./compiler","id":1},{"spec":"./compiler","id":1},{"spec":"./emit_c","id":2},{"spec":"./compiler","id":1},{"spec":"./emit_c","id":2},{"spec":"./emit_js","id":6},{"spec":"./compiler","id":1},{"spec":"./emit_c","id":2},{"spec":"./emit_js","id":6},{"spec":"./emit_wasm","id":7},{"spec":"./compiler","id":1},{"spec":"./emit_c","id":2},{"spec":"./emit_js","id":6},{"spec":"./emit_wasm","id":7},{"spec":"./opt","id":8},{"spec":"./compiler","id":1},{"spec":"./emit_c","id":2},{"spec":"./emit_js","id":6},{"spec":"./emit_wasm","id":7},{"spec":"./opt","id":8}], fn: function (module, exports, require, __dirname, __filename) {
'use strict';
// browser_entry.js - the compiler's front door for a browser bundle.
// Same pipeline as bin/avelrik.js compile(), minus the CLI: no filesystem, no
// child processes, no output writing. Whatever this cannot do in a browser is
// exactly what a page-hosted compiler cannot do either.
const { lex, Parser, check, QError, expandModules, parseSource } = require('./compiler');
const { emitC } = require('./emit_c');
const { emitJS, webPage } = require('./emit_js');
const { emitWasm } = require('./emit_wasm');
const { optimize } = require('./opt');

function compile(src, target, opts = {}) {
  const prog = parseSource(src, { target });
  const info = check(prog, { target: target === 'c' ? 'c' : 'js', gui: !!opts.gui });
  if (target === 'c') { if (opts.opt !== false) optimize(prog, opts.opt || {}); return emitC(prog, info, opts); }
  if (target === 'wasm') return emitWasm(prog, info, opts);
  const js = emitJS(prog, info, opts);
  return target === 'web' ? webPage(js, opts.title || 'Avelrik') : js;
}

module.exports = { compile, lex, check, QError };

  } };
  // ---- src/compiler.js (1554 lines)
  defs[1] = { file: "src/compiler.js", deps: [{"spec":"fs","id":null},{"spec":"path","id":null}], fn: function (module, exports, require, __dirname, __filename) {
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
      if (src[j] === '.' && src[j + 1] !== '.' && !/[A-Za-z_]/.test(src[j + 1] || '')) { isF = true; j++; while (/[0-9_]/.test(src[j] || '')) j++; }
      if (/[eE]/.test(src[j] || '') && /[0-9+-]/.test(src[j + 1] || '')) { isF = true; j += 2; while (/[0-9]/.test(src[j] || '')) j++; }
      const txt = src.slice(i, j).replace(/_/g, '');
      push('num', Number(txt), { isF });
      i = j; continue;
    }
    if (c === '.' && /[0-9]/.test(src[i + 1] || '')) {
      let j = i + 1; while (/[0-9_]/.test(src[j] || '')) j++;
      if (/[eE]/.test(src[j] || '') && /[0-9+-]/.test(src[j + 1] || '')) { j += 2; while (/[0-9]/.test(src[j] || '')) j++; }
      push('num', Number(src.slice(i, j).replace(/_/g, '')), { isF: true });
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
      const n = this.ident(); this.expect(':'); const f = { n, t: this.type() };
      if (this.eat('=')) {
        const save = this.noLit; this.noLit = 0;
        f.def = this.expr();
        this.noLit = save;
        this.litOnly(f.def, name, n);
      }
      fields.push(f);
      if (!this.eat(',')) this.eat(';');
    }
    this.expect('}');
    return { k: 'struct', name, fields, line };
  }
  // A field default has to be a literal, so that a literal left out of a struct
  // literal is a value the reader can see at the declaration, not a call that
  // runs somewhere else. Checked at parse time so the error names the field.
  litOnly(e, st, field) {
    if (e.k === 'num' || e.k === 'strlit' || e.k === 'bool') return;
    if (e.k === 'arr') { for (const it of e.items) this.litOnly(it, st, field); return; }
    if (e.k === 'slit') { for (const f of e.fields) this.litOnly(f.e, st, field); return; }
    const what = { call: 'a call', id: 'a name', bin: 'an expression', un: 'an expression', fld: 'a field read', idx: 'an index', ctor: 'an enum value', evariant: 'an enum value' }[e.k] || 'an expression';
    throw new QError(`default for ${st}.${field} must be a literal - a number, a string, true or false, an array of those, or a struct literal - not ${what}`, e.line);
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
  // A name declared twice is a collision between two files far more often than a
  // mistake inside one, and the line the parser reports for a spliced module is
  // the program's own line 1, so a bare "defined twice" reads as a language
  // break rather than as two declarations meeting. Name both of them.
  const whereDecl = (d) => {
    if (!d) return 'somewhere';
    const file = d._file ? 'lib/' + d._file : 'this program';
    let sig;
    if (d.k === 'fn') {
      sig = 'fn ' + d.name + '(' + (d.params || []).map(p => p.n + ': ' + p.t).join(', ') + ')'
        + (d.ret && d.ret !== 'void' ? ' -> ' + d.ret : '');
    } else if (d.k === 'struct') {
      sig = 'struct ' + d.name + ' { ' + (d.fields || []).map(f => f.n + ': ' + f.t).join(', ') + ' }';
    } else {
      sig = d.k + ' ' + d.name;
    }
    return file + ':' + d.line + '  ' + sig;
  };
  const twice = (what, a, b) => new QError(what + ' defined twice, in two places:\n  '
    + whereDecl(a) + '\n  ' + whereDecl(b), b.line);
  for (const d of prog.decls) {
    if (d.k === 'struct') {
      if (structs.has(d.name)) throw twice('struct ' + d.name, structs.get(d.name), d);
      structs.set(d.name, d);
    }
  }
  for (const d of prog.decls) {
    if (d.k !== 'enum') continue;
    if (enums.has(d.name) || structs.has(d.name)) throw twice(d.name, enums.get(d.name) || structs.get(d.name), d);
    const seen = new Set();
    for (const v of d.variants) { if (seen.has(v.n)) throw new QError(`${d.name}.${v.n} defined twice`, d.line); seen.add(v.n); }
    enums.set(d.name, d);
  }
  const traits = new Map(), impls = new Map();   // impls: struct -> Map(method -> decl)
  for (const d of prog.decls) {
    if (d.k !== 'trait') continue;
    if (traits.has(d.name) || structs.has(d.name) || enums.has(d.name)) throw twice(d.name, traits.get(d.name) || structs.get(d.name) || enums.get(d.name), d);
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
    if (fns.has(d.name) || generics.has(d.name)) throw twice('function ' + d.name, fns.get(d.name) || generics.get(d.name), d);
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
  const declare = (n, t, mut, line) => {
    // both emitters mangle every name to v_<name>, so a top-level name that
    // matches a function the program uses is a C redeclaration and a JS
    // duplicate declaration: the error belongs here, not in gcc's output
    if (scopes.length === 1 && fns.has(n)) throw new QError(`top-level name '${n}' collides with the function ${n}(); rename one of them`, line);
    if (scopes[scopes.length - 1].has(n)) throw new QError(`'${n}' already defined here`, line); scopes[scopes.length - 1].set(n, { t, mut, owner: curFn ? curFn.name : '$main', ownerFn: curFn || null }); };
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
          // the same field twice used to compile and the last one won, silently,
          // which is how a generated patch can change a value and look correct
          if (seen.has(f.n)) throw new QError(`${e.name} names field '${f.n}' twice in one literal`, (f && f.line) || e.line);
          const fd = d.fields.find(x => x.n === f.n);
          if (!fd) throw new QError(`${e.name} has no field '${f.n}'`, e.line);
          seen.add(f.n);
        }
        // A field left out takes its declared default. The default is SPLICED IN
        // HERE, as a fresh copy of the declaration's expression, once per literal
        // site - never hoisted to a shared constant and never evaluated once.
        // Hoisting is the tempting optimisation and it is wrong: two literals
        // would share one array, mutating one would change the other, and the
        // difference would be invisible until someone pushed to it. The copy is
        // also what lets each site be typed and emitted on its own.
        for (const fd of d.fields) if (!seen.has(fd.n)) {
          if (!fd.def) throw new QError(`missing field '${fd.n}' in ${e.name}`, e.line);
          e.fields.push({ n: fd.n, e: JSON.parse(JSON.stringify(fd.def)), line: e.line });
        }
        for (const f of e.fields) {
          const fd = d.fields.find(x => x.n === f.n);
          const t = expr(f.e, fd.t);
          if (!assignable(t, fd.t)) throw new QError(`field ${f.n} is ${fd.t}, got ${t}`, e.line);
        }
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
    // A local binding beats a global function of the same name. It used to be
    // the other way round, so a library function with a parameter called `paint`
    // called the user's global `paint` instead of its own parameter, and the
    // error landed inside a file the user had never opened:
    //   video.avk: line 1: paint takes 2 argument(s), got 1
    // A parameter is the most local binding there is; nothing shadows it.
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
      case 'split': { need(e, 2); if (expr(A[0]) !== 'str' || expr(A[1]) !== 'str') throw new QError('split(text, separator)', line); return e.t = '[str]'; }
      case 'chars': { need(e, 1); if (expr(A[0]) !== 'str') throw new QError('chars(text)', line); return e.t = '[int]'; }
      case 'bytes_of': { need(e, 1); if (expr(A[0]) !== 'str') throw new QError('bytes_of(text)', line); return e.t = '[int]'; }
      case 'chr': { need(e, 1); if (expr(A[0]) !== 'int') throw new QError('chr(code point)', line); return e.t = 'str'; }
      case 'ord': { need(e, 1); if (expr(A[0]) !== 'str') throw new QError('ord(text)', line); return e.t = 'int'; }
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
const MODULE_DIR = path.join(__dirname, '..', 'lib');
function moduleSource(name) {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) throw new QError(`'${name}' is not a module name`);
  const file = path.join(MODULE_DIR, name + '.avk');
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
const MODELS_DIR = path.join(__dirname, '..', 'lib', 'models');
// families.txt names the group the way a biologist would; the file is named
// after the body plan. Both names are real, so the mapping is written down once.
const MODEL_FAMILY_FILE = {
  amphibians: 'amph', arachnids: 'arach', birds: 'bird', crustaceans: 'crust',
  fish: 'fish', reptiles: 'herp', insects: 'insect', mammals: 'quad',
};
const MODEL_FAMILY_ORDER = ['amph', 'arach', 'bird', 'crust', 'fish', 'herp', 'insect', 'quad'];
const MODEL_SPINE = ['anatomy', 'audit', 'palettes', 'palettes_gen'];

function modelsFile(name) {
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
    for (const d of mod.decls) if (d.k !== 'use' && d.k !== 'test') { d._file = 'models'; decls.push(d); }
    for (const st of mod.stmts) stmts.push(st);
  };
  for (const d of prog.decls) if (d.k === 'use') { if (d.name === 'models') loadModels(d.list, d.line); else load(d.name, d.line); }
  for (const d of prog.decls) if (d.k !== 'use') decls.push(d);
  for (const st of prog.stmts) stmts.push(st);
  pruneModules(decls, stmts);
  return { decls, stmts };
}

module.exports = { lex, Parser, check, QError, isArr, elOf, isMap, mapKV, isFn, fnSig, isNum, WEB, MEDIA, DOWNLOAD, expandModules, moduleSource, parseSource };

  } };
  // ---- src/emit_c.js (841 lines)
  defs[2] = { file: "src/emit_c.js", deps: [{"spec":"./compiler","id":1},{"spec":"./img_c","id":3},{"spec":"./compiler","id":1},{"spec":"./img_c","id":3},{"spec":"./ai_c","id":4},{"spec":"./compiler","id":1},{"spec":"./img_c","id":3},{"spec":"./ai_c","id":4},{"spec":"./dl_c","id":5},{"spec":"./compiler","id":1},{"spec":"./img_c","id":3},{"spec":"./ai_c","id":4},{"spec":"./dl_c","id":5}], fn: function (module, exports, require, __dirname, __filename) {
'use strict';
const { isArr, elOf, isMap, mapKV, isFn, fnSig, isNum, QError } = require('./compiler');
const IMG_C = require('./img_c');
const AI_C = require('./ai_c');
const DL_C = require('./dl_c');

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
static long q_line = 0;
// Which file that line belongs to: an index into q_file_tab, or -1 for the
// program itself. A runtime error inside a module has to name the module: its
// line numbers do not exist anywhere in the file the person wrote.
static const char** q_files = 0;
static int q_file_n = 0;
static int q_fl = -1;
static void q_fatal(const char* m){ fflush(stdout); if (q_line > 0 && q_fl >= 0 && q_fl < q_file_n) fprintf(stderr, "%s: line %ld: %s\\n", q_files[q_fl], q_line, m); else if (q_line > 0) fprintf(stderr, "runtime error at line %ld: %s\\n", q_line, m); else fprintf(stderr, "runtime error: %s\\n", m); exit(1); }
// ---- recursion depth ------------------------------------------------------
// Every user function enters here and leaves on the way out (including on a
// tail call, which decrements before the call so a tail-recursive loop keeps
// working). The counter, not the C stack, is what stops runaway recursion: the
// same limit is used by the page backend, so a program behaves the same in the
// playground as it does installed.
#define Q_MAX_DEPTH 5000
static int64_t q_depth = 0;
static void q_depth_enter(void){ if (++q_depth > Q_MAX_DEPTH) q_fatal("recursion too deep (limit 5000)"); }
static void q_depth_leave(void){ if (q_depth > 0) q_depth--; }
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
static int64_t q_gc_gen;  // bumped by every collection: a cached byte offset is only valid within one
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
/* The collector's stack scan is deliberately conservative: it reads every word
   between two stack addresses, including words that belong to no live object.
   AddressSanitizer treats those reads as redzone violations, so the scan is
   excluded from instrumentation instead of being made slower and narrower. */
#if defined(__GNUC__)
#define Q_NO_ASAN __attribute__((no_sanitize_address))
#else
#define Q_NO_ASAN
#endif
Q_NO_ASAN static void q_markrange(void* lo, void* hi){
  uintptr_t a = ((uintptr_t)lo + 7) & ~(uintptr_t)7;
  for (; a + 8 <= (uintptr_t)hi; a += 8) q_markword(*(uintptr_t*)a);
}
static void q_drain(void){ while (q_msp) { QObj* o = q_mstack[--q_msp]; q_markrange(o->p, o->p + o->n); } }
Q_NO_ASAN __attribute__((noinline)) static void q_scan_stack(void){
  /* Scan this thread's stack from the current frame up to the frame the program
     started in, and no further: the old upper bound ran 64 bytes past the top of
     the stack, which is memory the collector does not own (ASan reports it as a
     stack-buffer-overflow on any run that triggers a collection). */
  volatile char m = 0; (void)m;
  void* lo = (void*)&m; void* hi = (void*)q_stack_base;
  if (hi > lo) q_markrange(lo, hi);
  q_drain();
}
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
  q_gc_gen++;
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
/* how a number becomes text, the same on every target: a half goes away from
   zero (the rule round() uses), a zero has no sign, and the special values
   are spelled nan, inf and -inf instead of whatever the C library prints */
static Str q_fmt(double v, int64_t d){ char b[400]; if (d < 0) d = 0; if (d > 40) d = 40;
  if (v != v) v = NAN;
  if (v == 0.0) v = fabs(v);
  if (v == v && fabs(v) < 1e15) { double s = 1.0; for (int64_t i = 0; i < d; i++) s *= 10.0;
    double y = v * s; v = (y < 0.0 ? -round(-y) : round(y)) / s; if (v == 0.0) v = fabs(v); }
  int n = snprintf(b, 400, "%.*f", (int)d, v); char* p = q_sa(n + 1); memcpy(p, b, n + 1); return (Str){p, n}; }
static Str q_str_f(double v){ return q_fmt(v, 6); }
static inline Str q_str_b(bool v){ return v ? (Str){"true",4} : (Str){"false",5}; }
static int64_t q_cp_len(Str s){ int64_t n = 0; for (int64_t i = 0; i < s.n; i++) if (((unsigned char)s.p[i] & 0xC0) != 0x80) n++; return n; }
// a code-point index to a byte offset: every byte that is not a UTF-8
// continuation byte starts one code point
static int64_t q_cp_off(Str s, int64_t cp){ int64_t seen = 0, i = 0; while (i < s.n && seen < cp) { i++; if (((unsigned char)s.p[i] & 0xC0) != 0x80) seen++; } return i; }
// a code-point index to a byte offset, remembering the last answer for this
// string. Every character loop is a sequential walk, and without the hint each
// substr() counts code points from the start of the string, which makes the walk
// quadratic: 75,000 characters cost 4.5 s. The hint is two slots, one for the
// start of the last substring and one for its end, and it is only used inside one
// garbage-collection generation - the collector never moves a live object, so
// within a generation a pointer and a length identify one string, and a recycled
// address cannot be mistaken for it.
typedef struct { const char* p; int64_t n, cp, off, gen; } QHint;
static QHint q_hint[2];
static int64_t q_cp_hint(Str s, int64_t k, int slot){
  if (k <= 0) return 0;
  QHint* h = &q_hint[slot];
  int64_t seen, i;
  if (h->gen == q_gc_gen && h->p == s.p && h->n == s.n) {
    seen = h->cp; i = h->off;
    if (k >= seen) { while (i < s.n && seen < k) { i++; if (((unsigned char)s.p[i] & 0xC0) != 0x80) seen++; } }
    else { while (seen > k && i > 0) { i--; while (i > 0 && ((unsigned char)s.p[i] & 0xC0) == 0x80) i--; seen--; } }
  } else {
    seen = 0; i = 0;
    while (i < s.n && seen < k) { i++; if (((unsigned char)s.p[i] & 0xC0) != 0x80) seen++; }
    h->p = s.p; h->n = s.n; h->gen = q_gc_gen;
  }
  h->cp = seen; h->off = i;
  return i;
}
static Str q_substr(Str s, int64_t a, int64_t b){ if (a < 0) a = 0; if (b < a) b = a; int64_t pa = q_cp_hint(s, a, 0), pb = q_cp_hint(s, b, 1); return (Str){s.p + pa, pb - pa}; }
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
void q_gfx_line(double x1, double y1, double x2, double y2);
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

const FS_C = `#include <sys/stat.h>
#include <sys/types.h>
#include <dirent.h>
#ifdef _WIN32
#include <direct.h>
#endif
static Str q_sdup(const char* s){ size_t n = strlen(s); char* p = q_sa(n + 1); memcpy(p, s, n + 1); return (Str){p, (int64_t)n}; }
static int64_t q_file_size(Str path){ struct stat st; if (stat(q_z(path), &st) != 0) return -1; return (int64_t)st.st_size; }
#ifdef _WIN32
// mingw's mkdir takes one argument; the two-argument form is POSIX. This was
// never compiled for Windows until a cross compiler was installed on 9 Dec 2026,
// and it was the first error the Windows GUI target had ever produced.
static bool q_dir_make(Str path){ struct stat st; if (stat(q_z(path), &st) == 0) return true; return _mkdir(q_z(path)) == 0; }
#else
static bool q_dir_make(Str path){ struct stat st; if (stat(q_z(path), &st) == 0) return true; return mkdir(q_z(path), 0777) == 0; }
#endif
static Str q_file_read(Str path){ FILE* f = fopen(q_z(path), "rb");
  if (!f) { char m[1024]; snprintf(m, sizeof m, "file_read: cannot open %s", q_z(path)); q_fatal(m); } fseek(f, 0, SEEK_END); long n = ftell(f); fseek(f, 0, SEEK_SET); if (n < 0) n = 0; char* b = q_sa((size_t)n + 1); size_t got = n > 0 ? fread(b, 1, (size_t)n, f) : 0; fclose(f); b[got] = 0; return (Str){b, (int64_t)got}; }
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

// does the program call this built-in anywhere? the answer decides whether a
// runtime function that needs a type only this call uses gets emitted at all
function usesCall(prog, name) {
  let hit = false;
  const walk = x => {
    if (hit || !x || typeof x !== 'object') return;
    if (Array.isArray(x)) { for (const y of x) walk(y); return; }
    if (x.k === 'call' && x.name === name) { hit = true; return; }
    for (const k of Object.keys(x)) if (k !== 'k') walk(x[k]);
  };
  walk(prog);
  return hit;
}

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
  // every module a statement can come from, in the order first seen, so a
  // statement can store a small index instead of a string
  const modFiles = [];
  const fileIdx = f => { if (!f) return -1; let i = modFiles.indexOf(f); if (i < 0) { modFiles.push(f); i = modFiles.length - 1; } return i; };
  let curFl = -1;
  let flDone = false;   // has q_fl been written for the function being emitted
  for (const d of fns.values()) fileIdx(d._file);
  for (const d of implFns) fileIdx(d._file);
  for (const c of closures) fileIdx(c._file);
  out.push((opts.unsafe ? '#define QUNSAFE 1\n' : '') + (opts.nogc ? '#define QNOGC 1\n' : '') + PRELUDE + MEDIA_C + FS_C + DL_C.TEXT + AI_C + embedC(opts.embed) + (opts.gui ? GUI_DECLS : ''));

  // forward declarations
  for (const d of structs.values()) L(`typedef struct ${tn(d.name)} ${tn(d.name)};`);
  for (const d of EN.values()) L(`typedef struct ${tn(d.name)} ${tn(d.name)};`);
  const arrTypes = [...types];
  // include element types nested inside
  const all = new Set(); const add = t => { if (isArr(t)) { add(elOf(t)); all.add(t); } };
  arrTypes.forEach(add);
  // an enum variant can carry a map or an array that the program never names
  // anywhere else, and the checker registers payload types through its own
  // path, so a variant field is walked here before the lists are taken: without
  // this the enum struct names M_str_S_v_Json and no such type is ever emitted
  for (const d of EN.values()) for (const v of d.variants) for (const f of v.fields) {
    if (isMap(f.t)) types.add(f.t);
    if (isArr(f.t)) types.add(f.t);
  }
  const mapList = [...types].filter(isMap);
  // map_keys() hands back an array of the key type, so that array type always
  // needs emitting even when the program never builds one itself
  for (const t of mapList) add('[' + mapKV(t)[0] + ']');
  // chars() and bytes_of() hand back an [int], so that array type needs emitting
  // even when the program never names one itself - the same reason map_keys()
  // registers its key array above. Without this a program whose only array is
  // the one chars() returns fails to compile: unknown type name 'A_int'.
  if (usesCall(prog, 'chars') || usesCall(prog, 'bytes_of')) add('[int]');
  const arrList = [...all];
  for (const t of arrList) L(`typedef struct ${tn(t)} ${tn(t)};`);
  // a map type can be named by an enum variant, and the variants are written
  // before the map structs are defined further down, so the map needs its
  // forward typedef here with the arrays. Without it the variant field names a
  // type the compiler has never seen and gcc refuses the file.
  for (const t of mapList) L(`typedef struct ${tn(t)} ${tn(t)};`);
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
  if (usesCall(prog, 'chars') || usesCall(prog, 'ord')) {
    L(`static int64_t q_ord(Str s){ if (s.n == 0) return 0xFFFD; const unsigned char* p = (const unsigned char*)s.p; int64_t cp; int extra; if (p[0] < 0x80) return p[0]; else if ((p[0] & 0xE0) == 0xC0) { cp = p[0] & 0x1F; extra = 1; } else if ((p[0] & 0xF0) == 0xE0) { cp = p[0] & 0x0F; extra = 2; } else if ((p[0] & 0xF8) == 0xF0) { cp = p[0] & 0x07; extra = 3; } else return 0xFFFD; if (s.n < extra + 1) return 0xFFFD; for (int k = 1; k <= extra; k++) cp = (cp << 6) | (p[k] & 0x3F); return cp; }`);
  }
  if (usesCall(prog, 'bytes_of')) {
    L(`static A_int* q_bytes_of(Str s){ A_int* a = A_int_new(); for (int64_t i = 0; i < s.n; i++) A_int_push(a, (int64_t)(unsigned char)s.p[i]); return a; }`);
  }
  if (usesCall(prog, 'chars')) {
    L(`static A_int* q_chars(Str s){ A_int* a = A_int_new(); int64_t i = 0; while (i < s.n) { int64_t j = i + 1; while (j < s.n && ((unsigned char)s.p[j] & 0xC0) == 0x80) j++; A_int_push(a, q_ord((Str){s.p + i, j - i})); i = j; } return a; }`);
  }
  if (usesCall(prog, 'chr')) {
    L(`static Str q_chr(int64_t n){ if (n < 0 || n > 0x10FFFF || (n >= 0xD800 && n <= 0xDFFF)) n = 0xFFFD; char b[4]; int len; if (n < 0x80) { b[0] = (char)n; len = 1; } else if (n < 0x800) { b[0] = (char)(0xC0 | (n >> 6)); b[1] = (char)(0x80 | (n & 0x3F)); len = 2; } else if (n < 0x10000) { b[0] = (char)(0xE0 | (n >> 12)); b[1] = (char)(0x80 | ((n >> 6) & 0x3F)); b[2] = (char)(0x80 | (n & 0x3F)); len = 3; } else { b[0] = (char)(0xF0 | (n >> 18)); b[1] = (char)(0x80 | ((n >> 12) & 0x3F)); b[2] = (char)(0x80 | ((n >> 6) & 0x3F)); b[3] = (char)(0x80 | (n & 0x3F)); len = 4; } char* p = q_sa(len + 1); memcpy(p, b, len); p[len] = 0; return (Str){p, len}; }`);
  }
  if (usesCall(prog, 'split')) {
    L(`static A_str* q_split(Str s, Str sep){ A_str* a = A_str_new(); if (sep.n == 0) { A_str_push(a, s); return a; } int64_t start = 0, i = 0; while (i + sep.n <= s.n) { if (memcmp(s.p + i, sep.p, sep.n) == 0) { A_str_push(a, (Str){s.p + start, i - start}); i += sep.n; start = i; } else i++; } A_str_push(a, (Str){s.p + start, s.n - start}); return a; }`);
  }
  if (usesCall(prog, 'dir_list')) {
    L(`static A_str* q_dir_list(Str path){ A_str* a = A_str_new(); DIR* d = opendir(q_z(path)); if (!d) return a; struct dirent* e; while ((e = readdir(d))) { if (e->d_name[0] == '.' && (e->d_name[1] == 0 || (e->d_name[1] == '.' && e->d_name[2] == 0))) continue; A_str_push(a, q_sdup(e->d_name)); } closedir(d); return a; }`);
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
  if (arrList.includes('[int]')) L(IMG_C + DL_C.BYTES);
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
  // A float literal has to reach C as a double. JavaScript prints anything at or
  // above 1e21 in exponent form, and "3e+38" is already a double to C, so
  // adding ".0" to it made "3e+38.0", which gcc rejects as an invalid suffix on
  // a floating constant. Add the ".0" only to a form that has neither a dot nor
  // an exponent.
  const num = e => {
    if (e.t !== 'float') return e.v > 9007199254740991 ? `${e.v}ULL` : `${e.v}LL`;
    const s = String(e.v);
    return /[.eE]/.test(s) ? s : s + '.0';
  };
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
      case 'await': throw new QError('async functions need the JS backend: build with --target js');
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
    if (e.dl) return `q_dl_${n.slice(9)}(${A.map(ex).join(', ')})`;
    if (e.user) return `${mangle(n)}(${A.map(ex).join(', ')})`;
    if (e.web) {
      if (n === 'dir_list') return `q_dir_list(${ex(A[0])})`;
      if (n === 'dir_make') return `q_dir_make(${ex(A[0])})`;
      if (n === 'file_size') return `q_file_size(${ex(A[0])})`;
      if (n === 'frame') return `q_frame(${mangle(A[0].name)})`;
      // a drawn line is q_gfx_line: q_line is the runtime's line-number global, and
      // the two in one C file is what broke every --gui build since 1.2.1
      if (n === 'line') return `q_gfx_line(${A.map(ex).join(', ')})`;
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
      case 'band': return `((int64_t)(uint32_t)((uint32_t)${ex(A[0])} & (uint32_t)${ex(A[1])}))`;
      case 'bor': return `((int64_t)(uint32_t)((uint32_t)${ex(A[0])} | (uint32_t)${ex(A[1])}))`;
      case 'bxor': return `((int64_t)(uint32_t)((uint32_t)${ex(A[0])} ^ (uint32_t)${ex(A[1])}))`;
      case 'shl': return `((int64_t)(uint32_t)((uint32_t)${ex(A[0])} << ((uint32_t)${ex(A[1])} & 31u)))`;
      case 'shr': return `((int64_t)((uint32_t)${ex(A[0])} >> ((uint32_t)${ex(A[1])} & 31u)))`;
      case 'sqrt': case 'sin': case 'cos': case 'tan': case 'asin': case 'acos':
      case 'floor': case 'ceil': case 'round': case 'exp': return `${n}(${ex(A[0])})`;
      case 'log': return `log(${ex(A[0])})`;
      case 'pow': return `pow(${ex(A[0])}, ${ex(A[1])})`;
      case 'atan2': return `atan2(${ex(A[0])}, ${ex(A[1])})`;
      case 'abs': return e.t === 'int' ? `q_absi(${ex(A[0])})` : `fabs(${ex(A[0])})`;
      case 'min': case 'max': return `q_${n}${e.t === 'int' ? 'i' : 'f'}(${ex(A[0])}, ${ex(A[1])})`;
      case 'substr': return `q_substr(${ex(A[0])}, ${ex(A[1])}, ${ex(A[2])})`;
      case 'split': return `q_split(${ex(A[0])}, ${ex(A[1])})`;
      case 'chars': return `q_chars(${ex(A[0])})`;
      case 'bytes_of': return `q_bytes_of(${ex(A[0])})`;
      case 'chr': return `q_chr(${ex(A[0])})`;
      case 'ord': return `q_ord(${ex(A[0])})`;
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
  // A statement needs the line in a global only if it can actually fail: an
  // index, a call, a method call, a division, an allocation, or a cast from a
  // string. A pure assignment or a comparison cannot raise, so the store buys
  // nothing - and inside a loop body that store is exactly what costs. Anything
  // not recognised as pure keeps its line, so the failure mode is a line number
  // that is written too often, never one that is missing.
  const RAISING_KIND = new Set(['idx', 'call', 'mcall', 'arr', 'slit', 'ctor', 'evariant']);
  // a builtin that raises has no callee to set the line number, so the call
  // itself is the statement that can raise. file_read raises now that a missing
  // path is an error instead of an empty string; without this entry its message
  // would print without the line, which is the thing the error work was for.
  const RAISING_BUILTINS = new Set(['file_read', 'assert']);
  function canRaise(e) {
    if (!e || typeof e !== 'object') return false;
    if (RAISING_KIND.has(e.k)) return true;
    if (e.k === 'call' && RAISING_BUILTINS.has(e.name)) return true;
    if (e.k === 'bin' && (e.op === '/' || e.op === '%')) return true;
    for (const key of Object.keys(e)) {
      const v = e[key];
      if (Array.isArray(v)) { if (v.some(x => canRaise(x))) return true; }
      else if (v && typeof v === 'object' && v.k) { if (canRaise(v)) return true; }
    }
    return false;
  }
  const ind = n => '  '.repeat(n);
  function st(s, d, brk) {
    const I = ind(d);
    // the line the program is on, so a runtime error can say where it happened:
    // one store per statement, and q_oob and q_fatal read it
    if (s.line && canRaise(s)) {
      L(`${I}q_line = ${s.line};`);
      // q_fl names the file a runtime error happened in, and it can only change
      // when the emitted function changes, because a function belongs to one
      // file. Writing it after every statement put two global stores in the body
      // of every loop: a counting loop took 9.2 ms in 1.2.1 and 25.9 ms in
      // 1.2.2, and the other phases only hid it because they do real work per
      // iteration. Once per function is the same information for the cost of a
      // store that runs once.
      if (!flDone) { L(`${I}q_fl = ${curFl};`); flDone = true; }
    }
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
      case 'ret': {
        // The depth counter must fall when the frame dies, not before the
        // expression runs. A direct call in return position is a tail call, so
        // the frame is gone before the callee starts and the counter can drop
        // first (that keeps a tail-recursive loop flat). Anything else keeps the
        // frame alive until the expression is evaluated, so the value is taken
        // first and the counter drops after it.
        if (!s.e) { L(`${I}q_depth_leave(); return;`); break; }
        const isTail = s.e.k === 'call' || s.e.k === 'mcall';
        if (isTail) { L(`${I}q_depth_leave(); return ${adapt(s.e, curRet)};`); break; }
        L(`${I}{ ${ct(curRet)} q_ret = ${adapt(s.e, curRet)}; q_depth_leave(); return q_ret; }`);
        break;
      }
      case 'break': L(`${I}break;`); break;
      case 'continue': L(`${I}continue;`); break;
      case 'expr': L(`${I}${s.e.name === 'print' || true ? '(void)' : ''}${ex(s.e)};`); break;
    }
  }
  L(`static const char* q_file_tab[] = {${modFiles.map(f => JSON.stringify(f)).join(', ') || '0'}};`);
  for (const d of implFns) {
    curFl = fileIdx(d._file);
    curRet = d.ret;
    L(`static ${ct(d.ret)} ${mangle(d.selfType + '_' + d.name)}(${d.params.map(p => ct(p.t) + ' ' + mangle(p.n)).join(', ')}) {`);
    L('  q_depth_enter();');
    flDone = false;
    d.body.forEach(x => st(x, 1));
    if (d.needsTail) L('  q_fatal("function ended without return"); ' + (d.ret === 'void' ? '' : `return ${d.ret === 'float' ? '0.0' : d.ret === 'str' ? '(Str){0,0}' : d.ret === 'bool' ? 'false' : d.ret === 'int' ? '0' : '0'};`));
    L('  q_depth_leave();');
    L('}');
  }
  for (const c of closures) {
    curFl = fileIdx(c._file);
    curRet = c.ret; curCl = c; curCtx = c;
    L(`static ${ct0(c.ret)} ${mangle(c.name)}(void* q_env${c.params.map(p => ', ' + ct(p.t) + ' ' + mangle(p.n)).join('')}) {`);
    L('  q_depth_enter();');
    flDone = false;
    L(`  env_${c.name}* q_e = (env_${c.name}*)q_env; (void)q_e;`);
    c.body.forEach(x => st(x, 1));
    if (c.ret !== 'void') L(`  return ${c.ret === 'float' ? '0.0' : c.ret === 'str' ? '(Str){0,0}' : c.ret === 'bool' ? 'false' : c.ret === 'int' ? '0' : '0'};`);
    L('  q_depth_leave();');
    L('}');
    curCl = null; curCtx = null;
  }
  for (const d of fns.values()) {
    curFl = fileIdx(d._file);
    curRet = d.ret; curCtx = d;
    L(`static ${ct(d.ret)} ${mangle(d.name)}(${d.params.length ? d.params.map(p => ct(p.t) + ' ' + mangle(p.n)).join(', ') : 'void'}) {`);
    L('  q_depth_enter();');
    flDone = false;
    d.body.forEach(x => st(x, 1));
    if (d.needsTail) L('  q_fatal("function ended without return"); ' + (d.ret === 'void' ? '' : `return ${d.ret === 'float' ? '0.0' : d.ret === 'str' ? '(Str){0,0}' : d.ret === 'bool' ? 'false' : d.ret === 'int' ? '0' : '0'};`));
    L('  q_depth_leave();');
    L('}');
    curCtx = null;
  }
  const tests = prog.decls.filter(d => d.k === 'test');
  curFl = -1;
  tests.forEach((t, i) => { L(`static void q_test_${i}(void) {`); flDone = false; t.body.forEach(x => st(x, 1)); L('}'); });
  L(`int ${opts.mainName || 'main'}(int argc, char** argv) {`);
  L('  q_stack_base = (char*)__builtin_frame_address(0);');
  for (const [n, v] of info.globals) L(`  q_root(&${mangle(n)}, sizeof ${mangle(n)});`);
  L('  (void)argc; (void)argv; static char obuf[1<<16]; setvbuf(stdout, obuf, _IOFBF, sizeof obuf);');
  L(`  q_files = q_file_tab; q_file_n = ${modFiles.length};`);
  curFl = -1;
  flDone = false;
  if (opts.test) {
    prog.stmts.forEach(s => {
      if (s.k === 'let') {
        if (s.line && canRaise(s)) { L(`  q_line = ${s.line};`); if (!flDone) { L(`  q_fl = ${curFl};`); flDone = true; } }
        L(`  ${mangle(s.name)} = ${adapt(s.e, s.t)};`);
      }
    });
    tests.forEach((t, i) => { L(`  q_test_${i}(); printf("ok  %s\\n", ${JSON.stringify(t.name)});`); });
    L(`  printf("${tests.length} test(s) passed\\n"); fflush(stdout); return 0; }`);
  } else {
    // A let the optimizer hoisted out of a loop is not one of the globals the
    // checker declared, so main has to declare it here instead of assigning.
    prog.stmts.forEach(s => {
      if (s.k === 'let') {
        // a top-level declaration is emitted here rather than in st(), so it has
        // to write the line itself: an initialiser that raises was reporting
        // without one, while the same call in an assignment reported with one
        if (s.line && canRaise(s)) { L(`  q_line = ${s.line};`); if (!flDone) { L(`  q_fl = ${curFl};`); flDone = true; } }
        L(info.globals.has(s.name) ? `  ${mangle(s.name)} = ${adapt(s.e, s.t)};` : `  ${ct(s.t)} ${mangle(s.name)} = ${adapt(s.e, s.t)};`);
      } else st(s, 1);
    });
    L('  fflush(stdout); return 0; }');
  }
  return out.join('\n') + '\n';
}

module.exports = { emitC };

  } };
  // ---- src/img_c.js (184 lines)
  defs[3] = { file: "src/img_c.js", deps: [], fn: function (module, exports, require, __dirname, __filename) {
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
  // ---- src/ai_c.js (219 lines)
  defs[4] = { file: "src/ai_c.js", deps: [], fn: function (module, exports, require, __dirname, __filename) {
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
  // ---- src/dl_c.js (34 lines)
  defs[5] = { file: "src/dl_c.js", deps: [], fn: function (module, exports, require, __dirname, __filename) {
// C source for the download built-ins: the program hands the person a finished
// file. On native that is a file next to the program; the same call in the
// browser saves it through the page, so a model or an animation made in the
// playground downloads the same way an installed build writes it.
//
// Two pieces, because the byte form needs the [int] array type the compiler
// only emits when a program uses one: TEXT goes with the prelude, BYTES goes
// next to the image writer, after the array typedefs.
const TEXT = String.raw`
static bool q_dl_put(Str name, const unsigned char* p, size_t n){
  const char* path = q_z(name);
  FILE* f = fopen(path, "wb");
  if (!f) { fprintf(stderr, "download: cannot write %s\n", path); return false; }
  if (n) fwrite(p, 1, n, f);
  if (fclose(f) != 0) return false;
  return true;
}
static bool q_dl_text(Str name, Str body){ return q_dl_put(name, (const unsigned char*)body.p, (size_t)body.n); }
`;

const BYTES = String.raw`
static bool q_dl_bytes(Str name, A_int* b){
  if (!b) return false;
  unsigned char* tmp = (unsigned char*)malloc((size_t)(b->n > 0 ? b->n : 1));
  if (!tmp) return false;
  for (int64_t i = 0; i < b->n; i++) { int64_t v = b->d[i]; if (v < 0) v = 0; if (v > 255) v = 255; tmp[i] = (unsigned char)v; }
  bool ok = q_dl_put(name, tmp, (size_t)b->n);
  free(tmp);
  return ok;
}
`;

module.exports = { TEXT, BYTES };

  } };
  // ---- src/emit_js.js (241 lines)
  defs[6] = { file: "src/emit_js.js", deps: [{"spec":"fs","id":null},{"spec":"path","id":null},{"spec":"./compiler","id":1}], fn: function (module, exports, require, __dirname, __filename) {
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
    return a.t === 'str' ? s : a.t === 'float' ? `$fs(${s})` : `String(${s})`;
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
      case 'floor': case 'ceil': case 'exp': return `Math.${n}(${ex(A[0])})`;
      case 'round': return `$round(${ex(A[0])})`;
      case 'log': return `Math.log(${ex(A[0])})`;
      case 'pow': return `Math.pow(${ex(A[0])}, ${ex(A[1])})`;
      case 'atan2': return `Math.atan2(${ex(A[0])}, ${ex(A[1])})`;
      case 'abs': return `Math.abs(${ex(A[0])})`;
      case 'min': case 'max': return `Math.${n}(${ex(A[0])}, ${ex(A[1])})`;
      case 'substr': return `$substr(${ex(A[0])}, ${ex(A[1])}, ${ex(A[2])})`;
      case 'split': return `$split(${ex(A[0])}, ${ex(A[1])})`;
      case 'chars': return `$chars(${ex(A[0])})`;
      case 'bytes_of': return `$bytesOf(${ex(A[0])})`;
      case 'chr': return `$chr(${ex(A[0])})`;
      case 'ord': return `$ord(${ex(A[0])})`;
      case 'fmt': return `$fmtNum(${ex(A[0])}, ${ex(A[1])})`;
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

  } };
  // ---- src/emit_wasm.js (925 lines)
  defs[7] = { file: "src/emit_wasm.js", deps: [{"spec":"./compiler","id":1}], fn: function (module, exports, require, __dirname, __filename) {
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
  const SUPPORTED = new Set(['print', 'str', 'int', 'float', 'fmt', 'len', 'push', 'pop', 'substr', 'split', 'chars', 'bytes_of', 'chr', 'ord', 'dom_text', 'dom_value', 'sqrt', 'sin', 'cos', 'tan', 'asin', 'acos', 'floor', 'ceil', 'round', 'exp', 'log', 'pow', 'atan2', 'abs', 'min', 'max', 'clock', 'random', 'exit', 'assert',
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
  L('  (import "env" "split" (func $split (param i32) (param i32) (result i32)))');
  L('  (import "env" "chars" (func $chars (param i32) (result i32)))');
  L('  (import "env" "bytes_of" (func $bytes_of (param i32) (result i32)))');
  L('  (import "env" "chr" (func $chr (param i64) (result i32)))');
  L('  (import "env" "ord" (func $ord (param i32) (result i64)))');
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
      // the same rule as the C backend: a form that already carries a dot or an
      // exponent is a float, and "1e+21.0" is not a WAT numeric literal
      case 'num': {
        if (e.t !== 'float') return `(i64.const ${e.v})`;
        const s = String(e.v);
        return `(f64.const ${/[.eE]/.test(s) ? s : s + '.0'})`;
      }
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
    // and/or must SHORT-CIRCUIT, and i32.and does not: it takes both operands, so
    // `len(a) > 0 and a[0] == 1` read a[0] on an empty array and died where JS and
    // C carried on. The condition goes in an if, so the right side is emitted in a
    // branch and is only evaluated when the left side leaves it reachable. No temp
    // local is needed, which is why this stays an expression.
    if (op === '&&') return `(block (result i32) (if (result i32) ${l} (then ${r}) (else (i32.const 0))))`;
    if (op === '||') return `(block (result i32) (if (result i32) ${l} (then (i32.const 1)) (else ${r})))`;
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
      case 'split': return `(call $split ${A[0]} ${A[1]})`;
      case 'chars': return `(call $chars ${A[0]})`;
      case 'bytes_of': return `(call $bytes_of ${A[0]})`;
      case 'chr': return `(call $chr ${A[0]})`;
      case 'ord': return `(call $ord ${A[0]})`;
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

  } };
  // ---- src/opt.js (402 lines)
  defs[8] = { file: "src/opt.js", deps: [], fn: function (module, exports, require, __dirname, __filename) {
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
      // a branch gets its own copy of the known constants: a `let` inside the
      // branch must not leak into the next sibling block, where the same name
      // may be declared again. Without the copy the second block was folded
      // with the first block's value, which silently changed the program.
      s.a = propagate(s.a, new Map(env));
      if (s.b) s.b = propagate(s.b, new Map(env));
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

  } };

  var cache = {};
  function load(id) {
    if (cache[id]) return cache[id].exports;
    var d = defs[id];
    var module = { exports: {} };
    cache[id] = module;
    function require(spec) {
      for (var i = 0; i < d.deps.length; i++) {
        if (d.deps[i].spec === spec) {
          if (d.deps[i].id === null) {
            if (__shims[spec]) return __shims[spec];
            var e = new Error('NODE_BUILTIN:' + spec + ':' + d.file);
            e.code = 'NODE_BUILTIN'; e.builtin = spec; e.from = d.file;
            throw e;
          }
          return load(d.deps[i].id);
        }
      }
      throw new Error('module not in bundle: ' + spec + ' (from ' + d.file + ')');
    }
    var slash = d.file.lastIndexOf('/');
    d.fn(module, module.exports, require, slash < 0 ? '.' : d.file.slice(0, slash), d.file);
    return module.exports;
  }
  var entry = load(0);
  global.AvelrikCompiler = entry;
  if (typeof module !== 'undefined' && module.exports) module.exports = entry;
})(typeof globalThis !== 'undefined' ? globalThis : this);

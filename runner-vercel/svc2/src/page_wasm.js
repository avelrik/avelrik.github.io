'use strict';
// A self-contained page for a wasm program that draws.
//
// The host, the browser canvas and the module itself are all inlined, so the
// page runs from a local file, a static host, or a File with no fetch and no
// second request that could go wrong.
const fs = require('fs');
const path = require('path');

function wasmPage(bytes, opts = {}) {
  const root = path.join(__dirname, '..', 'runtime');
  const host = fs.readFileSync(path.join(root, 'wasm_host.js'), 'utf8');
  const gui = fs.readFileSync(path.join(root, 'web', 'gui.js'), 'utf8');
  const b64 = Buffer.from(bytes).toString('base64');
  const title = opts.title || 'Avelrik program';
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<style>
  html, body { margin: 0; background: #0d0d12; color: #d8d8e0; font-family: ui-monospace, monospace; }
  canvas { display: block; margin: 12px auto 0; width: min(96vw, 960px); height: auto; outline: none; }
  #avelrik-out { margin: 8px auto; max-width: 720px; white-space: pre-wrap; }
  #avelrik-hint { margin: 10px auto 0; max-width: 720px; font-size: 12px; color: #8a8a99; text-align: center; }
</style>
</head>
<body>
<canvas id="avelrik-canvas" width="320" height="180" tabindex="0"></canvas>
<div id="avelrik-hint">Click the canvas first: keys only reach it once it has focus.</div>
<pre id="avelrik-out"></pre>
<script>${host}</script>
<script>${gui}</script>
<script>
(function () {
  const bytes = Uint8Array.from(atob(${JSON.stringify(b64)}), function (c) { return c.charCodeAt(0); });
  const canvasEl = document.getElementById('avelrik-canvas');
  const out = function (t) { document.getElementById('avelrik-out').textContent += t; };
  const gui = avelrikGui(canvasEl, { out: out });
  AvelrikWasmHost.instantiateBytes(bytes, { gui: gui, out: out }).then(function (inst) {
    gui.attach(inst);
    canvasEl.focus();
    inst.exports.main();
    // ?frames=N runs N ticks of a sixtieth of a second each before the live loop
    // takes over, so a headless screenshot can show the game after a second of
    // play even when the browser throttles requestAnimationFrame. ?start=1
    // clicks the canvas first, which is how a game leaves its title screen.
    const qs = (k) => (location.search.match(new RegExp('[?&]' + k + '=([0-9]+)')) || [])[1];
    const n = parseInt(qs('frames') || '0', 10);
    if (qs('start')) {
      canvasEl.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
      canvasEl.focus();
    }
    // ?type=text and ?compose=text feed the field the way a keyboard and an IME
    // would, so a headless screenshot can show typed and Arabic text
    const raw = (k) => { const m = location.search.match(new RegExp('[?&]' + k + '=([^&]*)')); return m ? decodeURIComponent(m[1].split('+').join(' ')) : ''; };
    for (const ch of raw('type')) window.dispatchEvent(new KeyboardEvent('keydown', { key: ch, bubbles: true }));
    const comp = raw('compose');
    if (comp) {
      window.dispatchEvent(new CompositionEvent('compositionstart', { data: '' }));
      window.dispatchEvent(new CompositionEvent('compositionupdate', { data: comp }));
      window.dispatchEvent(new CompositionEvent('compositionend', { data: comp }));
    }
    for (let i = 0; i < n; i++) {
      if (gui.frameOnce) gui.frameOnce(1 / 60); else inst.exports.tick(1 / 60);
    }
  }).catch(function (e) { out('error: ' + (e && e.message ? e.message : e) + '\\n'); });
})();
</script>
</body>
</html>
`;
}

module.exports = { wasmPage };

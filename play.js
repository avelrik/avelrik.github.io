/* /play.html's own script.
   The compiler is site/assets/compiler-bundle.js, loaded by this page. It runs
   here, in the visitor's browser: nothing typed in the box is uploaded, and no
   request leaves this host. */
(function () {
  'use strict';

  var codeEl = document.getElementById('play-code');
  var runEl = document.getElementById('play-run');
  var outEl = document.getElementById('play-out');
  var stageEl = document.getElementById('play-stage');
  var statusEl = document.getElementById('play-status');
  var dlEl = document.getElementById('play-download');
  var lastUrl = null;

  /* Runs inside the sandboxed frame, before the compiled program. It reports
     what the program printed, and hands a recording back to this page instead
     of letting the frame try to download it (a sandboxed frame cannot). */
  var HARNESS = [
    '(function () {',
    '  function post(m) { try { parent.postMessage(m, "*"); } catch (e) {} }',
    '  function out() { var o = document.getElementById("avelrik-out"); return o ? o.textContent : ""; }',
    '  function report() {',
    '    var text = out(), canvas = document.querySelector("canvas");',
    '    if (canvas) { var o = document.getElementById("avelrik-out"); if (o) o.style.display = "none"; }',
    '    post({ type: "avelrik-out", text: text, draws: !!canvas });',
    '  }',
    '  var click = HTMLAnchorElement.prototype.click;',
    '  HTMLAnchorElement.prototype.click = function () {',
    '    if (this.download && this.href && this.href.indexOf("blob:") === 0) {',
    '      var name = this.download;',
    '      (realFetch || fetch)(this.href).then(function (r) { return r.blob(); }).then(function (b) {',
    '        post({ type: "avelrik-recording", blob: b, name: name, size: b.size });',
    '      }).catch(function (e) { post({ type: "avelrik-error", text: "the recording could not be handed over: " + e }); });',
    '      return;',
    '    }',
    '    return click.call(this);',
    '  };',
    '  var realFetch = window.fetch ? window.fetch.bind(window) : null;',
    '  try {',
    '    window.fetch = function (u) {',
    '      var href = (u && u.url) ? String(u.url) : String(u);',
    '      if (href.indexOf("blob:") === 0 && realFetch) { return realFetch(u); }',
    '      return Promise.reject(new Error("the playground gives a program no network"));',
    '    };',
    '    window.XMLHttpRequest = function () { throw new Error("the playground gives a program no network"); };',
    '    window.WebSocket = function () { throw new Error("the playground gives a program no network"); };',
    '  } catch (e) {}',
    '  window.addEventListener("error", function (e) { post({ type: "avelrik-error", text: e.message }); });',
    '  window.addEventListener("unhandledrejection", function (e) {',
    '    post({ type: "avelrik-error", text: String((e.reason && e.reason.message) || e.reason) });',
    '  });',
    '  if (document.readyState === "loading") { document.addEventListener("DOMContentLoaded", report); } else { report(); }',
    '  setTimeout(report, 200);',
    '  setTimeout(report, 1200);',
    '})();'
  ].join('\n');

  function say(text, cls) {
    outEl.textContent = text;
    outEl.className = cls || '';
    outEl.hidden = text === '';
  }

  function run() {
    var t0, t1, html;
    if (lastUrl) { URL.revokeObjectURL(lastUrl); lastUrl = null; }
    dlEl.hidden = true;
    say('', '');
    statusEl.textContent = 'compiling...';
    t0 = performance.now();
    try {
      html = window.AvelrikCompiler.compile(codeEl.value, 'web', { title: 'Avelrik playground' });
    } catch (e) {
      statusEl.textContent = '';
      say(e && e.message ? String(e.message) : String(e), 'bad');
      return;
    }
    t1 = performance.now();
    statusEl.textContent = 'compiled in ' + (t1 - t0).toFixed(0) + ' ms';
    stageEl.className = 'play-stage';
    stageEl.srcdoc = html.replace('</head>', '<script>' + HARNESS + '<\/script></head>');
  }

  window.addEventListener('message', function (ev) {
    var d = ev.data || {};
    if (ev.source !== stageEl.contentWindow) { return; }
    if (d.type === 'avelrik-out') {
      stageEl.className = d.draws ? 'play-stage' : 'play-stage gone';
      if (d.draws) { statusEl.textContent = 'running in the frame below'; }
      if (d.text) { say(d.text, ''); }
      else if (d.draws) { say('The program is drawing in the frame below. It printed nothing.', 'note'); }
      else { say('The program printed nothing.', 'note'); }
    } else if (d.type === 'avelrik-error') {
      say(String(d.text), 'bad');
      statusEl.textContent = 'the program stopped';
    } else if (d.type === 'avelrik-recording') {
      lastUrl = URL.createObjectURL(d.blob);
      dlEl.href = lastUrl;
      dlEl.download = d.name || 'avelrik-file';
      dlEl.textContent = 'Save ' + (d.name || 'the file') + ': ' +
        (d.size < 1048576 ? (d.size / 1024).toFixed(0) + ' KB' : (d.size / 1048576).toFixed(1) + ' MB');
      dlEl.hidden = false;
      /* a picture the program made is shown here, not only offered */
      var img = document.getElementById('play-image');
      if (img && String(d.blob.type).indexOf('image/') === 0) {
        img.src = lastUrl;
        img.hidden = false;
        /* the picture is shown full width below, so the frame's own canvas is
           not needed any more: it is 560x760 in a 360px box */
        stageEl.className = 'play-stage gone';
      }
      statusEl.textContent = 'done: the program handed over ' + (d.name || 'a file');
    }
  });

  runEl.addEventListener('click', run);

  var buttons = document.querySelectorAll('[data-example]');
  for (var i = 0; i < buttons.length; i++) {
    buttons[i].addEventListener('click', function () {
      var src = document.getElementById('example-' + this.getAttribute('data-example'));
      if (src) { codeEl.value = src.textContent.replace(/^\n/, ''); }
    });
  }

  var first = document.getElementById('example-human');
  if (first) { codeEl.value = first.textContent.replace(/^\n/, ''); }
  /* the program the playground starts with, kept as its own file so the same
     text can be compiled by the release's own test suite */
  fetch('/playground-example.avk').then(function (r) { return r.ok ? r.text() : ''; }).then(function (t) {
    if (t && !codeEl.dataset.touched) { codeEl.value = t; }
  }).catch(function () {});
  codeEl.addEventListener('input', function () { codeEl.dataset.touched = '1'; });
})();

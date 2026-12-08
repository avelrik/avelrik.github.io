'use strict';
// The build service: one program in, one file out, in this tab.
//
// Nothing here sends anything anywhere. There is no fetch, no XMLHttpRequest and
// no analytics in this file, and the page loads two files, both from this host:
// /compiler-bundle.js and this script. The starter program is in the page as a
// <script type="text/plain"> block, so not even that is fetched.
(function () {
  var codeEl = document.getElementById('build-code');
  var nameEl = document.getElementById('build-name');
  var goEl = document.getElementById('build-go');
  var statusEl = document.getElementById('build-status');
  var errEl = document.getElementById('build-error');
  var cardEl = document.getElementById('build-card');
  var fileEl = document.getElementById('build-file');
  var sizeEl = document.getElementById('build-size');
  var hashEl = document.getElementById('build-hash');
  var dlEl = document.getElementById('build-download');
  var needsEls = document.querySelectorAll('[data-needs]');
  var targetEls = document.querySelectorAll('input[name="build-target"]');
  var lastUrl = null;

  function target() {
    for (var i = 0; i < targetEls.length; i++) {
      if (targetEls[i].checked) { return targetEls[i].value; }
    }
    return 'web';
  }

  function extFor(t) {
    return t === 'web' ? '.html' : t === 'js' ? '.js' : t === 'c' ? '.c' : '.wat';
  }

  function mimeFor(t) {
    return t === 'web' ? 'text/html' : t === 'js' ? 'text/javascript'
      : t === 'c' ? 'text/x-c' : 'text/plain';
  }

  // A visitor types anything: spaces, slashes, dots, Arabic, or nothing at all.
  // A file name is lowercase letters, digits, hyphen and underscore, and the
  // extension is chosen by the target, not by the visitor.
  function safeName(s) {
    var out = String(s == null ? '' : s).toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '-')
      .replace(/^[-_]+/, '')
      .replace(/[-_]+$/, '');
    return out || 'program';
  }

  function showNeeds() {
    var t = target();
    for (var i = 0; i < needsEls.length; i++) {
      needsEls[i].hidden = needsEls[i].getAttribute('data-needs') !== t;
    }
  }

  function clear() {
    if (lastUrl) { URL.revokeObjectURL(lastUrl); lastUrl = null; }
    cardEl.hidden = true;
    dlEl.removeAttribute('href');
    dlEl.removeAttribute('download');
    errEl.hidden = true;
    errEl.textContent = '';
  }

  function say(text) {
    errEl.textContent = text;
    errEl.hidden = text === '';
  }

  // The compiler reports the line and not the column, so the caret goes under
  // the token the message quotes when that token is on the line, and under the
  // first character of the line when it is not.
  function report(e) {
    var msg = e && e.message ? String(e.message) : String(e);
    var line = e && e.line ? Number(e.line) : 0;
    var lines = codeEl.value.split('\n');
    var text = msg;
    if (line > 0 && line <= lines.length) {
      var body = lines[line - 1];
      text = msg + '\n\n' + body;
      // The compiler reports the line and not the column, so the caret goes
      // under the token the message quotes only when that token is on the line
      // exactly once. With two ')' on the line a guessed caret lands on the
      // wrong one, and a caret that lies is worse than a line number alone.
      var quoted = /'([^']*)'/.exec(msg);
      if (quoted && quoted[1]) {
        var at = body.indexOf(quoted[1]);
        if (at >= 0 && body.indexOf(quoted[1], at + quoted[1].length) < 0) {
          var pad = '';
          for (var i = 0; i < at; i++) { pad += body.charAt(i) === '\t' ? '\t' : ' '; }
          text = text + '\n' + pad + '^';
        }
      }
    }
    statusEl.textContent = '';
    say(text);
  }

  function hex(buf) {
    var b = new Uint8Array(buf), h = '';
    for (var i = 0; i < b.length; i++) { h += ('0' + b[i].toString(16)).slice(-2); }
    return h;
  }

  // the hash of the exact blob the Download button hands over
  function sha256(blob) {
    if (!(window.crypto && window.crypto.subtle && window.crypto.subtle.digest)) {
      return Promise.resolve('');
    }
    return blob.arrayBuffer()
      .then(function (buf) { return window.crypto.subtle.digest('SHA-256', buf); })
      .then(hex);
  }

  function size(n) { return n.toLocaleString('en-US') + ' bytes'; }

  function build() {
    var t = target();
    var src = codeEl.value;
    var text, t0, t1;
    clear();
    statusEl.textContent = '';
    if (!src.replace(/\s+/g, '')) { say('Write a program first.'); return; }
    statusEl.textContent = 'compiling...';
    t0 = (window.performance && window.performance.now) ? window.performance.now() : 0;
    try {
      text = window.AvelrikCompiler.compile(src, t, { title: safeName(nameEl.value) });
    } catch (e) {
      report(e);
      return;
    }
    t1 = (window.performance && window.performance.now) ? window.performance.now() : t0;
    // One build, one blob. The sha256 below and the file the button hands over
    // are the same bytes: nothing is compiled a second time for the download.
    var blob = new Blob([text], { type: mimeFor(t) });
    var name = safeName(nameEl.value) + extFor(t);
    sha256(blob).then(function (hash) {
      if (lastUrl) { URL.revokeObjectURL(lastUrl); }
      lastUrl = URL.createObjectURL(blob);
      dlEl.href = lastUrl;
      dlEl.download = name;
      fileEl.textContent = name;
      sizeEl.textContent = size(blob.size);
      hashEl.textContent = hash || 'not available in this browser';
      cardEl.hidden = false;
      statusEl.textContent = 'built in ' + Math.round(t1 - t0) + ' ms';
    });
  }

  goEl.addEventListener('click', build);
  for (var i = 0; i < targetEls.length; i++) {
    targetEls[i].addEventListener('change', function () {
      clear();
      statusEl.textContent = '';
      showNeeds();
    });
  }

  var starter = document.getElementById('build-starter');
  if (starter) { codeEl.value = starter.textContent.replace(/^\n/, ''); }
  showNeeds();
})();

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

// The compiler the runner serves, from avelrik 1.3.20.
//
// The language line ships one file: avelrik-runner.mjs, the in-page runner. The
// compiler inside it is registered on globalThis when that file runs, and later
// in the same file the WABT build claims module.exports for itself, so the
// compiler has to be taken from the global after the bundle has loaded rather
// than exported by it. sha256 of the file this was built from:
// c8b55162477c9fb1f71523067352a22c41381086c880a0d2fe68e9244d4e3162
require("./compiler-core-1.3.33.js");
module.exports = globalThis.AvelrikCompiler;

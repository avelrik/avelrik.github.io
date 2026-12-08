<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Build a file in the browser: Avelrik compiled and downloaded in this tab</title>
<meta name="description" content="Write Avelrik and download what it compiles to: a page, JavaScript, C source or WebAssembly text. The compiler runs in this tab, the file you download is the one it just built, and the page shows its SHA-256.">
<link rel="canonical" href="https://avelrik.github.io/build.html">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Avelrik">
<meta property="og:title" content="Build a file in the browser: Avelrik compiled and downloaded in this tab">
<meta property="og:description" content="Write Avelrik and download what it compiles to: a page, JavaScript, C source or WebAssembly text. The compiler runs in this tab, the file you download is the one it just built, and the page shows its SHA-256.">
<meta property="og:url" content="https://avelrik.github.io/build.html">
<meta property="og:image" content="https://avelrik.github.io/og-promo.png">
<meta property="og:image:type" content="image/png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="Avelrik: a small, statically typed programming language">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="Build a file in the browser: Avelrik compiled and downloaded in this tab">
<meta name="twitter:description" content="Write Avelrik and download what it compiles to: a page, JavaScript, C source or WebAssembly text. The compiler runs in this tab, the file you download is the one it just built, and the page shows its SHA-256.">
<meta name="twitter:image" content="https://avelrik.github.io/og-promo.png">
<link rel="stylesheet" href="/style.css?v=e844fcdb507c">
<meta name="generator" content="Avelrik">
</head>
<body>
<script type="application/ld+json">{"@context":"https://schema.org","@type":"WebPage","name":"Build a file in the browser: Avelrik compiled and downloaded in this tab","description":"Write Avelrik and download what it compiles to: a page, JavaScript, C source or WebAssembly text. The compiler runs in this tab, the file you download is the one it just built, and the page shows its SHA-256.","url":"https://avelrik.github.io/build.html","inLanguage":"en","isPartOf":{"@id":"https://avelrik.github.io/#site"},"publisher":{"@id":"https://avelrik.github.io/#org"}}
</script>
<header><div class="bar"><a class="brand" href="/">Avelrik</a><nav><a href="/3d.html">3D</a><details class="here"><summary>Learn</summary><div class="menu"><a href="/playground.html">Playground</a><a href="/build.html" aria-current="page">Build a file</a></div></details><details><summary>Docs</summary><div class="menu"><a href="/docs/language.html">Language</a><a href="/docs/3d.html">3D methods</a><a href="/docs/3d-rig.html">Rigs and animation</a><a href="/docs/builtins.html">Built-ins</a><a href="/docs/cli.html">Command line</a><a href="/docs/spec.html">Spec</a><a href="/docs/features.html">Features</a><a href="/docs/limits.html">Limits</a><a href="/docs/roadmap.html">Roadmap</a></div></details><a href="/download.html">Download</a><a href="/changelog.html">Changelog</a><details><summary>More</summary><div class="menu"><a href="/for-ai.html">For AI</a><a href="/built-with.html">Built with</a></div></details></nav></div></header>
<main>
<h1>Build a file</h1>
<p class="lede">Write a program, choose what you want out of the compiler, and download it. The compiler is a file from this site and it runs in this tab: your source is never sent anywhere, and the file you download is the one this tab just built.</p>
<div class="play">
<p class="play-row"><label for="build-name">File name</label> <input id="build-name" class="build-name" type="text" value="program" size="16" spellcheck="false" autocapitalize="off" autocomplete="off" aria-label="File name"> <span class="play-hint">lowercase letters, digits, hyphen and underscore; the extension comes from what you build</span></p>
<fieldset class="build-targets"><legend>What to build</legend>
<label><input type="radio" name="build-target" value="web" checked> A page <small>.html, opens in any browser</small></label>
<label><input type="radio" name="build-target" value="js"> JavaScript <small>.js, runs under node</small></label>
<label><input type="radio" name="build-target" value="c"> C source <small>.c, needs a C compiler</small></label>
<label><input type="radio" name="build-target" value="wasm"> WebAssembly text <small>.wat, needs an assembler</small></label>
</fieldset>
<p class="play-row"><label for="build-code">Program</label></p>
<textarea id="build-code" rows="15" spellcheck="false" autocapitalize="off" autocomplete="off" aria-label="Avelrik program"></textarea>
<p class="play-row"><button type="button" id="build-go" class="btn">Build</button> <span id="build-status" class="play-status"></span></p>
<pre id="build-error" hidden></pre>
<div id="build-card" class="build-card" hidden>
<dl class="kv"><dt>File</dt><dd id="build-file"></dd><dt>Size</dt><dd id="build-size"></dd><dt>SHA-256</dt><dd id="build-hash" class="build-hash"></dd></dl>
<p><a id="build-download" class="btn" href="#">Download</a></p>
</div>
<p class="build-needs" data-needs="web" hidden>One file. Open it in any browser and the program runs. It loads nothing from another host unless your own program calls an AI or image built-in.</p>
<p class="build-needs" data-needs="js" hidden>One JavaScript file. Run it with <code>node program.js</code> and it prints to stdout; put it in a page with a script tag and the canvas, window and keyboard built-ins work too.</p>
<p class="build-needs" data-needs="c" hidden>One C file. Compile it with <code>gcc program.c -lm -o program</code>, then run <code>./program</code>. This is the same C the native target compiles.</p>
<p class="build-needs" data-needs="wasm" hidden>WebAssembly text, not a binary. It needs an assembler and a host, both in <a href="/download/avelrik-1.1.0-e4d2be85.tgz">the release tarball</a>: <code>node runtime/wat2wasm.js program.wat program.wasm</code> (that script needs the <code>wabt</code> package), then <code>node runtime/wasm_host.js program.wasm</code>.</p>
</div>
<h2>The same source, the same bytes</h2>
<p>The compiler is deterministic: the same source and the same target give the same file, byte for byte. Press Build twice and the SHA-256 is identical, so you can compare the hash here with one someone else reports for the same source and know whether you hold the same file. The hash is computed in this tab from the exact file the Download button hands over, not from a second build of it.</p>
<h2>What this page cannot build</h2>
<p>A Windows .exe, an Android APK and a native binary need a toolchain on a machine you control, so a tab cannot produce them. That is what <a href="/install.html">the Windows setup</a> is: the same compiler, on your disk, with a C compiler beside it. This page builds what the compiler emits by itself.</p>
<h2>Nothing leaves the tab</h2>
<p>The page loads two files, both from this site: the compiler bundle and the script behind this form. There is no analytics and no error reporting, the starting program is in the page itself, and a build is a function call in this tab.</p>
<h2>Just want to run it?</h2>
<p><a href="/playground.html">The playground</a> runs the same engine and shows what the program prints or draws. This page is for taking the file away.</p>
<script type="text/plain" id="build-starter">
# Prints three lines.
let parts: [str] = ["no server", "no upload", "no account"]
var i = 0
while i < len(parts) {
  print("hello from " + parts[i])
  i = i + 1
}
</script>
<script src="/compiler-bundle.js?v=d123924842e1"></script>
<script src="/build.js?v=d4b1d670bb1a"></script>

</main>
<footer><div class="bar"><p>Avelrik 1.2.0. This site is generated by a program written in Avelrik and served as plain files: no cookies, no analytics, nothing loaded from another host. This page loads two files of its own from this host, the compiler bundle and its script; every other page here has no script at all.</p><p><a href="/for-ai.txt">for-ai</a>: the whole language in one plain-text file, for a model or a crawler.</p></div></footer>
</body>
</html>

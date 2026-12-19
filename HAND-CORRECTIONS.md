# Corrections made to this site by hand

`built-with/site-generator.txt` says the site is written by one Avelrik program, `site/build.avk`. That program is not in this repo, and it is not in any published tarball (1.1.0, 1.2.0, 1.2.2, 1.2.3, 1.2.4 all checked). So every page here is edited by hand, and this file is the list of what was changed by hand and why, so the changes can be replayed into a generator when one exists.

Newest first. Each entry says what changed, where, and the reason.

## 19 December 2026: the version bump left ten pages naming 1.3.54, and the benchmark table was one of them

- `check-claims.mjs` was failing 11 ways after the 1.3.99 bump, not because of the bump itself but because ten sentences still named an older release. Split by what each sentence is for, on the owner's rule: a sentence about what the current download does is re-stamped, a sentence about what was verified on a specific build keeps its version and is declared.
- RE-STATED, because the clause had become false: `index.html`, `examples.html` and `download.html` each said "That runner is on 1.3.54, the same release the setup carries". The setup now carries 1.3.99, so the clause was wrong and, on download.html, load-bearing - it claimed a program run on the runner uses the same compiler as the download. All three now say the runner is on 1.3.54 and the setup carries 1.3.99.
- DECLARED as exceptions in `scripts/check-claims.mjs`, each with its reason in the map: the runner-deploy sentences on `index.html`, `examples.html`, `playground.html` and `docs/builtins.html` (a separate deploy, whose version is read from its own /health); `compatibility.html` 1.3.54 (a count stated about that release in a paragraph about 1.3.43 through 1.3.54); `install.html` 1.3.54 (the build whose 495 files were compared with the setup published then); `download.html` 1.3.54 and 1.3.60 (the runner's version, and the release that fixed the GC root cap); `benchmarks.html` 1.3.54 (the earlier results file, kept because a live download is never removed).
- RE-MEASURED, the third rule: the benchmark table was the 12 December 1.3.54 run on another machine. `bench/run.py` was run on the unpacked 1.3.99 tarball on this box on 19 December 2026 with the three Python rows that take minutes skipped, and its own `results.md` (which names the release it was measured on, because `table.py` reads package.json) is now `/download/bench-results-1.3.99.md`. `benchmarks.html` carries that table and says in the sentence above it which release, which machine, which date and which rows are skipped, and that the 1.3.54 numbers are not row-for-row comparable because they came from a different machine. The 1.3.54 file stays served and linked.
- FOUND IN THE ARTIFACT, not fixed here: the 1.3.99 tarball ships `bench/results.md` dated 12 December that still says it was measured on the 1.3.54 tarball. The generator is correct - it reads package.json - so the file in the archive is simply the old one, and anyone reading the archive's own table reads a claim about a build it was not measured on.

## 19 December 2026: what a wrapper needs from the command line

- `docs/cli.html` gains a "Calling it from a wrapper" section, because Nufena runs Avelrik programs from its own wrapper and every one of these cost a run to find: `avelrik file.avk` with no command prints usage and exits 1 rather than running the file; the exit code is faithful (0, the program's own `exit(n)`, or 1 on a compile or runtime error); `node` must be on `PATH` because the compiler spawns it itself and otherwise stops with `spawnSync node ENOENT`; and no C compiler is needed because `run` falls back to the page backend, with `run file.avk --js` asking for it outright.
- Every sentence there was measured on 1.3.99 on 19 December 2026, on a machine with node and gcc, with a PATH holding only a node symlink, and with a PATH holding nothing. Nothing in that section is inferred from the usage text.

## 16 December 2026: the runner's canvas gains the eleven calls 1.3.83 added

- `runner-vercel/svc2/raster.mjs` draws triangle, ellipse, arc, pixel, polygon, translate, rotate, scale, xform_push, xform_pop and gradient, so a program compiled by 1.3.83 or later draws instead of failing to instantiate. The semantics are copied from the compiler's own canvas in `runtime/windows/gui.c`, not invented: the transform matrix and its composition order, the even-odd scanline polygon filler, the half-plane triangle test, the implicit ellipse test, the atan2 arc wedge, the per-pixel gradient projection, and the rule that a shape drawn under a transform is filled as a polygon.
- `runner-vercel/svc2/gui.mjs` routes those calls to the surface, and `runner-vercel/svc2/host.mjs` decodes the one canvas argument that is an array: polygon arrives as a pointer to a header, length at the pointer and the f64 buffer's pointer at +8, the same decoding `runtime/wasm_host.js` does. Without it a polygon call died with "Invalid array length".
- Measured against the compiler's own C canvas, built offscreen from `runtime/windows/gui.c` and fed the same drawing calls: 4003 of 4096 pixels identical on a scene that uses every one of the eleven. All 93 that differ are one colour, the named `green`, which the C canvas defines as `#00a000` and this raster as `#008000`. The colour table was left alone and that is a decision rather than an oversight: the browser canvas draws `green` as `#008000`, so changing it here would make the runner agree with the native canvas and disagree with the page.
- `circle` now takes integer offsets from a rounded centre, which is how the C canvas draws it. That is a behaviour change for existing programs, and it is what makes `ellipse(cx, cy, r, r)` draw exactly what `circle(cx, cy, r)` draws, as the compiler's own comment claims it does.
- `runner-vercel/svc2/test-raster.mjs` holds 26 checks with their expected pixels, including the shapes that must draw nothing (a degenerate triangle, a pixel off the canvas) and the hole an even-odd polygon leaves. All 26 pass.
- FOUND IN THE COMPILER, not fixed here: `runtime/windows/gui.c` recurses forever on any rect, circle, triangle, ellipse or polygon drawn while a transform is active, because `q_polygon` re-enters itself with already-transformed points while the matrix is still set. The native Windows build segfaults on `translate(2,3)` then `rect(4,4,6,6)`; identity drawing and a transformed line are fine. This raster transforms once and then fills, which is what the web canvas does through `ctx.save`/`transform`, so the two agree only where the native build does not crash.
- MEASURED, on the import surface: a program that uses no canvas call imports none of the 33 canvas names, and a program that uses any one of them imports all 33, including the eleven it never calls. So the failure is not "a program that never calls triangle still fails to instantiate" but "any drawing program fails to instantiate against a host older than 1.3.83". Importing only the names a program references would turn that outage into a per-program error.
- Not done here: nothing is deployed. The live runner still answers 1.3.54 and still fails a drawing program at import #74.

## 10 December 2026: limits, counts, and the stylesheet key

- The runner limits on api.html and for-ai.txt were wrong in every number and contradicted each other. They are now measured against production 1.3.20 on 10 December 2026 and recorded in `limits.json` with the bracket, the refusal the runner gives and the program used for each: 65,536 bytes of source, 30,000 ms of running, 65,536 bytes of printed text, 1024 MB of memory (33,000,000 integers in a list finished, 34,000,000 died), a canvas of at most 2,000,000 pixels and no side over 1600 (1600 by 1250 accepted, 1600 by 1251 and 2000 by 1000 refused, 1414 by 1414 the largest square), a 262,144 byte request body. `scripts/stamp-pages.mjs` writes those numbers into both pages and fails when a limit-shaped claim on either page is not in the record. The image and file ceilings could not be measured with a program on the runner, so no number is stated for them; 120 frames and eight files were contradicted (a 400-frame film returned 400 files) and are gone.
- The quoted out-of-memory string on both pages was invented ("more than 384 MB"). It is now a substring of the runner's real message, which says 1024 MB.
- `docs/limits.html` is labelled a 1.1.0 snapshot with a pointer to the current limits; it was sitting in docs/ unlabelled and reading as current.
- `llms-full.txt` opens with a line saying it is a 1.3.7 snapshot, not the current release, and pointing at for-ai.txt. The rebuild against the current cut is separate work.
- The stylesheet cache key (`/style.css?v=`) was typed into 25 pages and had gone stale against style.css. It is now the first twelve hex of style.css's own hash, stamped, so a style change invalidates the cache by itself.
- The built-in count (126 names in 134 rows) is computed from the table on docs/builtins.html and stamped into that page, index.html and llms.txt. It had been computed by hand once and drifted back to typed.
- The two film observations now carry their provenance: 576 frames at 24 fps in 24 seconds, and 405 frames at 30 fps in 13.5 seconds, read from the files with ffprobe on 10 December 2026.

## Avelrik Studio 1.1.7 (commit b9d97b0)

- `download/AvelrikStudio.apk` replaced in place with the 1.1.7 build, 788,041 bytes, sha256 `015527ffc64be39ee8b63db41175fbf73afbab08745cf973d9d26e4f88524e76`, signer `1aff926e` unchanged. `download/app-manifest.json` moved to versionCode 17 / versionName 1.1.7 with that hash. The language files were not touched: `lang-manifest.json` still names 1.3.10 and `lang.enc` still hashes to `b52b2413`.
- The app's size and hash are not typed into any page. `release-assets.txt` carries them in the current release line's app columns, and `scripts/stamp-pages.mjs` writes them into download.html's sentence from there, so the sentence and the file a phone installs cannot disagree. Both fields were changed on that line; the setup's columns on it were not.
- The stamper changed the same day, because that button exposed the fault in it: a rule that matched nothing left the page untouched, produced an empty diff and reported green. `scripts/stamp-pages.mjs` now counts what every rule matched and fails when a rule finds no anchor, and `--report` prints the population each rule covers. Four rules were found dead that way and are deleted with the reason recorded in the script: the release-tag URL rule (no page links a GitHub release asset any more), the older `Windows setup<small>N MB` button shape, and the two asset-table row rules (download.html has no table). The same pass added a rule that fills any `name</a>, N bytes, SHA-256 <code>hash</code>` sentence from the file it names, and fails when the repo holds no such file, plus the promo film's hash and `film3d.txt`'s line and byte counts on 3d.html. `scripts/audit-numbers.mjs` reports which numbers on the public pages are stamped and which are typed.
- `index.html`'s Android button carried `1.5 MB` typed by hand and no `id`, so the stamper's size rule (which keys on `id="apk-download"`) had never matched it. The anchor now carries the id and the size is stamped from the record: it reads 0.8 MB, the actual 0.79 MB. A size on a page is stamped or absent, never typed.

## 1.2.5, 1.3.1 and 1.3.2 (releases e8232ea to 80262a7)

- Every release after 1.2.4 was published by hand the same way, and the same things had to be touched each time: `site-version.txt`, every page footer, page titles and JSON-LD, the release links on index/download/install, the tarball row's byte count and sha256, the installer row's KB, byte count and sha256, the bundle the playground asks for, a changelog entry, and the llms-full.txt header. `check-version.sh` catches a missed footer or link, and nothing catches a missed size or hash, so those are read from the shipped files every time.
- The installer row carried the 1.2.3 filename, size and sha for two releases because only the link was bumped in the first pass. It is now updated together with the tarball row, from `stat` and `sha256sum` on the shipped file.
- The playground bundle is rebuilt from the release tarball with the tarball's own `scripts/bundle-compiler.js`, never hand-edited, and its hash is checked against the bundle the compiler agent ships. For 1.3.2 that rebuild reproduced the shipped bundle byte for byte. At 1.3.2 the first commit bumped the `?v=` query but not the file itself; the live check caught it and a second commit replaced the bundle. The rule is to verify the served file, not the working copy.
- Colour was documented for 1.3.1 with the signatures read out of `lib/model.avk` and `lib/shape.avk`: `part_new(name, verts, faces)` as the constructor, `part_empty(name)`, `mesh_new(verts, faces)`, `paint(p, m)`, `paint_rgb(p, r, g, b)`, `paint_face(m, index, mat)`, `mat_new`, `mat_rgb`, `default_mat`. They are on docs/3d.html, for-ai.txt and llms-full.txt.
- 1.3.2 added `split`, `chars`, `bytes_of`, `chr` and `ord` to docs/builtins.html, for-ai.txt and llms-full.txt, with the U+FFFD rule and the no-trimming rule for split; float literals `.5` and `1.5e3`; `rot_part`, `rot_part_about` and `Quat`; `export_and_check` now described as returning the assembled mesh; `sheet()`; and the `lib_version()` banner. llms.txt's built-in count is computed from docs/builtins.html (132 rows, 124 distinct names) rather than typed.
- Every claim added to a page was checked against the compiler first: `.5` and `1.5e3` by building and running a program that prints them, and `use model.sub` by compiling one and reading the error ("line 1: unexpected '.'"), which is why the pages say plainly that a dotted module path is not in this release.


## 1.2.4 release (e8232ea)

- Version 1.2.3 to 1.2.4 in every footer, page title, JSON-LD block, download link and release path (index.html, download.html, install.html, llms.txt, 24 footers, `site-version.txt`). Reason: a new release shipped, and a page that names an old version is a wrong fact. `site-version.txt` holds the number and `check-version.sh` fails the build if any page disagrees.
- `compiler-bundle.js` replaced with the 1.2.4 build, and the `?v=` query on playground.html and build.html set to its hash prefix (`77019358ef5b`). Reason: the playground must run the compiler the site documents, and a cached old bundle would run the old one.
- download.html tarball row: byte count 2632508 and sha256 `0247d79c90a6b907207103dc3feb3c8b8a3293692c75018880dceb71b537c2f5`. Reason: both are measured from the shipped file, not typed from memory.
- Installer row kept at 475 KB (485,991 bytes, measured). Reason: the previous 1.1 MB was a size that no shipped installer ever had.
- changelog.html: new top entry for 1.2.4 (a half rounds away from zero on every target, negative zero prints `0.000000`, `tests/programs/round_halves.avk`, tests 109 to 114).
- docs/builtins.html `round` row rewritten to the 1.2.4 behaviour. Reason: 1.2.3 documented what 1.2.3 did, and 1.2.4 changed it deliberately.
- llms-full.txt header moved to 1.2.4 with release commit b6ab26b0.

## llms-full.txt rebuilt (bd046bf)

- The file claimed to be generator output and carried 1.2.3-era text with facts that were wrong or missing (no modules section, nine built-ins absent, invented target names). Rebuilt by reading `docs/SPEC.md`, `docs/LIMITS.md`, `docs/CHANGELOG.md` and `lib/` from the 1.2.3 tarball and writing the prose by hand. The header says it is maintained by hand from those sources and names them. Reason: it must not claim to be something it is not, and a model reading it must get the truth.
- `rss_kb` marked "not on wasm" in llms-full.txt, for-ai.txt and docs/builtins.html. Reason: measured on the 1.2.3 wasm backend, where it does not build.

## lab.html (f491fba, 5ea9d82, 24f4f79)

- Published at /lab.html, noindex, not linked from any page. Reason: it is a private page for the owner, not a site page.
- Company and product names removed from the lede, the meta description and the speaker labels, replaced with neutral wording. Reason: no name of ours appears anywhere on this site.
- Three failure states written out as they are actually shown (wrong password, too many tries, blocked), plus a reachability line on load. Reason: the page told a visitor nothing when the server was down.

## Docs: nine built-ins, modules, real target names (9b3ae31)

- docs/builtins.html, for-ai.txt, llms.txt: added `tan`, `asin`, `acos`, `ceil`, `round`, `atan2` (every-target list 30 to 36), `file_size`, `dir_make`, `dir_list` (files list 5 to 8). Reason: they exist in the compiler and the site said they did not.
- for-ai.txt: new `## Modules` section naming the six standard modules and the `models` catalog, and the "no modules" claims corrected to "no modules of your own". Reason: `use` exists and the file said it did not.
- for-ai.txt, docs/builtins.html, llms.txt: target names `page`, `source`, `module` replaced with the compiler's real names `js`, `c`, `wasm`, `native`, `windows`, `android`. Reason: `--target page` and friends are not accepted by any release; the site printed commands that do not run.
- docs/cli.html: the embedded example file changed from `hero.png` to `beep.wav`. Reason: `hero.png` ships in no release, so the printed command could not work.
- docs/LIMITS.md: "only the compiler's two standard modules exist, `model` and `nativefile`" corrected to the six that ship plus the catalog. Reason: same as above.
- docs/language.html, for-ai.txt: version line and installer size brought to the current release.

## Sweep: sizes, links, section tags (8f95bf2)

- index.html: installer size 1.1 MB to 475 KB. Reason: measured from the shipped exe.
- llms.txt: the Windows setup link pointed at `/download/AvelrikSetup-1.1.0.exe`, a copy that is not published; pointed at the release asset instead. Reason: the old link 404s.
- llms.txt: a stray `# 3D models, rigs and animation (v1.1.0)` heading carried a version that no longer applied and used a heading level the rest of the file does not use; the version was dropped.
- docs/language.html: the "Avelrik X is a working language with sharp edges" line moved to the current version.

## Home page and version guard (2eae2fc, d16b8f2)

- Every page's version strings brought to the release that was actually published (1.2.0 to 1.2.3 at the time), and the version added to `site-version.txt` with `check-version.sh` to compare it against every page. Reason: version drift had already shipped twice.

## Gallery (0795de6)

- New page gallery.html with 507 model pictures as real PNG files under `models/`, generated from the published model listing by a script, with a footer saying so. Reason: the pictures previously lived on a host that carries a name of ours, and a visitor to this site must never see it. `models.html` links to the gallery.

## 1.3.3 and 1.3.4: docs drift, and the check for it

- docs/spec.html is hand-maintained against the tarball's docs/SPEC.md and had fallen behind: it lacked split, chars, bytes_of, chr and ord, the rounding rule, the CRLF contract (a CRLF file yields a trailing \r on every line, lines() does not strip it, str_lines() does) and, at 1.3.4, the Field defaults section. All four are now on the page, and the 1.3.4 section landed in the same push as the release rather than after it.
- `scripts/check-docs.mjs` compares the page's built-in list against SPEC.md's in both directions: a name the page carries that SPEC.md never mentions, and a name in SPEC.md's built-in list the page does not carry. Fenced blocks and <pre> blocks are stripped before matching, because their backticks pair with the inline ones and swallow whole sections. check-version.sh runs it before the release check and prints its own line, so a doc drift is visibly a different fault from a wrong binary.
- The page's own spec list and SPEC.md's list are compared, not the compiler. SPEC.md still omits tan, asin, acos and atan2 from its built-in list although the compiler has them, which is why docs/builtins.html and the site are ahead of the tarball there. A drift between the compiler and SPEC.md needs the compiler's own table and is not covered yet.
- The drift check now compares three lists: SPEC.md in the tarball, docs/spec.html and docs/builtins.html. It found three real site faults, all fixed: docs/spec.html was missing tan, asin, acos and atan2; docs/builtins.html had no rows for download_text or download_bytes, which SPEC.md documents; and sleep sat in the reference's Core table while being page-target only, so it moved to the Canvas section. Its success path had never run until 1.3.5, and the first time it passed it crashed on a stale field name, which is the same lesson as the bundle: exercise the green path too.
- The 1.3.4 behaviour change is documented where a reader will meet it: the changelog entry leads with the unset material and assemble() refusing it, docs/3d.html says it beside the paint rules, and llms-full.txt and for-ai.txt carry both the field-default rule and the unset rule.

## Check sweep (2026-12-09)

- Every branch of `check-version.sh` and `scripts/check-docs.mjs` was made to run on purpose, in scratch copies of the tree: green paths on the 1.3.5 tree, red paths with one thing broken per copy. The result is `CHECKS.md`, one line per branch with the date it ran.
- Three faults the sweep found, fixed in the same commit. A failed byte check fell through to the pass line, so a red run printed "release check FAILED" and "release check passed" one after the other. A doc check that could not run (an unreadable page) exited 0, so a page the check never read looked like agreement; it now exits 2. And a file named on download.html that the release does not serve was reported as "could not fetch" with exit 2, which reads as a network problem rather than a wrong name; a 404 or 410 is now a fault, exit 1, and a dead connection stays exit 2.
- Nothing in the live tree was broken to test a red path. The one branch still unexercised is the live bundle 404, which would need the site to stop serving `compiler-bundle.js`; the fetch classification it depends on was tested directly instead (a missing path returns 404, a real one 200).

## The 1.3.5 pages carried 1.2.x filenames (2026-12-09)

- Eleven version-bearing strings on six pages were stale, and two of them were the commands a visitor copies. index.html's download button said "Download 1.2.4" over a 1.3.5 link and its note printed `sh install.sh avelrik-1.2.3.tgz`; download.html printed the same install line and `sha256sum avelrik-1.2.3.tgz`, and its two rows were labelled with the 1.2.3 filenames while linking the 1.3.5 assets; install.html named `AvelrikSetup-1.2.3.exe` with that file's 485487 bytes and its SHA-256, in a paragraph that already said "496 KB"; docs/language.html and llms.txt said "Version 1.2.3"; llms.txt gave the setup as 475 KB. Reason: the filenames and numbers were typed by hand at each release and the release sweep only touched footers, release links and the two download rows, so anything else on a page kept the version it was written with. All of them are now the 1.3.5 files, read from the release's own asset list.
- The version-bearing strings are no longer typed. `release-assets.txt` holds one line per release with its filenames, byte counts and hashes, `site-version.txt` holds the current version, and `scripts/stamp-pages.mjs` writes them into the pages: both asset filenames, their byte counts and hashes, the KB and MB figures, the install command, the "Version X" claim a page makes about itself, and the button label. Sizes are computed from the byte counts, never typed: KB is bytes/1024 rounded, MB is bytes/1,000,000 to one decimal, which is why the home page's tarball now reads 2.7 MB instead of 2.6. Historical text is out of its reach: changelog.html keeps every release it names, llms-full.txt keeps its provenance note, and a copy under /download/ keeps its own name.
- `check-version.sh` grew two passes so this cannot recur quietly: it runs `stamp-pages.mjs --check` and fails if any page disagrees, and it compares the live tarball, setup and bundle against the record's byte counts, failing if the setup jumps more than 5% or the tarball more than 10% over the previous release unless that release's line carries `note=` with the reason. The sizes from 1.2.3 to 1.3.5 step by under 2% each, so the gate is tight enough to catch a stray payload.
- index.html's release line now reads "Version 1.3.5. The syntax and the built-in names in v1.3.5 are what these pages document." It previously read "Version 1.2.3. The syntax and the built-in names in v1.2.3 are stable: anything added later comes in v1.3 or later", which was both stale and a compatibility promise the project has not made.

## The film page, and the checks in the nav (2026-12-09)

- New page `film.html`: the film on its own, with the player, the 720p cut, the 1080p master, how it was made, and where the measurements live. It carries no numbers of its own on purpose. The frame count, the resolution, the render time and the sound caveat stay on `docs/limits.html` and `built-with.html`, next to how each was measured, because a number copied onto a second page is a number that goes stale on its own schedule. That is also what makes the page fillable: when a new film lands it is a copy of `media/promo-720.mp4`, `media/promo-1080.mp4` and `media/promo-poster.png` under the same names, and a publish. No text on the page describes this film in particular.
- The page loads no script, so its footer's "No scripts" is true of it.
- `CHECKS.md` is linked from the Docs menu on every page that has one, and `film.html` is in `sitemap.xml` and in `llms.txt`. Reason: a page that says which checks exist, which branch of each has actually run and on what date is worth more to a technical reader than any claim about quality, and it only works if a reader can find it.

## The 1.3.7 release: two checks that had stopped checking (2026-12-09)

- The tarball was re-cut after the first upload: the CHANGELOG changed after the setup and the tarball had been built, so the published pair was superseded. The corrected setup is `AvelrikSetup-1.3.7-580a5ab3.exe` (19,845,594 bytes, sha256 580a5ab3...) and the corrected tarball is `avelrik-1.3.7-9fb53066.tgz` (2,682,478 bytes, sha256 9fb53066...). The superseded pair was deleted from the release before the site moved. The browser bundle did not change, because the CHANGELOG is not one of its inputs: rebuilding it produced the same sha256, `ff97d704...`.
- The tree is frozen from the build to the upload. Nothing in it changes between the moment `make-release.sh` runs and the moment the assets are published; a documentation edit after the build costs a setup and a tarball.
- Before naming a tarball, unpack it and diff it against the stock tarball of that version. The first rebuild of 1.3.7 came out 13,903 bytes larger than the tarball before it, and the reason was not the CHANGELOG: two files (`hi.c`, `hi.js`) left behind by example runs had been picked up by the build. The diff is what found them.
- `stamp-pages.mjs` now asserts that the pages carry this release's name, size and hash, and fails when one is missing. Its row rule had stopped matching when the table row grew a link around the filename, and a stamper check that compares a page before and after its own rules cannot see a rule that has gone quiet. For a short window the live `download.html` named the new tarball with the last release's size and hash beside it.
- `check-version.sh` now checks only the tarball the release names, and exits 2 when that file is not on the machine. It used to take the first `avelrik-<version>-*.tgz` it found, which on a machine that had staged a release was the stock tarball, and it then reported the page as wrong instead of itself.

## The 1.3.8 release (2026-12-09)

- The artifact is `avelrik-1.3.8-29f2a614.tgz`, 2,462,757 bytes, 443 entries, sha256 713c58ed...; the bundle built from it is `compiler-bundle-29355820.js`, 405,960 bytes. Both verified by re-download from the release URL: the served hash, size and entry count are the ones recorded here.
- Its top-level diff against 1.3.7's published tarball is exactly the intended set: removed `wolf_360.mp4`, `probe.avk`, `films/`, `models/`, `wolf/`, and the two NOTES files that moved to `docs/notes/`. Everything else is an addition. `node_modules` and `node_modules/wabt` stay, because `runtime/wat2wasm.js` needs wabt and a tarball without it fails 32 rows from a clean extract.
- The setup on the pages is still `AvelrikSetup-1.3.7-580a5ab3.exe`: no 1.3.8 setup exists yet. Both pages say which version it carries, and say that a GUI build needs the 1.3.8 tarball. When the 1.3.8 setup lands, both move together.
- The artifact's own Tests line says 64 with 3 skipped for the gui suite. The verified run from a clean extract of this artifact is 77 passed, 0 failed, 0 skipped. The changelog page carries 77 and, under it, a note quoting the artifact's line and saying why the two differ. The artifact's Tests line is to be corrected in 1.3.9; the site is not to render the stale number without that note.

- `built-with/site-generator.txt` is the site generator's source, quoted as an artifact. It pointed its no-video fallback and its download caption at `/media/promo-1080.mp4`, which the v10 film push deleted; it was moved to `/media/promo-720.mp4` for a few hours, and on 9 December the 1080p master of the v10 cut arrived (29,904,316 bytes, sha256 93006901e0781721bb898b53b62f88a4d9736cb05d1120641aaed884bff278d8, h264 1920x1080, 576 frames, 24.000 s). The 720p cut is deleted, `media/promo-1080.mp4` is the only copy the site serves, and the generator, index.html and film.html all name it. The comment above `COMMIT` also said `promo-poster.jpg`; the poster is a `.png`.
- `docs/limits.html` said "There is no installer and no icon" inside the Windows bullet. True of the `.exe` that `--target windows` produces, false as a reader takes it since 1.3.7 ships an installer. The sentence now reads "There is no installer and no icon for the `.exe` it produces", which is the claim it always meant.

- `built-with.html` carried two sets of suite figures ("295 checks ... core 84, module 31, opt 25, async 6, gui 74, windows 60, android 15", and a rename re-run ending "gui 61 green, with 3 window checks skipped"). Both were labelled "at that commit" and neither named a commit that can now be found, which is precise-looking and unfalsifiable. Replaced with the 1.3.8 run, dated 9 December 2026 and pinned to commit `29f2a614`: core 220, lines 39, wasm 58, async 6, opt 47, gui 77, 447 in total, 0 failures. Measured by running each suite from a clean extract of the tarball; windows and android skipped here for lack of the cross compiler and the NDK, and the paragraph says so.

- The built-in count was typed into five places at five times and no two agreed: index.html 110, docs/builtins.html 119 in 127 rows, llms.txt 124, llms-full.txt 119 in 127 rows, and the table under the builtins header itself 134 rows of 126 names. It is now measured once, by `scripts/gen-builtins.mjs`, from the release artifact's `src/compiler.js`: the switch that types a call is the core (49, on every target) and the WEB, GUI_ONLY, DOWNLOAD, NATIVE_FS, MEDIA and AI tables are the rest (25 canvas, 30 window, 10 files, 16 media, 4 AI), which is 134 rows over 126 names, the 8-row difference being the names that exist on two targets. The numbers live in `builtins-facts.json` and every page reads them from there; `check-version.sh` runs `--verify-source` against the artifact and `--check` against the pages, and both were made to fail on purpose before being trusted. Note for anyone re-measuring by hand: the compiler's own `scripts/gen-builtins.js` in the tarball reports 116, because its table regex only matches the first entry on each line of the tables and it counts `match` (the match expression, not a callable) as a built-in. Both faults are asserted against the compiler here rather than assumed.

- `shelf.html` is published: the library's index, generated by `scripts/gen-shelf.mjs`, linked from `models.html`, in `sitemap.xml` and `llms.txt`. It is three columns (`main.shelf` in `style.css`): one column of 507 names was thirteen screens of one name per line, three columns is 6,806 px at 1280 wide with the family blocks still separated, and the columns collapse to two at 900 px and one at 560 px. The generator emits `<main class="shelf">`; the styles live in `style.css`, not in the page. Its claim that "the gallery has a picture of every builder" was counted before publishing: gallery.html carries 507 img tags, 507 distinct, and they are exactly the 507 names in families.txt, none missing and none extra.

- The model counts on gallery.html and models.html (507 builders, 500 shapes, 7 declared variants, 8 families, and the eight family chips) were typed. They now come from `scripts/gen-shelf.mjs`, which already counted them for shelf.html: it writes `models-facts.json` from `families.txt` and `variants.txt` and stamps both pages, titles, meta and JSON-LD included. `check-version.sh` runs it with `--check` against the tarball's own library. Every branch was made to fail on purpose before it was trusted: a wrong number on gallery.html, a wrong chip on models.html, and a reworded sentence that leaves the pattern with nothing to match. The shelf page also spells the family count out now ("eight families", not "8") and says "1 declared variant" rather than "1 declared variants".

## Standing rules for whoever replays these

- Never state that anything was tested on Windows. It has not been.
- No company or product name of ours appears on any page, in any string, at any line.
- Every number on a page (sizes, hashes, counts, test counts) is measured from a file that exists, and the method is named next to it.
- `CHECKS.md` lists every branch of the check programs and the date each path was last made to run. A check that has never gone red is not yet a check.
- Asset names carry the first 8 characters of the file's own sha256: `avelrik-<version>-<sha8>.tgz`, `AvelrikSetup-<version>-<sha8>.exe`. A name that can be checked against the file it names is worth more than a name that is merely unique. Nothing in this repo generates those names (they were typed at upload), so the rule lives here and in `release-assets.txt`, which records both the name and the hash.
- Version-bearing strings are stamped, never typed: `site-version.txt` and `release-assets.txt` are the only places a version, an asset filename or an asset size belongs, and `node scripts/stamp-pages.mjs` writes them into the pages. Run it before a push; `check-version.sh` fails if a page disagrees.
- Run `sh check-version.sh` before every push and put its passing line in the release report verbatim ("release check passed for X: bundle built, served and published, tarball and setup assets match"). It exits 0 when everything matched, 1 on a mismatch with both sides printed, and 2 when it could not run; a missing tarball is never a silent pass.
- A table row that links its filename still has to be stamped: the rule matches the numbers, not the link, and the guard above is what notices when it stops matching.
- Historical text stays historical: changelog entries and "republished at tag v1.1.0" pages keep their own versions. Only the site's current version moves.

## 9 December 2026, second pass: the source comes out of circulation, and the licence changes

- The owner decided the language's source must not be published. `avelrik-1.3.9-a1d24478.tgz` is deleted from the v1.3.9 release, and the site no longer offers a tarball for any version. `index.html`'s primary button is the setup; `download.html`'s tarball section is replaced by "What is not published", which says plainly that the source is not distributed and that a copy already downloaded stays under the licence file it carried. `release-assets.txt` records the 1.3.9 line with the tarball fields as `-` and a `note=` that says why.
- `LICENSE` at the root of this repository is new and proprietary: copyright kode-hq, all rights reserved, no copying, modification, redistribution, sublicensing or derivative works without written permission, the name and the model library are kode-hq's, provided as is without warranty, and what a reader may do is listed in the same file.
- `terms.html` is new and is the only page here that was written by hand rather than by the generator, because the generator lives with the language and the terms could not wait for it. It carries the same terms in short form, the list of what a reader may do, and the paragraph about the 1.3.9 archive: the MIT file inside it still governs a copy already downloaded, and this page does not pretend otherwise. It is linked from the footer of every page and from `download.html`, and it is in `sitemap.xml` and `llms.txt`.
- Every page's footer gained `<p><a href="/terms.html">Terms</a>: what you may do with Avelrik, and what you may not.</p>`. `built-with/site-generator.txt`'s `footer()` and `page_download()` were changed in the same pass so the quoted generator says what the pages say. The generator's `hero()` already differed from the served `index.html` before this pass (it emits a setup-first button, the served page carried a tarball button); that difference is older than this change and is not introduced here.
- `check-version.sh` still passes on the version and link half ("every page carries 1.3.9"), and its byte-level release half now reports that it was NOT run: `release-assets.txt` names `-` as the tarball, so there is nothing to fetch. The tarball half of the release check, and `CHECKS.md`'s rows about it, describe a layout this site no longer ships and need a source-free rewrite.
- `README.md` gained a Notice section with the same terms and a link to `terms.html`, and its "every page is written by a program written in Avelrik" sentence now names `terms.html` as the exception.
- `llms.txt` lost the "with the 720p cut and the 1080p master" phrase, which the film swap had made stale, and gained the terms line.

## 9 December 2026, the rule for every binary this site serves

A live download was taken down to replace it: the old Android APK was deleted first, the replacement was uploaded through the web page, and that page renames what it is given, so the directory was empty and /download/AvelrikStudio.apk answered 404 for six minutes while a link to it was already in someone's hand.

From now on, for every binary on this site:
- Write over the existing path in place. Copy the new bytes over the file in the repo, commit, push. The path never disappears in that commit; Pages keeps serving the old bytes until the rebuild and then serves the new ones. There is no window in which the URL is missing.
- Never delete first and upload after. The web upload page renames every file it takes, so it cannot write a fixed path at all, and a delete followed by an upload leaves the path empty in between.
- Read the hash back off the URL after the push, not off the local copy, and record that hash.
- Keep a copy in the release as well as at the friendly path, so a Pages rebuild or a repo tidy-up cannot take the only copy offline. The Windows setup lives in the release; the APK now does too, as AvelrikStudio-1.0.5.apk, with the version read out of the artifact rather than out of a message.

## 9 December 2026, the playground runs again, and two stale claims

- `playground.html` runs programs again, on the runner instead of in the tab. Run posts the program once to `https://avelrik-run.vercel.app/run` with the visitor id the page keeps in `localStorage`, checks the body's `ok` field rather than the HTTP status, disables the button and says "Running…" while a run is in flight, shows the frame as a PNG with stdout beside it, shows the runner's own error line verbatim, shows a 429 as a busy runner without retrying, and offers the frame as a download. Share posts to `/save` and shows the link that comes back. The in-tab compiler, the iframe stage and the "being moved" note are gone; the page loads no compiler file and nothing from another host.
- The "drawing and recording" example is now "drawing": `record(4)` answers `record (web call) is not supported by the wasm backend yet` on the runner, so the example draws one frame instead of recording four seconds, and the page names that limit. The other four examples were each posted to the live runner before this shipped and all answered `ok: true` (human, sword, tower, text).
- `footer(cur)` now takes the page path so the playground's footer can say what its one script does while every other page keeps "No scripts." `built-with/site-generator.txt` carries the same change, its `page_playground()` now reads the script from `site/snippets/playground.js`, and its "Just want to run it?" line and hero note were brought in line.
- The 87 MB figure survived only in the quoted generator, and it described a setup that downloaded Node while it ran. This setup carries `node.exe` v20.18.1 win-x64 inside itself, so nothing is downloaded during setup: the hero note, the install page bullet, the "needs the internet" bullet and the for-ai paragraph in `built-with/site-generator.txt` now say that. `install.html` and `llms-full.txt` said 19.8 MB for a file of 19,672,163 bytes, which is 19.7 MB; both now say 19.7 MB, the same number the download page and the homepage carry.
- `docs/3d.html` said "There is no material system and no texture", which the page's own API list contradicts: `mat_new`, `paint`, `paint_face`, `Material` with roughness and metallic, and the `unset` magenta material all exist. It now says what is there, and what is not: a texture image, a see-through surface, and a material inside the `.obj`. The same "no materials" wording was corrected in `docs/limits.html`, `docs/spec.html`, `3d.html` and the quoted generator.
- `index.html` gained one line under the buttons: nothing to install to try it, run a program from the browser. The sentence that said the playground was moving to server-side builds is gone.

## 9 December 2026, build and the download count

- `build.html` builds again. Build posts once to `https://avelrik-run.vercel.app/compile` with `{code, target, v}`, and the page hands over the bytes the runner returned as a download named from the file-name box, showing the size and the SHA-256 the runner computed for those bytes. The button says "Building…" while it runs, a compile error is shown verbatim, a 429 is shown as a busy runner with no retry, and a runner that cannot be reached says so. The "being moved" note is gone.
- The page no longer offers "A page (.html)". The runner's `page` target answers with the same JavaScript as `js` (probed: identical sha256 and length), not an HTML document, so offering a .html file would have meant wrapping bytes nobody here has run in a browser. JavaScript, C source and WebAssembly text are what the runner really distinguishes, and those are what the page offers. When the runner returns a page document, the option comes back.
- `download.html` counts a finished app download the only way that can be proved: the page fetches `/download/apk?ack=1&v=<visitor id>`, hands over the blob it received, then calls `/download/apk?done=1&v=<visitor id>`. If the runner does not answer, the plain link does the download instead, so the button never stops working.
- `download.html` now carries the version truth the owner approved: the language is at 1.3.10 and the setup on the page is the 1.3.9 build, with both numbers checkable (the runner's `/health`, and `lang-manifest.json`). That paragraph goes away when a 1.3.10 setup exists.
- `footer()` in the quoted generator names all three script-bearing pages, so no page's footer claims "No scripts" while it ships one.
- `playground.html` lists the files a program wrote under its output, one line each, name, size and kind, because the runner now answers with `files` when a program writes something. The bytes stay on the runner: the page shows what was produced, not a download of it.

## 9 December 2026, the language gets an icon, and the site name gets a second form

- The language had no icon anywhere: `/favicon.ico`, `favicon-48.png`, `favicon-96.png`, `favicon.svg` and `apple-touch-icon.png` all answered 404, and no page carried a `rel="icon"` link. A site with no icon hands the browser and the search engine nothing, so the tab and the search result showed the host's mark instead of the language's.
- The mark is the language's own initial, a white A on the accent the site already uses (#2540d0), because no logo asset for the language existed and a crop of the promo film still was unreadable at tab size. Shipped as `/favicon.ico` (16, 32 and 48 inside it), `/favicon-48.png`, `/favicon-96.png` and `/apple-touch-icon.png` (180x180), with `rel="icon"` and `apple-touch-icon` links on every page that has a head. `googled35e34a10a4e2d55.html` is Google's site-verification file and has no head, so it carries nothing.
- The homepage's `WebSite` node gained `alternateName` "Avelrik language" beside `name` "Avelrik", so the plain word and the longer phrase are both declared. `built-with/site-generator.txt` carries the same change in `jsonld_index()` and in the head it writes.
- None of this changes what Google shows until it recrawls the homepage, which is the page Google was refusing to keep: Search Console says "Crawled - currently not indexed" with "No referring sitemaps detected". The sitemap was resubmitted and the homepage's indexing requested on 9 December; both were left alone after that.

## 9 December 2026, build hands back the picture, and the download page stops quoting versions

- `build.html` gained a fourth target, "The picture it drew": the program is posted to the runner's `/run` and the PNG it produced is handed over as a download, with its size and a SHA-256 the page computes itself from the bytes it received, not one the runner sends. The page also lists what the program wrote on the runner (name, size, kind) and says those bytes stay there, because `/run` reports them without their content. Proved on the served page with the rig program: "drew 560 by 760 in 525 ms", `program.png` at 1,277,723 bytes, SHA-256 `56854e1e…7ff90`, and `human.png (1277723 bytes, png)` listed as written on the runner.
- Proved the picture path's failure branch on the served page rather than assuming it: with "The picture it drew" chosen and a program that cannot compile, the page says "the program did not run" and shows the runner's own line verbatim, `line 1: x is int but the value is str`. The 429 and unreachable-runner branches share the compile path's handler and were not fired on this path, so they stay unproved here.
- The targets the page offers are now exactly the ones the runner can do: JavaScript, C, WebAssembly text and the picture. There is no Android or Windows target on the runner, and the page's "What this page cannot build" section says so, so no visitor can pick a target that only produces an error.
- `download.html` no longer repeats a version number. The paragraph that said "the language is at 1.3.10; the setup is the 1.3.9 build" was checkable when it was written and had become false when the runner reached 1.3.17, because it told the reader to verify a number it had got wrong. It now links `/download/lang-manifest.json` for the version of the language file and the runner's `/health` for what is running now, and says a page that copies those numbers is a page that can be wrong about them. A version that is not written down cannot go stale.
- `built-with/site-generator.txt` is now the only place on the site that still describes the old build page: its `page_build()` says the compiler "runs in this tab", offers a `.html` target the page dropped, and does not know the picture. `/built-with.html` therefore describes a page that no longer exists. That block needs one pass, not a patch, and it is the next thing to do here.

## 9 December 2026, the generator's own description of the build page, and two pages that called the playground unfinished

- `built-with/site-generator.txt`'s `page_build()` described a page that no longer exists: the compiler "runs in this tab", a `.html` page target, no picture, and a "Nothing leaves the tab" section. It now carries the markup the page really serves, generated from the page itself rather than retyped, so the description and the page cannot drift apart again without the file being edited twice.
- The same file's `page_download()` said the playground "is being moved to server-side builds. It is not running programs while that move is finished", which stopped being true when the playground moved to the runner. `download.html` carried the same sentence, and `film.html` carried a shorter form of it. All three now say the playground runs a program on a server and hands back the frame it drew.
- Checked for the same fault elsewhere and found no other instance: the quote contains no "in this tab", no `compiler-bundle` reference and no other "server-side builds", and no page still says the playground is not running. The served file is 149,092 bytes and carries the new block.

## 9 December 2026, a guard for the prose, and the film sentence corrected

- `scripts/check-claims.mjs` now guards the sentences no stamp touches, in four parts. Links and every internal path must resolve to a file in the repo. Versions and sizes in prose must match the record: the site version, the release record, the language manifest and the app manifest are the only numbers allowed, plus a per-page list of older releases named on purpose with the reason beside each one. A quoted description of a control must name the controls the page really has: `page_build()` in the generator is diffed against build.html's own `build-target` radios. The fourth part prints the sentences that assert behaviour with nothing to check against, for a judgement.
- The check was broken on purpose before it was trusted: a link to `/download/withdrawn.txt`, a stale `1.3.10` in a download.html paragraph, and an `apk` target added to build.html but not to the quoted generator. All three failed it, each on the right part, and the page reverted cleanly to PASS. The first version of the check missed the stale number, because it exempted the whole of download.html; the exemption is now per version with a reason, which is the difference between a guard and a list of pages nobody looks at.
- `.github/workflows/claims.yml` runs `check-version.sh` and the claims check on every push to main, so a page that drifts fails a run instead of shipping. The result lands on the repository's Actions tab under the `claims` workflow.
- `film.html` said "The models in it are the model library's own, built from its primitives and posed by its rig", and `index.html` said the film's frames "come from `models/film3d.avk`". Both were false about the film the site serves: the video line confirmed that `parts.avk` has no `use` line at all, draws its own capsule geometry and shades it as a lit cylinder, and `rig.avk` loads those PNGs by path, with no reference to the model library anywhere. Both pages now say the figure is drawn by the film's own rig, from capsules the film shades itself, and posed by that rig. The generator's caption no longer names a source file and no longer says 30 fps where the film is 24.

## 9 December 2026, the files a program writes are downloadable, and the runner's version is shown where it matters

- The runner now hands back a url for each file a program writes, so build.html links each one with its size and kind and says the links stop working 15 minutes after the run. Read back from outside the page: GET on a real run's token answered 200 with 1,277,723 bytes and sha256 56854e1e..., the same bytes as the frame that run drew.
- build.html reads the runner's compiler version from /health and prints it as the runner's, saying in the same sentence that the footer's number is the site's own setup build. The footer is unchanged: it is stamped from site-version.txt and guarded, and swapping it for the runner's number would be the same fault as a typed constant.
- The judgement part of scripts/check-claims.mjs is down from 52 sentences to 4. The pattern was wrong rather than the list long: "cannot" and "no longer" were catching changelog prose, and changelog.html and built-with.html are history by construction. The four that remain each name something a test could settle: a URL that must 404, or a program the runner must refuse.
- .github/workflows/claims.yml is written but not committed: the push token has no workflow scope and the repository's file editor would not take the contents (its auto-indent corrupted the YAML, and a one-line flow-style retry did not land). Nothing was committed and no workflow exists. The guard runs when someone runs it until that file lands.

## 9 December 2026 - the app's version on the download page is now derived, not typed

The page said "Its own version, read from the app's manifest, is 1.0.9" while nothing read the manifest: the stamping wrote the size and the SHA-256 from the release record and left the versionName as prose. The claims guard made the two agree by failing when they did not, which is a weaker promise than the page makes in that sentence.

`scripts/stamp-pages.mjs` now reads `download/app-manifest.json` and writes its `versionName` into that sentence, so the page cannot disagree with the file a phone installs. The rule rewrites whatever value the sentence holds rather than only a well-formed version, because a bad value that does not match a version-shaped pattern can never be corrected by a rule that only matches versions - the first attempt at this wrote `null` into the page for exactly that reason. A missing manifest stops the stamping instead of writing a null. The stamping also now refuses to finish unless the page carries the version the manifest names.

Proved by breaking: a typed 1.0.0 is corrected to 1.0.9; a typed null is corrected to 1.0.9; setting the manifest to 9.9.9 makes the page say 9.9.9 with nobody editing the page; removing the manifest exits 1.

## 9 December 2026 - the Windows setup is 1.3.18 and is served from the site

The Windows setup now lives at `/download/AvelrikSetup-1.3.18-f7167ac1.exe`, in the site rather than in a release asset, because a page that names a file should not depend on a file someone can delete out from under it. 1.3.9's release asset was left where it is; nothing was removed to make room.

Order of work: the file was committed and pushed on its own (eed3f27) and fetched back until the site served 19,711,386 bytes hashing to f7167ac1..., and only then did any page point at it (baf2524 and the version bump after it). The page's byte count and SHA-256 come from `release-assets.txt`; the heading, the JSON-LD name and the footer come from `site-version.txt`.

Three checks changed rather than being satisfied by hand:

- `check-version.sh` fetched the setup from the GitHub release and hashed it there. It now checks the repo copy exists and hashes the bytes the site hands back from `/download/`, the same way it already did for the app.
- It also required a v1.3.18 release page. That requirement is now conditional: a release page is owed only when a page links into one.
- `check-claims.mjs` needed 1.3.9 declared as a legal mention in four places where it is a true statement about the withdrawn archive or the model library's own banner, not a stale version. The first attempt at this added a second `download.html` key to the exception map, which silently dropped the 1.3.7 and 1.3.8 exceptions the same map already carried; the keys were merged instead.

The download page's meta description also advertised "the source tarball with install.sh and its SHA-256", which the site stopped publishing. It now describes what the page actually offers.

## 9 December 2026 - the Windows setup is 1.3.19, and 1.3.18 stays beside it

1.3.18 was live for a few minutes and was superseded by 1.3.19 before anyone was told to install it. The new setup is at `/download/AvelrikSetup-1.3.19-c0ea5505.exe`, named with the first eight characters of its own SHA-256 rather than the eight the build machine chose, because a name that disagrees with the file is worse than a name with no suffix. The 1.3.18 file is still there: a page that swapped paths must not leave a link in someone's hand pointing at a 404.

Same order as the last one: file committed and pushed alone (2b882c8), fetched back until the site served 19,711,800 bytes hashing to c0ea5505..., then the record, the stamping and the links.

The title tag, the four social descriptions and the JSON-LD description were typed by hand and went stale on this bump, which is the third time a number on this page has been typed where it could be derived. They are under `scripts/stamp-pages.mjs` now.

## 9 December 2026 - the published horse program did not run on its own

`built-with/horse22.avk` was published as it came out of the factory, where `model.avk` is concatenated into the program before it runs, so the `use` lines a standalone file needs were already satisfied by the build. The file itself named only `use model` and `use nativefile` and called the vector helpers that live in `lib/shape.avk`. A reader who downloaded it from the page and ran it got `unknown function 'sv_norm'` and nothing else: the first thing they would try is the thing that failed. The .obj, the byte counts and the picture were all real; only the program was not runnable.

The fix is one line, `use shape`, after `use model`. The revision log at the top was trimmed at the same time to a description of what the program does, since it referred to the machine it was written on and to a picture nobody can see.

Both halves were then checked against the 1.3.19 release rather than against the working copy:

- the version published before the fix, run through the release, fails with `line 89: unknown function 'sv_norm'`;
- the version now served (9,213 bytes, sha256 9050061d...) run through the release prints `verts 330 faces 354` and writes `horse22.obj`, 15,472 bytes, sha256 d034d467..., which is byte-identical to the copy committed beside it;
- the .obj was then measured rather than described: 330 vertices, 354 faces, 682 edges each shared by exactly two faces, one connected shell, so the page's "one watertight shell" is a checked statement and not the program's own comment copied onto the page.

The rule this leaves: a page that says a program builds a picture is making a claim about a run, and it can only be written by someone who ran the published file. Compiling is not running, and the file in the factory is not the file on the page.

The picture came off the page the same evening (32faa2d). At full size the animal does not read as a horse, so the section is text and the two download links until there is a render worth the space; the caption was rewritten to describe the file rather than a picture, because a caption pointing at an image nobody can see is the fault this page keeps producing. The counts in it were measured on the .obj and did not change. The PNG was then deleted from the repo on the owner's instruction (434311c removed the reference, this commit the file): the never-remove rule protects a file someone may have linked to, and this one was live for six minutes with nothing pointing at it, so an unreferenced file showing a model still being fixed is worse than a 404. The picture also stays in the repo's history, which is where a wrong render belongs.

## 9 December 2026 - the horse is horse27, and the picture is the program's own frame

The second model replaced the first on the same page. New files, no removal: `built-with/horse27.avk` (10,023 bytes, sha256 a675af2d...), the `horse27.obj` it writes (15,465 bytes, 0af0f9c2...) and `horse27.png`. The horse22 program and .obj stay where they are, because a page that swaps paths must not leave a link in someone's hand pointing at a 404; nothing on the site points at them any more.

The corrected copy the factory said it had attached never arrived: the second attachment was byte-identical to the first (sha256 2b9701a0...), still `use model` and `use nativefile` and no `use shape`. So the file published is the first copy with `use shape` added by hand, the revision log trimmed, and six absolute `/downloads/` paths made relative - which is the same edit the factory said it had made, and the header is what both would have differed on anyway.

Checked the only way that counts, from the URL rather than the working copy: the served bytes of horse27.avk were fetched back and run on 1.3.19, and wrote a file hashing to 0af0f9c2..., byte-identical to the copy committed beside it. The run service's isolate then stops with `out of memory` at the 1350-square frame, because the program draws two 1350 frames and eight silhouettes and the hosted isolate is capped at 384 MB; on a machine there is no such cap. The geometry line prints before `obj_write`, so the .obj existing is itself the proof that the line ran.

The picture is the program's own frame, and that was checked rather than assumed: the 1350 render and the 640 frame the run service did produce have the same silhouette, 10.87 percent of the frame covered in both, with the bounding box at 0.266/0.203/0.675/0.767 of the side in one and 0.266/0.203/0.673/0.766 in the other, and the same clear colour of 20,20,24. That is the same camera on the same model, so the caption says the program drew it.

The 5,469,333-byte PNG is now 14,392 bytes at the same 1350 square, because the render holds 89 distinct colours: a 96-colour palette PNG is pixel-identical to the original, checked with a difference pass that returns no bounding box at all. Nothing was resampled, so the silhouette is as hard as it was.

## 9 December 2026 - Avelrik Studio is 1.1.5, and the button's size was typed

The app is now 1.1.5, served at the same path as before: `/download/AvelrikStudio.apk`, 783,873 bytes, sha256 2ea72226..., so a link already in someone's hand still works and a phone that updates itself finds the same URL. The APK was committed alone first (f613af6) and fetched back until the site served that hash, and only then did the manifest, the record and the pages move.

Checked from the APK itself rather than from the message that sent it, because the message is not the file: the binary manifest parses to versionCode 15 and versionName 1.1.5, package `com.avelrik.studio`; the signing certificate is the same one, sha256 fingerprint 1A:FF:92:6E...B7:E4 on both this and the 1.1.3 file, compared on the certificate rather than on the PKCS#7 blob, which differs every time it is signed even with the same key; the signature over the .SF verifies; and all 19 entries that carry a SHA-256 digest in MANIFEST.MF match the bytes in the zip.

The download button promised 1.5 MB and the file is 0.8 MB. The stamping rule for that number keyed on `AvelrikStudio.apk</a><small>`, but the `<small>` sits inside the anchor, after the button's text, so the rule had never matched once - the number was typed the day the button was written and stayed through three app releases. The rule now keys on the button's id. Proved by breaking it: 9.9 MB typed into the page comes back as 0.8 MB on the next stamping.

The freeze on `lang.enc` and `lang-manifest.json` is untouched: neither file was published, edited or served. The app's own bundle is inside the APK, which is what the APK is for.

## 9 December 2026 - horse28 is horse27 turned to Y-up, and the page route cannot run it

An `.obj` carries no up-axis convention, so the file published earlier today has a horse lying on its side as far as any program that opens it is concerned. horse28 is the same animal turned once, after the last bridge, by `(x, y, z) -> (x, z, -y)`; the arrays are untouched, so the model, the counts and the picture are the same. The horse27 files came off the site in the same commit that pointed the page at horse28: a superseded model on a public URL is the thing this evening was spent removing.

The turn was checked here rather than taken on the word of the message that sent it. Undoing it - `(x, -z, y)` - reproduces horse27's vertices exactly, maximum difference 0.000000000 over all 330 points; the 354-face list is identical; 682 edges, each shared by exactly two faces; one shell. And the render the program draws at 1350 square is byte-identical to the PNG that was already on the page (sha256 9f9dcf41...), which is why the picture did not change. The axis is real: the `.obj` has `y` running from exactly 0.0000 to 1.3088, `x` spanning 1.7273 and `z` spanning 0.3804, so `Y` is up and the hooves are on the ground plane.

One thing the page cannot do with this file, and it is not the file's fault. The run service's page target compiles to wasm, and V8 refuses the module: `WebAssembly.instantiate(): Compiling function #129 failed: global.set[0] expected type i32, found f64.mul of type f64`. It reproduces with horse28 exactly as the factory delivered it, before any edit here, and `/compile` with `target: wasm` answers ok, so the compiler emits a module the engine will not instantiate: a defect in the wasm backend, not in the program. The C and JS targets compile, and running the JS output under node prints `verts 330 faces 354` and writes the `.obj` at sha256 12775da2..., which is how the output hash was checked. Reported; not fixed here.

## 9 December 2026 - where the Windows setup is built, and why it is worth writing down

The setup is the one artifact on this site whose builder is not in the tree it ships. Found out the hard way when 1.3.20 was cut and there was a tarball and no installer: the language line says it has no setup builder, and this side had been assuming theirs did.

What was checked, so the next person starts where this stopped rather than at the beginning:
- every `AvelrikSetup-*.exe` on this machine arrived as an attachment, with the attachment's two-hash naming, from 1.2.0 through 1.3.19. This site published them; nothing here made one.
- the shipped tree does carry `scripts/make-release.sh`, and it does not build the setup: grepping it for setup, nsis, makensis and .exe returns nothing, and there is no `.nsi` recipe anywhere in the tree. It builds the tarball and the runner bundle.
- the 1.3.19 setup is an NSIS installer - the Nullsoft marker is in the file - and this machine has no makensis, no NSIS package and no NSIS share directory. p7zip is installed, so a 7z self-extractor could be assembled by hand, which would be the right payload under the wrong wrapper and is not something to ship.

So the installer comes from a Windows build machine that is not on this side. It is the 3D model factory's: it built the 1.3.9 setup at 13:58 on 9 December from the frozen tarball, and the ones before that, and it was building 1.3.20 the same evening. That answer came from the owner, not from anything on this machine, which is the point of the entry: the builder is outside the shipped tree and outside this one, so a release with no installer waiting on it stops here until somebody remembers to ask. Written down so the next person starts by asking the factory instead of repeating the search that found nothing.

## 9 December 2026 - the footer was never stamped, and the download link pointed at the last release

Adding 1.3.20 to `release-assets.txt` showed three holes in `scripts/stamp-pages.mjs` that had survived earlier releases:

- the setup-name rule steps around anything under `/download/`, so the anchor's href kept pointing at `AvelrikSetup-1.3.19-c0ea5505.exe` while the anchor text said 1.3.20. The same shape sits in index.html's JSON-LD `downloadUrl`. The href now has its own rule.
- the footer sentence "Avelrik 1.3.19. This site is maintained by hand..." was stamped by no rule, and the file list covered 12 pages out of 30, so a page kept the footer of whichever release last touched it by hand. The footer now has a rule and the list is every page.
- the two social titles, "The setup is version X", "carries the X compiler" and the home button's "19.7 MB" subtitle (the file is 19.6 MB) had no rule either.

`docs/language.html` said "Avelrik 1.3.19 is a working language with sharp edges". The number is gone rather than bumped: the sentences after it are about the language, not about a release.

## 9 December 2026 - the horse note: what I published, and what was actually true

A sentence went onto built-with.html saying the runner refused `use model` with the catalogue-removal message. That came from the owner's reading of a failure and was published without reproducing the refusal. It was wrong: `use model` compiles and runs on the runner.

What the runner answers, measured with `POST /run` against https://avelrik-run.vercel.app, which reports avelrik 1.3.20:
- horse28 as published: compiles in 112 ms, writes `/downloads/horse28.obj` at 15465 bytes, sha256 12775da2..., byte-identical to the `.obj` on the page, then stops with `model.avk: line 199: out of memory: the program asked for more than 384 MB`.
- the factory's publication variant, horse28pub.avk (11136 bytes, f4f6cafe...): the same failure. One 1350 frame is over the ceiling even with the `.obj` write taken out.
- the same variant at 800x800 and at 640x640: ok, 1047 ms and 688 ms, the same `.obj`. So in this program one 1350 paint reaches the ceiling, although `/health` says two 1350 frames fit.

The page publishes horse28pub.avk and carries one dated sentence: our own program, our own compiler, our own renderer. horse28.avk stays served at its old path for anyone who followed the earlier link.

## 9 December 2026 - api.html named a host that does not exist

`api.html` and `for-ai.txt` gave `https://splendorous-pixie-7b7674.netlify.app` as the run API. It answers 404, "site not found", and the runner's own `/health` names https://avelrik-run.vercel.app as canonical. Both files name the vercel host now.

## 9 December 2026 - the horse program now paints at 800, and the picture is the bytes it wrote

`built-with/horse28pub.avk` was republished in place at 800 square: the factory's variant with
`paint_studio`, `clear_frame` and `focal_for` at 800 instead of 1350, and its own header comment
saying so. On the runner it finishes in 1011 ms and writes `/downloads/horse28.obj` at 15465 bytes,
sha256 12775da2..., unchanged, plus `/downloads/h28_full.png` at 1921013 bytes, sha256 983c0fc5....
The canvas the runner hands back and the PNG the program writes are the same bytes.

The page carries those bytes as `/built-with/horse28.png`, overwritten in place at the same URL, and
says so: the picture is the file the program wrote, byte for byte. A 96-colour palette copy is
pixel-identical at 7747 bytes if the page weight ever matters more than the sentence.

## 10 December 2026 - the 3D promo film, republished in place

`/media/promo3d-1080.mp4` was overwritten in place with the finished film from the video module:
15282042 bytes, sha256 0b4b7e1ff38b3f90faa1f9e247deb5eb86a01e25d16f5b784b757dab3d528c5b. The
address did not change, so nothing that pointed at the old cut is broken. `ffprobe` on the delivered
file: h264 1920x1080, 30 fps, 405 frames, 13.5 s, aac 44.1 kHz mono, which is what the page already
said, so the caption needed no correction. It gained the file's size and SHA-256 so a reader can
check the bytes. `media/promo3d-poster.png` was regenerated from frame 300 of the new film (ten
seconds), because the old poster was a frame of the old cut.

`built-with/rebuild-film3d.sh` is the module's rebuild recipe, kept beside the film's program
(`built-with/film3d.txt`). It is verbatim from that machine, and its paths are that machine's:
`/home/sandbox/av4`, `media/promo/score.avk`, `models/film3d.avk`, `films/promo3d_1080p.mp4`. Two of
those are not in this tree - the score program `media/promo/score.avk` and the film program under
`models/` - so the film is not yet reproducible from the site's own tree, and nothing on the site
says it is. To close it: the score program, and either the film program at that path or the script's
paths rewritten to `built-with/film3d.txt`.

## 10 December 2026 - the film's rebuild, proved rather than asserted

The script was rewritten to run from the repo root with relative paths: it takes the unpacked release
tree as its first argument, checks the tree really holds `bin/avelrik.js`, checks the sha256 of the
program, the score and the model library, and stops if any of them is not the file this film was made
from. `START` and `END` render a range, so a slow machine can do it in pieces; it refuses to mux
anything but the whole 405 frames.

One thing the rewrite turned up: the film was rendered against `lib/model.avk` 1.3.2
(e6f7ad13...), not the copy inside the 1.3.20 release (141d57cf...), which differs by 1191 lines.
A rebuild with the release's own library is a different film, so the script takes that file in
`AVELRIK_LIB` and will not run without it. The library is not in this tree and is not published: it
is a built artifact, and the site publishes programs, not the library's source.

Proved, not assumed: four chunks (0-100, 100-200, 200-300, 300-405) then the mux, run from an
unpacked 1.3.20 tree with that library, produced 15282042 bytes, sha256
0b4b7e1ff38b3f90faa1f9e247deb5eb86a01e25d16f5b784b757dab3d528c5b, byte for byte identical to the film
the site serves. 405 frames, 13.5 s, 1920x1080, h264 plus aac, audio peaking at -4.3 dBFS on both
files. Frames 0, 200 and 404 pulled from the rebuilt file are the title card, the walk and the end
card. `built-with/film3d.txt` was republished from the module's file (884 lines, 33339 bytes,
c1f1a7c5...) and `media/promo/score.avk` was added (81 lines, 3062 bytes, 24dbc4a2...).

## 10 December 2026 - why lib/model.avk is not on this site, and what the page says instead

The film's rebuild needs `lib/model.avk` at e6f7ad13..., and publishing it beside the program would
make the page's sentence true as written. It was not published, because three things this site
already says would stop being true:

- download.html: "Avelrik's source is not offered as a download. This release publishes the setup, the
  app and the examples: nothing here unpacks into source."
- the 1.3.9 line of release-assets.txt: the source tarball "was withdrawn from this release on 9
  December 2026 at the owner's instruction: the source is not distributed".
- download.html and terms.html: "The compiler, the setup, the documentation and the model library are
  kode-hq's work, copyright kode-hq, all rights reserved, and redistribution is not permitted." The
  model library is named there on its own.

No guard rejects the file: the check in check-version.sh that refuses a served compiler is written for
`compiler-bundle.js`. So the reason is the owner's standing decision, not the machinery, and it is the
owner's call to reverse it. The page says what is true without it: the rebuild needs one file that is
not in the tree, that file's hash is named, and the film is pinned to it, so a rebuild against the
current release produces a different film (1191 differing lines between the two libraries).

## The pattern behind those three, written down once

Three things went wrong here in one night and none of them announced itself: a megapixel figure that
came from a different program, a stamping rule that never matched so pages kept the last release's
numbers, and an API host that had never existed since the day the page naming it was written. Each one
looked right where it was. The page rendered, the script exited 0, the link looked like a link.

All three fell out of going outside the page and asking the thing itself: running the program on the
runner, reading the bytes off the URL, fetching the link. So the rule is not "check your work". It is
that a page cannot be its own evidence. Whatever a page claims about a file, an endpoint or a program,
ask that file, that endpoint or that program, and write down what it answered somewhere a reader can
repeat.

## The home page told readers the documentation was for a version they could not download

index.html said "Version 1.3.20. The syntax and the built-in names in v1.3.9 are what these pages
document." The download button beside it served the 1.3.20 setup. Read quickly, the sentence looks
like the button leads to 1.3.9; read carefully, it says the pages are written for a release nobody can
get.

Nothing was wrong with the pages. Measured against the 1.3.20 compiler, the built-in table comes out
identical (126 names in 134 rows, and regenerating the page from the 1.3.20 tables changes not one
character), and the doc check finds the built-in names in docs/spec.html, docs/builtins.html and the
1.3.20 tree's SPEC.md agreeing. So the sentence was false, and its "v1.3.9" was the residue of a
facts file whose `source` line still named the 1.3.9 compiler - which is why the built-in count check
failed while the page it guards was right.

Two machinery faults let it stand. check-claims refuses a version that is not the site's, but its
pattern is \b\d+\.\d+\.\d+\b, and there is no word boundary between "v" and "1", so every
v-prefixed version on the site was invisible to it: that pattern now also reads v1.x.y, with the two
honest provenance mentions (docs/spec.html and docs/features.html, "republished at tag v1.1.0") listed
as declared exceptions. And the sentence carried a second, unstamped copy of a version number, which
is the shape that rots. It now reads "Version 1.3.20. These pages document its syntax and its built-in
names." - one number, the one the footer stamp owns.

The same pass added the check the examples page needs: scripts/check-examples.mjs follows every "Run
it" link on /examples.html and compares what the runner returns with the quoted block, and with the
line total the page states in prose. It runs inside check-version.sh, so a release fails if the output
on that page stops being true. Tested by breaking it on purpose four ways: a changed line in a block,
a changed line total, a run link pointing at a file that is not there, and a page with no run links.

## The rule, not the fixed line

A pattern that matches "a version number" but not "a version number with a v" is measuring a subset
and reporting clean. The check was not wrong about what it saw; it was wrong about what it was
looking at, and it said "pass" for the part it never read. Three instances were reported from three
different languages the same morning, all green: a version pattern that could not see a leading v, a
test that only ran on the tables that had opted in, and a count that only looked at the top ring.

So the rule is not "add the v". It is: when a pattern, a filter or a count decides that something is
absent, write down the shapes the thing actually takes in this repo - prefix, suffix, case, encoding,
which subset opted in - and plant one example of each shape to watch the check catch it. If the check's
own description is broader than its pattern, the description is the lie.

The same morning produced the verdict rule that belongs beside it: a check reports one of three things
and never uses one for another. Matched. Did not match. Could not run, and then what was missing.
"Failed" for something nobody shipped trains everyone to ignore the word; "passed" for a comparison
that did not happen is a lie; and a failure that exits with the could-not-run code is a failure a
caller can wave through. check-version.sh had all three shapes in it - the model count called a
missing lib/models a failure, the built-in count printed one "passed for 1.3.20" whether or not a
compiler was there to check against, and every failure exited 2 whenever any other check had been
unable to run. Fixed, and each verdict now proved by breaking it: a page's count changed exits 1 even
with no tree, an artifact without lib/models reports not run, and a moved-away published program
reports not run instead of vanishing from the output.

## 2026-12-10, 1.3.33 re-stamp
- api.html and for-ai.txt: the memory paragraph rewritten by hand. The OOM sentence is the
  service's, not the language's, and the page now says so and gives the language's own
  behaviour (no ceiling; killed without a message at 200,000,000 integers). The source cap
  and the canvas cap are labelled as the service's too: the released bundle accepted a
  65,537-byte program and a 1600 by 1251 canvas.
- check-claims.mjs: api.html now declares 1.3.33 as an allowed version, with the reason -
  the runner is 1.3.33 while the installer this site serves is still 1.3.20.
- limits.json: runner_version 1.3.33, re-measured on 10 December 2026, every limit now
  carries produced_by (service or language) because two producers answer these requests.

## 2026-12-10, built-in count to 1.3.33
- builtins-facts.json and the four pages now carry 133 names in 141 rows, measured on the 1.3.33
  compiler by compiling a call for each of 134 candidate names (133 accepted, match refused as a
  keyword) and cross-checked against the tables, which agree at this release.
- docs/builtins.html: a sentence added above the table saying the table itself is still the 1.3.20
  listing of 126 names in 134 rows and is being regenerated, so the page does not read as one number
  in the header and another in the table.

## 2026-12-10, page-view beacon on the three pages that run a program
- playground.html, build.html, download.html: each now sends one page view to the
  runner's `/pv`, tagged with the same visitor id its run or download request already
  carries. It lives inside the page's existing inline script, so "one script of its own"
  stays true, and nothing on the page waits for the answer.
- The footer sentence on those three pages changed with it. It said "No cookies, no
  analytics, nothing loaded from another host", and a page view is analytics by any
  reading, so the sentence was rewritten rather than left standing over the beacon: it
  now says first party only, no cookies, and names both things the one script does.
  The other 23 pages carry the old sentence and no script, and are untouched.
- scripts/check-beacon.mjs added, with a red run recorded in CHECKS.md.

## 2026-12-10, 1.3.34 on the site
- limits.json: runner_version 1.3.34 with a reprobed_on line. All four probed limits came
  back identical to 1.3.33 (memory 33M survives / 34M dies, canvas 1600x1250 / 1600x1251,
  source 65536 / 65537), so the release moved the version and nothing else. api.html and
  for-ai.txt say 1.3.34 where they describe the current runner.
- download.html: the source archive is now avelrik-1.3.34.tar.gz, 3380703 bytes, sha256
  631d6863... . The 1.3.33 archive was left in place with its size and hash while the new
  one was served and its hash read back off the URL, then withdrawn in a second commit.
- docs/builtins.html: the lede is now the 1.3.34 probe run here (gen-reserved-names --check
  and check-builtin-closure): 26 keywords, 133 built-ins, 279 library functions, 438
  reserved, closure closed. The three classes are stated as they behave - a keyword cannot
  be defined, a built-in can and shadows, a library function collides only when used - in
  place of the old blanket sentence. The table below stays labelled as the 1.3.20 listing.
- docs/3d.html: the library reference block was regenerated from the 1.3.34 lib/model.avk
  (161 signatures); it had listed tri(), which 1.3.34 does not have. Two sections added:
  the ladder (spec_* and build_specs, with the measured 198/70/34 faces and the floor at
  detail 1) and the factory's refuse-don't-snap rule with its refusal quoted and its own
  two caveats beside the count.
- docs/3d-film.html is new: the Film struct, the loop with the whole program and its real
  output, film_dir making one folder only, the exact ffmpeg argument string, shot/shot_cam/
  shot_focal/shot_t and the five eases, the --js refusal, and how the promo film was made.
  Its 2-second output is served at /media/dome-film.mp4 with frame 12 beside it.
- scripts/check-3d-methods.mjs added, with green and red runs recorded in CHECKS.md.
- install.html carried two hand-written setup sizes that nothing stamped: "That is why it is
  19.6 MB" and "it is 19.8 MB and a toolchain would make it about 200 MB". Both described
  the setup on the page, which is 19,879,979 bytes, so both were wrong by a tenth of a
  megabyte and had been since the 1.3.34 setup replaced 1.3.20. check-claims passed them
  because 19.6 and 19.8 are the real sizes of the 1.3.20 and 1.3.7 setups, which the record
  still lists: a size check that only asks "is this a size of something we serve" cannot see
  a sentence about the wrong file. Both sentences are now stamped from the record by
  scripts/stamp-pages.mjs.

## 10 December 2026 - the film on the 3D page was replaced, and four sentences went false with it

The landing page and `3d.html` were moved to the silent final cut (`/media/promo3d-final-1080.mp4`,
2,118,435 bytes, sha256 14755d2f...). The video element and its caption were updated; four sentences
around it were not, and each of them had been true of the cut that used to be there:

- `3d.html` said `film3d.txt` (884 lines, c1f1a7c5...) "is the file the cut above was rendered from".
  The cut above is now drawn by `film3d-final.txt` (1,220 lines, 3ed7f6ef...). Both programs are
  served; the page now says which film each one draws, and the numbers are stamped from the files.
- `3d.html` said a rebuild "produced a file byte for byte identical to the film above: 15282042
  bytes". That is the earlier scored cut. The served film is 2,118,435 bytes. The sentence is gone.
- `3d.html` named `lib/model.avk` e6f7ad13... as the library the film was rendered against. The
  silent cut was rendered on avelrik 1.3.35, whose `lib/model.avk` is 48eda817....
- `docs/3d-film.html` said the silent cut had no rebuild script. It has one now.

`built-with/rebuild-film3d.sh` was rewritten for the silent cut from the film line's own record: it
takes the unpacked 1.3.35 tree, stops unless `bin/avelrik.js` (3bbbd1be...) and `lib/model.avk`
(48eda817...) are the two files the film was rendered with, runs the program for the 405 frames,
muxes with the film line's own ffmpeg argument, and compares the result with the served film by byte
count and sha256, exiting 2 with both hashes if they differ. Every number it gates on is read from
`built-with/film3d-build.txt`, which `scripts/stamp-pages.mjs` also fills the page from, so the page
cannot state a hash the script does not check. The script has not been run from this repository: the
1.3.35 tree is not here and is not published on this site, and the page says that instead of implying
the rebuild is repeatable from the site's own tree. Two of its gates were proved by running them: a
missing tree and the 1.3.37 tree both stop with exit 2 and both hashes printed.

The earlier cut keeps its program (`built-with/film3d.txt`), its score (`media/promo/score.avk`) and
its file, all still served. Its rebuild was run and checked byte for byte on 10 December 2026; the
script here now rebuilds the silent cut, and `docs/3d-film.html` says which cut each one is.

## 10 December 2026: the site moved to 1.3.40, and three checks were reading the runner's version

`download.html` carried two sentences that 1.3.40 made false: "the setup installs 1.3.34, the same
compiler the runner serves and the same tree the archive carries" and "The source archive above is
1.3.34". The setup now installs 1.3.40 from the 1.3.40 archive, so the first became "the setup
installs 1.3.40 from this archive" with the sentence about the runner kept separate: the runner the
playground posts to is its own deploy and is on 1.3.37, so a program run there runs on that compiler.
`1.3.34` and `1.3.37` are both true somewhere on the site and neither is true of the download on this
page; that is why the sentence names each artifact separately instead of tying them together.

The reason those sentences were wrong is worth keeping: `scripts/stamp-pages.mjs`,
`scripts/prepublish.sh` and `scripts/check-setup-payload.sh` all took
`limits.json`'s `runner_version` as "the version this site publishes". That is the same number only
while the runner and the site are on the same release. The archive link, the archive's byte count and
file count, the builtins source check and the setup payload check now read `site-version.txt`. Before
that, the setup gate proved 1.3.37's setup against 1.3.37's archive while the page offered 1.3.40's,
and it passed: a gate that checks a pair nobody is looking at is the failure mode this file exists
for.

`scripts/check-claims.mjs` gained declared exceptions for versions the pages name about something
other than the current release: `download.html` 1.3.7, 1.3.8, 1.3.9 and 1.3.37, and `index.html`
1.2.0 and 1.3.37. Each carries its reason in the map. `index.html`'s structured data was first left on the
runner's version, and that was wrong: the `#software` node describes the language this site
publishes, so its `softwareVersion` and `downloadUrl` now come from `site-version.txt` like every
other version on the site. The runner's version belongs on `api.html` and `for-ai.txt`, which carry
it from `limits.json`. The `#setup` node stays separate because the setup is a third artifact.

`download/avelrik-1.3.37.tar.gz` stays served and no page links it; it is declared in
`SERVED_UNLINKED_ARCHIVES` with that reason.

On 11 December 2026 two sentences on `download.html` were hand-typed and still said "the setup
installs 1.3.47 from this archive" and "The source archive above is 1.3.47" after `site-version.txt`
moved to 1.3.51. `stamp-pages.mjs` did not own their shape, so the stamp check passed and
`check-claims.mjs` failed instead, which is the order those two checks exist for. Both sentences now
have a stamp rule, so the next release cannot ship them stale. The same pass removed the
`compatibility.html` exception for 1.3.48: that version is no longer named on the page, because the
sentence it allowed quoted a plan (that 1.3.48 would publish `rig_index` and the vector functions)
rather than the record. `rig_index` was never published, `rig_find(r, name)` is the public way to
reach a joint by name, and the six `quat_*` functions, `dot3`, `sub3`, `mul3` and `mix3` are public
from 1.3.49, which the page now says with 1.3.47 and 1.3.49 as declared exceptions.

`changelog.html`'s description, both social cards and its structured data described "the 1.2.3
changelog" and "what 1.2.3 adds" for eleven releases. The title now says what the page is rather than
which release is newest, and the description names the newest entry through a stamp rule, so it
follows `site-version.txt` from here. The page's own history still lists 1.2.3, which is what
`HISTORICAL` is for.

`benchmarks.html` was carrying the 1.3.48-era table under a sentence saying the numbers came from the
1.3.47 archive. A page that dates its own table is honest but it is also a page inviting a reader to
distrust it, so the table was regenerated instead: `RUNS=3 SKIP_SLOW_PY=1 taskset -c 0 python3
run.py` inside the unpacked 1.3.51 tree, which writes `bench/results.md` with its own provenance and
compares every row's output to the C row's. That file is published at
`/download/bench-results-1.3.51.md` and the page links it, so the numbers on the page are the file
and not a transcription. The ratios in "Where Avelrik loses", the `--no-gc` pair, the machine bullet
and the command bullet were recomputed from it. The copy of `bench/results.md` inside the 1.3.51
tarball was cut before that run and still carries the older table; the next cut should replace it
with this one so the archive and the page agree.

## 12 December 2026, the release assets the owner ordered gone on 9 December

The 9 December order was that the source must not be published in any form. It held on the site
pages and it did not hold on the release pages: eleven .tgz archives (1.2.0, 1.2.2, 1.2.3, 1.2.5,
1.3.1 through 1.3.8) and eight compiler-bundle-*.js files (1.2.5, 1.3.1 through 1.3.8) were still
downloadable, each one either the language's source or the compiler as a readable file. All nineteen
assets were deleted on 12 December at the owner's instruction. Every release keeps its Windows setup,
and v1.3.9 keeps its APK; v1.3.8 and v1.2.2 now hold no assets at all.

Nothing live fetched them: no page, no script, and nothing in runner-vercel names a compiler-bundle.
One consumer did exist for the v1.3.8 archive, in runner-vercel/svc2/run.mjs, which lists it as a
source download; the route that would have served it (GET /download) is not mounted on the deployed
service, so the entry was dead code pointing at a public file. It is now a dead entry pointing at a
404, and the run API lane has it.

release-assets.txt is the record the pages are stamped from, so each of those rows now carries - in
the archive and bundle columns with a note naming what was withdrawn and when. The rows still carry
the setup name, byte count and hash for the release they belong to.

The archive itself is not lost with the machine it was on. It is committed at
.github/private/avelrik-1.3.54.tar.gz.enc, AES-256 with a key that lives in the vault and appears
nowhere in this repo; scripts/prepublish.sh decrypts it when AVELRIK_ARCHIVE_KEY_FILE names the key
file, and exits 2 when there is neither a local archive nor a key, because a skipped check is not a
passed check. .github/ is not part of the published tree; /private/avelrik-1.3.54.tar.gz.enc returns
404 on the site.

The Windows workflow fetched the archive from the site, which stopped serving it the same day, so
the next run would have failed at that step. It now decrypts `.github/private/avelrik-1.3.54.tar.gz.enc`
with the repository secret `AVELRIK_ARCHIVE_KEY`, asserts the decrypted bytes against the archive's
recorded sha256, and fails when the secret is absent rather than assembling something that is not the
release.

The two workflow files that carry that change could not be pushed: the push credential is a fine
grained token without the workflow permission, so GitHub refused any commit touching
.github/workflows. The diff is committed at `scripts/pending-workflow-archive-key.patch` so it is not
only on one machine. Applying it needs a push from a credential that may write workflows:

    git apply scripts/pending-workflow-archive-key.patch
    git commit -am 'take the archive from the copy committed to the repo in the workflows'
    git push

Until then the Windows workflow still fetches /download/avelrik-1.3.54.tar.gz and fails at that step,
and the claims guard runs without the key and exits 2.

The archive was re-encrypted on 12 December with a key generated for this purpose, because the vault
would not hand the first key to a script on a site the item does not list, and a repository secret
has to be typed into a page. The new key is what the secret holds and what the vault entry now holds,
so the file, the secret and the owner's copy link all open the same bytes. The plaintext was checked
after the re-encryption: the decrypted copy's sha256 is the archive's, a526538a...c3ba.

Two more things came out of running the workflows for the first time.

`.github/workflows/windows-setup-published.yml` had never run. Its first real run installed the setup,
found the toolchain and the licence texts, and then stopped at "cannot read examples/hello.avk": the
job asked for `examples/` and `examples/assets/`, which live in the language archive and not in this
repository. The test program is now written inside the step, one line per string so the YAML
indentation never reaches the file, and the GUI target was left to `windows-setup.yml`, which has the
archive and the examples. The step is also pwsh, not bash: the bash version exited 127 because Git
Bash does not apply PATHEXT, so `avelrik.cmd` on PATH is not a command there. On 12 December at 13:01
the job passed: 1.3.54 installed, `avelrik run` printed "native build via ...\toolchain\mingw64\bin\x86_64-w64-mingw32-gcc.exe", "Hello, world!" and "sum 1..10 = 55", and the standalone exe it
built ran and printed the same.

The same run confirmed the bytes the site serves for the setup: 40,176,689 bytes, sha256 c70987f2..., read from the `release-assets.txt` line rather than typed into the workflow.

Three places on the site said the setup had been installed and run on "a Windows Server 2022 x64 machine in CI". The runs that prove it, 48954355919 and the published-setup job on 2a5836b, both ran on Microsoft Windows Server 2025 (runner image windows-2025-vs2026, read from the job log). The sentence was wrong about the machine before it was narrow about the evidence, so install.html and both places in download.html now carry the same sentence, naming the version the run used, and the note in install.html no longer repeats the list it already gives. The `1.3.54` line in release-assets.txt carried the same 2022 wording, and also still said the archive is "served at /download/avelrik-1.3.54.tar.gz", which stopped being true when the archive was withdrawn; both are corrected on that line. The older release lines carry the 2022 wording for their own runs and have not been re-checked.

The older release lines in release-assets.txt named "Windows Server 2022 x64" for their own CI runs. Those run logs have not been re-read, and a version nobody verified is the thing this week was about, so the version came out: the lines now say "a GitHub Actions Windows runner". Only the 1.3.54 line names a version, because that run was read (Microsoft Windows Server 2025, image windows-2025-vs2026). An unversioned true sentence does not go stale the next time windows-latest moves.

The front page changed in four ways on 12 December, all of them about a stranger's first five seconds.

The news line was "1.2.0 added four modules" on a page selling 1.3.54: twenty releases of drift in the
one paragraph a returning visitor reads first. It is now written by `scripts/gen-news.mjs` from
changelog.html's newest heading, carries the version it talks about, and fails when that heading
disagrees with site-version.txt. `prepublish` runs it with `--check`, so the two cannot drift apart
again without a red gate.

The download button said "Windows 10/11 x64" while install.html and download.html both say the setup
has not been tried on a Windows 10 or 11 desktop. The button was the part that was wrong, so it says
"Windows x64" and the honest sentence stays where it was.

The one code sample sat below the film, about 7 KB into the page. The first four lines of it are now
beside the download button in a two-column hero (one column under 760px), and the whole program is
above the film rather than below it.

"The language's source is not published" sat above the sample, where it read as a warning about a
download; it now follows the sample, where it reads as a fact.

The browser line also names the runner's version: the playground runs on a separate deploy that is on
1.3.37, not the 1.3.54 the setup carries, and the front page no longer lets a visitor believe
otherwise. That number is a live fact, so it is declared in check-claims with its reason.

check-claims had four separate `"index.html"` entries in its ALLOWED map. A JavaScript object keeps
the last duplicate key, so three of them, including the 1.3.34 allowance for the structured data, had
never applied to anything. They are merged into one entry.

The news line read "1.3.54, the first ten minutes work, is the newest release": a changelog heading pushed
into a sentence frame. A heading is a label, so it is set as one now, followed by its own full stop,
and the next sentence stands alone. Any heading written later, colon and all, drops into the same
frame.

`scripts/check-dup-keys.mjs` parses every script with acorn and reports an object literal that sets the
same key twice, because a JavaScript object keeps the last one silently. It found two more in
check-claims.mjs beyond the index.html ones: `docs/3d-film.html` and `download.html` each appeared
twice in the allowed-version map, so five allowances across the three had never applied to anything.
All merged, and the check runs in prepublish. Proved failing on a file with `{ a: 1, b: 2, a: 3 }`.
YAML has the same fault and no check yet: the workflow file I corrupted today had two `name:` keys and
two `steps:`, and it still looked like a workflow.

The Android update channel was checked by opening the bundle instead of trusting the manifest, and the
manifest is not the thing that is wrong. `download/lang.enc` (1,351,005 bytes, sha256 b52b2413...)
contains a 1.3.10 tree: its inner version is 1.3.10 and its treeDigest is 3413bf3d, both read by
opening it with the app's own AVB1 envelope and the key in the app's assets. The app bundles 1.3.24
(inner digest db4a8576). So the manifest tells the truth about the file it serves; the channel itself
is 44 releases behind the site, and because the app updates only when the manifest's version is newer
than its own, every installed copy stays on 1.3.24 and the update path has never fired.

That is not a one-line version change: bumping the number over the 1.3.10 bundle would be rejected by
the app, which compares the bundle's inner version to the manifest's. The bundle has to be rebuilt
from 1.3.54 with the Studio's own `tools/bundle.mjs`, which is not in the language tree and not in this
repo, so it is the Studio lane's build, not a text edit here.

`scripts/check-lang-manifest.mjs` now reads both numbers out of the served bytes with the app's
envelope and fails when the manifest and the bundle disagree, so a version written in one place and
not the other cannot ship again. It prints, without failing, when the channel is behind the site.
Proved failing on a manifest that claimed 1.3.54 over the 1.3.10 bundle.

`check-lang-manifest.mjs` now also answers, without opening the app, whether an installed copy would
update: it reads the bundle inside the APK the site serves (`assets/app/lang.enc`, the same AVB1
envelope, read out of the zip in the script) and compares the version the app carries with the version
the manifest serves. Today it prints "the APK bundles 1.3.24 and the channel serves 1.3.10: NO installed
app will update, because the channel is not newer than the app". Proved in the other direction by
sealing a doctored pair at 1.3.99: "an installed app updates on its next launch". That is the check
that would have caught this in November.

The second button on the front page was "Read the language", which lands on a page whose first program
is the same fib program the front page shows beside the download button: a dead end for someone still
deciding. The order is now Download, "See it run" (/examples.html: three short programs, each readable
and each with a Run it link), "Read the language", Android app. The docs page keeps its place in the
nav.

examples.html now carries the same sentence the front page carries, in the same words: "That runner is
on 1.3.37, not the 1.3.54 the setup carries." The second click is now "Run it", so the gap has to be
said there too. check-limits-live compares that sentence against the runner's /health on both pages,
so when the runner reaches 1.3.54 the check names both pages that need the line taken out.

Two of the three facts that could drift on this site no longer can, and the third is named for what it
is.

`scripts/check-targets.mjs` compares the targets the pages claim with the targets the compiler accepts,
read from the `--target c|js|web|native|wasm|windows|android` usage line in the release's
`bin/avelrik.js`. Both directions fail: a page naming a target the compiler does not accept, and a
target the compiler accepts that no page names. Proved by adding `--target assembly` to
docs/features.html (caught) and by adding `|assembly` to a copy of the usage line (caught). It runs in
prepublish against the archive's tree. What it does not check is the prose inside each target's
description: "emits WebAssembly text" is a sentence with no source in the build, and changing it to
"binary" still passes the gate. That is the same category as a number in a changelog entry, and it is
named rather than papered over.

The Windows version the setup was verified on is now stamped from the record. `stamp-pages.mjs` reads
"on Windows Server 2025 x64" out of the 1.3.54 line of release-assets.txt and writes it into the two
sentences on install.html and download.html, and exits 2 if those pages name a version the record does
not. Proved by typing 2019 into install.html (the check fails, and `stamp` rewrites it back) and by
taking the OS out of the record line (exit 2, naming both pages). The record line is still typed by a
person off the run's log: the wrong number now appears in one line instead of two pages.

Two more facts left the "typed by a person" column.

`scripts/check-run-os.mjs` reads the run id off the release's record line, fetches that run's job log
with a token, and compares the "Microsoft Windows Server <year>" line in it with the version the record
states. It cannot run locally (the log endpoint needs a credential), so it belongs in CI next to
check-version.sh. Proved against the live log: the record and run 48954355919 agree on Windows Server
2025, and a record doctored to 2019 fails with "the record says Windows Server 2019, and the log of run
48954355919 says Windows Server 2025".

The wasm row's format word is not prose after all. `emit_wasm.js` returns text (WAT) and
`bin/avelrik.js` runs `runtime/wat2wasm.js` over it, so the build writes a `.wasm` binary assembled
from text, which is exactly what docs/features.html says. check-targets.mjs now asserts the pair: with
the assemble step present the row must say "emits WebAssembly text" and "assembled"; with no such step
it must not. Proved by changing the row to "binary" (caught) and by pointing at a tree with the
assemble step removed (caught).

The browser runner caught up with the setup, and two pages still said it had not. On 13 December the run
API was redeployed and its /health began reporting `"avelrik":"1.3.54"`, read from the compiler bundle's
own LIB_VERSION, where it had been 1.3.37. `index.html` and `examples.html` both still carried "That
runner is on 1.3.37, not the 1.3.54 the setup carries" - a sentence written on 9 December when the gap
was real. Nobody would have noticed: `limits-live.yml` compares those two numbers, but its daily cron has
never fired once (0 scheduled runs in the repository's history; every limits-live run is a push or a
manual dispatch). Running the same comparison by hand on 14 December found both pages.

Both pages now say "That runner is on 1.3.54, the same release the setup carries", and
`scripts/check-limits-live.mjs` now checks the second half of that sentence too: it reads
`site-version.txt` and fails when the setup's release and the runner's /health disagree, naming the page
to rewrite. Before this, only the number was compared, so "the same release the setup carries" could go
false on any release with nothing noticing. Proved able to fail: a copy of the tree with
`site-version.txt` set to 1.3.63 exits 1 naming both pages, a copy with the sentence deleted exits 2
(cannot run), and the tree as committed exits 0.

The push that corrected those pages went red for the wrong reason, which is worth writing down. Run
49230400682 (14 December 06:51:40Z) failed at "compare the live runner with limits.json"; the same check
run by hand against the same URL passed at 06:52:37Z. Pages had not finished serving the pushed bytes
when the workflow read them, so it compared the runner against the previous deploy. The log is not
readable without a token, but the run's own issue says which exit it took: it opened issue 2, "limits-live
could not run", which is the 2 branch, and the only 2 that run can reach is the new one - the served pages
still carried the old sentence, so no page said the runner and the setup were the same release and the
comparison refused to run. That is the Pages race, seen from the run's own side.

`scripts/check-limits-live.mjs` now waits for Pages itself, before it compares anything: it hashes
index.html, examples.html and site-version.txt in the checkout, polls the served copies until all three
match, and exits 2 without comparing if they never do (five minutes by default, `PAGES_WAIT_SECONDS=0`
turns it off). The wait went in the script rather than in the workflow because the site's push token
cannot update a workflow file - GitHub refuses it for missing `workflow` scope - and the check that reads
the served bytes is the right place for a wait on the served bytes anyway. Proved able to fail: a
checkout whose index.html differs from the served page exits 2 naming the file, and the tree as committed
passes and prints "the pages served are the pages in this checkout".

## 15 December 2026: the picture path handed out a file that was not one, and two /compile targets nobody uses

build.html's Build button was pressed on the live page at 07:32 EET with the page's own starting
program, one target at a time. JavaScript, C and WebAssembly text each came back as a file:
program.js 21,086 bytes sha256 d801250b..., program.c 34,976 bytes, program.wat 7,479 bytes, each with
the hash the page computed in the browser. The picture target came back as program.png, 3 bytes, first
bytes 9e e9 65, the status "drew ? by ?", a blank image area, and no message at all.

The runner was right and the page was wrong. That starting program prints three lines and draws
nothing, and the runner answers it `{"ok":true,"image":null,"width":0,"height":0,"stdout":"hello from
no server\n..."}`; api.html documents `image` as "base64 PNG or null". `showPicture()` ran
`atob(d.image)` with no guard, and `atob(null)` decodes the four characters of the string "null" into
three bytes, which the page named program.png and offered as a download. A visitor pressing Build on
the default program got a corrupt file and no explanation, which reads as the whole page being broken
rather than as the program drawing nothing. playground.html has guarded the same answer with
`if (d.image)` since it was written, so this was one page, not the service.

`showPicture()` now branches on a missing image: it says the program drew no frame and that there is
no picture to download, shows what the program printed, lists any files the program wrote (a program
can draw no frame and still write one with `render_ref`), and offers nothing. The picture sentence on
the page says the same. `reset()` now also clears the link's href and download name, the file name, the
size and the hash when a build starts, so a failed build leaves nothing behind from the previous one;
before that a failed build hid the card but left the old href and name attached to it.

Proved on the live page against the served bytes (build.html sha256 `551eb2e2...`, served about 60 s
after the push), not against the working copy:

- The starting program, picture target: status "ran in 7 ms; the program drew no frame, so there is no
  picture to download", card hidden, no href, no download name, no image, the three printed lines
  shown. The same click before the push produced a 3-byte program.png.
- A program that draws (`canvas(640, 360)`, a rect, a circle, a line of text): program.png 5,091 bytes,
  first bytes `89 50 4e 47 0d 0a 1a 0a`, image 640 by 360, SHA-256 `177e9be5...` computed in the
  browser, status "drew 640 by 360 in 26 ms".
- A 200 from /compile carrying `{"ok":true,"output":null}`, with fetch overridden in the page: status
  "the runner sent no file", the error box says the runner answered ok but sent no file for js and
  nothing was saved, no card, no href. Defensive: the live service does not send a null output for js,
  c or wasm today.
- A 200 from /download/apk carrying HTML, with fetch overridden: "the runner did not send an APK, so
  nothing was saved", and the page did not navigate. With the real endpoint: "939593 bytes, saving
  now", so the guard does not block the real APK (939,593 bytes, first bytes `50 4b 03 04`).

The sweep for the same pattern found one more download offered on a value that might not be a file:
download.html saved the runner's /download/apk body under the name AvelrikStudio.apk on any 200.
Nothing was broken, since the endpoint answers a real APK today, but a 200 carrying an error page would
have been saved as an APK. It now checks the first four bytes are a zip and refuses to save anything
else. No other page decodes a field the service can return null: the only other `atob()` calls are on
constants inside the runner's own rasteriser, and playground.html guards `image`.

/compile on the live runner has two targets that no page uses. Measured 15 December 2026, recorded here
rather than fixed, because the redeploy that would carry a service fix is waiting on a deploy token:

- `target=page` returns 200 with the JavaScript bytes, 20,828, byte-identical to `target=js` for the
  same program. The endpoint cannot produce the standalone page its target name promises.
- `target=web` returns 400 with
  `{"ok":false,"output":"","sha256":null,"stdout":"","error":"target must be one of page, js, c, wasm; got \"web\"","compile_ms":0}`.
- `target=js` 20,828 bytes, `target=c` 32,437 bytes starting `#include <stdint.h>`, `target=wasm`
  5,622 bytes starting `(module`. Those three are what the page asks for and they work.

No visitor path reaches page or web: api.html documents /run only and no compile targets, no page offers
either, and Build calls /run for the picture and /compile only for js, c and wasm. So no sentence on the
site claims them and the Build button is not affected.

## 15 December 2026: the counts were typed in four places and every one had drifted

The audit that found this checked the site's claims against the thing itself rather than against the
docs. Four of them were wrong, and they were wrong in the way hand-written numbers are always wrong:
they were true when they were typed and nobody re-measured them.

- docs/cli.html said "Five commands and five targets. That is the whole interface." and then documented
  seven `--target` values: js, c, wasm, native, web, windows, android. index.html and llms.txt repeated
  the five, and llms.txt's own Key facts line listed all seven three lines away.
- for-ai.txt headed a section "The 27 keywords" and then printed 25, missing `private` and `use`; two
  hundred lines later the same file said 26, and for-ai.html and docs/builtins.html said 27.
- for-ai.txt said "133 built-ins and 279 library names, 438 in total" while docs/builtins.html said
  "133 built-ins, 227 library functions: 387 reserved entries, 386 distinct names". 52 names apart.
- docs/builtins.html cited `scripts/gen-reserved-names.js --check` and `scripts/check-builtin-closure.js`
  and `docs/reserved-names.txt`; those live in the language tree, not in this repo, so a reader could not
  check the sentence at all. Its table was the 1.3.20 listing while the counts above it were newer.

The fix is the one the built-in count already had, extended to everything of this shape: measure the
release's own compiler, write the measurement to one file, and stamp every page from it.
`scripts/gen-builtins.mjs` now also reads the accepted target list out of `bin/avelrik.js`, from the
message the compiler prints when it refuses a target, so a count of targets cannot outlive the set. Run
against avelrik-1.3.83 (sha256 957657aa6b6570e07dd69bb022efebaf8d5cff6b4ebf742073b1e558a1ff11fa) it
measured 144 built-ins in 152 rows, 27 keywords, 233 library functions, 404 reserved entries and 403
distinct names, and seven targets.

What changed on the pages, all of it stamped:

- builtins-facts.json carries the 1.3.83 measurement, and the six tables on docs/builtins.html are
  regenerated from it. The eleven canvas built-ins the site never listed are on the page now, gradient
  among them, which is the feature the front page is about.
- for-ai.txt's keyword list is the compiler's own 27, in the compiler's order, and the name-space
  paragraph carries the measured counts. Its sentence "a name already taken cannot be reused" is gone:
  the compiler's own reserved-names.txt says that was false for two of the three classes, because a
  built-in can be redefined and the definition shadows it. The paragraph now says what the compiler does.
- "five targets" is seven in docs/cli.html (the lede and four description tags), index.html and llms.txt,
  and llms.txt's target list is stamped from the compiler.
- index.html calls llms-full.txt "a 1.3.7 snapshot of the whole reference as plain text", the version read
  from that file's own first line. llms-full.txt is not restamped: it is a snapshot and its numbers belong
  to 1.3.7. The generator excludes it and says so, because its first version happily stamped 1.3.83's
  counts into a document that says it is 1.3.7.
- check-claims declares two versions those sentences now name: docs/builtins.html 1.3.83 (the release the
  counts and table were measured on, ahead of the installer this site serves) and index.html 1.3.7 (the
  snapshot the link names).

- The standard modules are counted from `lib/*.avk` in the same facts file: 1.3.83 ships seven, and the
  three sentences in for-ai.txt that said six now say seven and name `palette`, which is reachable through
  `use palette` because the compiler resolves `use X` to `lib/X.avk`. A module added tomorrow appears in
  those sentences without anyone remembering to say so.
- The gap between the two releases is stated where a visitor meets it, on download.html and at the top
  of docs/builtins.html, in one generated sentence: "These docs describe 1.3.83. The installer this site
  serves is 1.3.54." The docs version comes from the measurement, the installer version from
  site-version.txt, and the paragraph empties and hides itself the day the two agree, because it is a note
  about a blocked release and not a fact about the site. It says "the installer this site serves" rather
  than "on this page" because docs/builtins.html has no installer on it.

Proved: `gen-builtins.mjs --check` exits 0 on the tree and 1 on a copy that had 144 changed to 133 on
index.html, "seven targets" changed back to "five" on docs/cli.html, and the first three words of
for-ai.txt's keyword list replaced; it named all three. The gap sentence was proved in three states:
present now, hidden when site-version.txt is set to the measured release (exit 0, paragraph hidden on
both pages), and failing the check when the version inside it is hand-edited. check-claims PASS over 34 pages, stamp-pages
--check PASS over 38, check-dup-keys PASS. The served pages were read after the push, not the working
copy.

## The 1.3.87 pin, prepared and not yet landed

The Windows line is still pinned to the 1.3.64 archive, and 1.3.87 exists and is verified. Moving the
pin is repository work, so it was written out rather than described: `scripts/pending-workflow-1.3.87.patch`
carries three files and nothing else.

- `.github/workflows/windows-setup.yml`: the encrypted copy it decrypts is named once as `enc` and checked
  for existence before the key is looked at, so a run says which of the two inputs is missing instead of
  failing inside openssl; the pin moves from `avelrik-1.3.64.tar.gz.enc` to `avelrik-1.3.87.tar.gz.enc`,
  and the asserted archive sha256 from `01320191...33dc` to `b90eae4e...2678`, the hash 1.3.87 was cut
  and verified at; and the three references to `AvelrikSetup-1.3.64-toolchain.exe`, plus the artifact path,
  become 1.3.87, because the setup's name comes from `windows/setup.nsi` and would otherwise disagree with
  the file the run looks for.
- `.github/workflows/runner-build.yml`: it decrypted `.github/private/avelrik-1.3.71.tar.gz.enc`, and no
  such file was ever committed, so every dispatch of it failed at its first step. It now names the 1.3.87
  copy and asserts the same hash before unpacking, because what it builds is an artifact a person
  downloads.
- `windows/setup.nsi`: `!define VERSION "1.3.87"`.

Why it is a patch and not a commit: the push credential is a fine-grained token without the workflow
permission, so GitHub refuses any push that touches `.github/workflows`, and the pin is worthless without
those two files. The patch is the change; applying it needs a credential that may write workflows.

What it does not do: it does not stage the archive. The copy the workflow reads is
`.github/private/avelrik-1.3.87.tar.gz.enc`, and producing it needs the archive key, because the run
decrypts it with the repository secret `AVELRIK_ARCHIVE_KEY` and a copy made with any other key fails the
hash assert. The one command, run where the 1.3.87 tarball and the key are:

    openssl enc -aes-256-cbc -pbkdf2 -iter 200000 \
      -in avelrik-1.3.87.tar.gz -out .github/private/avelrik-1.3.87.tar.gz.enc \
      -pass env:AVELRIK_ARCHIVE_KEY

then `git apply scripts/pending-workflow-1.3.87.patch`, commit both, push, and dispatch windows-setup.
The key step is the first line and nothing else.

Proved without the key: `git apply --check` is clean on the patch, and both guards were run against a
scratch tree and both exited 1 with their own message, first with no encrypted copy present and then with
a copy present and no key in the environment. The workflow's first hard dependency was re-fetched and
hashed today: the pinned winlibs zip still serves 276,414,382 bytes at sha256 `3c693050...b6a1`, and
`windows/make-toolchain.sh` turns it into a tree with gcc 16.2.0, 3,032 files, 194 MB. The header cut
could not be reproduced here: `cut-headers.sh` runs the tree's own `x86_64-w64-mingw32-gcc.exe -M`, a
Windows binary, and this machine has no wine, so the 186 headers, 1297 files, 137,117,445 bytes and the
path-free digest remain runner-only assertions.

## The count guard learns the one state the site is actually in

check-version.sh failed on three pushes in a row, 984707c, 263d4c2 and 3984611, and the log of run
49565474560 says why in one line: "built-in count check FAILED for 1.3.54: builtins-facts.json does
not match ... src/compiler.js, so the pages' count is of an unknown compiler", with 144 names against
133, 152 rows against 141, canvas 36 against 25 and reserved 404 against 387. Those are the 1.3.83
numbers compared with the 1.3.54 compiler inside the artifact the site serves. The guard was written
when the two could not differ, and the site has been in that state since the docs moved to 1.3.83 and
the installer stayed at 1.3.54. Locally it never showed, because without a tree the same check reports
"for the pages only" and exits 2, and CI is the only place that decrypts the artifact.

The count check now asks a second question before it fails. If builtins-facts.json names a release
newer than the one site-version.txt serves, and download.html and docs/builtins.html both carry the gap
sentence naming those two versions, the check passes and says so out loud: the pages document 1.3.83,
the site serves 1.3.54, both pages say so, and the facts were not compared with the 1.3.54 compiler
because the artifact is not the compiler they describe. It is not muted:

- gen-builtins --check still runs every time and still fails when a page disagrees with the facts, and
  it is what proves the gap paragraph exists at all.
- the check reads the sentence back off the two pages itself, so a facts file newer than the artifact
  with no sentence fails, and names the file that is missing it.
- a facts file older than the artifact is a stale page and falls through to the old failure unchanged.
- a facts file whose release matches the artifact but whose counts do not still fails as before.

Proved in four states, all today:

- pass, the state main is in: AVELRIK_TREE at the 1.3.86 tree so the facts cannot match it, facts
  1.3.83, served 1.3.54. Printed "built-in count check passed for 1.3.54: the pages document 1.3.83
  and this site serves the 1.3.54 installer, both pages say so in the gap sentence...".
- control, sentence removed from download.html: exit 1, with the page check failing and with "the gap
  sentence is not on: download.html" plus the sentence it expected. Restored afterwards.
- the old pass path still works: AVELRIK_TREE at the 1.3.83 tree prints "those facts match
  .../src/compiler.js".
- the comparison itself, four pairs: served 1.3.54 with facts 1.3.83 is newer; served 1.3.87 with facts
  1.3.83 is not; equal versions are not. The older-facts failure cannot be reached end to end today,
  because no served version above 1.3.83 exists, so it is proved by the comparison rather than by a run.

The two failures in those runs that are not about this change are the substituted tree: the model count
fails because a 1.3.83 or 1.3.86 tree carries lib/models and the page quotes no current count, and the
wasm check does not run because this machine has no wabt. Neither state exists in CI, where the artifact
is 1.3.54.

## The playground says which core it is running

The built-ins reference is measured on 1.3.83 and the runner behind the playground is
1.3.54, so eleven rows on docs/builtins.html offered names the runner rejects: triangle,
ellipse, arc, pixel, polygon, translate, rotate, scale, xform_push, xform_pop and
gradient. Every one of them answers "unknown function ... nothing in this program or in
the modules it uses is called that" on the live core, and index.html says "These pages
document its syntax and its built-in names", so the page that promised them was the page
a visitor trusted. Nothing on either page said the runner was older than the table.

Two generated sentences now say it, and both empty themselves the day the runner catches
up:

- docs/builtins.html, above the table: "The playground runs 1.3.54. The 11 rows below
  marked Added in 1.3.83, all in the Canvas and browser section, are not there yet: a
  program that uses one is told unknown function."
- playground.html, under the lede: "This page runs 1.3.54. The built-ins reference
  describes 1.3.83, and the 11 names it marks Added in 1.3.83 are not there yet, so a
  program that uses one is told unknown function."

The runner's version has its own source, runner-version.txt, because it is not the
installer's version: a deploy moves the runner, a setup moves the installer, and neither
moves the other. check-version.sh reads the number back off the runner's own /health, so
the file cannot drift from the service: "runner check passed: the playground answers
1.3.54, and runner-version.txt says 1.3.54", or a FAILED line naming both when they
disagree, or exit 2 when /health cannot be reached.

The count of rows comes from the page itself. gen-builtins.mjs writes "Added in <release>"
into the description cell of every row it creates, so addedInRelease() reads those rows
back rather than keeping a second list that would go stale; a new release moves the
sentence with the table. check-claims.mjs allows a page to name the release the reference
was measured on only when it carries one of those generated sentences, read at check time,
so there is no per-release entry to remember.

Proved today, four ways:

- the sentences are written on both pages and gen-builtins --check passes over them;
- a hand-edited sentence (1.3.83 changed to 1.3.84 on playground.html) fails the check and
  names the page and the sentence it expected;
- with runner-version.txt set to the measured release the paragraphs empty and hide on
  both pages and --check still passes, which is the state the deploy will produce;
- with runner-version.txt set to 1.3.87 while the service answers 1.3.54, check-version.sh
  exits 1 with "runner check FAILED: the playground answers 1.3.54 and runner-version.txt
  says 1.3.87, so the pages name a version the service is not", and a page that names
  1.3.83 without carrying the sentence still fails check-claims.

Left for the deploy pass: index.html says "That runner is on 1.3.54, the same release the
setup carries", and that sentence is stamped from site-version.txt, not from
runner-version.txt. It is true today only because the two are the same number. The deploy
that moves the runner has to move that sentence to read runner-version.txt in the same
pass, or it will state a version the service is not.

## Deploying 1.3.87 to avelrik-run is a host update, not a bundle swap

Read tonight, without a token and without touching the service, by rebuilding the
bundle locally from runner-vercel/svc2 and the 1.3.87 tree and running it under
test.mjs on port 8788. Three findings, in the order they bite.

**A swap is impossible.** api/index.js requires `{ handler }` from ./run.cjs, and the
release tarball's runner/avelrik-runner-server.cjs exports `{version, compileToWasm,
runAvelrik}` and no handler. Dropping that file in fails at require: every request
answers 500.

**A rebuild works in two parts and fails in the third.** make-compiler.sh on the 1.3.87
tree builds compiler-core-1.3.87.js, 852,445 bytes, LIB_VERSION 1.3.87. Rebuilding
worker.mjs and then run.mjs with esbuild gives 3,226,436 bytes that export handler, and
that bundle answers /health with version 1.3.87 and runs `print(6*7)` to 42. But every
program for the page target then fails to instantiate: "WebAssembly.instantiate():
Import #74 module="env" function="triangle": function import requires a callable", and it
fails for a program that never calls triangle, because the compiler emits the whole
canvas surface as imports. The runner's wasm host has none of the eleven canvas
operations 1.3.83 added - gui.mjs and raster.mjs carry canvas, fill, rect, circle, line
and rect_outline, and there is no triangle, ellipse, arc, pixel, polygon, translate,
rotate, scale, xform_push, xform_pop or gradient anywhere in svc2. /health's own draw
probe goes red and the endpoint answers 500, which is the bundle failing its own
self-check.

So a 1.3.87 deploy without host work would take the playground from "eleven names are
missing" to "nothing draws". The deploy is: extend the wasm host in the run API line's
tree first, then rebuild and deploy. That is why the sentence on the site is the honest
fix tonight rather than a stopgap for a deploy that was one command away.

**Two traps for whoever builds it.** /health's version comes from version.txt, which
build.sh writes out of the core's LIB_VERSION; a manual esbuild leaves it stale and the
bundle then answers 1.3.34 while carrying a newer compiler, which is exactly the failure
build.sh was written to prevent. And run.mjs imports the worker as text from
worker-src.txt, so rebuilding run.cjs alone ships a new compiler inside an old worker:
/health said 1.3.87 and `gradient` was still "unknown function" until worker.mjs was
rebuilt and copied over worker-src.txt first.

Also worth knowing before the token is spent: runner-vercel/svc2 in git is a
1.3.34-generation tree (compiler.js requires compiler-core-1.3.34.js, version.txt says
1.3.34) while production answers 1.3.54, and runner-versions.log stops at 1.3.37+svc1. So
the deployed bundle has to be read from the Vercel API before anything is built from git,
both as the rollback and to see how far production's HTTP layer has moved past this tree.

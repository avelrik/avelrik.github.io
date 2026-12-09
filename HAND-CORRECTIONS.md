# Corrections made to this site by hand

`built-with/site-generator.txt` says the site is written by one Avelrik program, `site/build.avk`. That program is not in this repo, and it is not in any published tarball (1.1.0, 1.2.0, 1.2.2, 1.2.3, 1.2.4 all checked). So every page here is edited by hand, and this file is the list of what was changed by hand and why, so the changes can be replayed into a generator when one exists.

Newest first. Each entry says what changed, where, and the reason.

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

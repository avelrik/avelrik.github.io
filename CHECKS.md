# Checks in this tree

Five programs assert anything here: `check-version.sh` (footers, release links, the
stamped filenames and sizes, the published bytes, the release record, and that no
archive and no compiler file are published), `scripts/check-docs.mjs` (the three
lists of built-ins), `scripts/check-examples.mjs` (the output quoted on
/examples.html against what the runner returns for those files) and
`scripts/check-beacon.mjs` (that each page which runs a program also sends a page
view carrying the same visitor id, which is the only way the runner can count a
visitor who loaded a page and then ran something), and `scripts/check-3d-methods.mjs`
(that every method named in code on the 3D pages is one the language has). `scripts/stamp-pages.mjs` does not assert: it writes the
version and the release's filenames into the pages, and its `--check` mode is what
check-version.sh runs. Everything else is a page script or the built compiler.

This site publishes a Windows setup and no archive, and no compiler file that a
browser can fetch. The checks below were rewritten for that shape on 9 December
2026, when the source tarball and the compiler bundle were withdrawn from the
release and the playground began moving to server-side builds.

A check whose green path has never run is not yet a check: the doc check crashed
the first time it was handed a passing tree. So every branch below was made to run
on purpose, on 2026-12-09, in scratch copies of the tree. Green paths ran on the
real 1.3.5 tree, and the whole run was green again on the 1.3.7 tree the same
day. Red paths ran on copies with one thing broken. Nothing was broken in the
live tree to test it, except the two rows marked as found in the 1.3.7 release,
which were real faults in the check programs themselves.

Run them from the repo root:

    sh check-version.sh
    AVELRIK_TREE=/path/to/avelrik-<version> sh check-version.sh    # also the source checks

## check-version.sh

Exit 0 everything matched, 1 something did not match, 2 the check could not run.
Every failure is decided before any could-not-run, so a failed check never leaves as
2 and never reads as inconclusive. A check that cannot run says so and names what was
missing; it does not report a pass for a comparison that did not happen, and it does
not report a failure about something nobody shipped.

| branch | proves | green run | red run | date |
| --- | --- | --- | --- | --- |
| footer loop, all pages current | every page's footer names the current version | yes | yes, footer set to 1.3.2 exits 1 | 2026-12-09 |
| release-link loop, all pages current | no page links an older release | yes | yes, one link moved to v1.3.2 exits 1 | 2026-12-09 |
| 1.1.0 exemption | pages that keep their republished 1.1.0 text still pass | yes | n/a, it is a pass-only rule | 2026-12-09 |
| stamp check red | a page's size or hash disagrees with the record | yes | yes, download.html's setup size changed by one byte, exits 1 | 2026-12-09 |
| built-in count check | the pages carry the count in builtins-facts.json | yes, 126 names in 134 rows | yes, one page's count changed, exits 1 | 2026-12-09 |
| a page carries an archive name | nothing on the site offers a file the release does not serve | yes | yes, a .tgz name put back on index.html, exits 1 | 2026-12-09 |
| the record names an archive | the record and the release agree on what is published | yes | yes, the 1.3.9 tarball columns filled back in, exits 1 | 2026-12-09 |
| the output quoted on /examples.html | the page still prints what the runner returns for those three files | yes, 3 run links and the stated line total, on the served page | yes, four ways: a changed line in a block, a changed line total, a run link to a file that is not there (the runner answers 400), and a page with no run links at all (exit 2) | 2026-12-10 |
| a failure exits 1 before any could-not-run | a failed check cannot leave as exit 2 and be waved through | yes | yes, a page's count changed with no language tree exits 1, not 2 | 2026-12-10 |
| the built-in count's two halves | the pages against builtins-facts.json and those facts against the compiler are reported apart | yes, with the 1.3.20 tree both ran; with no tree the line says the facts were not checked against a compiler | yes, a page's count changed exits 1 | 2026-12-10 |
| the model count with no lib/models | a check that cannot run reports not run, with the reason | yes, the 1.3.20 artifact ships no lib/models and the line says so | n/a, there is nothing to compare | 2026-12-10 |
| the wasm check with the program gone | a missing published program is reported rather than silently skipped | yes, built-with/horse28pub.avk moved aside and the line appeared | n/a, it is a not-run verdict | 2026-12-10 |
| compiler-bundle.js in the repo | the compiler is not served as a file | yes | yes, an empty compiler-bundle.js put back, exits 1 | 2026-12-09 |
| a page names the compiler bundle | no page loads the compiler in the tab | yes | yes, the name added to playground.html, exits 1 | 2026-12-09 |
| the record names a compiler bundle | the bundle asset stays withdrawn | yes | yes, the bundle columns filled back in, exits 1 | 2026-12-09 |
| the record line is missing | a release with no record is a fault | yes | yes, the 1.3.9 line deleted, exits 1 | 2026-12-09 |
| the release does not serve a named asset | a named file nothing serves is a fault, not a network problem | yes | yes, the setup name given a fake hash, exits 1 | 2026-12-09 |
| the release lists a compiler bundle | the release page is the source of what is published | yes | yes, real: the v1.3.9 page still listed the bundle until it was deleted, exits 1 | 2026-12-09 |
| all pass | the whole run is green end to end | yes | n/a | 2026-12-09 |

Not yet exercised in the rewritten script: node missing, curl missing, a dead
network, a release page that 404s, and the `AVELRIK_TREE` paths (the doc check, the
built-in count against a compiler, the model count against lib/models). Each is
written to report "NOT run" or exit 2 rather than to pass, and none of them has
been made to fail on purpose yet.

## scripts/check-docs.mjs

Exit 0 agree, 1 drift, 2 could not compare.

| branch | proves | green run | red run | date |
| --- | --- | --- | --- | --- |
| all three agree | the lists match in both directions | yes, 54 names | n/a | 2026-12-09 |
| SPEC.md names what a page lacks | a documented built-in the page omits is drift | n/a | yes, name removed from each page, exits 1 | 2026-12-09 |
| a page names what SPEC.md lacks | a built-in the release does not have is drift | n/a | yes, 1.3.4 SPEC.md, exits 1 | 2026-12-09 |
| missing arguments | the caller is told the usage | n/a | yes, exits 2 | 2026-12-09 |
| unreadable file | a file it cannot read is not agreement | n/a | yes, missing path and unreadable page, exits 2 | 2026-12-09 |
| fewer than 20 names | a page whose list vanished is not "agreement" | n/a | yes, empty SPEC.md, exits 2 | 2026-12-09 |

The red paths above are not only injected breakage. The same check run against
the 1.2.3 tree finds that release's real fault: its built-in reference was missing
`download_bytes` and `download_text`, which SPEC.md and the spec page both had.

## scripts/stamp-pages.mjs

The version, the two asset filenames and their sizes are typed once, in
`site-version.txt` and `release-assets.txt`; this program writes them into the
pages and `--check` reports a page that does not carry them.

| branch | proves | green run | red run | date |
| --- | --- | --- | --- | --- |
| stamp, every page current | no page carries another release's filename, size or version | yes | yes, one install command set back to 1.2.3 exits 1 | 2026-12-09 |
| the record cannot be read | a missing `release-assets.txt` is not agreement | n/a | yes, exits 2 with the file named, and the run exits 1 | 2026-12-09 |
| no line for the current version | the record must describe the version in `site-version.txt` | n/a | yes, exits 2 naming the version | 2026-12-09 |
| the page carries this release's numbers | a rule that has stopped matching is a fault, not a page with nothing to say | yes, 1.3.7 | yes, download.html's row set back to 1.3.5's size and hash, exits 1 naming both strings. Found in the 1.3.7 release: the row rule stopped matching when the row grew a link around the filename, and a before/after comparison cannot see a rule go quiet | 2026-12-09 |

## The rule this release added

**A stamper check that compares the page before and after its own rules cannot see a rule that has gone quiet.**
It is the same family as a check that passes
because of a different error: it still runs, it still exits green, and the only
thing wrong is that it has stopped looking at anything. So the stamper does not
only compare: it asserts the strings the page must carry, and fails naming the
one that is missing.

The case, from the 1.3.7 release. `download.html`'s table row links the tarball
name, `<td><a href="...">avelrik-...tgz</a></td><td>N bytes</td>`, and the rule
that stamped the size and the hash beside it had been written for a bare
`<td>name</td>`. When the row grew the link the rule stopped matching, the page
kept the last release's byte count and hash, and `--check` reported nothing
because before and after were identical. The release check caught it by
comparing the page against the tarball as a second opinion. The red path is now
exercised: the row set back to 1.3.5's numbers exits 1 with "a rule has stopped
matching".

## The release record, in check-version.sh

`release-assets.txt` is the line the pages are stamped from, so the live assets
must match it.

| branch | proves | green run | red run | date |
| --- | --- | --- | --- | --- |
| recorded bytes vs the live asset | the tarball, setup and bundle served are the ones the record describes | yes | yes, one byte count changed in the record, exits 1 | 2026-12-09 |
| recorded names vs the page | the record and download.html name the same files | yes | yes, record given a different tarball name, exits 1 | 2026-12-09 |
| size step between releases | a payload that jumps is noticed instead of shipped | yes, 1.3.4 to 1.3.5 is +0.4% on the setup | yes, 1.3.4's recorded setup shrunk to 350000, the setup reads 45.2% over and exits 1 | 2026-12-09 |
| the same step, with note= | an intended jump is written down and passes | yes | n/a, it is the pass path of the row above | 2026-12-09 |
| the record is missing | no record is a fault, not a skip | n/a | yes, exits 1 naming the missing file | 2026-12-09 |
| recorded hashes vs the served bytes | the SHA-256 the pages print is the served file's | yes | yes, the setup's recorded hash replaced with 1.2.3's, exits 1 | 2026-12-09 |

The step gate is 5% on the setup, 10% on the tarball, and `note=` on the release's
own line is how an intended jump gets written down. Every step from 1.2.3 to
1.3.5 was under 2%, so the gate has room without being loose.

## What the sweep found and fixed

0. The same audit found something worse than any check bug, and it was live: the
   version-bearing strings were typed into the pages by hand and had gone stale.
   index.html offered "Download 1.2.4" over a 1.3.5 link; download.html printed
   `sh install.sh avelrik-1.2.3.tgz` and `sha256sum avelrik-1.2.3.tgz`; install.html
   named `AvelrikSetup-1.2.3.exe` with that file's 485487 bytes and its SHA-256;
   docs/language.html and llms.txt said "Version 1.2.3"; llms.txt gave the setup as
   475 KB. check-version.sh saw none of it, because it only matched footers and
   release links. All of it is corrected, and the cure is not the check but the
   generation: `scripts/stamp-pages.mjs` writes those strings from
   `site-version.txt` and `release-assets.txt`, and the check proves it ran.

1. `check-version.sh` printed "release check passed" after printing
   "release check FAILED", because a failed byte check fell through to the pass
   line instead of exiting. Seen with the 1.2.3 tree. Now a failed byte check
   exits 1 on its own line, and the pass line is printed only when nothing failed.
2. A doc check that could not run exited 0, so a page the check could not read
   looked like agreement. It now exits 2, the same as the other could-not-run
   paths, and it still prints the release result first.
3. A linked asset the release does not serve was reported as "could not fetch",
   exit 2, which reads as a network problem. A 404 or 410 is now a fault, exit 1,
   and a dead connection stays exit 2.

## Not exercised

The live-bundle 404 branch: it needs the site to stop serving
`compiler-bundle.js`, which would mean breaking the live site to test it. The
`get()` classification it depends on was tested directly instead (a missing path
returns 404, a real one 200), and the same branch shape runs green-path on every
release check.

## The built-in count check (`scripts/gen-builtins.mjs`)

Three branches, all three made to fail on purpose on 9 December 2026 before
being trusted:

1. `--check` against a page whose number was wrong by one: exit 1, naming the
   page and the number it should carry. Restored: exit 0.
2. `--check` against a page whose sentence had been reworded so the pattern no
   longer matches: exit 1 with "the pattern is stale, not the page", which is
   the failure a silent regex produces. Restored: exit 0.
3. `--verify-source` against a `builtins-facts.json` edited to say 125 names:
   exit 1 printing both sides. Restored: exit 0.

The green path runs on every `check-version.sh`, against the tarball it just
verified, so a facts file that has gone stale against a new artifact fails the
release check rather than the next page edit.

## The model count check (`scripts/gen-shelf.mjs --check`)

Four branches, all made to fail on purpose on 9 December 2026:

1. gallery.html edited to say 506 pictures: exit 1, naming the sentence and the
   number it should carry.
2. models.html family chip edited from 119 to 118: exit 1, "family chips do not
   match the library".
3. `See all 507 models` reworded so the pattern no longer matches: exit 1 with
   "the pattern is stale, not the page".
4. The same failure through `check-version.sh` rather than the script alone:
   the release line prints, then "model count check FAILED", exit 1. Restored:
   exit 0.

The green path runs on every release check against the tarball's own
`lib/models`, so a page that drifts from the library fails the release check.

## scripts/check-wasm-instantiate.mjs

`/compile` answers ok when the compiler produced text. It does not answer whether the
engine will accept that text as a module, and on 9 December 2026 a published program
was handed back as a success whose wasm V8 refused to compile at all. This check asks
the second question: it posts a program to the service, assembles the returned wat with
wabt, and hands the bytes to `WebAssembly.Module`. `check-version.sh` runs it on one
program the page publishes, `built-with/horse28pub.avk`. The file that found the defect, `built-with/horse28.avk`, stays in the tree and still fails: it is the case the check was built for. What a red one
blocks is a publish that carries the compiler - the setup file or the release record
changed since the last pushed commit - and nothing else: a page edit, an app release
or a document goes through, and the red line is printed on every run so the defect
stays visible instead of being filed away. A compiler that emits an ill-typed module
while answering ok is what a release gate is for; a gate that stops everything gets
loosened by whoever is in a hurry, and then it is not a gate. One program and about a
second, so nobody is tempted to skip it. It needs a wabt module, which the language
tree carries; without one the check reports that it could not run and
`check-version.sh` exits 2.

Two compilers can be judged, and it says which one it judged. With `AVELRIK_TREE`
pointing at a language tree it builds the program with that tree, which is the compiler
about to be published; without one it asks the runner, which is the compiler the site
serves right now. Proved both ways on 2026-12-09: the 1.3.20 tree answers `ok, 32680
bytes of wasm the engine accepts`, the runner answers `the compiler 1.3.19 emitted a
module the engine refuses`. A gate that can only test the last release cannot let a fix
through, which is why the tree wins when there is one.

A compiler refusal is not this check's question. Since 9 December 2026 the compiler
refuses `use model` with the catalogue-removal message while the module still ships, so
a program that names it is reported as not judged and does not fail the publish: that
is a compiler fault for the language line, and a gate that failed on it would be
blocking a publish for the wrong reason.

Every run prints the compiler it judged, and writes a dated line to
`runner-versions.log` the first time it sees a version it has not seen before, so the
day the site's compiler moves is recorded rather than remembered. It writes nothing
when the version is unchanged, which is why the file is short. Proved by hand: a first
run records 1.3.19, a second run records nothing, and a log whose last line says 1.3.18
gets a fresh 1.3.19 line - all three on 2026-12-09.

    node scripts/check-wasm-instantiate.mjs built-with/horse28.avk
    AVELRIK_WABT=/path/to/wabt node scripts/check-wasm-instantiate.mjs file.avk

| branch | proves | green run | red run | date |
| --- | --- | --- | --- | --- |
| a program the engine accepts | the module assembles and instantiates | yes, playground-example.avk, 49,550 bytes | n/a | 2026-12-09 |
| a module the engine refuses | compiled ok is not a passing build | n/a | yes, horse28.avk exits 1: `type mismatch in global.set, expected [i32] but got [f64]` | 2026-12-09 |
| a publish that carries no compiler | a compiler defect does not hold up a page edit | yes, exit 0 with the red line printed | n/a | 2026-12-09 |
| a publish that carries the compiler | a compiler defect stops a compiler | n/a | yes, release-assets.txt touched in the tree, exit 1: "a published program's module will not run, and this publish carries the compiler" | 2026-12-09 |

## The page-view beacon (`scripts/check-beacon.mjs`)

The runner counts a person by visitor id, and the id arrives with the run. A page view
carries the same id, so the runner can tell a visitor who opened a page and then ran a
program from a script that only ever POSTs. A page that loses its beacon still loads and
still runs programs, so nothing else in this tree notices; the count just reads zero.

The check reads the beacon out of each page, runs it against stubs, and compares the id
it sends with the id the page's own run request sends. It reports three different things
and does not let one stand for another: MATCHED, DID NOT MATCH (a beacon that is there
and wrong: no `v`, another id, not `/pv`) and COULD NOT RUN (no beacon at all, or one
that throws). Both of the last two exit 1.

    node scripts/check-beacon.mjs

| branch | proves | green run | red run | date |
| --- | --- | --- | --- | --- |
| the three pages that run a program | each sends `/pv` with the visitor id its run carries | yes, 3 MATCHED, exit 0 | yes, the beacon removed from build.html: `COULD NOT RUN build.html no page-view beacon in the page`, exit 1 | 2026-12-10 |

The pages without a script send nothing and are not in this check. Adding a script to
them would make the sentence they all carry - "no analytics, nothing loaded from another
host. No scripts." - false, which is the owner's call, not a check's.

## The method names on the 3D pages (`scripts/check-3d-methods.mjs`)

A page that documents a method which does not exist is the most expensive kind of wrong
page: somebody builds against it, and the compiler refuses a name we told them about.
The check reads every name written as a call inside `<code>` and `<pre>` on the 3D pages
and asks whether the language has it. Prose is not scanned: "the .obj (8018 bytes)" and
"--target windows (the program pulls it in)" are shapes that look like calls and are not.

Where the answer comes from: the release's own `docs/reserved-names.txt`, generated from
the compiler by `scripts/gen-reserved-names.js`, plus the `fn` and `struct` names in the
`lib/*.avk` files the pages use. At 1.3.34 that is 437 reserved names (26 keywords, 133
built-ins, 279 library functions) and 299 definitions across six library files. With no
tree it exits 2 and says so; it never passes on an unanswered question.

    AVELRIK_TREE=/path/to/avelrik-1.3.34 node scripts/check-3d-methods.mjs

| branch | proves | green run | red run | date |
| --- | --- | --- | --- | --- |
| the five 3D pages | every name written as a call exists in the language | yes, 5 pages MATCHED, exit 0 | yes, `film_seconds` changed to `film_length_seconds` on docs/3d-film.html: `DID NOT MATCH film_length_seconds()`, exit 1 | 2026-12-10 |
| no tree | a check that cannot run does not report a pass | n/a | yes, exit 2 with "COULD NOT RUN: no language tree" | 2026-12-10 |

Its first run found a real one: docs/3d.html's reference block listed `tri(a, b, cc, r,
g, bcol)`, which is in the 1.3.20 library and not in 1.3.34 - the 1.3.34 library has
`tri_smooth` and no `tri`. The block was regenerated from the 1.3.34 library (161
signatures) rather than the entry being deleted, because the page says the block comes
from `lib/model.avk` and the repair is to make that true.

## The stamping has its own failure mode

`scripts/stamp-pages.mjs` rewrites the version, the setup's name, size and hash, the link
target, the footer and the social titles on every page from `site-version.txt` and the
matching line of `release-assets.txt`. A rule that has stopped matching leaves the page
untouched and prints nothing, so it runs before every publish and `check-claims.mjs`
runs after it. Two rules were added on 9 December 2026 because they were missing: the
`/download/` href, which had been shipping the previous release's filename under the new
release's name, and the footer, which had never been stamped at all.

## The structured data is stamped, and it was the last hand-typed version on the site

`index.html`'s JSON-LD said `softwareVersion: 1.3.20` and pointed `downloadUrl` at the
Windows setup while the runner served 1.3.34. That block is what a search engine or a
model reads first, and it was the only place on the site that nothing compared with
anything. Three rules in `scripts/stamp-pages.mjs` now own it: the language node's
`softwareVersion` from `limits.json`'s `runner_version`, its `downloadUrl` from the
archive that version names, and the Windows setup as its own node whose version comes
from `site-version.txt` because the setup is a different artifact built at a different
time. The setup used to be described by the same node as the language, so one field had
to lie about one of them.

| branch | proves | green run | red run | date |
| --- | --- | --- | --- | --- |
| structured data | the version and download link a machine reads come from the record, not from the page | yes, `stamp-pages.mjs` wrote 1.3.34 and `/download/avelrik-1.3.34.tar.gz`, setup node stayed 1.3.20 with its `.exe` | yes, `softwareVersion` set back to 1.3.20 by hand on the language node: the next run printed `stamped 1 page(s)` and rewrote it to 1.3.34 | 2026-12-10 |

The first attempt at these rules silently stamped nothing: `limits` in the script is the
`.limits` object from `limits.json`, not the file, so `limits.runner_version` was
undefined, the two rules were dropped by their own guard, and the run printed
`nothing to stamp` as though the pages were already right. A rule that never matches is
invisible unless something counts its hits; `--report` lists every rule with its hit
count, which is how this one was found in a minute instead of at the next release.

## The built-ins table is counted, not described

`gen-builtins.mjs --check` used to look for a sentence: `<b>133 built-in names</b>, in 141
rows`. Rewriting the lede in one commit was enough to break the pattern, and a check that
fails on prose is a check people switch off. It now counts the rows in the six tables,
section by section, against `builtins-facts.json`, and reports rows per section and names
in total.

| branch | proves | green run | red run | date |
| --- | --- | --- | --- | --- |
| the six tables | every row on docs/builtins.html is a name the 1.3.34 compiler has, in the section it has it in | yes, core 55/55, canvas 25/25, window 30/30, files 11/11, media 16/16, AI 4/4, total 141 rows and 133 names, exit 0 | yes, one `<tr>` removed from the core table: `core table 54 rows, measured 55 rows DIFFER / missing from the page: sort`, exit 1 | 2026-12-10 |
| the facts against the artifact | the counts are the published archive's, not a memory of them | yes, `--verify-source /tmp/av1334/avelrik-1.3.34`: "builtins-facts.json matches avelrik-1.3.34 src/compiler.js" | yes, before the re-measure it exited 1 on `source: facts say avelrik-1.3.33 src/compiler.js, the artifact says avelrik-1.3.34` | 2026-12-10 |

The keywords are counted the same way and from the same probe: a name is a keyword only if
the parser refuses a DEFINITION of it, which is how 26 came out and 25 went. The three
classes on the page are now stated as both numbers - 438 reserved entries, 437 distinct
names - because `str_join` is a built-in and a library function, so a count that is right
as entries and wrong as names is two numbers sharing a word.

## The stamper says how much it looked at

`stamp-pages.mjs` printed `nothing to stamp` and exited 0 when its rules had stopped
matching, which is how two structured-data rules went quiet on 10 December: `limits` in
that script is the `.limits` object rather than the file, so `limits.runner_version` was
undefined, both rules dropped themselves behind their own guard, and the run reported
success. It now prints `examined N page(s), changed M` on every run, and a rule that
matches nothing is a fault that exits 1 - the population is counted, then the count is
checked.

## The pages that are not for readers

Four pages exist and nothing points at them on purpose, and the sitemap leaves them out:
`gallery.html` and `shelf.html` say the model library is being rebuilt and will describe the new one
when it ships, `play.html` says the playground moved to `/playground`, and `lab.html` is a private
room behind a password. All four carry `<meta name="robots" content="noindex">`, so a crawler that
finds one anyway does not index a page that tells a stranger nothing.

`scripts/gen-sitemap.mjs` writes the sitemap from the list of pages that are for readers, and stamps
each entry's `lastmod` from that file's own last change in git rather than a date typed by hand.
`prepublish` runs it with `--check`, so a page added to the site without being added to the sitemap -
which is how `benchmarks.html` went unlisted - fails the gate instead of being discovered months
later.

## Why there is no CI, and what stands in for it

`.github/workflows/1-claims.yml` cannot be pushed with the token this line has: GitHub
refuses a personal access token without `workflow` scope, and that is a boundary, not an
obstacle to route around. The workflow file exists here as the record of what the check
should be; the file in the repo is the old one until a token with that scope is available.

What runs instead is `sh scripts/prepublish.sh`, the gate this line runs before every
push: the stamp check, the built-ins table and count check, the claims check, the numbers
audit with its behaviour sentences, and a job that downloads the archive the site
publishes, unpacks it and re-measures `builtins-facts.json` against it. The site line is
the only thing that pushes this repo, so a gate before the push does the same work as one
after it.

### The gate is run by a script, not by a person with a pipe

`sh scripts/push.sh <remote-url>` is the only way this line pushes. It runs
`scripts/prepublish.sh`, reads its exit status directly with nothing between the two, and pushes
only on 0.

The reason is not theoretical: prepublish was once run as `sh scripts/prepublish.sh | grep ...`, the
pipe handed the exit status to grep, the gate's failure read as success, and a stale sitemap went
out. A pipe replaces the status of the thing on the left with the status of the thing on the right,
so the only safe way to run a gate whose status decides something is to have the deciding done by a
script that holds both halves. `push.sh` is that script.

### One push at a time, and a push waits for the previous deploy

GitHub Pages rebuilds the whole site artifact on every push, and this site's artifact carries the
Windows setup, so a deploy takes six to ten minutes. A push that lands while a deploy is running
cancels the earlier deploy rather than queueing behind it.

Two pushes from the same working copy are safe when the second contains the first: the artifact is
the whole tree, so the later commit's pages carry the earlier commit's changes even though the
earlier deploy was cancelled. The hazard is the other case, and it is silent. **A push from a
branch that does not contain the commit currently deploying reverts it**, because the new artifact
is built from that branch's tree, and nothing in the output says a page went backwards.

So the rule is: wait for the previous deploy to finish before pushing again, and never push from a
working copy that has not got the last pushed commit in its history. Eight minutes of waiting is
cheaper than a page that served for ten minutes and then silently did not.

**Noted and deliberately not done:** moving the setup out of the Pages artifact into a release asset
would make a deploy take seconds. It would also move every download URL, and those are published:
`avelrik.github.io/download/avelrik-<version>.tar.gz` appears in release notes, on the install page
and in whatever people have bookmarked. Trading somebody else's working link for a faster deploy of
our own is not a trade worth making. If it is ever done, the old paths have to keep working.

Two of the three open items are closed. CI has a workflow that can go green:
`.github/workflows/windows-setup.yml` builds the toolchain, the cut and the setup on
windows-latest and tests what it built. And the Windows install has been run, on that
runner: silent install, the PATH entry it wrote, `avelrik run` with the compiler inside the
install, a console `.exe` and the GUI target, all green in run 48745407750.

What is left is a desktop. A windows-latest runner is Windows Server 2022 x64, not a
Windows 10 or 11 machine, and the uninstaller has not been run anywhere. The payload is
still proved by extraction against the archive (see the check below), so the files are not
in doubt. install.html says all of this in one sentence, and it stays until someone runs it
on a desktop.

## The setup must be the archive it claims to be

`scripts/check-setup-payload.sh` downloads the setup and the archive the site serves, opens
the setup with 7z without running it, and compares every file with the archive. It is the
check that would have caught the fault this page's release drill exists for: a setup
installing one release while the pages, the runner and the archive are on another. The
setup may add exactly two files, `node.exe` and `avelrik.cmd`, because that is what makes
it runnable on a machine with no Node; anything else that differs is a failure.

| branch | proves | green run | red run | date |
| --- | --- | --- | --- | --- |
| the setup's payload | the 1.3.34 setup carries the 1.3.34 archive, byte for byte | yes, 461 files in the archive all present in the setup with the same bytes, the two launcher files named as designed, exit 0 | yes, the release line pointed at the 1.3.20 setup: `differs: tests/stress.js`, `missing from the setup: tests/host-factory.js`, `FAILED`, exit 1 | 2026-12-10 |
| no 7z or no network | a check that cannot run is not a pass | n/a | exit 2, `7z is not here, so the setup cannot be opened` | 2026-12-10 |

It runs inside `scripts/prepublish.sh`, so a release cannot publish a setup that disagrees
with the archive beside it.

## A size that describes this file is stamped from this file

check-claims asks whether a "N.N MB" on a page is the size of some file the site serves. That
is not enough. install.html said the setup "is 19.6 MB" and, elsewhere, "it is 19.8 MB" while
the setup on the page was 19,879,979 bytes: both numbers passed, because they are the real
sizes of the 1.3.20 and 1.3.7 setups in the record. The sentence was about the wrong file and
the check could not see it.

The rule now: any size on a page that describes the setup the page links to is stamped from
the record by `scripts/stamp-pages.mjs`, so it moves with the file. `node scripts/stamp-pages.mjs`
reports pages examined and pages changed; on 10 Dec it examined 34 and changed 1, install.html,
on exactly those two sentences.

## A watch that can tell a quiet day from a deleted one

The stranger watch reads two endpoints, `https://avelrik-counters.kodeai.workers.dev/users?format=json`
and `/stats?format=json`, and decides whether a person who is not ours has arrived. It reads the
counters host because that is where the numbers are read from since 19 December 2026: the same
report keys, answered in about 50 ms instead of about 98 s. The old path at
`https://avelrik-run.vercel.app` still answers, and the watch falls back to it rather than treating
a counters-host failure as a quiet day. That decision
has one failure mode that no amount of careful reading catches, and it happened on 10 December:
a cleanup script deleted every row in both store tables at 11:07Z. A day that had read three
runs read one, the one survivor being our own control written a minute after the delete. A day
whose records were dropped and a day nobody visited produce the same reading.

Four rules, so the watch reports what it knows rather than what it hopes.

- **A counter never falls on the same day.** `all_runs_today`, `test_runs_today`,
  `runs_by_visitors_today` and `page_visitors_today` only go up until midnight. If one of them
  is lower than the last reading for the same day, rows were deleted: report that, and do not
  report the day as quiet. The working copy of the last reading is
  `/home/sandbox/avelrik-watch-state.json` in the agent's sandbox, holding the day, the four
  counts and the people seen. The rule lives here; the file is scratch.
- **A new day seeds, it does not judge.** At midnight the counters legitimately return to zero.
  When the day in the state file differs from the day the endpoint reports, write the new day
  down as the baseline and make no comparison against yesterday. A watch that calls midnight a
  deletion teaches everyone to ignore it within a week.
- **Report what was seen and what could not be seen, separately.** "One visitor, `live-mxhgecx8`,
  our control, counters intact" is evidence. "Quiet" on a day whose rows were deleted, or whose
  counters fell, is not evidence and must be said as such.
- **The positive control is the one id that begins with `live-`.** The run API line proved the
  visitor classification on the live bytes by sending a browser user-agent page view and a run
  and deliberately leaving it unlabelled, so it lands in `runs_by_visitors_today` rather than in
  `test_runs_today`. An id with that prefix is our own proof that the counter moves. It is never
  a stranger, and a stranger's id, user-agent and country are reported verbatim beside it so the
  two can never be confused again.

## A hand-written fact next to a file that moves is already wrong

The download page states the source archive's name, byte count and SHA-256 in one sentence.
It was typed by hand, so at the 1.3.36 release it still read `avelrik-1.3.34.tar.gz`,
`3380703 bytes`, `631d6863...` while the archive sitting beside it in `download/` was
`avelrik-1.3.36.tar.gz`, 3,426,041 bytes, `b7686147...`. Nothing failed: the claim check asked
whether those numbers were the size and hash of *an* archive the site serves, and they were -
of the previous one. That is the same blind spot as the setup sizes, one release later.

The fix is the one that works for every fact of this shape: the sentence is stamped from the
file, not written. `scripts/stamp-pages.mjs` reads the archive's own name, `statSync` size and
`sha256` and writes them into the page, so the sentence cannot describe a file other than the
one it links. install.html's proof sentence, "all 469 files of the 1.3.36 archive ... were
compared with the copy inside the setup", is counted out of the tarball by a small tar reader
in the same script, for the same reason: a typed count goes stale at the next release.

Both were proved by planting a wrong value. Setting the file count to 123 and running the
stamper put 469 back, and it printed the before and after lines. A stamp that has never
corrected anything is a stamp nobody has seen work.

## A gate's exit code is not the exit code of `tail`

`sh scripts/prepublish.sh | tail -6` reports the status of `tail`, which is 0 whenever the
output ends. On the 1.3.36 release that nearly turned a failing gate into a passing one: the
claims check had failed on a stale version and a stale archive sentence, and the pipeline
printed the failure text while `$?` read 0. The failure was only caught because the log was
read line by line.

The gate now runs as `sh scripts/prepublish.sh > log 2>&1; echo "exit=$?"`, and every
release reads that number before pushing. The general form: a check that reports the status of
the last command in a pipeline is reporting on the wrong program, and a guard that fails open
is worse than no guard, because it is believed.

## A version that was built, verified and never reached anybody is skipped, not shipped

1.3.46 was cut, its setup was built on Windows, installed, run, hashed and served, and it was never
the site's version: 1.3.47 superseded it before any page named it. The rule that came out of that is
the one to apply to the next one.

**The rule is a gate, not a note.** `scripts/check-claims.mjs` reads every page and fails if the
skipped version's number appears on any of them, including `llms.txt`, `for-ai.txt` and the sitemap.
The list is not kept by hand: an archive whose entry in `SERVED_UNLINKED_ARCHIVES` begins `skipped:`
is one, and the number comes from the archive's own filename, so recording a skip in one place is
enough. `CHECKS.md` and `release-assets.txt` are the two files it does not scan, because the first
has to be able to name its own example and the second is the record of what was actually served.

**A version nobody could download is not a version.** The page moves straight from the release before
it to the release after it, and the skipped number appears nowhere: no changelog entry, no version
string, no row in the record, no mention in a sentence. Listing it would send a reader looking for a
file that never existed, and the changelog is where a reader goes to find out what a version was.

**What it did ship stays, declared as served and unlinked.** Its archive and its setup are still
served at their stable URLs and nothing links them. `SERVED_UNLINKED_ARCHIVES` in
`scripts/check-claims.mjs` carries the entry and the reason, in the same commit that stops linking
them, so the claims run stays honest about what is on disk rather than being taught to ignore a 404
that is not there.

**Its work is not thrown away, and it is not attributed to it either.** Whatever the skipped version
changed appears under the version that ships. 1.3.46's recursion-guard work is described in
1.3.47's entry, because that is the release a reader can actually install.

**The pages are not pushed while the site is between versions.** The local commit carrying the
skipped version's pages is discarded rather than amended, `site-version.txt` stays on the release
that is live until the new setup serves and has been hashed from its URL, and the push happens once.
A site that is briefly on 1.3.46 and then on 1.3.47 was never a site anybody could use.
**The benchmarks page cannot outlive the release it describes.** Its table is one run, so it is not
stamped: `stamp-pages.mjs` relabels nothing there. Instead `scripts/check-claims.mjs` reads the
results file the page links, `/download/bench-results-<version>.md`, and fails when that version is
not the one in `site-version.txt`. A new release that moves the site forward without regenerating the
results file and re-reading the table from it stops at the gate, rather than shipping a page whose
numbers describe a build nobody can download any more. Proved both ways: green on the release the
page describes, red naming `benchmarks.html` when `site-version.txt` is moved ahead of it.
**What the version scan can and cannot see.** `versionsOn` in `scripts/check-claims.mjs` reads every
`.html` page's raw text, so a version inside a link, inside an href path or inside a code span counts
the same as one in a sentence. `changelog.html` is exempt as a page, because listing every version is
what it is for. A version equal to `site-version.txt`, to the last line of `release-assets.txt` or to a
manifest's own version is allowed, which has one consequence worth knowing: moving `site-version.txt`
alone hides a stale page behind the record's old number, so a rehearsal of the next release has to
move both, and then every page that still names the old release fails at once. That is how this scan
was checked on 11 December, and it is why the benchmarks page also carries its own check: the scan's
answer would be "restamp the page", and the right answer there is "rerun the benchmark".
**Three facts that were typed and are now derived.** On 12 December the numbers audit was run over
the whole site (138 numbers stamped from the record, 443 typed by hand) and three typed sets were
wired to the build instead of being left to memory. The "Where Avelrik loses" section of
`benchmarks.html` is now generated by `stamp-pages.mjs` from the results file the page links, so a new
run cannot leave a ratio beside a table that has moved. The rows of `download-archive.html` are
compared field by field against `release-assets.txt` in `check-claims.mjs`, keyed by the setup's own
name because one version was rebuilt three times; a row the record does not carry is printed as
unbacked rather than passed silently. And `scripts/check-model-pack.mjs`, run by prepublish against
the unpacked archive, requires `models.html` and `shelf.html` to say the library is being rebuilt while
the release has no `lib/models`, and to be `gen-shelf.mjs`'s own output when it does. Each was proved
in both directions before it was pushed.
**Two more facts the record could not prove on its own.** The Android app's byte count and sha256 on
the download page came out of `release-assets.txt` and nothing compared them with
`download/AvelrikStudio.apk`, which is in the repo; `check-claims.mjs` now hashes the file and fails
when the line disagrees, the way the setup's and the archive's numbers are already computed from their
own files. And `check-docs.mjs`, which compares the built-in list in the release's `SPEC.md` with
`docs/spec.html` and `docs/builtins.html`, was written months ago and was not in prepublish; it is now,
against the archive the site serves, because a name in one list and not another is a user who calls it
and loses an hour.
**The runner's limits are compared, not re-typed.** `limits.json` is a hand probe of the production
runner dated 10 December 2026, and `api.html` and `for-ai.txt` carry its numbers where a visitor reads
them as current. A release cannot make them wrong; the runner can, and then the site publishes a stale
limit as fact with nothing noticing. `scripts/check-limits-live.mjs` asks the runner's `/health` what it
declares, then runs the same brackets `limits.json` records (65,536 bytes of source accepted and 65,537
refused, 65,536 bytes of output accepted and 65,537 refused, 1600x1250 drawn and 1600x1251 refused,
33,000,000 integers surviving and 34,000,000 dying, a 262,145-byte body refused) and fails on any
difference. It never rewrites the file: a moved limit is a decision for a person, who has to say whether
the service really moved or had a bad day. A runner it cannot reach is exit 2, not a pass. It runs daily
in `.github/workflows/limits-live.yml`, which opens an issue on failure, and it is deliberately not in
prepublish because it does not depend on the release.
**The sentences the pages quote from the runner.** `playground.html` tells a reader what happens when they
run `record(4)`: the runner answers `record (web call) is not supported by the wasm backend yet`. That
sentence was a claim about the service in the page's own words, and nothing compared the two, so the
service could reword its message and the page would go on quoting the old one. The daily comparison now
reads the quoted message out of the page and posts `record(4)` to the runner, and fails when the two
differ. Proved by editing the page's quote and watching it fail.
**Both numbers in the version sentence, on every page that carries one (20 December 2026).** The front
page, `examples.html` and `download.html` each tell a visitor which compiler the browser runner is on.
That sentence has two true forms - "That runner is on 1.X.Y, the same release the setup carries" when
they agree, "That runner is on 1.X.Y while the setup carries 1.Z.W" when they do not - and the check
used to match the sentence as a whole, so it could see the words and not the numbers. Now each number
is compared on each page: the runner's against `/health`, the setup's against `site-version.txt`. Three
outcomes, kept apart on purpose:

- the page names a version the runner or the setup does not carry: `DIFFERS`, exit 1. The page may be
  lying to a visitor about which compiler their program runs on.
- the page stopped making the claim at all: `DIFFERS`, exit 1. A page that no longer says it is a page
  that no longer gets checked.
- the page makes the claim in words the check does not know: exit 2, and the line begins **`STALE
  CHECK, not a failure`**, names the page, and says to update the patterns. The page may be right and
  the check behind it, and a red run must not be the way that is discovered.

`scripts/prove-limits-check.sh` proves all three by copying this checkout to `/tmp`, tampering the
sentence on `index.html` in each of the three ways, serving the copy locally and running the real
checker against it: exit 1 with a `DIFFERS` line naming the runner's version, exit 1 with the
`carries no sentence` line, and exit 2 with `STALE CHECK`. It also asserts that `download.html` stays
`MATCHED` in the first case, so the check is shown to point at the page that is wrong. A guard that
exits before it measures looks like evidence while producing none; this one is run, and run against
something that should make it fail.

## Two checks, one pair, and a hand list that can no longer drift (20 December 2026)

The built-in count is checked twice on purpose, and the pair is what would have caught this morning's
defect. `gen-builtins.mjs --verify-source` checks the pages against the compiler: it measures the
release's own tables and the probe and fails when the pages disagree. `check-version.sh`'s stale-page
rule checks that a page is not telling its readers it is out of date: a page that names no version, or
names one the release does not carry without saying the number was measured or is history, fails the
build. One catches a page that is wrong about the language; the other catches a page that is wrong
about itself. `docs/builtins.html` was both - "Measured on 1.3.83" over a 1.3.99 site - and neither
check existed in a form that could see it.

The eight tables in `TARGETS` are a hand list, because the compiler lives in another repository and
cannot be imported here. So the generator asks the release's own `scripts/check-builtin-closure.js`
what the compiler dispatches on and compares the two: a table the compiler reads and the list does not
fails the build with its name, and so does a count that disagrees. Proved by deleting STDIO from
TARGETS: "the release dispatches on tables this generator does not read: STDIO is in the compiler and
not in TARGETS - the built-in count would be wrong, so nothing is written". If a future release carries
no closure check, the generator says the comparison could not be made rather than passing quietly.

## A page that names no version is a page that can go stale quietly (20 December 2026)

The version lives in one place, `site-version.txt`, and `scripts/stamp-pages.mjs` writes it into the
pages; `check-version.sh` already failed a page that named a version the release does not carry, unless
the sentence around it said the number was measured or was history. What it did not catch was a page
that names no version at all, which is how the home page still said 1.3.37 while the download had moved
on. The guard now requires every page to name the release at least once. Three files are exempt, each
for a reason written beside it: the search-engine verification file, whose content is its identity, and
`lab.html` and `play.html`, which run the runner rather than describe a release.

Proved by deleting the version from a copy of `install.html` and running the guard: "install.html names
no version, and a page that describes this release has to name 1.3.99", exit 1.

## The model shelf counts what the release ships, and says what it cannot (20 December 2026)

`gen-shelf.mjs` read `lib/models/families.txt` and `lib/models/variants.txt` and exited on the missing
one, which is how the model count came to be reported as FAILED on every run of the guard. The 1.3.99
artifact carries `families.txt` and six `.avk` files and no `variants.txt`, so the failure looked like a
missing input. It was not only that: the script also carried nine stamp rules for variant and shape
counts on `gallery.html`, `models.html`, `llms.txt` and `llms-full.txt`, and none of the nine matches any
page - the pages stopped describing the model library when the catalogue was retired, so every rule
matched nothing, and a rule that matches nothing can never fail. They were removed rather than left as
decoration.

What the script does now: it counts builders per family from `families.txt`, writes `shelf.html` from
that, and where `variants.txt` is absent it prints no shape or variant number and says in one sentence
that they are unknown for this release because the artifact does not carry the file. The report carries
the same fact in its machine-readable line. `--check` now compares the page with the measurement rather
than with a page that no longer exists.

## The three checks that need the release tree are written down (20 December 2026)

The doc check, the built-in count against the compiler and the model count compare the pages with
the release's own tree. CI has no tree, because the archive is committed encrypted and its key is a
vault tap, so for two days those three checks did not run and the guard said so by exiting 2 - a
permanent red that nobody read. Worse, when they were finally run by hand against the real 1.3.99
tree all three were red: SPEC.md names `floats_new` and the pages do not, the compiler's probe accepts
157 calls while its own tables name 146, and the artifact's `lib/models` has no `variants.txt`.

So the comparison moved to where the tree is. `scripts/make-source-report.mjs` runs at prepublish on
the unpacked release and writes `source-report.json`: the version, the archive's name, bytes and
sha256, the time, and one line per check marked pass, fail or cannot-run with the sentence that says
why. It records what happened rather than claiming a pass. `scripts/check-source-report.mjs` is what
CI reads: the report must exist, name the version in `site-version.txt`, describe the archive
`source-archive.txt` records for that version, and say every check passed. Missing, stale, mismatched
or a failed check is exit 1; only an unreadable file is exit 2. `scripts/prove-source-report.sh` proves
it: a truthful report passes, and a report for 1.3.98, a report with a wrong sha256, a missing report
and a report whose model check failed all fail, each with its own line.

`source-archive.txt` is a record, not a served file: the source is still not distributed.

## The CI state is read every day (20 December 2026)

The claims workflow went red at 08:29 on 19 December 2026, on the commit that moved the site to
1.3.99, and stayed red through eight more pushes. The failure was real and the guard was right: the
`version guard` step exited 2 because `.github/private/` has no encrypted archive for 1.3.99, so the
source checks could not run, and this script's own rule is that a check which cannot run is not a pass.
The check was not wrong. Nobody read it, and a red run that nobody reads is worth the same as no run.

Two things changed. `scripts/ci-status.mjs` reads the public API for the head of main and prints one
line naming each watched workflow and, when one is red, the step that failed - a check that lost a
comparison and a check that never got to compare look different in that line, which is the same
distinction the limits check keeps. The daily 08:30 check runs it beside `check-limits-live.mjs` and
appends the line to `ci-watch.log`, so the state is a history and a change is reported rather than
waited for. The script's own first run was against a red workflow and named the step, which is the
only proof of a reader that matters.

The underlying gap is not closed by reading it: closing it needs `.github/private/avelrik-1.3.99.tar.gz.enc`,
produced with the key in the vault item `avelrik archive key`, which the vault will not hand to this
sandbox until the user allows it. Until then the claims workflow is red for a known reason, and that
reason is written here and in `ci-watch.log` rather than rediscovered each morning.

## The daily limits check says what actually happened (13 December 2026)

The limits-live workflow ran red for a day on a failure it had mislabelled. The check exited 2 - it
could not run, because `examples.html` had lost the sentence naming the browser runner's version - and
the issue step, which only knew about failure, opened **"A limit on the runner no longer matches
limits.json"**. Nothing had been compared. Anyone reading that issue would have gone to `limits.json`,
which is the one place the problem was not.

Three things changed, and each is the reason the other two matter:

- **A third outcome.** The compare step captures its exit code (0 matched, 1 a limit moved, 2 could not
  run) into a step output, and the issue step reads it. Exit 1 opens the issue it always opened. Exit 2
  opens **"limits-live could not run"**, whose body says in as many words that no limit was compared and
  that this is not a moved limit - unless the log says a page lost the sentence the check reads, which
  is a page defect and opens no issue at all.
- **A repair re-runs the check.** The push paths now include the pages the check reads - `index.html`,
  `examples.html`, `api.html`, `for-ai.txt` - beside the workflow, the script and `limits.json`. Before
  this, a commit that put the lost sentence back did not trigger the workflow, so the red run stayed the
  most recent run forever. A red run nobody can clear stops being information and becomes furniture.
- **The schedule.** The workflow has carried `cron: '17 5 * * *'` since it was added on 12 December, and
  the API reports **zero runs with `event=schedule`**, ever: the 13 December 05:17Z slot passed without a
  run. The cron moved to `41 4 * * *`, off the minute GitHub's scheduler is busiest on. That is a
  mitigation, not a diagnosis: GitHub does not expose whether a schedule is registered, so this note is
  the honest state - **the daily run has never fired once, and must not be counted on until a run with
  `event=schedule` is seen in the runs list.** A dispatch run on 13 December (run 49078689564) and the
  commit that made these changes (run 49078924578) both went green, so the job itself works; it is the
  schedule that is unproven.

## The gate degrades honestly instead of becoming a wall (13 December 2026)

prepublish checks two kinds of thing: what this repo says about itself (the stamp, the built-ins
table, the claims, the numbers audit, the sitemap, the news line, duplicate keys, the Android
channel) and what it says against the language release's tree (built-in names, the launcher patch,
3D method names, targets, SPEC agreement, the model pack, the setup payload). The second kind needs
the archive, and the archive's key is a vault tap that can be outstanding for a day.

On 13 December it was outstanding, prepublish exited 2 on every push, and a documentation-only
commit was pushed around the gate rather than through it. A gate that can never pass is not a gate,
it is a wall, and walls get climbed. So:

- With no archive, prepublish runs every check that does not need it, prints **NO RELEASE TREE**
  with the two paths it looked in, names all seven checks it skipped, and exits 0 with the line
  `PASSED WITHOUT THE RELEASE TREE - seven checks did not run, and a release must not be pushed this
  way`. The skip is visible in the push output, not inferred from a missing line.
- A key that is handed in and does not decrypt is **not** an absence: it is exit 2, because the
  copy is there and the key is wrong, and a broken key must not read as "the tree is simply missing".
- `AVELRIK_REQUIRE_ARCHIVE=1` makes a missing tree exit 2. A release push sets it, so the publish
  path cannot degrade silently.

Proved in all three directions on 13 December: absent and not required, exit 0 with the skip block;
absent and required, exit 2; key present and wrong, exit 2.

## A control whose source was never written (13 December 2026)

`check-claims` compared build.html's `build-target` values with the `page_build()` quoted in
`built-with/site-generator.txt`, on the belief that the quote was the generator that produced
the page. No such generator was ever written: `site/build.avk`, which the transcript's own
header and the roadmap name, has never existed in this repo or in its history - `git log --all
-- site/` is empty, and build.html has always been hand-written, most recently at 12:07 on 13
December (fee39ee).

The rule therefore compared the page with a program that does not exist. It passed for months
because the quote and the page happened to carry the same six values, and it went red the
moment the page gained `windows` and `android`. That is the shape to remember: **a control can
pass for a long time on a coincidence, and a coincidence is not evidence.** Refreshing the quote
by copying the page's values into it would have made the rule compare the page with itself,
which is worse than deleting it.

**This is a weakening, and it is written down as one.** The rule is retired. The quoted source
is no longer a source of anything, and the transcript now says so at its head rather than
inviting somebody to refresh it.

What replaces it: `scripts/check-build-targets.mjs`, which asks the run service - the thing the
page actually posts to - which targets it will build. Two lists, both read live and neither
typed into the check: `/health` `limits.targets` for `/compile` and `/run`, and the build
queue's own refusal (`target must be one of ...`), which is the only place the queue states what
it builds; the probe is a request it rejects, so nothing is enqueued. Every target the page
offers must be in one of the two, and the one name that differs, `png`, is mapped to `page`
with its reason written in the check. Exit 1 names the target the service refuses; exit 2 means
the service could not be asked, which is not a pass. Proved both ways on 13 December: green on
the page as it stands, red on a copy with a seventh target `ios` added.

The old rule could only ever catch the page drifting from a quote. The new one catches the page
promising a build the service will refuse, which is the direction that costs a stranger time.
## A control whose source was never written (13 December 2026)

`check-claims` compared build.html's `build-target` values with the `page_build()` quoted in
`built-with/site-generator.txt`, on the belief that the quote was the generator that produced
the page. No such generator was ever written: `site/build.avk`, which the transcript's own
header and the roadmap name, has never existed in this repo or in its history - `git log --all
-- site/` is empty, and build.html has always been hand-written, most recently at 12:07 on 13
December (fee39ee).

The rule therefore compared the page with a program that does not exist. It passed for months
because the quote and the page happened to carry the same six values, and it went red the
moment the page gained `windows` and `android`. That is the shape to remember: **a control can
pass for a long time on a coincidence, and a coincidence is not evidence.** Refreshing the quote
by copying the page's values into it would have made the rule compare the page with itself,
which is worse than deleting it.

**This is a weakening, and it is written down as one.** The rule is retired. The quoted source
is no longer a source of anything, and the transcript now says so at its head rather than
inviting somebody to refresh it.

What replaces it: `scripts/check-build-targets.mjs`, which asks the run service - the thing the
page actually posts to - which targets it will build. Two lists, both read live and neither
typed into the check: `/health` `limits.targets` for `/compile` and `/run`, and the build
queue's own refusal (`target must be one of ...`), which is the only place the queue states what
it builds; the probe is a request it rejects, so nothing is enqueued. Every target the page
offers must be in one of the two, and the one name that differs, `png`, is mapped to `page`
with its reason written in the check. Exit 1 names the target the service refuses; exit 2 means
the service could not be asked, which is not a pass. Proved both ways on 13 December: green on
the page as it stands, red on a copy with a seventh target `ios` added.

The old rule could only ever catch the page drifting from a quote. The new one catches the page
promising a build the service will refuse, which is the direction that costs a stranger time.

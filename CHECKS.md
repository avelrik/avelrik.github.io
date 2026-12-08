# Checks in this tree

Two programs assert anything here: `check-version.sh` (footers, release links, and
the published bytes) and `scripts/check-docs.mjs` (the three lists of built-ins).
Everything else is a page script or the built compiler.

A check whose green path has never run is not yet a check: the doc check crashed
the first time it was handed a passing tree. So every branch below was made to run
on purpose, on 2026-12-09, in scratch copies of the tree. Green paths ran on the
real 1.3.5 tree. Red paths ran on copies with one thing broken. Nothing was
broken in the live tree to test it.

Run them from the repo root:

    AVELRIK_TARBALL=/downloads/avelrik-<version>-<hash>.tgz sh check-version.sh

## check-version.sh

Exit 0 everything matched, 1 something did not match, 2 the check could not run.

| branch | proves | green run | red run | date |
| --- | --- | --- | --- | --- |
| footer loop, all pages current | every page's footer names the current version | yes | yes, footer set to 1.3.2 exits 1 | 2026-12-09 |
| release-link loop, all pages current | no page links an older release | yes | yes, one link moved to v1.3.2 exits 1 | 2026-12-09 |
| 1.1.0 exemption | pages that keep their republished 1.1.0 text still pass | yes | n/a, it is a pass-only rule | 2026-12-09 |
| no tarball | cannot check bytes without the artifact | n/a | yes, exits 2 | 2026-12-09 |
| node missing | same | n/a | yes, exits 2 | 2026-12-09 |
| curl missing | same | n/a | yes, exits 2 | 2026-12-09 |
| tarball will not unpack | same | n/a | yes, truncated tarball exits 2 | 2026-12-09 |
| tarball has no avelrik-*/ | same | n/a | yes, flat tarball exits 2 | 2026-12-09 |
| bundle build from tarball fails | same | n/a | yes, bundle-compiler.js made to exit 1, exits 2 | 2026-12-09 |
| doc check green | the three built-in lists agree | yes, 54 names | n/a | 2026-12-09 |
| doc check red | a list disagrees | n/a | yes, 1.3.4 tarball against 1.3.5 pages exits 1 | 2026-12-09 |
| doc check could not run | a page that cannot be read is not a pass | n/a | yes, docs/spec.html made unreadable, exits 2 | 2026-12-09 |
| repo bundle vs tarball build | the committed bundle is the one this tarball builds | yes | yes, one byte appended, exits 1 | 2026-12-09 |
| live bundle vs tarball build | the site serves that bundle | yes | yes, 1.2.3 tree against the 1.2.3 tarball, exits 1 | 2026-12-09 |
| download.html numbers | the page's size and hash are the shipped tarball's | yes | yes, one digit changed, exits 1 | 2026-12-09 |
| release asset bytes | the release serves the file the page describes | yes | yes, 1.3.4 tarball against 1.3.5 page, exits 1 | 2026-12-09 |
| release does not serve a linked asset | a linked name nothing serves is a fault, not a network problem | n/a | yes, name given a fake hash, exits 1 with 404 | 2026-12-09 |
| release lists no bundle asset | the release page is the source for the bundle's name | n/a | yes, v1.2.3 has no bundle asset, exits 1 | 2026-12-09 |
| release bundle is not the build | the published bundle is this tarball's bundle | yes | yes, 1.3.4 tarball, exits 1 | 2026-12-09 |
| release page 404 | a version with no release page is a fault | n/a | yes, version set to 9.9.9, exits 1 | 2026-12-09 |
| network down | unreachable is not the same as wrong | n/a | yes, dead proxy, exits 2 incomplete | 2026-12-09 |
| all pass | the whole run is green end to end | yes, 1.3.5 | n/a | 2026-12-09 |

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

## What the sweep found and fixed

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

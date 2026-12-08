# Corrections made to this site by hand

`built-with/site-generator.txt` says the site is written by one Avelrik program, `site/build.avk`. That program is not in this repo, and it is not in any published tarball (1.1.0, 1.2.0, 1.2.2, 1.2.3, 1.2.4 all checked). So every page here is edited by hand, and this file is the list of what was changed by hand and why, so the changes can be replayed into a generator when one exists.

Newest first. Each entry says what changed, where, and the reason.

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

## Standing rules for whoever replays these

- Never state that anything was tested on Windows. It has not been.
- No company or product name of ours appears on any page, in any string, at any line.
- Every number on a page (sizes, hashes, counts, test counts) is measured from a file that exists, and the method is named next to it.
- Historical text stays historical: changelog entries and "republished at tag v1.1.0" pages keep their own versions. Only the site's current version moves.

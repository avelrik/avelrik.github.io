# The release drill

Every release moves these together, in this order. A release that does one of them and
not the others is how the site came to serve a 1.3.20 setup beside a 1.3.34 language.

1. **The archive first.** The language line cuts `avelrik-<version>.tar.gz` and reports
   its byte count and sha256. Nothing below starts until that hash exists, because every
   line item names it.

   The archive is never served and never committed in the clear. The copy this repo builds
   from is encrypted at `.github/private/avelrik-<version>.tar.gz.enc`, made with the key
   the repository secret `AVELRIK_ARCHIVE_KEY` holds:

       openssl enc -aes-256-cbc -pbkdf2 -iter 200000 \
         -in avelrik-<version>.tar.gz \
         -out .github/private/avelrik-<version>.tar.gz.enc \
         -pass env:AVELRIK_ARCHIVE_KEY

   Then commit the encrypted copy and pin its name and the archive's sha256 in
   `.github/workflows/windows-setup.yml`. The workflow asserts that hash, so a copy made
   with a different key fails the run instead of building something that is not the
   release. Those two workflow files are the one part of a release the site push token
   cannot move: they need a credential that may write workflows, which is why the pin is
   prepared as a patch in `scripts/` rather than edited in place.
2. **The setup from that archive.** Build it with `scripts/windows-setup.nsi` on NSIS
   3.08-3+deb12u1 (the recipe at the top of that file unpacks the tool with no root), from
   the archive's own tree plus `node.exe` and `avelrik.cmd`. The setup's name carries the
   first eight hex of its own sha256.
3. **Prove the payload before anything is published.** `sh scripts/check-setup-payload.sh`
   downloads both files the site serves, opens the setup without running it, and compares
   every file with the archive. Green means every file matches; red means stop.
4. **Record both hashes in one place.** `release-assets.txt` carries the line for the
   version: the archive's name, byte count and sha256, and the setup's name, byte count and
   sha256, with the note naming the archive hash the setup was built from.
5. **Move the version, then the pages.** `site-version.txt` is the one value every page
   stamps from. Add the release line, run `node scripts/stamp-pages.mjs`, and read the
   diff: the setup's name, size and hash on install.html and download.html come from the
   record, not from a person.
**A push here publishes immediately, and Pages takes about a minute to serve it.** Right after a
commit the new file's own URL answers 404 with a 5,268-byte error page; on 19 December the 1.3.99
setup answered that six times over a minute before it went live. A check of a freshly pushed file
has to retry for at least a minute, or it reports a good publish as a failure - and a cache-buster
on the URL does not help, because the file is not there yet, not cached.

**One workflow in this repository is pinned to a release that was never published.**
`.github/workflows/windows-setup.yml` decrypts `.github/private/avelrik-1.3.64.tar.gz.enc` and
refuses the run unless the decrypted hash is the 1.3.64 one, then builds `windows/setup.nsi`, whose
`VERSION` is `1.3.64`. The download directory holds 1.3.47, 1.3.51 and 1.3.54: 1.3.64 was cut and
never published, so that job has had no working path since 1.3.54 and cannot build any later
version without the write-only archive key. The setup is currently built with
`scripts/windows-setup.nsi` from the release tree plus the runtime, launcher, licence texts and
toolchain taken out of the last published setup. `verify-published-setup.yml` is the additive job
that proves a published setup by downloading, installing and running it; it does not build
anything, which is the point.

6. **Say what is proved and what is not.** install.html states both: the payload is proved
   by extraction, and the install is proved on the Windows Server runner named in the release's
   record line - the
   windows-setup workflow installs the setup silently, checks the PATH entry, runs
   `avelrik run` with the compiler inside the install, and builds a console and a GUI .exe.
   What is still unproved is a desktop: no Windows 10 or 11 machine has run it, and the
   uninstaller has not been exercised anywhere. Both sentences stay on install.html until
   one has. See CHECKS.md for why the CI runner closes the install question and not the
   desktop one.
7. **The changelog entry is generated, not written.** `node scripts/gen-changelog-entry.mjs
   <tree>/CHANGELOG.md` reads the sections out of the tarball's own changelog for every cut newer
   than `site-version.txt`, emits the newest as the release's `<h2>` and each cut that ships inside
   it as an `<h3>`, and appends `scripts/changelog-caveat.html` and the line saying those cuts were
   never published on their own. Insert its output directly above the previous release's `<h2>` in
   `changelog.html`. Hand-writing the entry is what makes a release depend on the version not
   moving; generating it makes a pin change cost nothing.
8. **No number in a changelog entry without a source.** An entry may state a measurement only
   if it names the file it was read from, the way benchmarks.html names its results file. If it
   cannot name one, the number comes out. Nothing checks this and nothing can: a changelog number
   is prose about a measurement nobody kept. Old entries stand as they are; the rule is for the
   next one.
9. **Gate, then push.** `sh scripts/prepublish.sh`. It runs the stamp check, the built-ins
   table check, the claims check, the numbers audit and the setup-payload check. A push
   that fails any of them is a release that would have shipped a disagreement.
10. **Verify the served bytes.** After Pages builds, fetch the setup back off the site and
   compare its sha256 with the record. Leave the previous setup in place: a link in
   someone's hand must not 404.

The rule behind all of it: the setup is not a follow-up. If the archive is not final, the
setup is not built; if the setup is built, it names the archive it came from.

# Deploying a bundle to avelrik-run

The run API line owns the avelrik-run project and the tree that ships from it. The site line
owns avelrik.github.io. The site line deploys avelrik-run only because it holds the Vercel
CLI login, and it deploys that line's bundle, never its own tree. The deploy directory is
`/tmp/pv1337`: `api/index.js` is the Vercel entry, `api/run.cjs` is the run API bundle, and
`vercel.json` carries the rewrite and the function region.

1. Hash the bundle on arrival against the hash the run API line reported. Stop on a
   mismatch. Copy it over `api/run.cjs`, keeping the working bundle beside it as
   `/tmp/run.working-<sha8>.cjs`, then hash `api/run.cjs` again. Stop on a mismatch.
2. Hash `api/run.cjs` in the deploy directory and match it against the last line of
   `runner-versions.log`. If it does not match, the directory holds an artifact production never ran
   and you must not deploy from it: `/tmp/pv1334` was deleted for exactly that on 10 December 2026.
   Then `vercel deploy --prod --yes` from `/tmp/pv1337`. One change per deploy, so a failure has
   one cause and one undo. If it fails, revert in the same run; do not leave a broken deploy
   up.
3. Six checks on the deployed bytes, in this order:
   - **The region.** `curl -D - -o /dev/null https://avelrik-run.vercel.app/health` and read
     the `x-vercel-id` header. Its second segment is the function region and must read
     `fra1`; `iad1` means the region did not travel with this deploy. The region lives in
     `vercel.json`, and the run API line's source tarball carries no `vercel.json` at all, so
     a deploy from a fresh directory silently puts the function back in `iad1` and the only
     symptom is a number getting worse. Re-apply `"regions": ["fra1"]` and redeploy before
     going further.
   - **The store.** `/health` reads `store: neon`, `store_error: null`, the expected version,
     `status: ok`.
   - **A run.** One `POST /run` with `print(1+1)` returns `ok: true`, `recorded: true`,
     stdout `2`.
   - **A save.** One `POST /save` returns `saved: true`, `recorded: true`, and
     `GET /run/<id>?format=json` reads the record back.
   - **The delete trace.** `/users?format=json` carries `last_delete`. On a bundle without
     the trace it is absent or null, and null is correct there. On a bundle with the trace it
     must name a time and counts, and the time must be one you can account for: the store
     production uses already holds delete rows from the checks that ran against it, so a
     fresh-looking null on a trace bundle is a fault, not a clean start. Do not try to make
     it null - removing the row is itself a delete and writes a newer trace in its place.
     `/health` must have no key containing `delete` at all; the trace belongs on `/users`.
   - **The client field.** One `POST /run` carrying `client` and a browser user-agent comes
     back in `/stats?format=json` recent_runs with that value in a `client` field. A call with
     `test: true` is recorded but excluded from recent_runs, so the probe has to look like a
     browser to be visible; it raises `runs_without_page_view_today` by one and is ours.
4. Report the sha deployed, the `x-vercel-id` header verbatim, the store fields, whether
   the run recorded, and whether the client field came back. A successful deploy is not a
   working store. Add the line to `runner-versions.log` with the hash you computed on arrival.

Three rules that came out of 10 December:

- **Never deploy the site line's tree over avelrik-run.** That happened once and cost a
  rollback. The site line's own service is not the one that ships.
- **Never create a page view or a visitor id to prove the page-view counter.** A fabricated
  visitor in the counter used to detect a real stranger destroys the evidence it is meant to
  provide. Verify the handler by reading the shipped code, and say plainly that the counter
  moving is unproven until a real browser proves it.
- **The first `/save` after a deploy is a cold start.** Exclude it from any timing figure,
  and say that it was excluded rather than dropping it quietly.

## 1.3.35 and after

The site does not move its pages or `site-version.txt` to a new version until that version's
bundle is live on avelrik-run and verified by the four checks above. Then the setup, both
hashes, the version, the stamping and the gate go in one pass, as the drill at the top of
this file describes. Three things that must never disagree are the API, the download and the
pages, so they move in one step.

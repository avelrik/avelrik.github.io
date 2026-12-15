# The Vercel entry for the runner service

These three files are the whole of what runs at avelrik-run.vercel.app in front of
the language's own bundle. They are here because they were once deployed from a
directory that gets wiped, and a live public service was being served by files that
existed nowhere else.

## What each file is

- `api/index.js` — the glue. Vercel calls it for every request; it hands the request
  to the bundle's handler and writes the result back. It sets two defaults the host
  needs: `AVELRIK_RUN_MS=30000` (the 30 s wall this function allows instead of the
  shorter one a smaller function had) and `AVELRIK_IMAGE_BYTES=8388608` (the inline
  picture cap, raised from a measured 5.4 MB download rather than a rumoured ceiling).
  It streams bodies out in 64 KiB chunks.
- `vercel.json` — every path is rewritten to `/api/index`, and that function is given
  `maxDuration: 120`.
- `test.mjs` — runs the same handler under Vercel's request shape on port 8788, so a
  bundle can be tried locally before anything is uploaded.

`api/run.cjs` is deliberately not here. It is a build artifact: copy
`runner/avelrik-runner-server.cjs` out of the release tarball for the version being
deployed, and that file is the bundle. Keeping a copy in git would put a stale binary
next to a version number and invite the two to drift.

## The limits guard

`limits-guard.mjs` is the only thing that goes red the day someone removes a limit. It sends
thirteen probes to the live service and asserts the exact refusal each one must get — a request
body over 262144 bytes, a program over 65536 bytes, a canvas over 1600x1600, more than 8 files, a
program that never ends, a file read, an AI host call, and the kill switch refusing a caller with
no token. A generic error does not pass: a 500, a timeout or a different message fails the line
and prints what actually came back, because a guard that accepts any error cannot tell a removed
limit from a broken service.

    node runner-vercel/limits-guard.mjs
    node runner-vercel/limits-guard.mjs --base https://avelrik-run.vercel.app

Node 18 or newer, no dependencies, no secrets, nothing written anywhere. It takes about 35
seconds, because the wall-clock probe waits out the 30 seconds instead of trusting a number.
Exit 0 when every limit refuses what it should; exit 1 naming the lines that did not.

Two things it deliberately does not claim. There is no CPU cap: the wall clock stops a program at
30 seconds, which bounds a program on a 2 GB function but is a different guarantee. And memory is
declared at 1 GB and enforced in the runtime's accounting, but not proved from outside. Do not
upgrade either sentence into a cap that was never measured.

## Where these files came from

Written by the task agent that built the run API, in a sandbox under `/tmp`, and
deployed from there with the Vercel CLI:

    cd <this directory> && vercel deploy --prod --yes

The sandbox expired, and with it the only copy. They were recovered on 10 December
2026 from the uploaded source of the live production deployment, through the Vercel
API:

- project `prj_0mHaGKWxUysG7dHRQdPVcMfiERk1` (`avelrik-run`, node 26.x)
- deployment `dpl_5ctMqrGHQ53ekj73rnS8Bz7zYSDm`
- `GET /v6/deployments/<id>/files` for the tree and each file's `uid`, then
  `GET /v7/deployments/<id>/files/<uid>`, which answers `{"data": "<base64>"}`

The bytes here are those bytes, decoded. Nothing was retyped.

## How to deploy a new bundle

    cp <release>/runner/avelrik-runner-server.cjs api/run.cjs
    node test.mjs                       # expect: vercel-shaped server on 8788
    curl -s localhost:8788/health       # expect the new version string
    vercel deploy --prod --yes

**That procedure does not work with a tarball bundle as it stands, and it fails twice.** Found on
15 December 2026 by running the 1.3.86 bundle through `test.mjs` before deploying it:

1. Every request answers `threw: TypeError: Buffer.concat is not a function`. The bundle installs a
   browser Buffer shim on the global as it loads (`global.Buffer = __Buffer`, an object with `from`
   and `alloc` and no `concat`), so the glue that reads a request body breaks. `api/index.js` now
   keeps the host's own `Buffer` before the require and uses that; without it the deploy answers 500
   to everything.
2. With that fixed, every request answers `threw: TypeError: handler is not a function`. The release
   tree's `runner/avelrik-runner-server.cjs` and `runner/avelrik-runner.mjs` both export exactly
   `{ version, compileToWasm, runAvelrik }`. Neither has a `handler`, and `api/index.js` does
   `require("./run.cjs").handler`. The tarball carries the compiler core; the HTTP layer that answers
   `/run`, `/save`, `/health`, the limits, the store and the kill switch lives only in the deployed
   `api/run.cjs`, which is what SERVICE-CONTRACT.md means when it says the route layer has no source
   in the release tree.

So moving the service to a new release is not a copy: the deployed `api/run.cjs` has to be read
first (through the Vercel API, `GET /v6/deployments/<id>/files`, as was done for the 10 December
recovery) to see whether its core can be swapped in place or the service has to be rebuilt around
the new core. Do that before trusting the four lines above.

Then check the served page, not the local server: `/health` version, the compile
error's program name and line, the runtime error's name and line, and that
`/users`, `/stats`, `/errors`, `/save` and `/download/setup` still answer.

## What this project actually was

The deployment that served this service carried `t.log`, `t.pid` and `test.mjs` in its
source, which is what a scratch directory looks like when it becomes a live public
service. The project is not git-connected, has no build command, no framework preset
and no output directory: a folder was uploaded from `/tmp` and the upload was the
release. Anyone reading this later should not assume the source is in a repo
somewhere, because until 10 December 2026 it was not.

The route layer the service answers with (`/health`, `/users`, `/stats`, `/errors`,
`/save`, `/download/setup`, `/run`, `/compile`) is not in the release tree either. What
it answers is recorded in SERVICE-CONTRACT.md, probed from the live host.

## What a rebuild must not lose

Two environment variables, and nothing else: `BLOB_STORE_ID` and
`BLOB_WEBHOOK_PUBLIC_KEY`, both set for production, preview and development. They
name a Vercel Blob store, which is where saved programs and the download counter
live. Their values are in the Vercel project settings and deliberately not here.
No `AVELRIK_*` variable is set: the defaults in `api/index.js` are the live
configuration.

## The git connection, and the setting that keeps production safe

Not yet connected, as of 10 December 2026. The Vercel API refuses the link with
"To link a GitHub repository, you need to install the GitHub integration first", so the
Vercel GitHub App has to be installed on the account that owns the repository before any
link can exist. That install grants Vercel access to the repositories, so it is the
owner's decision, not a step to click through on the way past.

When it is connected, the production branch must NOT be `main`. The site repository is
pushed to constantly, `svc2/build.sh` cannot run on a Vercel builder yet (it needs a
`compiler-core-<version>.js` that is not in the repo, an esbuild that is not installed,
and it writes its output to a `/tmp` path that exists only on one sandbox), and
`api/run.cjs` is deliberately not in git. A git deploy of `main` would therefore publish
a function that requires a file that is not there, and every request would answer 500.

So: production branch = `vercel-no-deploy`, a name nothing pushes to, which means the
link exists and the history is in the repo while deploys stay CLI uploads. What would
break if someone changed it: the next push to `main` would deploy a runner with no
bundle to production, and the service would answer 500 until the previous deployment was
promoted back. Change it only after a build has produced `api/run.cjs` on a builder and
the acceptance set has passed against a preview.

## A credential that exists on this project: the automation protection bypass

Preview deployments are behind Vercel Authentication and answer 401 to a plain request,
so a preview cannot be checked by anything that is not signed in. The project therefore
has one **Protection Bypass for Automation** secret. It was added by the Vercel CLI as a
side effect of `vercel curl` on 10 December 2026 and is kept deliberately, because
preview acceptance runs will happen again and a bypass that is revoked and re-added
every time ends up pasted somewhere.

What it grants: read access to this project's protected deployments. That means preview
URLs and the per-deployment URLs of production deployments. It does **not** grant
anything on the public service: the project's own domain (`avelrik-run.vercel.app`) is
not behind Vercel Authentication at all, which is why an ordinary request to it works
with no bypass. Protection is set to `all_except_custom_domains`, so the live service is
public by design and this secret adds nothing to it. It is scoped to this project, not to
the account or to other projects.

Where it is used: nowhere automatically. `acceptance.mjs` takes it at run time as
`--bypass <secret>`, or reads `VERCEL_AUTOMATION_BYPASS_SECRET` from the environment, and
adds it to each request as a query parameter. It is not stored in this repository, not in
any commit, and not in `.vercel/project.json`. Use it for an acceptance run against a
preview URL and nothing else.

Where to revoke it: Vercel, project `avelrik-run`, Settings, Deployment Protection,
Protection Bypass for Automation. The CLI can also do it (`vercel project protection`,
which names the project id), and the API is `PATCH /v9/projects/<id>` with
`protectionBypass` emptied. Revoking it breaks nothing except the ability to run
acceptance against a protected preview.

## The dependency that keeps the run links working

The public service is reachable because this project's Vercel Authentication is set to
`all_except_custom_domains`: deployment URLs are protected, the project's own domain
`avelrik-run.vercel.app` is not. The run links on the site point at that domain, so the
whole examples page depends on that setting staying as it is.

Nothing else we run would notice it changing. If protection were set to cover every
domain, the service would still be healthy, a deploy would still be green, and the only
symptom would be a visitor with no account seeing a Vercel login page where a program
should have run. So `acceptance.mjs` makes one unauthenticated request to
`https://avelrik-run.vercel.app/health` with no bypass and no credentials, every run, and
fails if it is not the health payload. That check was proved by pointing it at a
protected preview URL: it answered 302 to `vercel.com/sso-api` and the check failed with
that URL in the message.

## The four-frame check, and what it does and does not prove

`acceptance.mjs` calls `loop-check.mjs` rather than copying it, so this set and the
service's own smoke set cannot drift on what "distinct" means. `loop-check.mjs` is the
single authoritative copy: the four-frame program lives inside it and nowhere else, so
there is no second program file to fall out of step. The check posts that program to
`/run`,
requires `ok: true`, requires exactly four saved files, fetches each `/files/<token>`
link and requires 200, and takes the sha256 of the bytes actually served. It passes only
if there are four distinct hashes. All four frames are 96,233 bytes, so a byte-length
comparison would pass a broken run: the hash of the served bytes is the only thing that
separates them.

`acceptance.mjs` also runs a control: the same program, read out of `loop-check.mjs` and
run with the camera held still (`film_seed(f, 0)` instead of `film_seed(f, i)`), which
must produce four files with **one** distinct hash. The control reads the program from
that file rather than from a copy, and if the substitution ever stops matching it reports
NOT RUN with the reason instead of quietly running the positive program twice. That
branch was proved by breaking the program on purpose, which produced `NOT RUN ... the
control substitution matched nothing` and a positive check that failed with the service's
own `program.avk: line 11: unknown name 'k'`. Without that, a check that counts distinct files cannot tell
"four different frames" from "the file list is wrong". If the control ever shows four
distinct hashes it fails, saying the distinctness measure is not measuring distinctness
and the positive check proves nothing.

Proved to fail as well as pass: with no bypass against a protected preview URL,
`loop-check.mjs` exits 1 and prints `files 0, distinct 0 ... error {"code":"401"}`.

What it establishes, in words that can be defended: the service draws four distinct
frames correctly, while the factory's CLI wasm path was reported to die three quarters
through eight frames, so the fault is more likely in the CLI's wasm host than in the
compiler's wasm output. Four small frames is not eight heavy ones, so this narrows the
search without clearing the compiler at the horse's size.

## The store moved on 13 December 2026, and the counters started again

The deployment that had been live since 10 December wrote its counters, saved programs and
visitor labels to the project's Vercel Blob store. That store is **suspended**: a write answers
`Vercel Blob: This store has been suspended`, because the free plan's advanced-operation quota
(2,000) is over at 2,600. It was found the first time a preview deployment tried to write, not by
reading the dashboard.

The service therefore writes to the database named by `AVELRIK_NEON_URL`, which the project
already had set for production, through a backend in `svc2/store.mjs` that keeps the same
`putText` / `getText` / `putBytes` / `getBytes` / `listText` interface as the Blob one. Its table
is `runner_kv (key text primary key, value text, updated_at timestamptz)`, created on first use,
and binary values are stored as `b64:` plus base64.

**What that means for anyone reading a counter:** `/stats`, `/users` and `/errors` start at zero
from 13 December 2026. Nothing was migrated. An empty `/stats` on this service does not mean the
service was just deployed - it means the store moved. There was no traffic to lose and no public
share link existed yet, so the reset cost nothing, but it is a reset and not a migration, and it
is written here so the next person does not read a zero as a fresh start.

## The kill switch, added 13 December 2026

`POST /control` with the header `x-control-token` and a body `{"off":true,"reason":"..."}` stops
the service; `{"off":false}` starts it again. The flag is a row in the same store
(`control/service-off`), read on every request with a five-second per-instance cache, so stopping
the service is one HTTP call and **not** a deploy. While it is thrown, `/run`, `/compile`, `/save`,
`/files`, `/run/<id>` and `/download/setup` answer `503` with `x-service-off: yes` before any
compile starts, and the worker that is running is terminated, so a job already in flight stops with
"the runner stopped". `/health`, `/stats`, `/users` and `/errors` keep answering, and `/health`
carries `off: {on, reason, since}` so a monitor can see the switch rather than an outage.

The token is the project environment variable `AVELRIK_CONTROL_TOKEN`, and its value is in the
vault, not in this repository.

`GET /dbschema` (same token) lists the tables and columns of the database the service writes to,
with row counts. It exists because the store's shape was not in the repository and had to be seen
rather than guessed.

## How the bundle that is live now was built, 13 December 2026

`runner-vercel/svc2` plus a compiler core built from the **published 1.3.54 Windows setup**:
`7z x AvelrikSetup-1.3.54-c70987f2.exe` gives the release tree (`src/`, `lib/`, `scripts/`), and
`svc2/make-compiler.sh <tree> compiler-core-1.3.54.js` turns it into the compiler bundle the runner
serves. Then `esbuild worker.mjs` -> `worker-src.txt` and `esbuild run.mjs --loader:.txt=text` ->
`dist/run.cjs`, which is copied to `api/run.cjs` and deployed with `vercel deploy --prod`.

The setup ships `lib/` without `lib/models`, so a bundle built this way answers `use models(...)`
from the runner's own `vfs.mjs` rather than from the compiler bundle. If the model catalog ever
needs to be in the bundle itself, build from the release tarball, which has it.


## What the analytics fields mean (13 December 2026)

The store moved to Neon on 13 December 2026 and the earlier rows did not come with
it. Counters begin that day: `per_day` on both endpoints starts at 2026-12-13, and
an empty earlier day means the rows are not in this store, not that nobody came.

Two different facts, kept apart on purpose: a browser loaded a page, and a browser
ran something. A page view needs no compiler; a run needs no page.

`/stats?format=json`

- `page_visitors {today, week, all_time}`: distinct visitor ids that loaded a page.
- `visitors_who_ran {today, week, all_time, runs_today}`: distinct visitor ids whose
  program ran and came back ok, test traffic excluded. The same number is served as
  `real_users`, the name this endpoint used before 13 December. "Real" here means
  "a person whose program ran", nothing more.
- `today.visitors`, `week.visitors`, `all_time.visitors`: the same page-visitor
  counts as `page_visitors`.
- `history_note`: the sentence above, in the payload, so a reader does not need
  this file to know it.

`/users?format=json`

- `all_runs_today`: every run recorded today, ours included.
- `test_runs_today`: the subset that were ours.
- `runs_by_visitors_today`: today's runs that were not ours and not from a labelled
  browser.
- `page_visitors_today`: distinct visitor ids that loaded a page today.
- `visitors_who_ran_today`: distinct visitor ids whose program ran ok today. Same
  number as `real_users_today`.
- `unidentified_visitors_today`: distinct ids active today with no live label.
- `history_note`: the same note as above.

`all_runs_today`, `test_runs_today`, `runs_by_visitors_today` and
`page_visitors_today` only rise during a day. If one falls, rows went missing: that
day is unreadable, not quiet.


## Proving an Android APK installs and launches (13 December 2026)

Four attempts died before the fifth worked, and each failure was a fact about the
runner rather than the apk. In order:

1. ubuntu-latest, api 30 playstore x86_64: the emulator action found no usable
   acceleration, fell back to software, adb never saw a device, and the step ended
   at "Timeout waiting for emulator to boot".
2. ubuntu-latest, api 28 default x86_64 with 1800 s: the same, and the step was
   cancelled at 24 minutes.
3. macos-latest (macos-26-arm64), api 30 arm64-v8a: "QEMU main loop exits
   abnormally with code 1"; the guest never started.
4. ubuntu-24.04, still arm64-v8a: "Avd's CPU Architecture 'arm64' is not supported
   by the QEMU2 emulator on x86_64 host". That one was a mistake in the workflow,
   not the machine.
5. ubuntu-24.04, api 30 google_apis x86_64, with /dev/kvm opened: works.

What made it work: /dev/kvm exists on ubuntu-24.04, but it is root:kvm 660 and the
runner user is not in the kvm group, so the job runs `sudo chmod 666 /dev/kvm`
(these images allow passwordless sudo) before letting the emulator use
acceleration. The guest architecture has to match the host: x86_64 on these
runners, arm64-v8a only on Apple Silicon.

The proof that counts: the job fetches the apk from the public host, hashes it,
installs that copy, launches it, and keeps a screenshot as the `apk-running`
artifact. On 13 December the frame showed the program's own output ("hello from
avelrik android"), mCurrentFocus was com.avelrik.app/android.app.NativeActivity,
and the served apk's sha256
7cb881ec83e0634a004d191446420bb473dd0fc354e25829a7ddfe810965cbee matched the copy
fetched from the public host by hand.

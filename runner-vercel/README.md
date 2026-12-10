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

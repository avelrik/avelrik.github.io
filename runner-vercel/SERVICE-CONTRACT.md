# What the live service answers, recorded by probing it

Probed on 10 December 2026 between 07:50 and 07:51 UTC against
`https://avelrik-run.vercel.app`, which reported `version: 1.3.20`,
`service: avelrik-run`, `service_version: 1.0.0`. Every line below is an observed
response. Bodies are quoted as they came back, trimmed to the fields that matter.

This exists because the route layer that produces these answers has no source in the
release tree. If it is recovered, this is the test it has to pass. If it is not, this
plus `api/index.js` plus the Blob store is what a rebuild has to reproduce.

## The service states its own route list

`GET /nope` answers 404 with:

```
{"error":"no route GET /nope","routes":["POST /run","POST /save","GET /run?code=...","GET /save?code=...","GET /run/<id>","GET /health"]}
```

`/users`, `/stats`, `/errors` and `/download/setup` answer but are not in that list, so
the list is partial. Do not treat it as the contract.

## Routes

### GET /health, 200, application/json, 3159 bytes
```
{"status":"ok","version":"1.3.20","version_from":"compiler bundle (lib/model.avk LIB_VERSION)",
 "canonical":"https://avelrik-run.vercel.app is the Avelrik run API. Any other host claiming to run Avelrik programs is not ours.",
 "service":"avelrik-run","service_version":"1.0.0","avelrik":"1.3.20", ...}
```
Longer than this; the rest is host, compiler and date measurements. A version check
reads `version`.

### GET /users?format=json, 200, 1813 bytes
```
{"generated":"2026-12-10T07:50:55.640Z","day":"2026-12-10","tried_and_failed_today":0,
 "real_users_today":2,"unidentified_today":0,"attributed_team_today":2,
 "attributed_owner_today":0,"marked_stranger_today":0,"customers_today":0,
 "failed_only_today":0,"runs_today":2,...}
```
`attributed_team_today: 2` at probe time, both ours. A stranger appears as
`unidentified_today` or `marked_stranger_today` rising.

### GET /stats?format=json, 200, 12223 bytes
```
{"generated":"2026-12-10T07:51:02.399Z","today":{"pageviews":0,"visitors":0,"downloads":0},
 "week":{"pageviews":1,"visitors":1,"downloads":0},"all_time":{"pageviews":1,"visitors":1,"downloads":0},
 "real_users":{"today":2,"week":7,"all_time":7,"runs_today":2},"pages":{"/download.html":1},"sources":{...}}
```

### GET /errors?format=json, 200, 3016 bytes
```
{"generated":"2026-12-10T07:51:09.401Z","day":"2026-12-10",
 "counts":{"failures_today":11,"people_failures_today":0,"our_failures_today":11},
 "failures":[{"ts":"2026-12-10T07:21:38.973Z","kind":"run","target":"page",
  "visitor":"fp-aa522173d2e3","via":"ip+ua","who":null,"label_expired":false,"ours":true,...}]}
```
`ours` is how the service classifies a failure; `visitor` is a fingerprint, not an IP.

### GET /download/setup, 302, empty body
```
location: https://github.com/avelrik/avelrik.github.io/releases/download/v1.3.9/AvelrikSetup-1.3.9-773d56ad.exe
x-download-logged: yes
```
Nineteen versions old, and it says so. The header shows the download is counted
before the redirect.

### POST /run, 200 for a program that runs
Body `{"code":"fn main() { print(1) }"}`:
```
{"ok":true,"image":null,"stdout":"","error":null,"width":0,"height":0,
 "compile_ms":2,"draw_ms":0,"export_ms":0,"setup_ms":0,"total_ms":3}
```
`stdout` is empty even though the program prints: this is the drawing path.

### GET /run?code=<url-encoded program>, 200, same shape as POST /run

### POST /run, body that is not JSON, 400
```
{"ok":false,"image":null,"stdout":"","error":"the body is not JSON: Unexpected token 'o', \"not json at all\" is not valid JSON","width":0,"height":0,"compile_ms":0}
```

### POST /run with {}, 400
```
{"ok":false,...,"error":"the request needs a JSON body with a string field named code","compile_ms":0}
```

### POST /run with a program that does not compile, status 200 with ok:false
Body `{"code":"print(nope)"}`:
```
{"ok":false,"image":null,"stdout":"","error":"line 1: unknown name 'nope'","width":0,"height":0,"compile_ms":0}
```
Two things to carry forward. A compile failure is a 200, which is wrong and is
asserted anyway: `acceptance.mjs` requires the status to be exactly 200 *and* the body
to say `ok:false`, so that the day someone turns it into a 4xx the check fails and the
contract is updated on purpose instead of being absorbed. A compile failure should be
an error code; this records what it is. And the error carries the line
but not the program name, which is what 1.3.30 changes: the 1.3.30 bundle alone
produces `program.avk: line 1: unknown name 'nope'`. So after a swap the accepted
string is name and line in one string, and this live answer is the before-picture.

### POST /run with a program that fails at run time, status 200 with ok:false
Body `{"code":"let a: [int] = [1, 2, 3]\nprint(str(a[5]))"}`:
```
{"ok":false,"image":null,"stdout":"","error":"runtime error at line 2: index 5 out of range (length 3)","width":0,"height":0,"compile_ms":1,...}
```
Observed on 10 December 2026. This is the important one for the name-and-line question:
the live service already puts a line in a runtime error, and no program name. The name
is absent because the 1.3.20 compiler never emitted a filename, not because the service
drops one: 1.3.31's core does emit it, so the gap closes when the core is swapped and
there is nothing to change in the service layer. Anyone tempted to add a filename in
run.mjs should not, or it will appear twice.
A program that merely indexes past the end without printing does not raise: an earlier
probe, `print(xs[5])` inside a `main`, answered ok:true and tested nothing.

### GET /save with no query, 400
```
{"ok":false,...,"error":"GET needs ?code=<program> (plain or base64url) or ?src=<http(s) URL of a .avk file>","compile_ms":0}
```

### POST /save with {}, 400
```
{"ok":false,...,"error":"the request needs a JSON body with a string field named code","compile_ms":0}
```

## Headers on every response

`cache-control: no-store` everywhere, plus Vercel's `x-vercel-cache` and
`x-vercel-id`. Nothing else was set by the service except `x-download-logged: yes` on
the download redirect.

## Trying to download the deployed bundle through the API

Recorded so nobody spends a third attempt. All against project
`prj_0mHaGKWxUysG7dHRQdPVcMfiERk1`, deployment `dpl_5ctMqrGHQ53ekj73rnS8Bz7zYSDm`.

- `GET /v6/deployments/<id>/files`: 200, tree with a `uid` per file, sizes null.
- `GET /v7/deployments/<id>/files/<uid>` for `src/api/index.js`, `src/vercel.json`,
  `src/test.mjs`, `src/t.log`, `src/t.pid`: 200, `{"data":"<base64>"}`, decoded cleanly.
- Same route for `src/api/run.cjs`, uid `0fd687a5...`: 404,
  `{"error":{"code":"not_found","message":"File not found: 0fd687a5..."}}`.
- Same route for the built function `out/api/index`, uid `team_Ud9vmpJd...`: 404, same shape.
- `GET /v6/deployments/<id>/files/<uid>`: 410 Gone.
- `GET /v6/deployments/<id>/files/src/api/run.cjs`: 404 `{"code":"not_found","message":"Not Found"}`.
- `GET /v7/.../files/<uid>?download=1`, and with `Accept: application/octet-stream`: 404, same.

So the content route serves small text files and 404s both large files. A `run.cjs` of
roughly 4.5 MB and the built function are past whatever that route serves, and no
parameter tried changed it. Untried: the dashboard's own download action, and anything
the CLI offers.

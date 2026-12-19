## 0. The counters read a round trip per record (this commit)

/stats took 85 seconds on a store with under a thousand records and /users returned no bytes
at all in 90. Not a scan and not work: store.mjs listText awaited one get per record, in
series, so every request paid the store's ~90 ms per key, once per record ever written, and
the cost grows with the history forever.

listText now reads in bounded batches of 32 through one path for both backends. Proved without
the real store by counting calls and timing a 20 ms round trip: svc2/test-store-reads.mjs,
600 records 12,078 ms -> 391 ms, 200 records 4,028 -> 143 ms, 100 records 2,013 -> 83 ms, the
same number of gets and the same order in every case. On the real store the timing proof is
the first thing to do after the deploy, with the record count beside it.

Still to come, and it is the real fix rather than this one: a day counters key incremented on
the write path so /stats reads one key, all-time totals behind a periodic roll-up, and /users
paginated with its first page sent as soon as it is built.

# Everything waiting on one deploy

Written 17 December 2026 because four separate changes are sitting behind the same
blocked door - the Vercel credential the vault holds as expired on 2026-12-14 - and the
next person to hold a working token should publish once rather than rediscover what is
queued.

The order below is the order they should ship in. Everything in it is committed and on
main; nothing in it is live.

## 1. The canvas the compiler has had since 1.3.83 (91796ce)

svc2/raster.mjs draws triangle, ellipse, arc, pixel, polygon, translate, rotate, scale,
xform_push, xform_pop and gradient; svc2/gui.mjs routes them; svc2/host.mjs decodes
polygon's array header. Without this every drawing program fails at instantiation
against the deployed 1.3.54 host.

Parity measured against the compiler's own canvas built offscreen from
runtime/windows/gui.c: 4003 of 4096 pixels identical on a scene using all eleven. The 93
differences are one colour, the named green (#00a000 in C, #008000 here).

svc2/test-raster.mjs: 26 checks, all passing.

## 2. The bundle proves its worker and its language (de0d92e, 25a9e9a)

svc2/check-bundle-order.mjs fails a bundle whose embedded worker is not byte-for-byte
worker-src.txt, whose worker-src.txt is older than worker.mjs, or whose embedded
language version disagrees with version.txt. build.sh runs it and refuses to call a
bundle built when it fails. Proved red in all three directions before it was committed.

## 3. /users counts addresses, and names them only to the token (f4380c1)

Every person gets an addresses count. The addresses themselves appear only when the
caller sends the control token as x-avelrik-control with addresses=1.

## 4. The crawler label (this commit)

POST /users/label accepts crawler as a fifth word. A crawler still counts in real_users -
that number means "browsers whose program ran" and deleting people from it silently is
the worse failure - and is excluded from customers, which is the number said out loud. It
is reported on its own as marked_crawler_today so the exclusion is visible rather than a
gap somebody has to notice.

## The blind spot, and why the fix is small

On 17 December a new fingerprint ran three programs in 1.04 seconds and there was no way
to tell one machine from a fleet, because /users did not carry an address. The address
was never missing from the recording: recordRun has stored ip: clientIp(event) on every
run since the store moved to Neon. The report was what was missing.

A public hash would have been worse than nothing. With the salt in a public repository a
hash over the IPv4 space is reversible in seconds, so it would have published the address
while looking private. That is why the list is behind the control token and the count is
not.

Until this deploy the addresses field does not exist at all, so a monitor reading it gets
nothing rather than a misleading 0.

## The moment the credential works

1. svc2/build.sh - it now refuses a wrong-order bundle and a stale language.
2. node svc2/check-bundle-order.mjs --bundle dist/run.cjs - three facts, all green.
3. vercel deploy --prod with the project prj_0mHaGKWxUysG7dHRQdPVcMfiERk1.
4. svc2/test-raster.mjs and svc2/test-people-addresses.mjs locally, then the same program
   through the LIVE path with its PNG in hand before anyone says the runner draws. A
   green deploy is not a picture.
5. POST /users/label with fp-b6ccde1b1b47 and label crawler, for the 17 December
   fingerprint, so the customer count stops carrying it. The judgement is already made
   and reported; the label is what records it.

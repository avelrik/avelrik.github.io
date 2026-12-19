# avelrik-counters

The runner's counters, on Cloudflare Workers.

    https://avelrik-counters.kodeai.workers.dev

`index.mjs` is the whole service. One Durable Object with SQLite holds the
records; every figure in a report is one SQL aggregate over an indexed table, so
the cost of an answer does not grow with the number of records behind it. On the
Vercel function the same reports read one record per round trip: `/stats` took
98.3 seconds on 19 December 2026 for about eleven hundred records, and the same
answer here is 48-61 ms, at 91 records and at 1,100.

Routes are the runner's, unchanged: `/stats`, `/users`, `/errors`, `/health`,
`/pv`, `/record`, `/users/label`, with `?format=json`, `?day=` and `?limit=` as
before. A number read on one host and the same number read on the other are
comparable per event; they are not additive, because the two stores hold
different history. `/stats` says so in `history_note` and `baseline`.

`deploy.sh` uploads it with the Cloudflare token in the vault. The store name is
part of the address of the data: a new name is a clean object, and `/health`
reports it so a writer can prove which object it reached before writing.
A deploy takes a few seconds to reach every edge, and a write in that window
lands on the previous version - which is why `seed.mjs` derives each record's id
from the record itself, so a second run repairs the first instead of doubling
it, and then reads the store back and exits non-zero unless the counts match.

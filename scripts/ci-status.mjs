// ci-status.mjs - what the last CI run on main says, in one line, without a token.
//
// Why this exists: the claims workflow went red on 19 December 2026 when the site
// moved to 1.3.99, and nobody saw it for a day. The run was in the same place every
// other run is, which turned out to be a place nobody looked. This is read by the
// daily limits wake, so the state of the guard is in front of someone every morning
// and a change is reported instead of waiting to be discovered.
//
//   node scripts/ci-status.mjs           one line per workflow for the head of main
//   node scripts/ci-status.mjs --json    the same, as JSON
//
// It reads the public API only: no token, nothing to leak. Unauthenticated calls are
// limited to 60 an hour, which is why this asks for one commit, one run list and the
// jobs of the runs that are not green.
//
// exit 0  every workflow on the head of main is green
// exit 1  at least one is red or still running
// exit 2  the state could not be read (network, rate limit, no runs for this commit)

const REPO = 'avelrik/avelrik.github.io';
const WATCHED = ['claims', 'limits-live'];
const api = (p) => `https://api.github.com/repos/${REPO}${p}`;
const headers = { 'User-Agent': 'avelrik-site-ci-status', Accept: 'application/vnd.github+json' };

async function get(url) {
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`${res.status} from ${url}`);
  return res.json();
}

let head;
let runs;
try {
  head = (await get(api('/commits/main'))).sha;
  runs = (await get(api('/actions/runs?per_page=40'))).workflow_runs;
} catch (e) {
  console.error(`ci-status: cannot read the runs for ${REPO}: ${e.message}`);
  process.exit(2);
}

const forHead = runs.filter((r) => r.head_sha === head);
if (!forHead.length) {
  console.error(`ci-status: no workflow has run for main at ${head.slice(0, 7)} yet`);
  process.exit(2);
}

const seen = new Map();
for (const r of forHead) {
  // A workflow can have several runs on one commit; the newest is the one a person
  // would look at, and it is the one that decides the state.
  if (!seen.has(r.name) || new Date(r.created_at) > new Date(seen.get(r.name).created_at)) seen.set(r.name, r);
}

const out = [];
let red = 0;
let pending = 0;
for (const name of WATCHED) {
  const r = seen.get(name);
  // A workflow whose push filters do not cover this commit legitimately has no run
  // for it, so that is reported and is not a failure.
  if (!r) { out.push({ name, state: 'no run for this commit', step: null }); continue; }
  if (r.status !== 'completed') { out.push({ name, state: r.status, step: null }); pending += 1; continue; }
  if (r.conclusion === 'success') { out.push({ name, state: 'success', step: null }); continue; }
  // The failing step is what a person needs: "failure" alone does not say whether a
  // check compared something and lost, or never got to compare.
  let step = null;
  try {
    const jobs = (await get(api(`/actions/runs/${r.id}/jobs`))).jobs;
    const bad = jobs.flatMap((j) => j.steps || []).find((s) => s.conclusion === 'failure');
    step = bad ? bad.name : null;
  } catch (e) {
    step = `(could not read the steps: ${e.message})`;
  }
  out.push({ name, state: `${r.conclusion}${step ? ' at "' + step + '"' : ''}`, step, run: r.html_url });
  red += 1;
}

if (process.argv.includes('--json')) {
  console.log(JSON.stringify({ head, workflows: out }, null, 2));
} else {
  console.log(`main ${head.slice(0, 7)}  ` + out.map((o) => `${o.name}=${o.state}`).join('  '));
}
process.exit(red ? 1 : pending ? 1 : 0);

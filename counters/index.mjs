// avelrik-counters: the Avelrik runner's counters, on Cloudflare Workers.
//
// WHY THIS EXISTS. On the Vercel function /stats and /users read every record in
// the store one round trip at a time: on 19 December 2026 that was 98.3 seconds
// for a store holding about eleven hundred records, 89 ms a record. Here every
// figure is one SQL aggregate over an indexed table, so the cost of an answer no
// longer grows with the number of records behind it.
//
// WHERE THE RECORDS LIVE. One Durable Object, one SQLite database. A counter has
// to be exact: read-modify-write on a KV key loses an update when two page views
// arrive together, and a lost page view is a wrong number that looks right. The
// object is single-threaded, so an increment cannot race another increment, and
// a read is a local query.
//
// The record shapes and the report keys are the runner's, unchanged. This is a
// port, not a new counters format, so a number read on one host and the same
// number read on the other are comparable.

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "content-type",
  "access-control-allow-methods": "GET, POST, OPTIONS",
  "cache-control": "no-store",
};

const VERSION = "avelrik-counters/1";

// The store on the old host begins here, and a report from either host has to say
// so, or a reader will take "all time" for "since the beginning of the product".
const HISTORY_NOTE =
  "counters begin 2026-12-13: the store moved that day and earlier page views, downloads and runs are not in it. per_day starts there.";

const ENDPOINTS = ["/stats", "/users", "/errors", "/health", "/pv", "/record", "/users/label"];

// What the old host reported at the moment this store was cut over, read from
// its own /stats?format=json at 2026-12-19T13:55:43Z. It is here so the gap
// between the two hosts is explained inside the report and not only in a message:
// the difference is the old host's history before its own recent window, which
// this store cannot read. The two figures count the same events from the cutover
// on, and are not additive: adding them counts those events twice.
const BASELINE = {
  host: "avelrik-run.vercel.app",
  at: "2026-12-19T13:55:43.503Z",
  pageviews: 71,
  page_visitors: 7,
  downloads: 4,
  real_users_all_time: 12,
  test_runs_excluded: 907,
  note: "read from the old host's own report at the cutover; the 21 page views it holds beyond this store's records are older than the window it could hand back",
};

const json = (status, obj) =>
  new Response(JSON.stringify(obj), { status, headers: { ...CORS, "content-type": "application/json; charset=utf-8" } });
const text = (status, body) =>
  new Response(body, { status, headers: { ...CORS, "content-type": "text/plain; charset=utf-8" } });

const dayOf = (iso) => String(iso).slice(0, 10);
const num = (v) => (v === null || v === undefined ? 0 : Number(v));

function uaInfo(ua) {
  const s = String(ua || "");
  const bot = /bot|crawl|spider|slurp|curl|wget|python|httpclient|headless|monitor/i.test(s);
  let os = "unknown";
  if (/Windows NT/.test(s)) os = "Windows";
  else if (/Android/.test(s)) os = "Android";
  else if (/iPhone|iPad|iPod/.test(s)) os = "iOS";
  else if (/Mac OS X/.test(s)) os = "macOS";
  else if (/Linux/.test(s)) os = "Linux";
  const device = bot ? "bot or script" : /Mobile|Android|iPhone/i.test(s) ? "phone" : "computer";
  return { os, device };
}

const hostOf = (ref) => {
  try {
    return ref ? new URL(ref).host : null;
  } catch (e) {
    return null;
  }
};

async function readJson(req) {
  try {
    const b = await req.text();
    if (!b) return {};
    const o = JSON.parse(b);
    return o && typeof o === "object" ? o : {};
  } catch (e) {
    return {};
  }
}

function labelExpiry(rec) {
  if (!rec) return null;
  if (rec.expires_at) return rec.expires_at;
  const at = Date.parse(rec.at || "");
  if (!at) return null;
  const hours = rec.label === "test" ? 24 : 24 * 30;
  return new Date(at + hours * 3600000).toISOString();
}

function liveLabel(labels, visitor) {
  const rec = labels.get(visitor);
  if (!rec) return null;
  const until = labelExpiry(rec);
  if (until && Date.parse(until) < Date.now()) return null;
  return rec;
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS rec (
  id TEXT PRIMARY KEY,
  ts TEXT NOT NULL,
  day TEXT NOT NULL,
  kind TEXT NOT NULL,
  visitor TEXT,
  via TEXT,
  test INTEGER NOT NULL DEFAULT 0,
  ok INTEGER,
  path TEXT,
  file TEXT,
  referrer_host TEXT,
  country TEXT,
  region TEXT,
  city TEXT,
  os TEXT,
  device TEXT,
  total_ms INTEGER,
  error TEXT,
  source TEXT NOT NULL DEFAULT 'api'
);
CREATE INDEX IF NOT EXISTS rec_day ON rec(day);
CREATE INDEX IF NOT EXISTS rec_kind_day ON rec(kind, day);
CREATE INDEX IF NOT EXISTS rec_visitor_day ON rec(visitor, day);
CREATE INDEX IF NOT EXISTS rec_ts ON rec(ts);
CREATE TABLE IF NOT EXISTS label (
  visitor TEXT PRIMARY KEY,
  label TEXT,
  note TEXT,
  at TEXT,
  expires_at TEXT
);
`;

// ---------------------------------------------------------------------------
// The object: every write and every read happens here, in one place.
// ---------------------------------------------------------------------------
export class Counters {
  constructor(state, env) {
    this.state = state;
    this.sql = state.storage.sql;
    state.blockConcurrencyWhile(async () => {
      for (const stmt of SCHEMA.split(";").map((s) => s.trim()).filter(Boolean)) this.sql.exec(stmt);
    });
  }

  rows(q, ...p) {
    return [...this.sql.exec(q, ...p)];
  }

  put(rec) {
    this.sql.exec(
      `INSERT OR REPLACE INTO rec
       (id, ts, day, kind, visitor, via, test, ok, path, file, referrer_host,
        country, region, city, os, device, total_ms, error, source)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      rec.id,
      rec.ts,
      dayOf(rec.ts),
      rec.kind,
      rec.visitor || null,
      rec.via || null,
      rec.test ? 1 : 0,
      rec.ok === undefined || rec.ok === null ? null : rec.ok ? 1 : 0,
      rec.path || null,
      rec.file || null,
      rec.referrer_host || null,
      rec.country || null,
      rec.region || null,
      rec.city || null,
      rec.os || null,
      rec.device || null,
      rec.total_ms === undefined || rec.total_ms === null ? null : Number(rec.total_ms) || 0,
      rec.error ? String(rec.error).slice(0, 500) : null,
      rec.source || "api"
    );
    return { ok: true, id: rec.id };
  }

  stats(now) {
    const today = dayOf(now.toISOString());
    const weekAgo = new Date(Date.parse(now.toISOString()) - 7 * 86400000).toISOString();

    const c = this.rows(
      `SELECT
         SUM(CASE WHEN ts >= ? AND kind='pv' THEN 1 ELSE 0 END) pv_week,
         SUM(CASE WHEN ts >= ? AND kind='dl' THEN 1 ELSE 0 END) dl_week,
         SUM(CASE WHEN day = ? AND kind='pv' THEN 1 ELSE 0 END) pv_today,
         SUM(CASE WHEN day = ? AND kind='dl' THEN 1 ELSE 0 END) dl_today,
         SUM(CASE WHEN kind='pv' THEN 1 ELSE 0 END) pv_all,
         SUM(CASE WHEN kind='dl' THEN 1 ELSE 0 END) dl_all
       FROM rec WHERE test=0`,
      weekAgo, weekAgo, today, today
    )[0] || {};

    const v = this.rows(
      `SELECT
         COUNT(DISTINCT CASE WHEN kind='pv' AND ts >= ? THEN visitor END) pv_vis_week,
         COUNT(DISTINCT CASE WHEN kind='run' AND ok=1 AND ts >= ? THEN visitor END) run_vis_week,
         COUNT(DISTINCT CASE WHEN kind='pv' AND day = ? THEN visitor END) pv_vis_today,
         COUNT(DISTINCT CASE WHEN kind='run' AND ok=1 AND day = ? THEN visitor END) run_vis_today,
         COUNT(DISTINCT CASE WHEN kind='run' AND day = ? THEN visitor END) ran_today,
         SUM(CASE WHEN kind='run' AND day = ? THEN 1 ELSE 0 END) runs_today,
         COUNT(DISTINCT CASE WHEN kind='pv' THEN visitor END) pv_vis_all,
         COUNT(DISTINCT CASE WHEN kind='run' AND ok=1 THEN visitor END) run_vis_all
       FROM rec WHERE test=0`,
      weekAgo, weekAgo, today, today, today, today
    )[0] || {};

    const per_day = {};
    for (const r of this.rows(
      `SELECT day,
         SUM(CASE WHEN kind='pv' THEN 1 ELSE 0 END) views,
         COUNT(DISTINCT CASE WHEN kind='pv' THEN visitor END) visitors,
         SUM(CASE WHEN kind='dl' THEN 1 ELSE 0 END) downloads
       FROM rec WHERE test=0 GROUP BY day ORDER BY day DESC`
    )) per_day[r.day] = { views: num(r.views), visitors: num(r.visitors), downloads: num(r.downloads) };

    const byKey = (q) => Object.fromEntries(this.rows(q).map((r) => [r.k, num(r.n)]));
    const rowToRec = (r) => ({
      ts: r.ts,
      kind: r.kind === "pv" ? "pageview" : r.kind,
      path: r.path,
      file: r.file,
      visitor: r.visitor,
      visitor_source: r.via,
      country: r.country,
      region: r.region,
      city: r.city,
      os: r.os,
      device: r.device,
      referrer_host: r.referrer_host,
      ok: r.ok === null ? null : !!r.ok,
      total_ms: r.total_ms,
      error: r.error,
      test: !!r.test,
    });

    const excl = this.rows(
      `SELECT
         SUM(CASE WHEN kind='pv' AND test=1 THEN 1 ELSE 0 END) pv,
         SUM(CASE WHEN kind='dl' AND test=1 THEN 1 ELSE 0 END) dl,
         SUM(CASE WHEN kind='run' AND test=1 THEN 1 ELSE 0 END) runs
       FROM rec`
    )[0] || {};
    const fail = this.rows(
      `SELECT SUM(CASE WHEN test=1 THEN 1 ELSE 0 END) ours,
              SUM(CASE WHEN test=0 THEN 1 ELSE 0 END) theirs
       FROM rec WHERE kind='run' AND ok=0 AND day=?`, today
    )[0] || {};
    const fev = this.rows(
      `SELECT SUM(CASE WHEN ok=1 THEN 1 ELSE 0 END) served,
              SUM(CASE WHEN ok=0 THEN 1 ELSE 0 END) refused
       FROM rec WHERE kind='fev' AND day=?`, today
    )[0] || {};

    return {
      generated: now.toISOString(),
      host: "avelrik-counters",
      today: { pageviews: num(c.pv_today), visitors: num(v.pv_vis_today), downloads: num(c.dl_today) },
      week: { pageviews: num(c.pv_week), visitors: num(v.pv_vis_week), downloads: num(c.dl_week) },
      all_time: { pageviews: num(c.pv_all), visitors: num(v.pv_vis_all), downloads: num(c.dl_all) },
      real_users: { today: num(v.run_vis_today), week: num(v.run_vis_week), all_time: num(v.run_vis_all), runs_today: num(v.runs_today) },
      visitors_who_ran: { today: num(v.ran_today), week: num(v.run_vis_week), all_time: num(v.run_vis_all), runs_today: num(v.runs_today) },
      page_visitors: { today: num(v.pv_vis_today), week: num(v.pv_vis_week), all_time: num(v.pv_vis_all) },
      per_day,
      countries: byKey(`SELECT COALESCE(country,'unknown') k, COUNT(*) n FROM rec WHERE test=0 AND kind='pv' GROUP BY 1 ORDER BY n DESC`),
      devices: byKey(`SELECT COALESCE(device,'unknown') k, COUNT(*) n FROM rec WHERE test=0 AND kind='pv' GROUP BY 1 ORDER BY n DESC`),
      sources: byKey(`SELECT COALESCE(referrer_host,'direct') k, COUNT(*) n FROM rec WHERE test=0 AND kind='pv' GROUP BY 1 ORDER BY n DESC`),
      systems: byKey(`SELECT COALESCE(os,'unknown') k, COUNT(*) n FROM rec WHERE test=0 AND kind='pv' GROUP BY 1 ORDER BY n DESC`),
      pages: byKey(`SELECT COALESCE(path,'?') k, COUNT(*) n FROM rec WHERE test=0 AND kind='pv' GROUP BY 1 ORDER BY n DESC`),
      downloads_by_country: byKey(`SELECT COALESCE(country,'unknown') k, COUNT(*) n FROM rec WHERE test=0 AND kind='dl' GROUP BY 1 ORDER BY n DESC`),
      downloads_by_file: byKey(`SELECT COALESCE(file,'?') k, COUNT(*) n FROM rec WHERE test=0 AND kind='dl' GROUP BY 1 ORDER BY n DESC`),
      downloads_by_system: byKey(`SELECT COALESCE(os,'unknown') k, COUNT(*) n FROM rec WHERE test=0 AND kind='dl' GROUP BY 1 ORDER BY n DESC`),
      downloads_completed_by_file: byKey(`SELECT COALESCE(file,'?') k, COUNT(*) n FROM rec WHERE test=0 AND kind='dl' AND ok=1 GROUP BY 1 ORDER BY n DESC`),
      recent_views: this.rows(`SELECT * FROM rec WHERE kind='pv' AND test=0 ORDER BY ts DESC LIMIT 50`).map(rowToRec),
      recent_runs: this.rows(`SELECT * FROM rec WHERE kind='run' AND test=0 ORDER BY ts DESC LIMIT 40`).map(rowToRec),
      recent_downloads: this.rows(`SELECT * FROM rec WHERE kind='dl' AND test=0 ORDER BY ts DESC LIMIT 40`).map(rowToRec),
      excluded_test_records: { pageviews: num(excl.pv), downloads: num(excl.dl), runs: num(excl.runs), unmarked_downloads: 0 },
      failures: { today: num(fail.ours) + num(fail.theirs), from_people: num(fail.theirs), from_us: num(fail.ours), detail: "/errors?format=json" },
      files: { served_today: num(fev.served), expired_today: 0, unknown_today: 0, refused_today: num(fev.refused), refused_recent: [] },
      history_note: HISTORY_NOTE,
      baseline: BASELINE,
    };
  }

  users(day) {
    const runsToday = this.rows(
      `SELECT COUNT(*) n, SUM(CASE WHEN test=1 THEN 1 ELSE 0 END) t FROM rec WHERE kind='run' AND day=?`, day
    )[0] || {};
    const todayRows = this.rows(
      `SELECT visitor, COUNT(*) runs, SUM(CASE WHEN ok=1 THEN 1 ELSE 0 END) ok_runs,
              MIN(ts) first, MAX(ts) last, COALESCE(country,'') country, COALESCE(device,'') device,
              COALESCE(os,'') os, COALESCE(via,'') via,
              (SELECT error FROM rec e WHERE e.kind='run' AND e.ok=0 AND e.visitor = rec.visitor AND e.day = rec.day ORDER BY e.ts DESC LIMIT 1) last_error
       FROM rec WHERE kind='run' AND test=0 AND day=? AND visitor IS NOT NULL
       GROUP BY visitor ORDER BY last DESC`, day
    );
    const ever = this.rows(
      `SELECT visitor, COUNT(*) runs, SUM(CASE WHEN ok=1 THEN 1 ELSE 0 END) ok_runs
       FROM rec WHERE kind='run' AND test=0 AND visitor IS NOT NULL GROUP BY visitor`
    );
    const perDayRows = this.rows(
      `SELECT day, COUNT(DISTINCT visitor) real_users, SUM(CASE WHEN ok=1 THEN 1 ELSE 0 END) ok_runs, COUNT(*) runs
       FROM rec WHERE kind='run' AND test=0 AND visitor IS NOT NULL GROUP BY day ORDER BY day DESC`
    );
    const pageVisitors = num((this.rows(
      `SELECT COUNT(DISTINCT visitor) n FROM rec WHERE kind='pv' AND test=0 AND day=? AND visitor IS NOT NULL`, day
    )[0] || {}).n);
    const labels = new Map(this.rows(`SELECT visitor, label, note, at, expires_at FROM label`).map((r) => [r.visitor, r]));

    const tag = (p) => {
      const live = liveLabel(labels, p.visitor);
      const any = labels.get(p.visitor) || null;
      return {
        ...p,
        label: live ? live.label : null,
        label_note: live ? live.note || null : null,
        label_expires: live ? labelExpiry(live) : null,
        label_expired: any && !live ? { label: any.label, at: any.at, expires_at: labelExpiry(any) } : null,
      };
    };
    const shape = (r) => ({
      visitor: r.visitor,
      via: r.via || "?",
      first: r.first,
      last: r.last,
      runs: num(r.runs),
      ok_runs: num(r.ok_runs),
      failed_runs: num(r.runs) - num(r.ok_runs),
      country: r.country || null,
      device: r.device || null,
      os: r.os || null,
      last_error: r.last_error || null,
      addresses: 0,
    });
    const people = todayRows.filter((r) => num(r.ok_runs) > 0).map(shape).map(tag);
    const failedOnly = todayRows.filter((r) => num(r.ok_runs) === 0).map(shape).map(tag);
    const everPeople = ever.filter((r) => num(r.ok_runs) > 0).map((r) => tag({ visitor: r.visitor, runs: num(r.runs), ok_runs: num(r.ok_runs) }));
    const count = (arr, pred) => arr.filter(pred).length;
    const per_day = {};
    for (const r of perDayRows) {
      per_day[r.day] = {
        real_users: num(r.real_users),
        visitors_who_ran: num(r.real_users),
        page_visitors: 0,
        runs: num(r.runs),
        ok_runs: num(r.ok_runs),
        runs_by_visitors: num(r.runs),
      };
    }
    if (per_day[day]) per_day[day].page_visitors = pageVisitors;

    return {
      generated: new Date().toISOString(),
      host: "avelrik-counters",
      day,
      all_runs_today: num(runsToday.n),
      test_runs_today: num(runsToday.t),
      runs_by_visitors_today: num(runsToday.n) - num(runsToday.t),
      page_visitors_today: pageVisitors,
      visitors_who_ran_today: people.length,
      unidentified_visitors_today: count(people, (p) => !p.label),
      history_note: HISTORY_NOTE,
      tried_and_failed_today: failedOnly.filter((p) => !p.label || p.label === "stranger").length,
      tried_and_failed_people: failedOnly.filter((p) => !p.label || p.label === "stranger"),
      real_users_today: people.length,
      unidentified_today: count(people, (p) => !p.label),
      attributed_team_today: count(people, (p) => p.label === "team" || p.label === "test"),
      attributed_owner_today: count(people, (p) => p.label === "owner"),
      marked_stranger_today: count(people, (p) => p.label === "stranger"),
      marked_crawler_today: count(people, (p) => p.label === "crawler"),
      customers_today: count(people, (p) => !p.label || p.label === "stranger"),
      failed_only_today: failedOnly.length,
      runs_today: todayRows.reduce((a, r) => a + num(r.runs), 0),
      ok_runs_today: todayRows.reduce((a, r) => a + num(r.ok_runs), 0),
      real_users_all_time: everPeople.length,
      customers_all_time: count(everPeople, (p) => !p.label || p.label === "stranger"),
      people_today: people,
      failed_only_people_today: failedOnly,
      per_day,
    };
  }

  errors(day, limit) {
    const labels = new Map(this.rows(`SELECT visitor, label, note, at, expires_at FROM label`).map((r) => [r.visitor, r]));
    const ours = (r) => !!r.test || ["owner", "team", "test"].includes((liveLabel(labels, r.visitor) || {}).label || "");
    const failures = this.rows(
      `SELECT * FROM rec WHERE kind='run' AND ok=0 AND day=? ORDER BY ts DESC LIMIT ?`, day, limit
    ).map((r) => ({
      ts: r.ts,
      kind: r.kind,
      target: r.path,
      visitor: r.visitor,
      via: r.via,
      who: (liveLabel(labels, r.visitor) || {}).label || null,
      label_expired: !liveLabel(labels, r.visitor) && !!labels.get(r.visitor),
      ours: ours(r),
      country: r.country,
      device: r.device,
      os: r.os,
      error: r.error,
    }));
    return {
      generated: new Date().toISOString(),
      host: "avelrik-counters",
      day,
      counts: {
        failures_today: failures.length,
        people_failures_today: failures.filter((f) => !f.ours).length,
        our_failures_today: failures.filter((f) => f.ours).length,
      },
      failures,
    };
  }

  async fetch(req) {
    const cmd = await req.json();
    try {
      switch (cmd.op) {
        case "record":
          return Response.json(this.put(cmd.rec));
        case "stats":
          return Response.json(this.stats(new Date(cmd.now)));
        case "users":
          return Response.json(this.users(cmd.day));
        case "errors":
          return Response.json(this.errors(cmd.day, cmd.limit));
        case "label": {
          this.sql.exec(
            `INSERT OR REPLACE INTO label (visitor, label, note, at, expires_at) VALUES (?,?,?,?,?)`,
            cmd.v, cmd.label, cmd.note || null, cmd.at, cmd.expires_at
          );
          return Response.json({ ok: true, visitor: cmd.v, label: cmd.label, note: cmd.note || null, at: cmd.at, expires_at: cmd.expires_at });
        }
        case "health": {
          const rows = this.rows(`SELECT kind, COUNT(*) n, MAX(ts) last FROM rec GROUP BY kind`);
          const records = {};
          for (const r of rows) records[r.kind] = { records: num(r.n), last: r.last };
          return Response.json({ records, total: rows.reduce((a, r) => a + num(r.n), 0) });
        }
        default:
          return Response.json({ error: "unknown op " + cmd.op }, { status: 400 });
      }
    } catch (e) {
      return Response.json({ error: String((e && e.message) || e) }, { status: 500 });
    }
  }
}

// ---------------------------------------------------------------------------
// The HTTP surface: the runner's routes, same names, same query strings.
// ---------------------------------------------------------------------------
function statsText(r) {
  const lines = [
    "Avelrik counters (avelrik-counters), " + r.generated.slice(0, 16).replace("T", " ") + " UTC",
    "",
    "today:   " + r.today.pageviews + " page views from " + r.today.visitors + " visitors, " + r.today.downloads + " downloads",
    "week:    " + r.week.pageviews + " page views from " + r.week.visitors + " visitors, " + r.week.downloads + " downloads",
    "all time: " + r.all_time.pageviews + " page views from " + r.all_time.visitors + " visitors, " + r.all_time.downloads + " downloads",
    "browsers that ran a program: " + r.real_users.today + " today, " + r.real_users.week + " this week, " + r.real_users.all_time + " all time",
    "test records excluded: " + r.excluded_test_records.pageviews + " page views, " + r.excluded_test_records.downloads + " downloads, " + r.excluded_test_records.runs + " runs",
    "",
    "per day: views / visitors / downloads",
  ];
  for (const [d, v] of Object.entries(r.per_day)) lines.push("  " + d + "  " + v.views + " / " + v.visitors + " / " + v.downloads);
  lines.push("", r.history_note);
  lines.push("before the cutover, the old host reported " + r.baseline.pageviews + " page views from " + r.baseline.page_visitors + " visitors, " + r.baseline.downloads + " downloads and " + r.baseline.real_users_all_time + " browsers that ran a program (" + r.baseline.host + ", " + r.baseline.at + "). The two counts are the same events from the cutover on and are not added together.");
  return lines.join("\n") + "\n";
}

function usersText(r) {
  const lines = [
    "Avelrik counters, real users, " + r.generated.slice(0, 16).replace("T", " ") + " UTC",
    "",
    r.day + ": " + r.real_users_today + " browsers ran a program (" + r.ok_runs_today + " successful runs of " + r.runs_today + " total; " + r.test_runs_today + " test runs excluded)",
    "  unattributed: " + r.unidentified_today + "   ours: " + r.attributed_team_today + "   the owner: " + r.attributed_owner_today + "   marked stranger: " + r.marked_stranger_today + "   crawler (not a customer): " + r.marked_crawler_today,
    "all time: " + r.real_users_all_time + " browsers ran a program, " + r.customers_all_time + " of them unattributed or marked stranger",
    "customers today (the number to say out loud): " + r.customers_today,
    r.tried_and_failed_today
      ? "tried and only got errors: " + r.tried_and_failed_today + " (not counted as a customer, and it is the number to look at)"
      : "tried and only got errors: 0",
    "",
    "today, one line per person:" + (r.people_today.length ? "" : " none yet"),
  ];
  for (const p of r.people_today) {
    lines.push(
      "  " + p.visitor + "  via " + p.via + "  " + p.ok_runs + "/" + p.runs + " ok  first " + String(p.first).slice(11, 19) + "  last " + String(p.last).slice(11, 19) + "  " +
      [p.country, p.device, p.os].filter(Boolean).join(" ") + "  [" + (p.label ? p.label + (p.label_note ? ": " + p.label_note : "") : "no attribution") + "]"
    );
  }
  lines.push("", "per day: real users / ok runs / runs");
  for (const [d, v] of Object.entries(r.per_day)) lines.push("  " + d + "  " + v.real_users + " / " + v.ok_runs + " / " + v.runs);
  return lines.join("\n") + "\n";
}

function errorsText(r) {
  const lines = [
    "Avelrik counters, failures, " + r.generated.slice(0, 16).replace("T", " ") + " UTC, " + r.day,
    "",
    "failures today: " + r.counts.failures_today + " (" + r.counts.people_failures_today + " from people, " + r.counts.our_failures_today + " from us)",
    "",
  ];
  if (!r.failures.length) lines.push("none recorded today");
  for (const f of r.failures) {
    lines.push(String(f.ts).slice(11, 19) + "  " + (f.visitor || "?") + "  " + (f.target || f.kind) + "  " + (f.ours ? "ours" : "a person") + (f.who ? " (" + f.who + ")" : ""));
    lines.push("  " + (f.error || "(no error text recorded)"));
  }
  return lines.join("\n") + "\n";
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const p = url.pathname.replace(/\/+$/, "") || "/";
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
    // One object holds the real counters. A second, named "bench", exists so a
    // load test can be loaded and abandoned without a row of it touching a number
    // anybody reads: ?store=bench.
    // The name is part of the address of the data: a new name is a clean object.
    // A new name is a clean object, and the name is reported by /health so a
    // writer can prove which object it reached before it writes. counters-1 was
    // the first store; the seed that followed its deploy wrote into the object
    // the previous script version was still serving, so nine records landed
    // somewhere nobody reads. The store was renamed rather than reconciled:
    // a counters row that is missing is not a row to guess back.
    const which = url.searchParams.get("store") === "bench" ? "bench" : "counters-3";
    const stub = env.COUNTERS.get(env.COUNTERS.idFromName(which));
    const call = (cmd) => stub.fetch("https://counters.internal/", { method: "POST", body: JSON.stringify(cmd) });
    const now = new Date();

    try {
      if (p === "/" || p === "/health") {
        const t0 = Date.now();
        const h = await (await call({ op: "health" })).json();
        return json(200, { ok: !h.error, host: "avelrik-counters", version: VERSION, store: "durable object, sqlite", store_name: which, ms: Date.now() - t0, records: h.records || {}, total_records: h.total || 0, endpoints: ENDPOINTS });
      }

      if (p === "/pv" || p === "/beacon") {
        const body = request.method === "POST" ? await readJson(request) : {};
        const get = (k) => (url.searchParams.get(k) !== null ? url.searchParams.get(k) : body[k] !== undefined ? String(body[k]) : null);
        const ua = request.headers.get("user-agent") || "";
        const cf = request.cf || {};
        const ref = get("r") || request.headers.get("referer") || null;
        const rec = {
          id: "pv:" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10),
          ts: now.toISOString(),
          kind: "pv",
          path: get("p") || "/",
          referrer_host: hostOf(ref) || get("rh") || "direct",
          visitor: get("v") || null,
          via: get("v") ? "client" : "ip+ua",
          country: cf.country || null,
          region: cf.region || null,
          city: cf.city || null,
          ...uaInfo(ua),
          test: get("test") === "1",
          source: "page",
        };
        const r = await (await call({ op: "record", rec })).json();
        if (r.error) return json(500, r);
        return new Response(null, { status: 204, headers: CORS });
      }

      if (p === "/record") {
        const body = request.method === "POST" ? await readJson(request) : {};
        const q = (k) => url.searchParams.get(k);
        const kind = String(body.kind || q("kind") || "").trim();
        if (!["run", "dl", "fev", "pv"].includes(kind)) return json(400, { error: "kind must be one of run, dl, fev, pv" });
        const ua = request.headers.get("user-agent") || "";
        const cf = request.cf || {};
        const rec = {
          id: body.id || "rec:" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10),
          ts: body.ts || now.toISOString(),
          kind,
          visitor: body.visitor || body.v || null,
          via: body.visitor_source || body.via || (body.visitor ? "client" : "ip+ua"),
          ok: kind === "run" ? body.ok === true : kind === "dl" ? body.completed === true : null,
          path: body.path || body.target || null,
          file: body.file || null,
          referrer_host: body.referrer_host || hostOf(body.referrer) || null,
          country: body.country || cf.country || null,
          region: body.region || cf.region || null,
          city: body.city || cf.city || null,
          os: body.os || uaInfo(ua).os,
          device: body.device || uaInfo(ua).device,
          total_ms: body.total_ms,
          error: body.error || null,
          test: body.test === true || body.test === 1 || q("test") === "1",
          source: body.source || "api",
        };
        const r = await (await call({ op: "record", rec })).json();
        if (r.error) return json(500, r);
        return json(200, { ok: true, id: rec.id, kind: rec.kind });
      }

      if (p === "/stats" || p === "/analytics" || p === "/downloads") {
        const r = await (await call({ op: "stats", now: now.toISOString() })).json();
        if (r.error) return json(500, r);
        return url.searchParams.get("format") === "json" ? json(200, r) : text(200, statsText(r));
      }

      if (p === "/users" || p === "/real" || p === "/people") {
        const day = url.searchParams.get("day") || dayOf(now.toISOString());
        const r = await (await call({ op: "users", day })).json();
        if (r.error) return json(500, r);
        return url.searchParams.get("format") === "json" ? json(200, r) : text(200, usersText(r));
      }

      if (p === "/errors" || p === "/fails" || p === "/failures") {
        const day = url.searchParams.get("day") || dayOf(now.toISOString());
        const limit = Math.max(1, Math.min(200, Number(url.searchParams.get("limit") || 50)));
        const r = await (await call({ op: "errors", day, limit })).json();
        if (r.error) return json(500, r);
        return url.searchParams.get("format") === "json" ? json(200, r) : text(200, errorsText(r));
      }

      if (p === "/users/label" || p === "/label") {
        const body = request.method === "POST" ? await readJson(request) : {};
        const v = String(body.v || url.searchParams.get("v") || "").trim();
        const label = String(body.label || url.searchParams.get("as") || url.searchParams.get("label") || "").trim();
        const allowed = ["owner", "team", "test", "stranger", "unknown", "crawler"];
        if (!v) return json(400, { error: "which visitor id?", usage: 'POST /users/label {"v":"<visitor id>","label":"owner|team|test|stranger|unknown|crawler","note":"..."}' });
        if (!allowed.includes(label)) return json(400, { error: "label must be one of " + allowed.join(", ") });
        const hours = Number(body.ttl_hours || url.searchParams.get("ttl_hours") || (label === "test" ? 24 : 24 * 30));
        const rec = {
          visitor: v,
          label,
          note: body.note || null,
          at: now.toISOString(),
          expires_at: new Date(now.getTime() + hours * 3600000).toISOString(),
        };
        const r = await (await call({ op: "label", ...rec })).json();
        if (r.error) return json(500, r);
        return json(200, r);
      }

      return json(404, { error: "no such endpoint", endpoints: ENDPOINTS });
    } catch (e) {
      return json(500, { error: String((e && e.message) || e), host: "avelrik-counters" });
    }
  },
};

/* Small server at Cloudflare (settings: wrangler.jsonc). Cloudflare serves the files of the page by itself; this program
 * answers only these kinds of address:
 *   now/<resort>     the newest status and weather of one resort in one small answer, so that a phone does not have to ask
 *                    4 sources itself. It is read with the page's own program web/direct.js, from the same sources.
 *                    now/<resort>,<resort>,... gives in one answer those that are kept at the moment; the page asks for a missing one
 *                    alone (a free server may ask only 50 questions for one answer, so it cannot read all resorts at once).
 *   relay/<resort>   Eldora, Copper, Aspen Snowmass, Loveland, Snowbird, Alta, Brighton, Snowbasin, Powder Mountain and Sundance do not answer web
 *                    pages of others: their lifts, runs and snow reports, passed on unchanged (of long pages only the part that is needed).
 *   count            counts a visit (web/count.js). It only takes.
 *   report           a problem: an error of the page, or a sentence that somebody wrote (web/report.js). It only takes.
 *   numbers          the visitor numbers and the reports, only for the owner: the question must bring the secret key STATS_KEY, else "Not found".
 *   group            a group of friends who see each other on the map (rules: groups.js, page part: web/friends.js).
 * An answer of now and relay is kept for 2 minutes, so many visitors still mean few questions to the sources. When this server or a
 * source fails, the page asks the sources itself, and else shows its last data with their age. */
import "./web/direct.js";                                              // -> globalThis.Direct
import "./web/report.js";                                              // -> globalThis.Report.clean
import { answer, tidy, due, totals, newCode, cleanCode, cleanLive, RULE, atResort } from "./groups.js";

const BASE = { eldora: "https://api.eldora.com/api/v1/dor/drupal", copper: "https://api.coppercolorado.com/api/v1/dor/drupal", snowbird: "https://api.snowbird.com/api/v1/dor/drupal" };
const LOVELAND = "https://skiloveland.com/trail-lift-report/";
const ASPEN = { snowmass: { Snowmass: null }, aspen: { AspenMountain: "Aspen Mountain", AspenHighlands: "Highlands", Buttermilk: "Buttermilk" } };   // as in resorts.py
const REPORT = {                                                       // resort -> its report (address as in resorts.py), cut to what direct.js reads
  alta: async () => {                                                  // the page holds its data as JSON
    const s = await read("https://www.alta.com/lift-terrain-status", /window\.Alta = {/), a = s.indexOf("window.Alta = ") + 14, d = JSON.parse(s.slice(a, s.indexOf("</script>", a)).trim().replace(/;$/, ""));
    return { lifts: d.liftStatus.lifts, snow: d.conditions };
  },
  brighton: async () => { const d = JSON.parse(await read("https://www.brightonresort.com/api/reportpal?resortName=br&useReportPal=true", /^\s*{/)); return { facilities: { areas: d.facilities.areas }, currentConditions: d.currentConditions, commentsUpdated: d.commentsUpdated }; },
  snowbasin: async () => {
    const s = await read("https://www.snowbasin.com/the-mountain/mountain-report/", /accordion__heading/), a = s.indexOf('mc__num-sm">'), end = s.indexOf("</table>", s.lastIndexOf('class="mc__table '));
    return { page: s.slice(a, end + 8).replace(/<svg[^]*?<\/svg>|\s+(?=\s)/g, "") };
  },
  sundance: async () => {
    const s = await read("https://www.sundanceresort.com/mountain-report/", /id="trails-winter"/), a = s.indexOf("mountain-info__container--conditions"), end = s.indexOf('id="nordic-center"');
    return { page: s.slice(a, end).replace(/<svg[^]*?<\/svg>|\s+(?=\s)/g, "") };
  },
  monarch: async () => {
    const s = await read("https://skimonarch.com/conditions/", /data-label="Trail"/), a = s.lastIndexOf("<thead", s.indexOf("Overnight")), end = s.indexOf("</table>", s.lastIndexOf('data-label="Trail"'));
    return { page: s.slice(a, end + 8).replace(/<(script|style)[^]*?<\/\1>|<img[^>]*>|\s+(?=\s)/g, "").replace(/<svg[^]*?<\/svg>/g, "<svg>") };
  },
  powdermountain: async () => { const d = JSON.parse(await read("https://powdermountain.com/api/conditions", /^\s*{/)); return { sectors: d.status.sectorsData, snow: d.conditions.currentSnow }; },
};
const KEEP = 120, WAIT = 7e3;                                          // seconds; milliseconds

async function read(url, good = /^\s*\[/) {
  const r = await fetch(url, { headers: { "User-Agent": "SkiPrepPage/0.1 (personal use)", Accept: "application/json, text/html" },
    signal: AbortSignal.timeout(WAIT), cf: { cacheEverything: true, cacheTtlByStatus: { "200-299": KEEP, "300-599": 0 } } });
  const text = await r.text();
  if (!r.ok || !good.test(text)) throw new Error(`${new URL(url).host}: answer ${r.status}`);
  return text;
}
// the snow stake cameras that tell the time of their picture only to a server: relay/stake,<resort> -> {"at": time}. The picture itself goes straight to the page
const STAKE = { monarch: "https://webcam.io/webcams/z7Arw9/latest.jpg", copper: "https://img.hdrelay.com/frames/fb469125-f1f3-459f-aeb4-98cb674e395f/default/last.jpg", loveland: "https://cams.skiloveland.com/snowcam/snowcam.jpg",
  snowbird: "https://img.hdrelay.com/frames/8611e276-7ee5-42c0-b8cd-d9e1890e1cd4/default/last.jpg",
  snowbasin: "https://img.hdrelay.com/frames/09f922af-169d-4949-9bb7-295c6a859daa/default/last.jpg", brighton: "https://www.skiutah.com/files/blob/webcam/LBSKmCQHw9GVGF5AcHnE2o" };
async function relay(key) {                                            // -> JSON text, or null when this resort needs no relay
  const cam = key.startsWith("stake,") && STAKE[key.slice(6)];
  if (cam) {
    const r = await fetch(cam, { signal: AbortSignal.timeout(8000) }); r.body?.cancel();
    return JSON.stringify({ at: r.ok ? r.headers.get("last-modified") : null });
  }
  if (key === "loveland") {                                            // the snow report has the date in its heading: "6:00 AM REPORT – December 23 2026"
    const [page, snow] = await Promise.all([read(LOVELAND, /id="tablepress-\d+-name"/), read("https://skiloveland.com/snow-report/", /REPORT/).catch(() => "")]);
    return JSON.stringify({ page, when: /\d+:\d\d [AP]M REPORT[^<]{0,40}/.exec(snow)?.[0] || "" });
  }
  if (Object.hasOwn(REPORT, key)) return JSON.stringify(await REPORT[key]());
  if (ASPEN[key]) {
    const feed = (kind, m, more = "") => read(`https://www.aspensnowmass.com/AspenSnowmass/${kind}/Feed?mountain=${m}${more}`, /^\s*{/);
    const all = await Promise.all(Object.entries(ASPEN[key]).map(async ([m, label]) => {
      const [lifts, runs, snow] = await Promise.all([feed("LiftStatus", m, "&areas=&isSummer=False"), feed("GroomingReport", m), feed("SnowReport", m)]);
      return `{"label":${JSON.stringify(label)},"lifts":${lifts},"runs":${runs},"snow":${snow}}`;
    }));
    return `{"mountains":[${all}]}`;
  }
  const base = BASE[key]; if (!base) return null;
  const [lifts, trails, snow] = await Promise.all([read(`${base}/lifts`), read(`${base}/trails`), read(`${base}/snow-reports`).catch(() => "[]")]);
  return `{"lifts":${lifts},"trails":${trails},"snow":${snow}}`;
}
const get = async (url) => url.endsWith(".ndjson") ? read(url, /^\s*{/) : JSON.parse(await (url.startsWith("relay/") ? relay(url.slice(6)) : read(url, /^\s*[[{]/)));

async function now(key, { url }, env, ctx) {                           // -> JSON text, or null for an unknown resort
  const cache = globalThis.caches?.default, id = new URL(`/now/${key}`, url).href;
  const hit = await cache?.match(id); if (hit) return hit.text();
  const file = await env.ASSETS.fetch(new URL(`/api/live/${key}.json`, url)); if (!file.ok) return null;
  const n = await Direct.news(await file.json(), get), text = JSON.stringify(n);
  if (n.items && n.weather && cache) ctx.waitUntil(cache.put(id, new Response(text, { headers: { "Cache-Control": `max-age=${KEEP}` } })));
  return text;
}

async function ready(keys, { url }) {                                  // -> JSON text { resort: as above, ... }, only what is kept
  const cache = globalThis.caches?.default, list = [...new Set(keys.split(",").filter(Boolean))].slice(0, 40);
  const all = await Promise.all(list.map(async (k) => { const hit = await cache?.match(new URL(`/now/${k}`, url).href); return hit && `"${k}":${await hit.text()}`; }));
  return `{${all.filter(Boolean)}}`;
}

/* Visitor numbers: 3 tables (days, weeks, total) with 1 row per day, per week, and for all time. The page sends yes/no marks;
 * each yes adds 1. Nothing else is kept, so nobody can be recognised.
 * A 4th table, uses (period, what, n), counts what people use: from the page the devices that used a part of it (1 = first time today,
 * 2 = also this week, 3 = also ever), from the groups of friends sums such as the minutes shared (totals in groups.js). */
const RESORTS = ["abasin", "aspen", "beavercreek", "breckenridge", "copper", "crestedbutte", "eldora", "keystone", "loveland", "monarch", "snowmass", "steamboat", "telluride", "vail", "winterpark",
  "alta", "brighton", "deervalley", "parkcity", "powdermountain", "snowbasin", "snowbird", "solitude", "sundance"];
const USES = new Set(["weather", "map", "run", "gps", "stake", "terrain", "share", "friends_see", "friends_in", "friends_app", "setup_see", "setup_connect", "setup_go", "setup_done", "live_go", "live_ok", ...RESORTS.map((k) => `map_${k}`)]);
const periods = () => {                                                // today, this week, all time; Denver time
  const day = new Date().toLocaleDateString("en-CA", { timeZone: "America/Denver" }), mon = new Date(day + "T12:00Z");
  mon.setUTCDate(mon.getUTCDate() - (mon.getUTCDay() + 6) % 7);
  return [day, `from ${mon.toISOString().slice(0, 10)}`, "all time"];
};
const add = (env, rows) => env.VISITS.batch([                          // rows: [period, what, how many]
  env.VISITS.prepare("CREATE TABLE IF NOT EXISTS uses (period TEXT NOT NULL, what TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (period, what)) WITHOUT ROWID"),
  env.VISITS.prepare("INSERT INTO uses SELECT value ->> 0, value ->> 1, value ->> 2 FROM json_each(?) WHERE true ON CONFLICT (period, what) DO UPDATE SET n = n + excluded.n").bind(JSON.stringify(rows))]);
const COLS = ["people", "new_people", "returning_people", "home_screen_app", "newly_saved", "visits"];
async function count(request, env, ctx) {
  const { origin } = new URL(request.url);
  if (request.headers.get("Origin") !== origin) return new Response("Not found", { status: 404 });
  let m; try { m = JSON.parse((await request.text()).slice(0, 1000)); } catch { /* not ours */ }
  if (m?.used && typeof m.used === "object") {
    const all = periods(), rows = Object.entries(m.used).filter(([what, n]) => USES.has(what) && [1, 2, 3].includes(n)).flatMap(([what, n]) => all.slice(0, n).map((p) => [p, what, 1]));
    if (!rows.length) return new Response("Bad request", { status: 400 });
    await add(env, rows); return new Response(null, { status: 204 });
  }
  if (!m || (m.visit !== true && m.saved !== true)) return new Response("Bad request", { status: 400 });
  const [day, week, ever] = periods(), yes = (...v) => v.map((x) => +(x === true)), fresh = m.fresh === true;
  const rows = [["days", day, yes(m.day, fresh, m.day === true && !fresh, m.app_day, m.saved, m.visit)],
    ["weeks", week, yes(m.week, fresh, m.week === true && !fresh, m.app_week, m.saved, m.visit)],
    ["total", ever, yes(m.ever, fresh, m.back, m.app_ever, m.saved, m.visit)]];      // returning here: came on 2 days or more
  await env.VISITS.batch(rows.flatMap(([table, period, n]) => [
    env.VISITS.prepare(`CREATE TABLE IF NOT EXISTS ${table} (period TEXT PRIMARY KEY, ${COLS.map((c) => `${c} INTEGER NOT NULL`).join(", ")})`),
    env.VISITS.prepare(`INSERT INTO ${table} VALUES (?, ${COLS.map(() => "?").join(", ")}) ON CONFLICT (period) DO UPDATE SET ${COLS.map((c) => `${c} = ${c} + excluded.${c}`).join(", ")}`).bind(period, ...n)]));
  ctx.waitUntil?.(forgetOld(env));
  return new Response(null, { status: 204 });
}

/* Reports of problems: 2 tables, deleted after 30 days. errors (day, what, place, part, device, version, n) has one row for equal errors of a day, with their number;
 * notes (at, text, part, device, version) has the sentences that people wrote. Nothing else is kept: no name, address or number of a device. At most 200 rows and
 * 100 notes a day, so nobody can fill the database. The test page has no database: it checks a report and keeps nothing (saved: false). */
const KEPT = 30, FIELDS = { part: new RegExp(`^(start|weather|${RESORTS.join("|")})$`), version: /^(\d{1,3}\.\d{1,4}|test)$/, device: /^[A-Za-z]{2,10}, [A-Za-z ]{2,20}( \d{1,3})?$/ };
const denver = (t) => new Date(t).toLocaleDateString("en-CA", { timeZone: "America/Denver" });
const forgetOld = (env) => { const old = Date.now() - KEPT * 864e5; return Promise.all([["errors", "day", denver(old)], ["notes", "at", new Date(old).toISOString()]].map(async ([table, col, t]) => { try { await env.VISITS.batch([env.VISITS.prepare(`DELETE FROM ${table} WHERE ${col} < ?`).bind(t)]); } catch { /* no table yet */ } })); };
async function report(request, env, ctx) {
  if (request.headers.get("Origin") !== new URL(request.url).origin) return new Response("Not found", { status: 404 });
  let q; try { q = JSON.parse((await request.text()).slice(0, 8000)); } catch { /* not ours */ }
  const field = (o) => Object.entries(FIELDS).map(([k, good]) => (good.test(o?.[k]) ? o[k] : "?")), sql = [];
  if (typeof q?.note === "string" && q.note.trim()) {
    sql.push(["CREATE TABLE IF NOT EXISTS notes (at TEXT NOT NULL, text TEXT NOT NULL, part TEXT NOT NULL, version TEXT NOT NULL, device TEXT NOT NULL)"],
      ["INSERT INTO notes SELECT ?, ?, ?, ?, ? WHERE (SELECT count(*) FROM notes WHERE at >= ?) < 100", new Date().toISOString().slice(0, 16) + "Z", q.note.trim().slice(0, 500), ...field(q), new Date(Date.now() - 864e5).toISOString()]);
  } else if (Array.isArray(q?.errors)) {
    const day = denver(Date.now()), list = q.errors.slice(0, 10).map((e) => [Report.clean(e?.what), /^([\w-]+\.(js|html):\d{1,6}|memory\?)$/.test(e?.place) ? e.place : "", ...field(e)]).filter(([what]) => what);
    if (list.length) sql.push(["CREATE TABLE IF NOT EXISTS errors (day TEXT NOT NULL, what TEXT NOT NULL, place TEXT NOT NULL, part TEXT NOT NULL, version TEXT NOT NULL, device TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (day, what, place, part, version, device)) WITHOUT ROWID"],
      ...list.map((e) => ["INSERT INTO errors SELECT ?, ?, ?, ?, ?, ?, 1 WHERE (SELECT count(*) FROM errors WHERE day = ?) < 200 ON CONFLICT (day, what, place, part, version, device) DO UPDATE SET n = n + 1", day, ...e, day]));
  }
  if (!sql.length) return new Response("Bad request", { status: 400 });
  if (env.VISITS) { await env.VISITS.batch(sql.map(([s, ...v]) => (v.length ? env.VISITS.prepare(s).bind(...v) : env.VISITS.prepare(s)))); ctx.waitUntil?.(forgetOld(env)); }
  return Response.json({ saved: !!env.VISITS });
}

/* The owner's own page (a file on the owner's computer) sends the key in the body, so it is in no address and no log. The key is a
 * secret in the Cloudflare settings of this server; without one there, nobody gets an answer. */
/* The real load: what Cloudflare itself counted for this account (public page and test page together, as for its free limits), for each of the last 14 days (UTC). It needs two
 * secrets: CF_ACCOUNT (the account number) and CF_TOKEN (a key that may only read "Account Analytics"). rows = saved rows; a failure there does not hide the rest */
async function load(env) {
  if (!env.CF_ACCOUNT || !env.CF_TOKEN) return { off: true };
  const day = (back) => new Date(Date.now() - back * 864e5).toISOString().slice(0, 10), days = {};
  const get = async (parts) => {
    const week = (name, from, to) => parts.map(([k, set, sum]) => `${name}_${k}: ${set}(limit: 1000, filter: {date_geq: "${day(from)}", date_leq: "${day(to)}"}) { sum { ${sum} } dimensions { date } }`).join(" ");
    const r = await fetch("https://api.cloudflare.com/client/v4/graphql", { method: "POST", signal: AbortSignal.timeout(8e3), headers: { Authorization: `Bearer ${env.CF_TOKEN}`, "Content-Type": "application/json" },
      body: JSON.stringify({ query: `query ($a: string!) { viewer { accounts(filter: {accountTag: $a}) { ${week("w1", 13, 7)} ${week("w2", 6, 0)} } } }`, variables: { a: env.CF_ACCOUNT } }) });
    const d = await r.json(), all = d.data?.viewer?.accounts?.[0]; if (d.errors?.length || !all) throw new Error(d.errors?.[0]?.message || "no such account");
    for (const [name, list] of Object.entries(all)) for (const x of list) { const o = days[x.dimensions.date] ||= {}, k = name.slice(3); o[k] = (o[k] || 0) + Object.values(x.sum)[0]; }
  };
  const [main, more] = await Promise.allSettled([get([["requests", "workersInvocationsAdaptive", "requests"], ["stores", "durableObjectsInvocationsAdaptiveGroups", "requests"]]), get([["rows", "durableObjectsPeriodicGroups", "rowsWritten"]])]);
  const say = (x) => x.reason && String(x.reason.message).slice(0, 200);
  return { days, error: say(main), rowsError: say(more) };
}
async function numbers(request, env) {
  const open = { "Access-Control-Allow-Origin": "*", "Cache-Control": "no-store" };       // a file has no address of its own; the key is the lock
  const hash = async (t) => new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t))).join();
  const key = env.STATS_KEY || "", given = (await request.text()).slice(0, 200);
  if (key.length < 20 || await hash(given) !== await hash(key)) return new Response("Not found", { status: 404, headers: open });
  const read = (sql) => env.VISITS.prepare(sql).all().then((r) => r.results, (e) => { if (/no such table/.test(e.message)) return []; throw e; });
  const all = (table) => read(`SELECT * FROM ${table} ORDER BY period DESC LIMIT 400`);
  const [days, weeks, total, uses, errors, notes, real] = await Promise.all([all("days"), all("weeks"), all("total"), read("SELECT * FROM uses ORDER BY period DESC LIMIT 8000"), read("SELECT * FROM errors ORDER BY day DESC LIMIT 3000"), read("SELECT * FROM notes ORDER BY at DESC LIMIT 500"), load(env)]);      // words ("from", "all time") come before days, so only old days can be cut off
  return Response.json({ today: new Date().toLocaleDateString("en-CA", { timeZone: "America/Denver" }), days, weeks, total: total[0] || null, uses, errors, notes, load: real }, { headers: open });
}

/* POST /live: the helper app Traccar Client sends one position of a phone that is locked. It knows only its own secret ("id"), not the group.
 * So the phone has a page in an address book (class Phone): secret -> code of today's group. The code stays in the cache for an hour, to ask
 * the book less often; when the group does not know the phone, the book is asked again. A phone without a group (forgotten after 5 PM, when
 * all groups end) is remembered for 5 minutes (1 minute when the server can tell it to stop): until then its positions cost one question each and nothing more. The speed tells how far the
 * dot moves on until the next position; height and battery are dropped here. The answer is always "OK", also when there is no group: the app would try again for nothing.
 *
 * The other way round, the server can tell a phone: "send your position now" or "stop". The app takes such messages only through the message
 * service of its maker (traccar.org), with the owner's key: the secret TRACCAR_KEY in the Cloudflare settings. Without the key nothing is
 * sent or kept, and people stop the app with the button on the page. The service learns the phone's message address and the command, nothing else. */
const TELL = "https://www.traccar.org/push/", AGAIN = 900e3, SURE = 150e3, SEEN = 1200e3, TOKEN = 30 * 24 * 3600e3;
async function message(env, token, command) {                          // -> "ok", "gone" (the app is not there any more) or "bad"
  try {
    const r = await fetch(TELL, { method: "POST", headers: { Authorization: `key=${env.TRACCAR_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ type: "client", registration_ids: [token], data: { command, deviceId: "skier" } }), signal: AbortSignal.timeout(8e3) });
    if (!r.ok) throw new Error(`answer ${r.status}`);
    const bad = (await r.json()).responses?.find((x) => !x.success); if (!bad) return "ok";
    const why = JSON.stringify(bad.error || ""); console.error("message", why.replaceAll(token, "…").slice(0, 200));       // the owner finds this line in Cloudflare's log
    return /not.?registered|not found/i.test(why) ? "gone" : "bad";
  } catch (e) { console.error("message", e.message); return "bad"; }
}
const book = (env, live) => (what, body) => env.PHONES.get(env.PHONES.idFromName(live)).fetch(`https://phone/${what}`, { method: "POST", body });
const NOBODY = "-", FAST = 13.4;                                       // 13.4 m/s = 30 mph
async function live(request, env, ctx) {
  const ok = new Response("OK"), q = new URLSearchParams((await request.text()).slice(0, 2000)), num = (k, or) => (q.get(k) ? Number(q.get(k)) : or);
  const id = cleanLive(q.get("id")), token = q.get("notificationToken"), late = Date.now() - num("timestamp", NaN) * 1000;
  const pos = { lat: num("lat"), lon: num("lon"), acc: num("accuracy", 50), v: num("speed", -1) * .5144, h: num("bearing", -1), age: late > 180e3 ? late : 0 };       // the clock of the phone may be wrong by a minute or two
  if (id && token && env.TRACCAR_KEY && /^[\w:-]{20,400}$/.test(token)) { await book(env, id)("token", token); return ok; }
  if (!id || !Number.isFinite(pos.lat) || !Number.isFinite(pos.lon)) return ok;
  const cache = globalThis.caches?.default, at = new URL(`/live/${id}`, request.url).href;
  const tell = async (code) => (await env.GROUPS.get(env.GROUPS.idFromName(code)).fetch("https://group/", { method: "POST", body: JSON.stringify({ q: { do: "live", live: id, pos }, code }) })).ok;
  const kept = await (await cache?.match(at))?.text();
  /* A speed limit for the app. It sends every 100 m: a skier every 8 s or slower, a car every 4 s. It has no setting for "at most every 8 s", but it sends only one position at a
   * time, so a late answer is the same. Faster than 30 mph: at a resort one in 8 s, on the road one in 30 s, without a group (gone home, forgotten) one in 45 s. Nobody slower waits */
  const hold = (s) => pos.v > FAST && new Promise((r) => { setTimeout(r, s * 1e3); }), shown = () => hold(atResort(pos) ? 8 : 30);
  if (kept === NOBODY) { await hold(45); return ok; }
  if (kept && await tell(kept)) { await shown(); return ok; }
  const code = await (await book(env, id)("where")).text(), good = code && code !== kept && await tell(code);
  const know = async (what, s) => cache?.put(at, new Response(what, { headers: { "Cache-Control": `max-age=${s}` } }));
  if (good) ctx.waitUntil(know(code, 3600));
  /* Group over, left, or gone home, and the app still sends: tell it to stop, and look again after a minute if that worked. Nobody can tell a phone without a message address: every 5 minutes is enough */
  else ctx.waitUntil(Promise.all([know(NOBODY, 60), book(env, id)("stop")]).then(async ([, r]) => { if (await r.text() !== "yes") await know(NOBODY, 300); }));
  await (good ? shown() : hold(45));
  return ok;
}
/* Kept: code (today's group), token (the phone's message address, deleted 30 days after the last group), told (when we said stop), still (it sent on after the last time we said it), late (the same at any time in this group), none (no message address, so nobody could tell it) */
export class Phone {
  constructor(ctx, env) { this.store = ctx.storage; this.ctx = ctx; this.env = env; }
  async fetch(request) {
    const what = new URL(request.url).pathname, old = await this.store.get("code"), text = await request.text(), [code, ends, again] = text.split(" "), yes = (x) => new Response(x ? "yes" : "");
    if (what === "/where") return new Response(old || "");
    if (what === "/token") { if (text !== await this.store.get("token")) { this.note("stop_addr"); await this.store.put("token", text); if (!old) await this.store.setAlarm(Date.now() + TOKEN); } return yes(true); }
    if (what === "/in") {
      if (code !== old || again) { await this.store.delete(["told", "check", "still", "late", "none"]); await this.store.put("code", code); await this.store.setAlarm(+ends); }
      return yes(this.env.TRACCAR_KEY && await this.store.get("token"));      // yes: this phone can be stopped from here
    }
    if (what === "/out" && code === old) return yes(await this.end());
    if (what === "/ask") { const token = await this.store.get("token"); return yes(token && this.env.TRACCAR_KEY && await message(this.env, token, "positionSingle") === "ok"); }
    if (what === "/stop") {                                            // a position came, and the phone is in no group. The answer "yes": look again in a minute (it can be told, or a check runs)
      if (old) await this.none();
      const from = await this.from(), still = await this.store.get("still"), now = Date.now();
      if (!from) await this.check(now); else if (now - from > 60e3 && !(now - still < SEEN)) await this.store.put("still", now);
      if (await this.store.get("told") && now - from > 60e3 && !await this.store.get("late")) { await this.store.put("late", true); this.note("stop_late"); }
      await this.stop(); return yes(this.env.TRACCAR_KEY && await this.store.get("token") || now - from < 2 * SURE);
    }
    /* Is the app really off? A message that was sent proves nothing, and many phones cannot be told at all, or somebody turned it off by hand. An app that is on sends at least once a minute, so after
     * SURE without a position it is off. "wait 90000" = ask again then. still = the time of a position that came later than a minute after the message, or after the last question.
     * The page asks only when the person is not live any more. So who was not told yet (the page saw first that somebody left the resort) is told now */
    if (what === "/stopped") {
      if (!await this.store.get("told")) await this.stop();
      const from = await this.from(), still = await this.store.get("still"), now = Date.now(), left = from + SURE - now;
      if (still && now - still > 1.5 * SEEN) return yes(true);         // it did send on, but nothing came for half an hour
      if (still || !from) { await this.check(now); return still ? yes(false) : new Response(`wait ${SURE}`); }       // on. The next question starts from now, so it sees when somebody turns the app off
      return left > 0 ? new Response(`wait ${left}`) : yes(true);
    }
    return yes(false);
  }
  /* The owner's numbers, each phone once in each group: told to stop (stop_told), sent on more than a minute after that (stop_late), or no message address, so nobody could tell it (stop_none).
   * stop_addr: new addresses that came; stop_gone, stop_bad: messages that the service refused (the phone does not know the app any more; any other reason) */
  note(what) { if (this.env.VISITS) this.ctx.waitUntil(add(this.env, periods().map((p) => [p, what, 1])).catch((e) => console.error("count", e.message))); }
  async from() { return Math.max(await this.store.get("told") || 0, await this.store.get("check") || 0); }       // the last message or question: from here on the app should be silent
  async check(now) { await this.store.put("check", now); await this.store.delete("still"); if (await this.store.getAlarm() == null) await this.store.setAlarm(now + 864e5); }
  async none() { if (this.env.TRACCAR_KEY && !await this.store.get("token") && !await this.store.get("none")) { await this.store.put("none", true); this.note("stop_none"); } }
  async stop() {                                                       // at most every 15 minutes -> told?
    const token = await this.store.get("token"), told = await this.store.get("told"), now = Date.now(); if (!token || !this.env.TRACCAR_KEY) return false;
    if (told && now - told < AGAIN) return false;
    const r = await message(this.env, token, "positionStop"); if (r !== "ok") this.note(`stop_${r}`); if (r === "gone") await this.store.delete("token");
    if (r === "ok") { if (!told) this.note("stop_told"); await this.store.put("told", now); await this.store.delete("still"); }
    return r === "ok";
  }
  async end() {                                                        // the group is over for this phone
    await this.none(); await this.store.delete("code"); await this.store.deleteAlarm(); const told = await this.stop();
    if (await this.store.get("token")) await this.store.setAlarm(Date.now() + TOKEN); else await this.store.deleteAll();
    return told;
  }
  async alarm() { if (await this.store.get("code")) await this.end(); else await this.store.deleteAll(); }
}

/* A group of friends. Cloudflare keeps one small object with its own storage for each group ("Durable Object"); its name is the code.
 * The code, the key and the position come in the body, so they are in no address and no log. */
async function group(request, env) {
  if (request.headers.get("Origin") !== new URL(request.url).origin) return new Response("Not found", { status: 404 });
  const no = (status, why) => Response.json({ why }, { status });
  let q; try { q = JSON.parse((await request.text()).slice(0, 1000)); } catch { /* not ours */ }
  if (!q || typeof q !== "object") return no(400, "bad");
  if (q.do === "live") return no(400, "bad");                          // only through /live
  let came = false; const ask = async (code) => {
    const r = await env.GROUPS.get(env.GROUPS.idFromName(code)).fetch("https://group/", { method: "POST", body: JSON.stringify({ q, code }) }); came = r.headers.has("New");
    if (!r.ok || !cleanLive(q.live)) return r;                         // the page sends it once in each group
    const end = q.do === "leave";
    const d = await r.json(), yes = await (await book(env, q.live)(end ? "out" : "in", end ? code : `${code} ${Date.now() + d.left}${q.do === "again" ? " again" : ""}`)).text() === "yes";
    await globalThis.caches?.default?.delete(new URL(`/live/${q.live}`, request.url).href);
    return Response.json({ ...d, [end ? "stopped" : "remote"]: yes, ...(!end && env.TRACCAR_KEY && { can: true }) }, { headers: { "Cache-Control": "no-store" } });
  };
  if (q.do === "stopped") {                                            // the page asks after the end of a group; wait: not sure yet, ask again after so many ms
    const said = cleanLive(q.live) ? await (await book(env, q.live)("stopped")).text() : ""; await globalThis.caches?.default?.delete(new URL(`/live/${q.live}`, request.url).href);       // so the next position comes to the book, not in 5 minutes
    const wait = +said.match(/^wait (\d+)/)?.[1];
    return Response.json({ stopped: said === "yes", ...(wait && { wait }) }, { headers: { "Cache-Control": "no-store" } });
  }
  const make = q.do === "create", code = make ? null : cleanCode(q.code); if (!make && !code) return no(404, "gone");
  if (!make && q.do !== "join") return ask(code);                      // only a person of the group gets an answer
  const ip = request.headers.get("CF-Connecting-IP") || "", net = ip.includes(":") ? ip.split(":").slice(0, 4).join(":") : ip;      // one home or phone has many IPv6 addresses
  const door = (name, what) => env.DOORS.get(env.DOORS.idFromName(name)).fetch(`https://door/${what}`, { method: "POST" });
  if (!make && !(await door(net, "knock")).ok) return no(429, "wait");
  /* a place for today, first from this connection, then on the whole page; it goes back when nobody new came (wrong code, or a person who was in the group already) */
  const max = (rule) => `in?max=${make ? rule.new : rule.join}`, back = (...names) => Promise.all(names.map((n) => door(n, "back"))), right = () => make || door(net, "right");
  if (!(await door(net, max(RULE.net))).ok) { await right(); return no(429, "many"); }
  if (!(await door("today", max(RULE.today))).ok) { await back(net); await right(); console.error("group: all places of today are taken"); return no(429, "busy"); }       // the owner finds this line in Cloudflare's log
  let r; try {
    if (make) for (let i = 0; i < 5; i++) { r = await ask(newCode()); if (r.status !== 409) break; }        // 409: this code is in use
    else { r = await ask(code); if (r.status !== 404) await right(); }
  } finally { if (!came) await back(net, "today"); }
  return make && r.status === 409 ? no(503, "net") : r;
}
export class Group {
  constructor(ctx, env) { this.store = ctx.storage; this.ctx = ctx; this.env = env; }
  async fetch(request) {
    const { q, code } = await request.json(), old = await this.store.get("group"), was = JSON.stringify(old), next = old?.next ?? 1;
    const r = answer(old || null, q, Date.now(), code);
    this.count(was && JSON.parse(was), r.group);
    if (JSON.stringify(r.group ?? undefined) !== was) await this.keep(r.group);
    if (this.env.TRACCAR_KEY) for (const id of r.ask || []) this.ctx.waitUntil(book(this.env, id)("ask"));
    return Response.json(r.reply, { status: r.status, headers: { "Cache-Control": "no-store", ...(r.group?.next > next && { New: "1" }) } });       // New: one more person
  }
  /* The owner's numbers: written when somebody joins and when the group ends, so a group costs only a few rows. told = what is written already */
  count(old, group) {
    if (!this.env.VISITS) return;                                      // the test page
    const diff = (g) => { const t = totals(g), d = Object.entries(t).map(([k, n]) => [k, n - (g.told?.[k] || 0)]).filter(([, n]) => n > 0); return [t, d]; }, all = [];
    if (old && old.made !== group?.made) all.push(...diff(old)[1]);       // it is over
    if (group && group.next !== (group.told?.group_people ?? 0) + 1) { const [t, d] = diff(group); group.told = t; all.push(...d); }
    if (all.length) this.ctx.waitUntil(add(this.env, periods().flatMap((p) => all.map(([k, n]) => [p, k, n]))).catch((e) => console.error("count", e.message)));
  }
  async keep(group) {
    if (!group) { await this.store.deleteAlarm(); return this.store.deleteAll(); }
    await this.store.put("group", group);
    const set = await this.store.getAlarm(), next = due(group);
    if (set == null || set > next) await this.store.setAlarm(next);
  }
  async alarm() {                                                      // deletes old positions and the group on time, also when nobody asks any more
    const old = await this.store.get("group"), group = tidy(old && structuredClone(old), Date.now());
    if (!group) this.count(old, null);
    await this.keep(group);
    if (group) await this.store.setAlarm(due(group));
  }
}

/* Counts, and forgets by itself. For one internet connection: wrong codes in an hour (20, so nobody can try all codes; a right one is not counted) and the people
 * who started to share from it today. The one with the name "today" counts these people for the whole page. How many are allowed: RULE.today and RULE.net in groups.js */
export class Door {
  constructor(ctx) { this.store = ctx.storage; }
  async add(what, by, max, end) {                                      // -> false: too many
    const old = await this.store.get(what), x = old?.end > Date.now() ? old : { n: 0, end };
    x.n += by; if (by > 0 && x.n > max) return false;
    if (x.n > 0) await this.store.put(what, x); else await this.store.delete(what);
    await this.forget(); return true;
  }
  async forget() {
    let next = Infinity;
    for (const k of ["wrong", "people"]) { const x = await this.store.get(k); if (x?.end > Date.now()) next = Math.min(next, x.end); else if (x) await this.store.delete(k); }
    if (next === Infinity) { await this.store.deleteAlarm(); await this.store.deleteAll(); } else if (await this.store.getAlarm() !== next) await this.store.setAlarm(next);
  }
  async fetch(request) {
    const u = new URL(request.url), hour = Date.now() + 3600e3, night = (Math.floor(Date.now() / 864e5) + 1) * 864e5;
    const ok = await { "/knock": () => this.add("wrong", 1, 20, hour), "/right": () => this.add("wrong", -1),
      "/in": () => this.add("people", 1, +u.searchParams.get("max"), night), "/back": () => this.add("people", -1) }[u.pathname]();
    return new Response(null, { status: ok ? 204 : 429 });
  }
  async alarm() { await this.forget(); }
}

export default {
  async fetch(request, env, ctx) {
    if (request.method === "POST" && new URL(request.url).pathname === "/group")
      return group(request, env).catch((e) => { console.error("group", e.name); return Response.json({ why: "net" }, { status: 503 }); });      // never the question itself
    if (request.method === "POST" && new URL(request.url).pathname === "/live")
      return live(request, env, ctx).catch((e) => { console.error("live", e.name); return new Response("Failed", { status: 503 }); });
    if (request.method === "POST" && new URL(request.url).pathname === "/count")
      return count(request, env, ctx).catch((e) => { console.error("count", e.message); return new Response("Not counted", { status: 503 }); });
    if (request.method === "POST" && new URL(request.url).pathname === "/report")
      return report(request, env, ctx).catch((e) => { console.error("report", e.message); return new Response("Not saved", { status: 503 }); });
    if (request.method === "POST" && new URL(request.url).pathname === "/numbers")
      return numbers(request, env).catch((e) => { console.error("numbers", e.message); return new Response("Failed", { status: 503, headers: { "Access-Control-Allow-Origin": "*" } }); });
    const [, kind, key] = new URL(request.url).pathname.match(/^\/(relay|now)\/([a-z,]{1,300})$/) || [];
    try {
      const text = request.method !== "GET" ? null : kind === "now" ? await (key.includes(",") ? ready(key, request) : now(key, request, env, ctx)) : kind ? await relay(key) : null;
      if (text == null) return new Response("Not found", { status: 404 });
      return new Response(text, { headers: { "Content-Type": "application/json", "Cache-Control": "no-cache" } });
    } catch (e) {
      console.error(kind, key, e.message);
      return new Response("The source did not answer", { status: 502 });
    }
  },
};

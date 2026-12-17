/* Small server at Cloudflare (settings: wrangler.jsonc). Cloudflare serves the files of the page by itself; this program
 * answers only five kinds of address:
 *   now/<resort>     the newest status and weather of one resort in one small answer, so that a phone does not have to ask
 *                    4 sources itself. It is read with the page's own program web/direct.js, from the same sources.
 *                    now/<resort>,<resort>,... gives in one answer those that are kept at the moment; the page asks for a missing one
 *                    alone (a free server may ask only 50 questions for one answer, so it cannot read all resorts at once).
 *   relay/<resort>   Eldora, Copper, Aspen Snowmass and Loveland do not answer web pages of others: their lifts, runs and
 *                    snow reports (Loveland: its public report page), passed on unchanged.
 *   count            counts a visit (web/count.js). It only takes.
 *   numbers          the visitor numbers, only for the owner: the question must bring the secret key STATS_KEY, else "Not found".
 *   group            a group of friends who see each other on the map (rules: groups.js, page part: web/friends.js).
 * An answer of now and relay is kept for 2 minutes, so many visitors still mean few questions to the sources. When this server or a
 * source fails, the page asks the sources itself, and else shows its last data with their age. */
import "./web/direct.js";                                              // -> globalThis.Direct
import { answer, tidy, due, newCode, cleanCode, cleanLive } from "./groups.js";

const BASE = { eldora: "https://api.eldora.com/api/v1/dor/drupal", copper: "https://api.coppercolorado.com/api/v1/dor/drupal" };
const LOVELAND = "https://skiloveland.com/trail-lift-report/";
const ASPEN = { snowmass: { Snowmass: null }, aspen: { AspenMountain: "Aspen Mountain", AspenHighlands: "Highlands", Buttermilk: "Buttermilk" } };   // as in resorts.py
const KEEP = 120, WAIT = 7e3;                                          // seconds; milliseconds

async function read(url, good = /^\s*\[/) {
  const r = await fetch(url, { headers: { "User-Agent": "SkiPrepPage/0.1 (personal use)", Accept: "application/json, text/html" },
    signal: AbortSignal.timeout(WAIT), cf: { cacheEverything: true, cacheTtlByStatus: { "200-299": KEEP, "300-599": 0 } } });
  const text = await r.text();
  if (!r.ok || !good.test(text)) throw new Error(`${new URL(url).host}: answer ${r.status}`);
  return text;
}
async function relay(key) {                                            // -> JSON text, or null when this resort needs no relay
  if (key === "loveland") return JSON.stringify({ page: await read(LOVELAND, /id="tablepress-\d+-name"/) });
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
const get = async (url) => JSON.parse(await (url.startsWith("relay/") ? relay(url.slice(6)) : read(url, /^\s*[[{]/)));

async function now(key, { url }, env, ctx) {                           // -> JSON text, or null for an unknown resort
  const cache = globalThis.caches?.default, id = new URL(`/now/${key}`, url).href;
  const hit = await cache?.match(id); if (hit) return hit.text();
  const file = await env.ASSETS.fetch(new URL(`/api/live/${key}.json`, url)); if (!file.ok) return null;
  const n = await Direct.news(await file.json(), get), text = JSON.stringify(n);
  if (n.items && n.weather && cache) ctx.waitUntil(cache.put(id, new Response(text, { headers: { "Cache-Control": `max-age=${KEEP}` } })));
  return text;
}

async function ready(keys, { url }) {                                  // -> JSON text { resort: as above, ... }, only what is kept
  const cache = globalThis.caches?.default, list = [...new Set(keys.split(",").filter(Boolean))].slice(0, 20);
  const all = await Promise.all(list.map(async (k) => { const hit = await cache?.match(new URL(`/now/${k}`, url).href); return hit && `"${k}":${await hit.text()}`; }));
  return `{${all.filter(Boolean)}}`;
}

/* Visitor numbers: 3 tables (days, weeks, total) with 1 row per day, per week, and for all time. The page sends yes/no marks;
 * each yes adds 1. Nothing else is kept, so nobody can be recognised. */
const COLS = ["people", "new_people", "returning_people", "home_screen_app", "newly_saved", "visits"];
async function count(request, env) {
  const { origin } = new URL(request.url);
  if (request.headers.get("Origin") !== origin) return new Response("Not found", { status: 404 });
  let m; try { m = JSON.parse((await request.text()).slice(0, 500)); } catch { /* not ours */ }
  if (!m || (m.visit !== true && m.saved !== true)) return new Response("Bad request", { status: 400 });
  const day = new Date().toLocaleDateString("en-CA", { timeZone: "America/Denver" }), mon = new Date(day + "T12:00Z");
  mon.setUTCDate(mon.getUTCDate() - (mon.getUTCDay() + 6) % 7);
  const yes = (...v) => v.map((x) => +(x === true)), fresh = m.fresh === true;
  const rows = [["days", day, yes(m.day, fresh, m.day === true && !fresh, m.app_day, m.saved, m.visit)],
    ["weeks", `from ${mon.toISOString().slice(0, 10)}`, yes(m.week, fresh, m.week === true && !fresh, m.app_week, m.saved, m.visit)],
    ["total", "all time", yes(m.ever, fresh, m.back, m.app_ever, m.saved, m.visit)]];      // returning here: came on 2 days or more
  await env.VISITS.batch(rows.flatMap(([table, period, n]) => [
    env.VISITS.prepare(`CREATE TABLE IF NOT EXISTS ${table} (period TEXT PRIMARY KEY, ${COLS.map((c) => `${c} INTEGER NOT NULL`).join(", ")})`),
    env.VISITS.prepare(`INSERT INTO ${table} VALUES (?, ${COLS.map(() => "?").join(", ")}) ON CONFLICT (period) DO UPDATE SET ${COLS.map((c) => `${c} = ${c} + excluded.${c}`).join(", ")}`).bind(period, ...n)]));
  return new Response(null, { status: 204 });
}

/* The owner's own page (a file on the owner's computer) sends the key in the body, so it is in no address and no log. The key is a
 * secret in the Cloudflare settings of this server; without one there, nobody gets an answer. */
async function numbers(request, env) {
  const open = { "Access-Control-Allow-Origin": "*", "Cache-Control": "no-store" };       // a file has no address of its own; the key is the lock
  const hash = async (t) => new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t))).join();
  const key = env.STATS_KEY || "", given = (await request.text()).slice(0, 200);
  if (key.length < 20 || await hash(given) !== await hash(key)) return new Response("Not found", { status: 404, headers: open });
  const all = (table) => env.VISITS.prepare(`SELECT * FROM ${table} ORDER BY period DESC LIMIT 400`).all().then((r) => r.results, (e) => { if (/no such table/.test(e.message)) return []; throw e; });
  const [days, weeks, total] = await Promise.all([all("days"), all("weeks"), all("total")]);
  return Response.json({ today: new Date().toLocaleDateString("en-CA", { timeZone: "America/Denver" }), days, weeks, total: total[0] || null }, { headers: open });
}

/* POST /live: the helper app Traccar Client sends one position of a phone that is locked. It knows only its own secret ("id"), not the group.
 * So the phone has a page in an address book (class Phone): secret -> code of today's group. The code stays in the cache for an hour, to ask
 * the book less often; when the group does not know the phone, the book is asked again. A phone without a group (forgotten after 5 PM, when
 * all groups end) is remembered for 5 minutes: until then its positions cost one question each and nothing more. The speed only tells if the
 * phone rests, and is not kept; everything else that the app sends (height, battery, a token for messages) is dropped here. The answer is always "OK", also when there is no group: the app would try again for nothing. */
const book = (env, live) => (what, body) => env.PHONES.get(env.PHONES.idFromName(live)).fetch(`https://phone/${what}`, { method: "POST", body });
const NOBODY = "-";
async function live(request, env, ctx) {
  const ok = new Response("OK"), q = new URLSearchParams((await request.text()).slice(0, 2000)), num = (k, or) => (q.get(k) ? Number(q.get(k)) : or);
  const id = cleanLive(q.get("id")), late = Date.now() - num("timestamp", NaN) * 1000;
  const pos = { lat: num("lat"), lon: num("lon"), acc: num("accuracy", 50), age: late > 180e3 ? late : 0 };       // the clock of the phone may be wrong by a minute or two
  if (!id || !Number.isFinite(pos.lat) || !Number.isFinite(pos.lon)) return ok;
  const cache = globalThis.caches?.default, at = new URL(`/live/${id}`, request.url).href;
  const tell = async (code) => (await env.GROUPS.get(env.GROUPS.idFromName(code)).fetch("https://group/", { method: "POST", body: JSON.stringify({ q: { do: "live", live: id, pos, slow: num("speed", 0) < 1 }, code }) })).ok;
  const kept = await (await cache?.match(at))?.text();
  if (kept === NOBODY || kept && await tell(kept)) return ok;
  const code = await (await book(env, id)("where")).text(), good = code && code !== kept && await tell(code);
  if (cache) ctx.waitUntil(cache.put(at, new Response(good ? code : NOBODY, { headers: { "Cache-Control": `max-age=${good ? 3600 : 300}` } })));
  return ok;
}
export class Phone {
  constructor(ctx) { this.store = ctx.storage; }
  async fetch(request) {
    const what = new URL(request.url).pathname, old = await this.store.get("code"), [code, ends] = (await request.text()).split(" ");
    if (what === "/where") return new Response(old || "");
    if (what === "/in" && code !== old) { await this.store.put("code", code); await this.store.setAlarm(+ends); }
    if (what === "/out" && code === old) await this.alarm();
    return new Response(null, { status: 204 });
  }
  async alarm() { await this.store.deleteAlarm(); await this.store.deleteAll(); }
}

/* A group of friends. Cloudflare keeps one small object with its own storage for each group ("Durable Object"); its name is the code.
 * The code, the key and the position come in the body, so they are in no address and no log. */
async function group(request, env) {
  if (request.headers.get("Origin") !== new URL(request.url).origin) return new Response("Not found", { status: 404 });
  const no = (status, why) => Response.json({ why }, { status });
  let q; try { q = JSON.parse((await request.text()).slice(0, 1000)); } catch { /* not ours */ }
  if (!q || typeof q !== "object") return no(400, "bad");
  if (q.do === "live") return no(400, "bad");                          // only through /live
  const ask = async (code) => {
    const r = await env.GROUPS.get(env.GROUPS.idFromName(code)).fetch("https://group/", { method: "POST", body: JSON.stringify({ q, code }) });
    if (r.ok && cleanLive(q.live)) {                                   // the page sends it once in each group
      await book(env, q.live)(q.do === "leave" ? "out" : "in", q.do === "leave" ? code : `${code} ${Date.now() + (await r.clone().json()).left}`);
      await globalThis.caches?.default?.delete(new URL(`/live/${q.live}`, request.url).href);
    }
    return r;
  };
  if (q.do !== "create") {
    const code = cleanCode(q.code); if (!code) return no(404, "gone");
    if (q.do !== "join") return ask(code);                             // only a person of the group gets an answer
    const ip = request.headers.get("CF-Connecting-IP") || "", net = ip.includes(":") ? ip.split(":").slice(0, 4).join(":") : ip;      // one home or phone has many IPv6 addresses
    const door = (what) => env.DOORS.get(env.DOORS.idFromName(net)).fetch(`https://door/${what}`, { method: "POST" });
    if (!(await door("knock")).ok) return no(429, "wait");
    const r = await ask(code); if (r.status !== 404) await door("right");
    return r;
  }
  for (let i = 0; i < 5; i++) { const r = await ask(newCode()); if (r.status !== 409) return r; }        // 409: this code is in use
  return no(503, "net");
}
export class Group {
  constructor(ctx) { this.store = ctx.storage; }
  async fetch(request) {
    const { q, code } = await request.json(), old = await this.store.get("group"), was = JSON.stringify(old);
    const r = answer(old || null, q, Date.now(), code);
    if (JSON.stringify(r.group ?? undefined) !== was) await this.keep(r.group);
    return Response.json(r.reply, { status: r.status, headers: { "Cache-Control": "no-store" } });
  }
  async keep(group) {
    if (!group) { await this.store.deleteAlarm(); return this.store.deleteAll(); }
    await this.store.put("group", group);
    const set = await this.store.getAlarm(), next = due(group);
    if (set == null || set > next) await this.store.setAlarm(next);
  }
  async alarm() {                                                      // deletes old positions and the group on time, also when nobody asks any more
    const group = tidy(await this.store.get("group"), Date.now());
    await this.keep(group);
    if (group) await this.store.setAlarm(due(group));
  }
}

/* Nobody may try all codes: one internet connection gets 20 wrong codes in an hour. A right code is not counted, and the number is deleted after the hour. */
export class Door {
  constructor(ctx) { this.store = ctx.storage; }
  async fetch(request) {
    const right = request.url.endsWith("/right"), n = (await this.store.get("wrong") || 0) + (right ? -1 : 1);
    if (n > 20) return new Response(null, { status: 429 });
    if (n <= 0) { await this.store.deleteAlarm(); await this.store.deleteAll(); } else {
      await this.store.put("wrong", n);
      if (await this.store.getAlarm() == null) await this.store.setAlarm(Date.now() + 3600e3);
    }
    return new Response(null, { status: 204 });
  }
  async alarm() { await this.store.deleteAll(); }
}

export default {
  async fetch(request, env, ctx) {
    if (request.method === "POST" && new URL(request.url).pathname === "/group")
      return group(request, env).catch((e) => { console.error("group", e.name); return Response.json({ why: "net" }, { status: 503 }); });      // never the question itself
    if (request.method === "POST" && new URL(request.url).pathname === "/live")
      return live(request, env, ctx).catch((e) => { console.error("live", e.name); return new Response("Failed", { status: 503 }); });
    if (request.method === "POST" && new URL(request.url).pathname === "/count")
      return count(request, env).catch((e) => { console.error("count", e.message); return new Response("Not counted", { status: 503 }); });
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

/* Test of the visitor numbers: web/count.js (after web/news.js, as in the page: it saves a mark on the device too) on made-up devices sends to worker.js with a database in memory.   node tools/check_count.mjs */
import { readFileSync } from "fs"; import { DatabaseSync } from "node:sqlite"; import vm from "vm"; import assert from "assert";
const root = new URL("..", import.meta.url), code = ["web/news.js", "web/count.js"].map((f) => readFileSync(new URL(f, root), "utf8")).join("\n"), HOME = "https://whereweskiing.com";
let now; const RealDate = Date;
class FakeDate extends RealDate { constructor(...a) { a.length ? super(...a) : super(now); } static now() { return now; } }
globalThis.Date = FakeDate;
const worker = (await import(new URL("worker.js", root))).default, db = new DatabaseSync(":memory:");
const VISITS = { prepare: (q) => ({ q, v: [], bind(...v) { return { q, v }; }, all: async () => ({ results: db.prepare(q).all() }) }), batch: async (all) => { for (const { q, v } of all) db.prepare(q).run(...v); } };
const post = (body, origin = HOME, method = "POST") => worker.fetch(new Request(HOME + "/count", { method, headers: { Origin: origin }, ...(method === "POST" && { body }) }), { VISITS }, {});
const tick = () => new Promise((r) => setTimeout(r, 15));
function device({ app = false, before = false, signal = true } = {}) {
  const store = before ? { "skiprep.pass": "epic" } : {}, d = { signal, store, sent: 0 };
  d.open = async (when, { host = "whereweskiing.com", bot = false } = {}) => {
    now = +new RealDate(when); const hear = [], page = { hidden: false, addEventListener: (_, f) => hear.push(f) }, box = {};
    const localStorage = new Proxy(store, { get: (o, k) => k === "getItem" ? (n) => o[n] ?? null : k === "setItem" ? (n, v) => { o[n] = v; } : o[k] });
    vm.runInNewContext(code, Object.assign(box, { Date: FakeDate, JSON, Math, Object, Promise, setTimeout: () => 0, localStorage, location: { hostname: host }, matchMedia: () => ({ matches: app }),
      navigator: { webdriver: bot, serviceWorker: { controller: null, ready: Promise.resolve({}) } }, document: page,
      fetch: async (u, o) => { if (!d.signal) throw new Error("no signal"); d.sent++; return post(o.body); } }));
    const show = async (t, hidden) => { now = +new RealDate(t); page.hidden = hidden; hear.forEach((f) => f()); await tick(); };
    await tick(); return Object.assign((t) => show(t, false), { use: (...w) => w.forEach((x) => box.Used(x)), away: (t) => show(t, true) });
  };
  return d;
}
const used = (p, what) => { try { return db.prepare("SELECT n FROM uses WHERE period = ? AND what = ?").get(p, what)?.n || 0; } catch { return 0; } };       // no table yet
const row = (t, p) => { const r = db.prepare(`SELECT * FROM ${t} WHERE period = ?`).get(p); return r && Object.values(r).slice(1).join(" "); };
const is = (what, t, p, want) => { assert.equal(row(t, p), want, what); console.log("ok:", what); };
// columns: people new returning home-screen saved visits.   2026-12-16 is a Wednesday; Denver = UTC-7
const a = device(), b = device({ before: true }), c = device({ app: true }), e = device({ signal: false });
let again = await a.open("2026-12-16T17:00Z"); is("a new device", "days", "2026-12-16", "1 1 0 0 1 1");
await again("2026-12-16T17:10Z"); is("back after 10 minutes is the same visit", "days", "2026-12-16", "1 1 0 0 1 1");
await again("2026-12-16T19:00Z"); is("back after 2 hours is a visit, not a person", "days", "2026-12-16", "1 1 0 0 1 2");
await b.open("2026-12-16T18:00Z"); is("a device that knew the page is not new", "days", "2026-12-16", "2 1 1 0 2 3");
await c.open("2026-12-16T18:00Z"); is("home-screen icon", "days", "2026-12-16", "3 1 2 1 3 4");
await e.open("2026-12-16T18:00Z"); is("no signal: not counted", "days", "2026-12-16", "3 1 2 1 3 4");
e.signal = true; await e.open("2026-12-16T18:05Z"); is("counted as new when the signal is back", "days", "2026-12-16", "4 2 2 1 4 5");
await a.open("2026-12-17T06:30Z"); is("11:30 PM in Denver is still the same day", "days", "2026-12-16", "4 2 2 1 4 6");
await a.open("2026-12-17T18:00Z"); is("next day: returning", "days", "2026-12-17", "1 0 1 0 0 1"); is("one person in the week", "weeks", "from 2026-12-14", "4 2 2 1 4 7");
await a.open("2026-12-21T18:00Z"); is("next Monday: new week", "weeks", "from 2026-12-21", "1 0 1 0 0 1"); await c.open("2026-12-21T18:00Z");
is("all time: 4 devices, 2 came back", "total", "all time", "4 2 2 1 4 9");
for (const o of [{ host: "localhost" }, { bot: true }]) { const d = device(); await d.open("2026-12-21T18:00Z", o); assert.equal(d.sent, 0); } console.log("ok: test computers and programs are not counted");
assert.equal((await post('{"visit":true}', "https://other.example")).status, 404); assert.equal((await post("x")).status, 400); assert.equal((await post('{"visit":"1; DROP"}')).status, 400);
assert.equal((await post("", HOME, "GET")).status, 404); is("wrong questions change nothing, and nobody can read the numbers", "total", "all time", "4 2 2 1 4 9");

// what is used: each part once a day for each device, in one question when the page goes away
const W = (what) => ["2026-12-23", "from 2026-12-21", "all time"].map((p) => used(p, what)).join(" "), f = device(), h = device({ signal: false });
again = await f.open("2026-12-23T17:00Z"); let sent = f.sent; again.use("weather", "stake", "stake"); assert.equal(W("stake"), "0 0 0");
await again.away("2026-12-23T17:05Z"); assert.equal(f.sent, sent + 1); assert.equal(W("stake"), "1 1 1"); assert.equal(W("weather"), "1 1 1");
await again("2026-12-23T17:06Z"); again.use("stake"); await again.away("2026-12-23T17:07Z"); assert.equal(f.sent, sent + 1); console.log("ok: a part used twice on a day counts once");
again = await f.open("2026-12-23T19:00Z"); again.use("stake", "map_vail"); await again.away("2026-12-23T19:01Z"); assert.equal(W("stake"), "1 1 1"); assert.equal(W("map_vail"), "1 1 1");
again = await f.open("2026-12-24T19:00Z"); again.use("stake"); await again.away("2026-12-24T19:01Z"); assert.equal(used("2026-12-24", "stake"), 1); assert.equal(W("stake"), "1 1 1");
again = await f.open("2026-12-28T19:00Z"); again.use("stake"); await again.away("2026-12-28T19:01Z"); assert.equal(used("from 2026-12-28", "stake"), 1); assert.equal(W("stake"), "1 1 1"); console.log("ok: next day and next week");
again = await h.open("2026-12-23T17:00Z"); again.use("gps"); await again.away("2026-12-23T17:01Z"); assert.equal(W("gps"), "0 0 0"); h.signal = true; await again("2026-12-23T18:00Z"); await again.away("2026-12-23T18:01Z"); assert.equal(W("gps"), "1 1 1"); console.log("ok: no signal: sent later the same day");
for (const bad of ['{"used":{"x":1}}', '{"used":{"stake":9}}', '{"used":{"groups":3}}', '{"used":{}}', '{"used":[1]}']) assert.equal((await post(bad)).status, 400);
{ const d = device(), a = await d.open("2026-12-23T18:00Z", { host: "localhost" }); a.use("stake"); await a.away("2026-12-23T18:01Z"); assert.equal(d.sent, 0); } console.log("ok: wrong questions and test computers count nothing");

const ask = (body, env) => worker.fetch(new Request(HOME + "/numbers", { method: "POST", body }), { VISITS, ...env }, {}), KEY = "k".repeat(32);
for (const [body, env] of [["", {}], [KEY, {}], ["", { STATS_KEY: "" }], ["short", { STATS_KEY: "short" }], [KEY + "x", { STATS_KEY: KEY }]]) assert.equal((await ask(body, env)).status, 404);
const got = await (await ask(KEY, { STATS_KEY: KEY })).json(); assert.equal(got.days.length, 6); assert.equal(got.days[0].period, "2026-12-28"); assert.equal(got.total.people, 6); assert.ok(got.uses.some((u) => u.period === "all time" && u.what === "stake" && u.n === 1));
console.log("ok: the numbers come only with the right key");
{ const env = { STATS_KEY: KEY, CF_ACCOUNT: "acc", CF_TOKEN: "tok" }, real = globalThis.fetch, asked = []; assert.deepEqual(got.load, { off: true });
  const one = (date, sum) => ({ sum, dimensions: { date } }); let rows = true, down = false;
  globalThis.fetch = async (u, o) => { const q = JSON.parse(o.body); asked.push([u, o.headers.Authorization, q.variables.a]); if (down) return Response.json({ data: null, errors: [{ message: "not authorized" }] });
    if (/rowsWritten/.test(q.query)) return Response.json(rows ? { data: { viewer: { accounts: [{ w1_rows: [], w2_rows: [one("2026-12-24", { rowsWritten: 30 }), one("2026-12-24", { rowsWritten: 4 })] }] } } } : { data: null, errors: [{ message: "unknown field" }] });
    return Response.json({ data: { viewer: { accounts: [{ w1_requests: [one("2026-12-20", { requests: 7 })], w2_requests: [one("2026-12-24", { requests: 5100 })], w1_stores: [], w2_stores: [one("2026-12-24", { requests: 8000 })] }] } }, errors: null }); };
  const load = async () => (await (await ask(KEY, env)).json()).load;
  assert.deepEqual((await load()).days, { "2026-12-20": { requests: 7 }, "2026-12-24": { requests: 5100, stores: 8000, rows: 34 } }); assert.deepEqual(asked[0], ["https://api.cloudflare.com/client/v4/graphql", "Bearer tok", "acc"]);
  rows = false; let l = await load(); assert.equal(l.days["2026-12-24"].requests, 5100); assert.equal(l.rowsError, "unknown field"); assert.equal(l.error, undefined);
  down = true; l = await load(); assert.equal(l.error, "not authorized"); asked.length = 0; assert.equal((await ask("x", env)).status, 404); assert.equal(asked.length, 0); globalThis.fetch = real;
  console.log("ok: the real load from Cloudflare, only with the right key, and a failure does not hide the other numbers"); }

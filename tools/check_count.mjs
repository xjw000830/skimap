/* Test of the visitor numbers: web/count.js on made-up devices sends to worker.js with a database in memory.   node tools/check_count.mjs */
import { readFileSync } from "fs"; import { DatabaseSync } from "node:sqlite"; import vm from "vm"; import assert from "assert";
const root = new URL("..", import.meta.url), code = readFileSync(new URL("web/count.js", root), "utf8"), HOME = "https://whereweskiing.com";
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
    now = +new RealDate(when); let onShow;
    const localStorage = new Proxy(store, { get: (o, k) => k === "getItem" ? (n) => o[n] ?? null : k === "setItem" ? (n, v) => { o[n] = v; } : o[k] });
    vm.runInNewContext(code, { Date: FakeDate, JSON, Math, Object, Promise, setTimeout: () => 0, localStorage, location: { hostname: host }, matchMedia: () => ({ matches: app }),
      navigator: { webdriver: bot, serviceWorker: { controller: null, ready: Promise.resolve({}) } }, document: { hidden: false, addEventListener: (_, f) => { onShow = f; } },
      fetch: async (u, o) => { if (!d.signal) throw new Error("no signal"); d.sent++; return post(o.body); } });
    await tick(); return async (t) => { now = +new RealDate(t); await onShow(); await tick(); };
  };
  return d;
}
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

const ask = (body, env) => worker.fetch(new Request(HOME + "/numbers", { method: "POST", body }), { VISITS, ...env }, {}), KEY = "k".repeat(32);
for (const [body, env] of [["", {}], [KEY, {}], ["", { STATS_KEY: "" }], ["short", { STATS_KEY: "short" }], [KEY + "x", { STATS_KEY: KEY }]]) assert.equal((await ask(body, env)).status, 404);
const got = await (await ask(KEY, { STATS_KEY: KEY })).json(); assert.equal(got.days.length, 3); assert.equal(got.days[0].period, "2026-12-21"); assert.equal(got.total.people, 4);
console.log("ok: the numbers come only with the right key");

/* Test of the reports of problems: web/report.js on made-up phones sends to worker.js with a database in memory.   node tools/check_report.mjs */
import { readFileSync } from "fs"; import { DatabaseSync } from "node:sqlite"; import vm from "vm"; import assert from "assert";
const root = new URL("..", import.meta.url), code = readFileSync(new URL("web/report.js", root), "utf8"), HOME = "https://whereweskiing.com", RealDate = Date;
let now = +new RealDate("2026-12-23T18:00Z"), db = new DatabaseSync(":memory:");
class FakeDate extends RealDate { constructor(...a) { a.length ? super(...a) : super(now); } static now() { return now; } }
globalThis.Date = FakeDate;
const worker = (await import(new URL("worker.js", root))).default;
const VISITS = { prepare: (q) => ({ q, v: [], bind(...v) { return { q, v }; }, all: async () => ({ results: db.prepare(q).all() }) }), batch: async (all) => { db.exec("BEGIN"); try { for (const { q, v } of all) db.prepare(q).run(...v); db.exec("COMMIT"); } catch (e) { db.exec("ROLLBACK"); throw e; } } };
const later = [], ctx = { waitUntil: (p) => later.push(p) };
const post = (body, { origin = HOME, env = { VISITS }, path = "/report" } = {}) => worker.fetch(new Request(HOME + path, { method: "POST", headers: { Origin: origin }, body: typeof body === "string" ? body : JSON.stringify(body) }), env, ctx);
const tick = () => new Promise((r) => setTimeout(r, 15)), all = (t) => { try { return db.prepare(`SELECT * FROM ${t}`).all(); } catch { return []; } }, ok = (t) => console.log("ok:", t);
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.0 Mobile/15E148 Safari/604.1";
function phone({ ua = IPHONE, host = "whereweskiing.com", app = false, store = {}, tab = {}, signal = true } = {}) {
  const hear = {}, d = { signal, store, tab, sent: [] }, box = (o) => ({ getItem: (k) => o[k] ?? null, setItem: (k, v) => { o[k] = v; }, removeItem: (k) => { delete o[k]; } }), page = { hidden: false, querySelector: () => ({ content: "5.23" }), addEventListener: (k, f) => (hear[k] ||= []).push(f) };
  const w = { Date: FakeDate, JSON, Math, Object, Promise, RegExp, String, Error, AbortSignal, document: page, localStorage: box(store), sessionStorage: box(tab), location: { hostname: host }, matchMedia: () => ({ matches: app }), setInterval: () => 0, addEventListener: (k, f) => (hear[k] ||= []).push(f),
    navigator: { userAgent: ua, maxTouchPoints: 5, onLine: true }, fetch: async (u, o) => { if (!d.signal) throw new TypeError("Load failed"); d.sent.push(o.body); return post(o.body); } };
  vm.createContext(w); vm.runInContext('const S = { cur: "vail" };', w); vm.runInContext(code, w);
  return Object.assign(d, { Report: w.Report, fire: async (k, e = {}) => { (hear[k] || []).forEach((f) => f(e)); await tick(); }, page });
}
const err = (name, message, stack) => ({ name, message, stack });

const c = phone().Report.clean;                                        // what could be private goes
for (const [t, want] of [["map file: 503", "map file: 503"], ["api/live/vail.json: 404", "api/live/vail.json: 404"], ["Cannot read properties of undefined (reading 'items')", "Cannot read properties of undefined (reading 'items')"],
  ["group 427183 and 427 183", "group # and #"], ["at 39.4817, -106.1384", "at #, #"], ["mail ben@example.com now", "mail … now"], ["https://whereweskiing.com/?go=vail#g=427183&by=Ben broke", "(address) broke"],
  ['Unexpected token, "{"name":"Ann","key":"3f3f3f3f3f3f3f3f"}" is not valid JSON', null], ["key 3f3f3f3f3f3f3f3f3f3f", "key #"], ["x".repeat(500), "x".repeat(200)]]) { const got = c(t); if (want == null) assert.ok(!/Ann|3f3f/.test(got), got); else assert.equal(got, want); }
ok("codes, positions, mail and web addresses, keys and saved text are taken out");

const a = phone(), boom = () => a.fire("error", { message: "x", error: err("TypeError", "Cannot read properties of null (reading 'at')", `at f (${HOME}/friends.js?v=1:212:7)`), filename: `${HOME}/friends.js`, lineno: 212 });
await boom(); await boom();
assert.deepEqual({ ...all("errors")[0] }, { day: "2026-12-23", what: "TypeError: Cannot read properties of null (reading 'at')", place: "friends.js:212", part: "vail", version: "5.23", device: "iPhone, Safari 27", n: 1 }); assert.equal(a.sent.length, 1); ok("an error comes once a day from each device");
const b = phone(); await b.fire("error", { error: err("TypeError", "Cannot read properties of null (reading 'at')", `at f (${HOME}/friends.js:212:7)`), message: "x", filename: `${HOME}/friends.js`, lineno: 212 }); assert.equal(all("errors")[0].n, 2); assert.equal(all("errors").length, 1); ok("the same error from another phone: one line, counted 2 times");
for (const e of [err("TypeError", "Load failed"), err("AbortError", "The user aborted a request."), err("Error", "Failed to fetch dynamically imported module: https://x/map3d.js"), err("Error", "boom", "at chrome-extension://abc/x.js:1:1")]) await b.fire("unhandledrejection", { reason: e });
await b.fire("error", { message: "Script error." }); await b.fire("error", {}); for (const e of [err("TypeError", "undefined is not an object (evaluating 'a.b[0].c')", "@webkit-masked-url://hidden/:3:14"), err("TypeError", "undefined is not an object (evaluating 'contentScriptData.init_ts')", ""), err("Error", "Invalid call to runtime.sendMessage(). Tab not found.", ""), err("TypeError", "x is undefined", "f@https://other.example/inject.js:1:2"), err("Error", "Error creating WebGL context.", `at x (${HOME}/lib/three.module.min.js:6:1)`)]) await b.fire("unhandledrejection", { reason: e });
assert.equal(all("errors").length, 1); ok("no signal, closed windows and add-ons of the browser are not reported");
{ const c = phone().Report.clean; assert.equal(c("undefined is not an object (evaluating 'S.live[key].items')"), "undefined is not an object (evaluating 'S.live[key].items')"); assert.equal(c("bad name 'Ann (Smith)'"), "bad name ‘…’"); ok("the code of a Safari error can be read, other words in quotes not"); }
for (let i = 0; i < 9; i++) await b.fire("unhandledrejection", { reason: err("Error", "problem " + "abcdefghi"[i], "") }); assert.equal(b.sent.length, 5); ok("at most 5 a day from each device");
const s = phone({ signal: false }); s.Report.error(err("Error", "map file: 503", `at f (${HOME}/app.js:86:7)`)); await tick(); assert.ok(!all("errors").some((x) => x.what === "map file: 503")); s.signal = true; await s.fire("online"); assert.ok(all("errors").some((x) => x.what === "map file: 503")); await s.fire("online"); assert.equal(s.sent.length, 1); ok("without signal it waits, then it is sent once");
{ const n = all("errors").length, x = phone(); await x.fire("pageshow"); assert.equal(x.tab["skiprep.alive"], "vail"); await x.fire("pagehide"); phone({ tab: x.tab }); await tick(); assert.equal(all("errors").length, n);      // closed or loaded again in the normal way
  const y = phone(); y.page.hidden = true; await y.fire("visibilitychange"); phone({ tab: y.tab }); await tick(); assert.equal(all("errors").length, n);
  phone({ tab: phone().tab }); await tick(); assert.ok(all("errors").some((e) => e.place === "memory?" && /vail/.test(e.what))); ok("a page that the phone closed by itself is reported, a normal end is not"); }
{ const x = phone({ host: "localhost" }); x.Report.error(new Error("local")); await tick(); assert.equal(x.sent.length, 0); ok("nothing is sent from the owner's computer"); }
for (const [ua, app, want] of [["Mozilla/5.0 (Linux; Android 16; Pixel 9) AppleWebKit/537.36 Chrome/143.0.0.0 Mobile Safari/537.36", false, "Android, Chrome 143"], [IPHONE.replace("Version/27.0 ", "CriOS/143.0 "), false, "iPhone, Chrome 143"], ["Mozilla/5.0 (iPhone; CPU iPhone OS 27_3 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148", true, "iPhone, Home Screen app 27"],
  ["Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/143.0.0.0 Safari/537.36 Edg/143.0", false, "Windows, Edge 143"], ["strange", false, "Other, Other"]]) { const got = phone({ ua, app }).Report.about().device; assert.equal(got, want); assert.match(got, /^[A-Za-z]{2,10}, [A-Za-z ]{2,20}( \d{1,3})?$/); } ok("the kind of phone and browser, not more");

assert.equal(await a.Report.note("The tunnel is upside down"), true); assert.deepEqual({ ...all("notes")[0] }, { at: "2026-12-23T18:00Z", text: "The tunnel is upside down", part: "vail", version: "5.23", device: "iPhone, Safari 27" }); ok("a written report");
assert.deepEqual(await (await post({ note: "hello" }, { env: {} })).json(), { saved: false }); assert.equal(all("notes").length, 1); ok("the test page, without a database, keeps nothing and says so");
assert.equal((await post({ note: "x" }, { origin: "https://other.example" })).status, 404); for (const bad of ["x", "{}", '{"note":"  "}', '{"note":5}', '{"errors":[]}', '{"errors":[{}]}', '{"errors":5}']) assert.equal((await post(bad)).status, 400, bad);
await post({ note: "y".repeat(2000), part: "<b>", version: "1; DROP", device: "my phone number 303 555 1234" }); { const n = all("notes").at(-1); assert.equal(n.text.length, 500); assert.equal([n.part, n.version, n.device].join(), "?,?,?"); }
await post({ errors: [{ what: "at 39.48171 of 427183", place: "javascript:alert(1)", part: "vail", version: "5.23", device: "iPhone, Safari 27" }] }); { const e = all("errors").find((x) => x.what === "at # of #"); assert.equal(e.place, ""); } ok("wrong questions are refused, wrong fields are dropped, the server cleans once more");
for (let i = 0; i < 130; i++) await post({ note: "n" + i }); assert.equal(all("notes").length, 100); for (let i = 0; i < 30; i++) await post({ errors: Array.from({ length: 10 }, (_, k) => ({ what: "e" + String.fromCharCode(97 + i) + String.fromCharCode(97 + k) })) }); assert.equal(all("errors").length, 200); ok("at most 100 notes and 200 different errors a day");

const KEY = "k".repeat(32), read = async (key) => worker.fetch(new Request(HOME + "/numbers", { method: "POST", body: key }), { VISITS, STATS_KEY: KEY }, ctx);
assert.equal((await read("x")).status, 404); { const d = await (await read(KEY)).json(); assert.equal(d.notes.length, 100); assert.equal(d.errors.length, 200); } ok("only the owner's key reads them");
now += 31 * 864e5; await post('{"visit":true}', { path: "/count" }); await Promise.all(later); assert.equal(all("errors").length + all("notes").length, 0); ok("after 30 days all is deleted, also when no new report comes");
db = new DatabaseSync(":memory:"); await post({ errors: [{ what: "old" }] }); now += 31 * 864e5; await post('{"visit":true}', { path: "/count" }); await Promise.all(later); assert.equal(all("errors").length, 0); ok("also when nobody ever wrote a note");
console.log("reports: all good");

/* Checks the rules of a group (groups.js): node tools/check_groups.mjs */
import assert from "node:assert/strict";
import { answer, endOf, newCode, cleanCode, RULE } from "../groups.js";
const T = Date.parse("2026-12-16T09:00-07:00"), MIN = 60e3, key = (c) => c.repeat(24);
let g = null;
for (const [made, end] of [["2026-12-16T08:00-07:00", "2026-12-16T17:00-07:00"], ["2026-12-16T15:59-07:00", "2026-12-16T17:00-07:00"], ["2026-12-16T16:00-07:00", "2026-12-16T22:00-07:00"], ["2026-12-16T20:59-07:00", "2026-12-16T22:00-07:00"], ["2026-12-16T21:00-07:00", "2026-12-17T17:00-07:00"], ["2026-12-16T22:00-07:00", "2026-12-17T17:00-07:00"],
  ["2026-12-17T00:10-07:00", "2026-12-17T17:00-07:00"], ["2027-03-13T22:00-07:00", "2027-03-14T17:00-06:00"], ["2027-03-14T01:00-07:00", "2027-03-14T17:00-06:00"], ["2026-10-31T22:00-06:00", "2026-11-01T17:00-07:00"]])       // the last three: the clocks change
  assert.equal(new Date(endOf(Date.parse(made))).toISOString(), new Date(end).toISOString(), made);
const DAY = endOf(T) - T;
const ask = (who, what, more = {}, at = T) => { const r = answer(g && structuredClone(g), { do: what, key: key(who), ...more }, at, "427183"); g = r.group; return r; };
const pos = (age = 0, lat = 39.15) => ({ lat, lon: -106.82, acc: 8, age });

assert.equal(ask("a", "sync").status, 404);                             // no group yet
assert.equal(ask("a", "create", { name: "   " }).status, 400); g = null;
let r = ask("a", "create", { name: "  Jo \n", pos: pos() });
assert.equal(r.status, 200); assert.equal(r.reply.people[0].name, "Jo"); assert.equal(r.reply.left, DAY);
assert.equal(ask("z", "create", { name: "Z" }).status, 409);            // a code in use is not given again
assert.equal(ask("b", "join", { name: "Ben" }).reply.people.length, 2);
r = ask("c", "join", { name: "ben" }); assert.equal(r.reply.people[2].name, "ben 2"); assert.equal(r.reply.you, 3);
assert.ok(!JSON.stringify(r.reply).includes(key("a")));                 // no secrets to others
assert.equal(ask("c", "join", { name: "ben" }).reply.people.length, 3); // the link tapped twice: still one person
assert.equal(ask("c", "sync", { name: "Cy" }).reply.people[2].name, "Cy");
assert.equal(ask("c", "sync").reply.people[2].name, "Cy");              // no name in the question: it stays
assert.equal(ask("x", "sync", { pos: pos() }).status, 404);             // not in the group: nothing
assert.equal(ask("a", "sync", { pos: pos(0, 39.2) }, T + MIN).reply.people[0].lat, 39.2);
assert.equal(ask("a", "sync", { pos: pos(5 * MIN, 39.1) }, T + 2 * MIN).reply.people[0].lat, 39.2);       // older than the saved one
assert.equal(ask("b", "sync", {}, T + 12 * MIN).reply.people[0].age, 11 * MIN);
assert.equal(ask("b", "sync", { pos: pos() }, T + 12 * MIN).reply.next, RULE.slow); assert.equal(ask("a", "sync", {}, T + 12 * MIN).reply.next, RULE.fast);       // only B is there: B asks less often
g.sent = RULE.many; assert.equal(ask("a", "sync", {}, T + 12 * MIN).reply.next, RULE.slow); g.sent = 0;       // a very busy group
g.people[1].pos = null;
for (const p of [{ lat: "x" }, { lat: 91, lon: 0, acc: 1, age: 0 }, { lat: 1, lon: 1, acc: NaN, age: 0 }, "here"]) assert.equal(ask("b", "sync", { pos: p }, T).reply.people[1].lat, undefined);
assert.equal(ask("b", "sync", {}, T + MIN + RULE.pos).reply.people[0].lat, undefined);       // 2 h old: deleted
assert.equal(g.people[0].pos, null);
for (let i = 4; i <= RULE.people; i++) assert.equal(ask(String.fromCharCode(96 + i), "join", { name: "P" }).status, 200);
assert.equal(ask("y", "join", { name: "Y" }).reply.why, "full");
assert.equal(ask("a", "leave").status, 200); assert.ok(!JSON.stringify(g).includes(key("a")));       // the maker leaves: the group stays
assert.equal(ask("y", "join", { name: "Y" }).reply.people.at(-1).n, RULE.people + 1);       // a number is never used again
assert.equal(ask("b", "sync", {}, T + DAY).status, 404); assert.equal(g, null);       // 5 PM: over
ask("a", "create", { name: "A" }); ask("a", "leave"); assert.equal(g, null);                 // the last one leaves: deleted
assert.equal(ask("", "create", { name: "A" }).status, 400);
for (let i = 0; i < 1e4; i++) assert.equal(cleanCode(newCode())?.length, 6);
assert.equal(cleanCode(" 427 183"), "427183"); assert.equal(cleanCode("042-917"), "042917"); assert.equal(cleanCode("42718A"), null); assert.equal(cleanCode("42718"), null);
// the helper app (a locked phone): only the position of its person
const L = "0a".repeat(18); g = null; ask("a", "create", { name: "A", live: L }); ask("b", "join", { name: "B" });
r = answer(structuredClone(g), { do: "live", live: L, pos: pos(0, 39.3) }, T + MIN, "427183"); assert.equal(r.status, 200); assert.deepEqual(r.reply, {}); assert.equal(r.group.people[0].pos.lat, 39.3); g = r.group;
for (const live of ["0b".repeat(18), undefined, "x", key("b")]) assert.equal(answer(structuredClone(g), { do: "live", live, pos: pos() }, T, "427183").status, 404);
assert.equal(answer(null, { do: "live", live: L, pos: pos() }, T, "427183").status, 404);
r = ask("b", "sync", {}, T + 11 * MIN); assert.ok(!JSON.stringify(r.reply).includes(L)); assert.equal(r.reply.heard, undefined); assert.equal(ask("a", "sync", {}, T + 11 * MIN).reply.heard, 10 * MIN);
g.people[0].heard = g.people[0].pos.at = T + 11 * MIN; assert.equal(ask("b", "sync", {}, T + 11 * MIN).reply.next, RULE.slow);       // a friend with a locked phone: no reason to ask often
// silent: at rest, or no signal?
g = null; ask("a", "create", { name: "A", live: L }); ask("b", "join", { name: "B" });
const app = (t, lat, slow) => { g = answer(structuredClone(g), { do: "live", live: L, pos: pos(0, lat), slow }, t, "427183").group; }, sees = (t) => ask("b", "sync", {}, t).reply.people[0];
app(T, 39.1, false); app(T + MIN, 39.103, false); let s = sees(T + 5 * MIN); assert.ok(!("rest" in s) && !s.lost); assert.equal(sees(T + 8 * MIN).lost, true);       // it moved, then nothing: no signal
app(T + 9 * MIN, 39.11, false); app(T + 10 * MIN, 39.111, true); s = sees(T + 40 * MIN); assert.equal(s.rest, 30 * MIN); assert.ok(!s.lost);       // the early one: rests
ask("a", "sync", { pos: pos(0, 39.111) }, T + 41 * MIN); assert.equal(sees(T + 42 * MIN).rest, 32 * MIN);       // it looks at the page at the table: still resting
app(T + 45 * MIN, 39.1112, true); assert.ok(!("rest" in sees(T + 46 * MIN))); assert.equal(sees(T + 52 * MIN).lost, true);       // starts again
app(T + 53 * MIN, 39.1113, true); app(T + 54 * MIN, 39.1114, true); ask("a", "sync", { pos: pos(0, 39.12) }, T + 55 * MIN); assert.ok(!("rest" in sees(T + 55 * MIN)));       // the page shows it somewhere else
// two friends look for each other
const both = (lat, gap = 0) => { ask("b", "sync", { pos: pos(0, 39.2) }, T + 60 * MIN); return ask("a", "sync", { pos: pos(0, lat) }, T + 60 * MIN + gap).reply.next; };
assert.equal(both(39.202), RULE.near); assert.equal(both(39.2001), RULE.fast); assert.equal(both(39.21), RULE.fast); assert.equal(both(39.202, 80e3), RULE.fast); g.sent = RULE.many; assert.equal(both(39.202), RULE.slow);
console.log("groups: all good");

/* the public server (worker.js) with a storage in memory: the same storage for one code, deleted on time */
const { default: worker, Group, Door, Phone } = await import("../worker.js"), HOME = "https://whereweskiing.com", all = new Map();
const realNow = Date.now; let clock = T; Date.now = () => clock;
class Store {
  data = new Map(); at = null; writes = 0;
  async get(k) { return structuredClone(this.data.get(k)); }
  async put(k, v) { this.data.set(k, structuredClone(v)); this.writes++; }
  async deleteAll() { this.data.clear(); }
  async getAlarm() { return this.at; }  async setAlarm(t) { this.at = t; }  async deleteAlarm() { this.at = null; }
}
const space = (Kind) => ({ idFromName: (n) => n, get: (n) => { if (!all.has(n)) { const storage = new Store(); all.set(n, { storage, it: new Kind({ storage }) }); } return { fetch: (u, o) => all.get(n).it.fetch(new Request(u, o)) }; } }), GROUPS = space(Group), DOORS = space(Door), PHONES = space(Phone), env = { GROUPS, DOORS, PHONES };
let ip = "1.2.3.4"; const web = async (q, origin = HOME, method = "POST") => { const r = await worker.fetch(new Request(`${HOME}/group`, { method, headers: { Origin: origin, "CF-Connecting-IP": ip }, ...(method === "POST" && { body: typeof q === "string" ? q : JSON.stringify(q) }) }), env, {}); return { status: r.status, d: await r.json().catch(() => null) }; };
async function later(ms) {                                              // time goes on; alarms ring
  const end = clock + ms;
  for (;;) { const next = [...all.values()].filter((o) => o.storage.at != null && o.storage.at <= end).sort((a, b) => a.storage.at - b.storage.at)[0]; if (!next) break; clock = Math.max(clock, next.storage.at); next.storage.at = null; await next.it.alarm(); }
  clock = end;
}
let w = await web({ do: "create", key: key("a"), name: "Ann", pos: pos() }); assert.equal(w.status, 200);
const code = w.d.code, store = all.get(code).storage;
assert.equal((await web({ do: "join", key: key("b"), name: "Ben", code })).d.people.length, 2);
let n = store.writes; await web({ do: "sync", key: key("b"), code }); assert.equal(store.writes, n);      // nothing new: nothing written
await later(90 * MIN); assert.equal((await web({ do: "sync", key: key("b"), code, pos: pos() })).d.people.length, 2);
await later(31 * MIN); assert.equal(store.data.get("group").people[0].pos, null); assert.ok(store.data.get("group").people[1].pos);       // nobody asked: deleted all the same
await later(RULE.pos); assert.ok(!/"lat"/.test(JSON.stringify(store.data.get("group"))));
await later(DAY); assert.equal(store.data.size, 0); assert.equal(store.at, null); assert.equal((await web({ do: "sync", key: key("a"), code })).status, 404);
w = await web({ do: "create", key: key("a"), name: "Ann" }); await web({ do: "leave", key: key("a"), code: w.d.code }); assert.equal(all.get(w.d.code).storage.data.size, 0); assert.equal(all.get(w.d.code).storage.at, null);
assert.equal((await web({ do: "sync", key: key("a"), code: "000007" })).d.why, "gone"); assert.equal(all.get("000007").storage.writes, 0);       // a guess leaves nothing
for (const bad of ["x", "null", "5", '{"do":"join","code":"00000A"}']) assert.ok([400, 404].includes((await web(bad)).status));
assert.equal((await web({ do: "create", key: key("a"), name: "Ann" }, "https://other.example")).status, 404);
assert.equal((await web({}, HOME, "GET")).status, 404);
// guessing codes: 20 wrong ones an hour for one connection; right ones do not count
w = await web({ do: "create", key: key("a"), name: "Ann" }); const right = { do: "join", name: "B", code: w.d.code }, wrong = (c) => web({ do: "join", key: key("x"), name: "X", code: c });
for (let i = 0; i < 30; i++) assert.equal((await web({ ...right, key: key("b") })).status, 200);
assert.equal(all.get(ip).storage.data.size, 0);
for (let i = 0; i < 20; i++) assert.equal((await wrong(`0000${10 + i}`)).status, 404);
assert.equal((await wrong("000099")).d.why, "wait"); assert.equal((await web({ ...right, key: key("c") })).d.why, "wait");
assert.equal((await web({ do: "sync", key: key("b"), code: w.d.code })).status, 200);       // who is in a group stays in it
ip = "2001:db8:1:2:aaaa::1"; await wrong("000099"); ip = "2001:db8:1:2:bbbb::1"; await wrong("000099"); assert.equal(all.get("2001:db8:1:2").storage.data.get("wrong"), 2);
ip = "1.2.3.4"; await later(61 * MIN); assert.equal((await web({ ...right, key: key("c") })).status, 200);
// the helper app at /live
const send = async (f) => { const r = await worker.fetch(new Request(`${HOME}/live`, { method: "POST", body: new URLSearchParams(f) }), env, {}); return `${r.status} ${await r.text()}`; };
const at = (lat, more = {}) => ({ id: L, lat, lon: -106.82, timestamp: Math.round(clock / 1e3), accuracy: 6, altitude: 3000, speed: 9, batt: 80, ...more });
assert.equal(await send(at(39.1)), "200 OK"); assert.equal(all.get(L).storage.data.size, 0);       // no group: nothing is kept
w = await web({ do: "create", key: key("a"), name: "Ann", live: L }); const c1 = w.d.code, saved = () => all.get(c1).storage.data.get("group")?.people[0];
await send(at(39.2)); assert.equal(saved().pos.lat, 39.2); assert.ok(!/batt|speed|3000/.test(JSON.stringify(all.get(c1).storage.data.get("group"))));
await later(10 * MIN); await send(at(39.3, { timestamp: Math.round(clock / 1e3) - 100 })); assert.equal(saved().pos.at, clock);       // the clock of the phone is a little wrong
await later(MIN); await send(at(39.4, { timestamp: Math.round(clock / 1e3) - 3600 })); assert.equal(saved().pos.lat, 39.3);       // an old position does not go back in time
for (const bad of [{ id: L, notificationToken: "x" }, at("x"), at(""), at(95), at(39.9, { id: "1234" }), at(39.9, { id: "0b".repeat(18) })]) assert.equal(await send(bad), "200 OK"); assert.equal(saved().pos.lat, 39.3);
assert.equal((await web({ do: "live", live: L, code: c1, pos: pos() })).status, 400);       // only through /live
w = await web({ do: "create", key: key("a"), name: "Ann", live: L }); await web({ do: "leave", key: key("a"), code: c1, live: L }); await send(at(39.5));       // another group; the late goodbye to the old one changes nothing
assert.equal(all.get(w.d.code).storage.data.get("group").people[0].pos.lat, 39.5); assert.equal(all.get(c1).storage.data.size, 0);
await web({ do: "leave", key: key("a"), code: w.d.code, live: L }); assert.equal(all.get(L).storage.data.size, 0); assert.equal(await send(at(39.6)), "200 OK");
w = await web({ do: "create", key: key("a"), name: "Ann", live: L }); const end5 = endOf(clock); await later(end5 - clock - 1); await send(at(39.7)); assert.equal(all.get(w.d.code).storage.data.get("group").people[0].pos.lat, 39.7);
await later(1); assert.ok([...all.values()].every((o) => !o.storage.data.size));       // 5 PM: nothing is left at all
const kept = new Map(); let asked = 0; globalThis.caches = { default: { async match(u) { const x = kept.get(u); return x && x.end > clock ? new Response(x.text) : undefined; }, async put(u, r) { kept.set(u, { text: await r.text(), end: clock + 1e3 * r.headers.get("Cache-Control").match(/\d+/)[0] }); }, async delete(u) { kept.delete(u); } } };
const get = PHONES.get; env.PHONES = { ...PHONES, get: (n) => { asked++; return get(n); } }; const wait = { waitUntil: (p) => p }, drive = () => worker.fetch(new Request(`${HOME}/live`, { method: "POST", body: new URLSearchParams(at(39.7)) }), env, wait);
for (let i = 0; i < 100; i++) { await drive(); await later(12e3); } assert.equal(asked, 4);       // forgotten on a drive of 20 minutes: 100 positions, 4 questions to the book
await drive(); w = await web({ do: "create", key: key("a"), name: "Ann", live: L }); await drive(); assert.equal(all.get(w.d.code).storage.data.get("group").people[0].pos.lat, 39.7);       // a new group: at once there again
await later(DAY + 864e5); delete globalThis.caches; assert.ok([...all.values()].every((o) => !o.storage.data.size));
Date.now = realNow;
console.log("server: all good");

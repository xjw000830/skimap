/* Checks the rules of a group (groups.js): node tools/check_groups.mjs */
import assert from "node:assert/strict";
import fs from "node:fs";
import { answer, endOf, newCode, cleanCode, atResort, HILLS, RULE } from "../groups.js";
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
assert.equal(ask("b", "sync", { pos: pos() }, T + 12 * MIN).reply.next, RULE.every); assert.equal(RULE.every, 10e3);       // the page asks every 10 s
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
// the same name twice: the page asks; "yes" = the same person in another window (one dot), "no" = another one
g = null; ask("a", "create", { name: "Ben" }); r = ask("b", "join", { name: "ben", twin: "ask" }); assert.equal(r.status, 409); assert.equal(r.reply.why, "twin"); assert.equal(g.people.length, 1);
r = ask("b", "join", { name: "Ben", twin: "yes", pos: pos(0, 39.21) }); assert.equal(r.reply.people.length, 1); assert.equal(r.reply.you, 1); assert.equal(ask("a", "sync").reply.people[0].lat, 39.21); assert.ok(!JSON.stringify(r.reply).includes(key("b")));
assert.equal(ask("b", "sync", { twin: "ask" }).reply.people[0].name, "Ben"); r = ask("c", "join", { name: "Ben", twin: "no" }); assert.equal(r.reply.people[1].name, "Ben 2");
assert.equal(ask("d", "join", { name: "Cy", twin: "ask" }).reply.people.length, 3); ask("b", "leave"); assert.equal(ask("a", "sync").status, 404);       // left in one window = left
// the helper app (a locked phone): only the position of its person
const L = "0a".repeat(18); g = null; ask("a", "create", { name: "A", live: L }); ask("b", "join", { name: "B" });
r = answer(structuredClone(g), { do: "live", live: L, pos: pos(0, 39.21) }, T + MIN, "427183"); assert.equal(r.status, 200); assert.deepEqual(r.reply, {}); assert.equal(r.group.people[0].pos.lat, 39.21); g = r.group;
for (const live of ["0b".repeat(18), undefined, "x", key("b")]) assert.equal(answer(structuredClone(g), { do: "live", live, pos: pos() }, T, "427183").status, 404);
assert.equal(answer(null, { do: "live", live: L, pos: pos() }, T, "427183").status, 404);
r = ask("b", "sync", {}, T + 11 * MIN); assert.ok(!JSON.stringify(r.reply).includes(L)); assert.equal(r.reply.heard, undefined); assert.equal(ask("a", "sync", {}, T + 11 * MIN).reply.heard, 10 * MIN);
// a silent app: the others see only how old its position is (the page turns it grey after 3 min)
g = null; ask("a", "create", { name: "A", live: L }); ask("b", "join", { name: "B" });
const app = (t, lat) => { g = answer(structuredClone(g), { do: "live", live: L, pos: pos(0, lat) }, t, "427183").group; }, sees = (t) => ask("b", "sync", {}, t).reply.people[0];
app(T, 39.12); app(T + MIN, 39.123); let s = sees(T + 5 * MIN); assert.equal(s.age, 4 * MIN); assert.ok(!("rest" in s) && !("lost" in s));
// somebody looks, and an app is silent: ask that phone, at most every 15 min; its answer is no rest
g = null; ask("a", "create", { name: "A", live: L }); ask("b", "join", { name: "B" }); app(T, 39.12); app(T + MIN, 39.121);
const asks = (t, who = "b") => ask(who, "sync", {}, T + t * MIN).ask; assert.deepEqual(asks(2), []); assert.deepEqual(asks(5), [L]); assert.deepEqual(asks(6), []); assert.deepEqual(asks(19), []); assert.deepEqual(asks(21), [L]); assert.deepEqual(asks(40, "a"), []);       // never because of itself
app(T + 21 * MIN + 9e3, 39.1211); assert.equal(sees(T + 22 * MIN).lat, 39.1211);
// one wild point is not shown, two are true; speed and direction only while it moves
app(T + 30 * MIN, 39.13); app(T + 30 * MIN + 10e3, 39.16); assert.equal(sees(T + 31 * MIN).lat, 39.13); app(T + 30 * MIN + 20e3, 39.1605); assert.equal(sees(T + 31 * MIN).lat, 39.1605);
ask("a", "sync", { pos: { ...pos(0, 39.161), v: 9.04, h: 181 } }, T + 32 * MIN); s = sees(T + 32 * MIN); assert.equal(s.v, 9); assert.equal(s.h, 181); assert.ok(!("v" in sees(T + 35 * MIN)));
// home: 10 min outside, after being at the resort
for (const f of fs.readdirSync(new URL("../data", import.meta.url)).filter((f) => f.startsWith("geo_"))) for (const x of JSON.parse(fs.readFileSync(new URL(`../data/${f}`, import.meta.url)))) for (const [lat, lon] of x.lines.flat()) assert.ok(atResort({ lat, lon }), `${f} ${lat} ${lon}`);
assert.equal(HILLS.length, 24); assert.ok(!atResort({ lat: 39.7392, lon: -104.9903 }));
app(T + 40 * MIN, 39.35); app(T + 45 * MIN, 39.4); s = sees(T + 45 * MIN); assert.equal(s.lat, undefined); assert.equal(s.away, true); assert.equal(s.left, undefined); assert.ok(!/39\.4/.test(JSON.stringify(g))); assert.equal(answer(g, { do: "live", live: L, pos: pos(0, 39.5) }, T + 51 * MIN, "427183").status, 404);       // outside: at once not shown and not kept
s = sees(T + 53 * MIN); assert.equal(s.lat, undefined); assert.equal(s.left, 2 * MIN); assert.equal(s.off, undefined); ask("a", "sync", { pos: pos(0, 39.6) }, T + 54 * MIN); assert.equal(sees(T + 54 * MIN).lat, undefined);       // the page shares nothing there either
app(T + 80 * MIN, 39.15); assert.equal(sees(T + 80 * MIN).lat, undefined); assert.equal(sees(T + 80 * MIN).left, 29 * MIN);       // the own resort again, or another one: still gone
ask("a", "again", { pos: pos(0, 39.15) }, T + 81 * MIN); s = sees(T + 81 * MIN); assert.equal(s.lat, 39.15); assert.equal(s.left, undefined); app(T + 82 * MIN, 39.151); assert.equal(sees(T + 82 * MIN).lat, 39.151);       // only the button
// real ways, one position a minute: [minutes, lat, lon]; the result = the minute when it was cut, or null
{ const way = (...parts) => { g = null; ask("a", "create", { name: "A", live: L }); ask("b", "join", { name: "B" }); let m = 0, cut = null, at0 = parts[0].slice(1); for (const [min, lat, lon] of parts) { for (let i = 1; i <= min; i++) { m++; const p = { lat: at0[0] + (lat - at0[0]) * i / min, lon: at0[1] + (lon - at0[1]) * i / min, acc: 8, age: 0 }; const r = answer(g, { do: "live", live: L, pos: p }, T + m * MIN, "427183"); g = r.group; if (r.status === 404) cut ??= m; else assert.equal(cut, null, "never back by itself"); } at0 = [lat, lon]; } return cut; };
  const DENVER = [39.74, -104.99], LOVE = [39.68, -105.9], COPPER = [39.478, -106.158], KEY = [39.576, -105.936], SILVER = [39.63, -106.07];
  assert.equal(way([1, ...DENVER], [60, ...LOVE], [25, ...SILVER], [15, ...COPPER], [200, ...COPPER]), 11);                         // "Go live" in Denver: paused after 10 minutes, and no resort brings anybody back by itself
  assert.equal(way([1, ...SILVER], [8, ...COPPER], [200, ...COPPER]), null);                                                      // "Go live" 8 minutes before the resort: live there, all day
  { g = null; ask("a", "create", { name: "A", live: L }); ask("b", "join", { name: "B" }); const put = (m, lat) => { const r = answer(g, { do: "live", live: L, pos: pos(0, lat) }, T + m * MIN, "427183"); g = r.group; return r.status; };
    assert.equal(put(0, 39.4), 200); assert.equal(put(9, 39.4), 200); assert.equal(sees(T + 9 * MIN).left, undefined); assert.equal(put(10, 39.4), 404); let s = sees(T + 12 * MIN); assert.equal(s.left, 2 * MIN); assert.equal(s.early, true); assert.equal(s.lat, undefined);       // at home: paused after 10 minutes of Traccar
    ask("a", "again", {}, T + 13 * MIN); assert.equal(sees(T + 13 * MIN).left, undefined); assert.equal(put(14, 39.4), 200); assert.equal(put(23, 39.4), 200); assert.equal(put(24, 39.4), 404);       // "Go live" at home: 10 minutes more
    ask("a", "again", { pos: pos(0, 39.15) }, T + 90 * MIN); assert.equal(sees(T + 90 * MIN).lat, 39.15); assert.equal(put(120, 39.15), 200); assert.equal(put(125, 39.4), 200); assert.equal(put(136, 39.4), 404); s = sees(T + 137 * MIN); assert.equal(s.left, MIN); assert.equal(s.early, undefined); }       // "Go live" at the resort, then home: "left the resort"
  let c = way([1, ...KEY], [120, ...KEY], [12, ...SILVER], [12, ...LOVE], [60, ...DENVER]); assert.ok(c > 131 && c < 146, `cut after ${c - 121} min`);       // home from Keystone: past Loveland, cut for good
  c = way([1, ...COPPER], [120, ...COPPER], [15, ...SILVER], [15, ...LOVE], [60, ...DENVER]); assert.ok(c > 131 && c < 146);
  c = way([1, ...COPPER], [120, ...COPPER], [40, ...KEY], [90, ...KEY]); assert.ok(c > 131 && c < 150);                                     // a second resort: only with the button
  assert.equal(way([1, 40.579, -111.623], [60, 40.579, -111.623], [15, 40.57, -111.653], [40, 40.565, -111.665], [30, 40.579, -111.623]), null); }       // Alta and Snowbird are linked: on skis from one to the other and back
g = null; ask("a", "create", { name: "A", live: L }); ask("b", "join", { name: "B" }); app(T + 80 * MIN, 39.15); s = sees(T + 80 * MIN); assert.equal(s.lat, 39.15); assert.equal(s.left, undefined);       
g = null; ask("a", "create", { name: "A", live: L, pos: pos(0, 39.6) }); ask("a", "sync", { pos: pos(0, 39.5) }, T + 40 * MIN); r = answer(structuredClone(g), { do: "live", live: L, pos: pos(0, 39.5) }, T + 41 * MIN, "427183"); assert.equal(r.status, 200); g = r.group;       // at home with only the page: never paused before the resort; then the app may send ...
assert.equal(g.people[0].pos, null); s = ask("a", "sync", {}, T + 41 * MIN).reply; assert.equal(s.people[0].away, true); assert.equal(s.people[0].left, undefined); assert.equal(s.heard, 0); app(T + 50 * MIN, 39.15); ask("b", "join", { name: "B" }, T + 50 * MIN); s = sees(T + 50 * MIN); assert.equal(s.lat, 39.15); assert.equal(s.away, undefined);       // ... but nobody sees it; at the resort: live by itself
// "Leave group": gone at once with the position, also for the helper app; back only with the code
r = ask("a", "leave", { live: L }, T + 60 * MIN); assert.equal(r.status, 200); assert.deepEqual(g.people.map((p) => p.name), ["B"]);
assert.equal(answer(structuredClone(g), { do: "live", live: L, pos: pos(0, 39.15) }, T + 62 * MIN, "427183").status, 404); assert.equal(ask("a", "sync", {}, T + 62 * MIN).status, 404); assert.equal(ask("a", "again", {}, T + 62 * MIN).status, 404);
ask("a", "join", { name: "A", live: L, pos: pos(0, 39.151) }, T + 63 * MIN); assert.equal(g.people.find((p) => p.name === "A").pos.lat, 39.151);
g = null; ask("a", "create", { name: "A" }); ask("b", "join", { name: "B" });
const both = (lat, gap = 0) => { ask("b", "sync", { pos: pos(0, 39.2) }, T + 60 * MIN); return ask("a", "sync", { pos: pos(0, lat) }, T + 60 * MIN + gap).reply.next; };
assert.equal(both(39.202), RULE.every); g.sent = RULE.many; assert.equal(both(39.202), RULE.slow);       // a very busy group: 60 s
console.log("groups: all good");

/* the public server (worker.js) with a storage in memory: the same storage for one code, deleted on time */
const { default: worker, Group, Door, Phone } = await import("../worker.js"), HOME = "https://whereweskiing.com", all = new Map();
const jobs = [], realNow = Date.now; let clock = T; Date.now = () => clock;
class Store {
  data = new Map(); at = null; writes = 0;
  async get(k) { return structuredClone(this.data.get(k)); }
  async put(k, v) { this.data.set(k, structuredClone(v)); this.writes++; }
  async deleteAll() { this.data.clear(); }  async delete(k) { for (const x of [k].flat()) this.data.delete(x); }
  async getAlarm() { return this.at; }  async setAlarm(t) { this.at = t; }  async deleteAlarm() { this.at = null; }
}
const space = (Kind) => ({ idFromName: (n) => n, get: (n) => { if (!all.has(n)) { const storage = new Store(); all.set(n, { storage, it: new Kind({ storage, waitUntil: (p) => jobs.push(p) }, env) }); } return { fetch: (u, o) => all.get(n).it.fetch(new Request(u, o)) }; } }), GROUPS = space(Group), DOORS = space(Door), PHONES = space(Phone), env = { GROUPS, DOORS, PHONES };
let ip = "1.2.3.4"; const web = async (q, origin = HOME, method = "POST") => { const r = await worker.fetch(new Request(`${HOME}/group`, { method, headers: { Origin: origin, "CF-Connecting-IP": ip }, ...(method === "POST" && { body: typeof q === "string" ? q : JSON.stringify(q) }) }), env, { waitUntil: (p) => jobs.push(p) }); return { status: r.status, d: await r.json().catch(() => null) }; };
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
assert.equal(all.get(ip).storage.data.get("wrong"), undefined);
for (let i = 0; i < 20; i++) assert.equal((await wrong(`0000${10 + i}`)).status, 404);
assert.equal((await wrong("000099")).d.why, "wait"); assert.equal((await web({ ...right, key: key("c") })).d.why, "wait");
assert.equal((await web({ do: "sync", key: key("b"), code: w.d.code })).status, 200);       // who is in a group stays in it
ip = "2001:db8:1:2:aaaa::1"; await wrong("000099"); ip = "2001:db8:1:2:bbbb::1"; await wrong("000099"); assert.equal(all.get("2001:db8:1:2").storage.data.get("wrong").n, 2);
ip = "1.2.3.4"; await later(61 * MIN); assert.equal((await web({ ...right, key: key("c") })).status, 200);
// the helper app at /live
// places for each day: from one connection, and on the whole page. The last ones are for friends of groups that exist already
{ await later((Math.floor(clock / 864e5) + 1) * 864e5 - clock + MIN); assert.ok(![...all.values()].some((o) => o.storage.data.has("people")));       // midnight UTC: nothing is left of the counts
  let k = 0; const who = () => String(++k).padStart(24, "f"), count = (n) => all.get(n)?.storage.data.get("people")?.n || 0, was = ip, make = () => web({ do: "create", key: who(), name: "M" }), join = (code, key = who()) => web({ do: "join", key, name: "J", code });
  ip = "5.5.5.1"; const first = (await make()).d.code; assert.equal(count(ip), 1); assert.equal(count("today"), 1);
  const twice = who(); await join(first, twice); await join(first, twice); await join("000123"); await web({ do: "create", key: who(), name: " " }); await web({ do: "sync", key: twice, code: first }); assert.equal(count(ip), 2); assert.equal(count("today"), 2);       // the same person again, a wrong code, no name: no place used
  for (let i = 2; i < RULE.net.new; i++) assert.equal((await make()).status, 200);
  assert.equal((await make()).d.why, "many"); ip = "5.5.5.2"; const second = (await make()).d.code; ip = "5.5.5.1";
  for (let i = RULE.net.new; i < RULE.net.join; i++) assert.equal((await join(second)).status, 200);
  assert.equal((await join(second)).d.why, "many"); assert.equal(count("today"), RULE.net.join + 1); assert.equal(all.get(ip).storage.data.get("wrong")?.n, 1);       // "many" is not a wrong code
  let net = 10; const codes = []; while (count("today") < RULE.today.new) { ip = `5.5.6.${net++}`; const r = await make(); assert.equal(r.status, 200); codes.push(r.d.code); }
  const err = console.error; console.error = () => {}; ip = "5.5.7.1"; assert.equal((await make()).d.why, "busy"); assert.equal(count(ip), 0);       // a new group: no. The place of the connection went back
  while (count("today") < RULE.today.join) { ip = `5.5.8.${net++}`; assert.equal((await join(codes[net % codes.length])).status, 200); }
  ip = "5.5.7.1"; assert.equal((await join(codes[0])).d.why, "busy"); console.error = err; assert.equal((await web({ do: "sync", key: twice, code: first })).status, 200);       // who is in stays in
  assert.equal((await web({ do: "leave", key: twice, code: first })).status, 200);
  await later((Math.floor(clock / 864e5) + 1) * 864e5 - clock); assert.equal((await make()).status, 200); assert.equal(count("today"), 1);       // the next day
  await later(2 * 864e5); assert.ok([...all.values()].every((o) => !o.storage.data.size)); ip = was; }
const send = async (f) => { const r = await worker.fetch(new Request(`${HOME}/live`, { method: "POST", body: new URLSearchParams(f) }), env, { waitUntil: (p) => jobs.push(p) }); await Promise.all(jobs); return `${r.status} ${await r.text()}`; };
const at = (lat, more = {}) => ({ id: L, lat, lon: -106.82, timestamp: Math.round(clock / 1e3), accuracy: 6, altitude: 3000, speed: 9, batt: 80, ...more });
assert.equal(await send(at(39.1)), "200 OK"); assert.deepEqual([...all.get(L).storage.data.keys()], ["check"]);       // no group: no position is kept, only the time since when it sends for nobody (a day)
w = await web({ do: "create", key: key("a"), name: "Ann", live: L }); const c1 = w.d.code, saved = () => all.get(c1).storage.data.get("group")?.people[0];
await send(at(39.2)); assert.equal(saved().pos.lat, 39.2); assert.ok(!/batt|3000/.test(JSON.stringify(all.get(c1).storage.data.get("group"))));
await later(10 * MIN); await send(at(39.21, { timestamp: Math.round(clock / 1e3) - 100 })); assert.equal(saved().pos.at, clock);       // the clock of the phone is a little wrong
await later(MIN); await send(at(39.22, { timestamp: Math.round(clock / 1e3) - 3600 })); assert.equal(saved().pos.lat, 39.21);       // an old position does not go back in time
for (const bad of [{ id: L, notificationToken: "x" }, at("x"), at(""), at(95), at(39.9, { id: "1234" }), at(39.9, { id: "0b".repeat(18) })]) assert.equal(await send(bad), "200 OK"); assert.equal(saved().pos.lat, 39.21);
assert.equal((await web({ do: "live", live: L, code: c1, pos: pos() })).status, 400);       // only through /live
w = await web({ do: "create", key: key("a"), name: "Ann", live: L }); await web({ do: "leave", key: key("a"), code: c1, live: L }); await send(at(39.13));       // another group; the late goodbye to the old one changes nothing
assert.equal(all.get(w.d.code).storage.data.get("group").people[0].pos.lat, 39.13); assert.equal(all.get(c1).storage.data.size, 0);
await web({ do: "leave", key: key("a"), code: w.d.code, live: L }); assert.equal(all.get(L).storage.data.size, 0); assert.equal(await send(at(39.16)), "200 OK");
w = await web({ do: "create", key: key("a"), name: "Ann", live: L }); const end5 = endOf(clock); await later(end5 - clock - 1); await send(at(39.14)); assert.equal(all.get(w.d.code).storage.data.get("group").people[0].pos.lat, 39.14);
await later(1); assert.ok([...all.values()].every((o) => [...o.storage.data.keys()].every((k) => k === "people" || k === "check")));       // the end: nothing is left but the count of today's places, a plain number, and a time
const kept = new Map(); let asked = 0; globalThis.caches = { default: { async match(u) { const x = kept.get(u); return x && x.end > clock ? new Response(x.text) : undefined; }, async put(u, r) { kept.set(u, { text: await r.text(), end: clock + 1e3 * r.headers.get("Cache-Control").match(/\d+/)[0] }); }, async delete(u) { kept.delete(u); } } };
const get = PHONES.get; env.PHONES = { ...PHONES, get: (n) => { asked++; return get(n); } }; const wait = { waitUntil: (p) => p }, drive = () => worker.fetch(new Request(`${HOME}/live`, { method: "POST", body: new URLSearchParams(at(39.7)) }), env, wait);
for (let i = 0; i < 100; i++) { await drive(); await later(12e3); } assert.equal(asked, 8);        // forgotten on a drive of 20 minutes: 100 positions, 2 questions to the book every 5 minutes
{ const real = globalThis.fetch, book = all.get(L).storage; globalThis.fetch = async () => Response.json({ responses: [{ success: true }] }); env.TRACCAR_KEY = "k"; await book.put("token", "t".repeat(22)); kept.clear(); asked = 0;       // a phone with an address: every minute, to see if it stopped
  for (let i = 0; i < 100; i++) { await drive(); await later(12e3); } assert.equal(asked, 34); assert.ok(await book.get("still") > clock - 21 * MIN); await book.deleteAll(); kept.clear(); delete env.TRACCAR_KEY; globalThis.fetch = real; }
{ const real = globalThis.setTimeout, held = []; globalThis.setTimeout = (f, ms) => { held.push(ms); f(); }; const fast = (v) => worker.fetch(new Request(`${HOME}/live`, { method: "POST", body: new URLSearchParams(at(39.7, { speed: v })) }), env, wait);
  await fast(20); assert.equal(held.length, 0); await fast(55); await later(2 * MIN); await fast(55); assert.deepEqual(held, [45e3, 45e3]); held.length = 0;
  w = await web({ do: "create", key: key("a"), name: "Ann", live: L }); const go = (lat, v) => worker.fetch(new Request(`${HOME}/live`, { method: "POST", body: new URLSearchParams(at(lat, { speed: v })) }), env, wait);
  await go(39.15, 25); assert.deepEqual(held, []); await go(39.151, 30); assert.deepEqual(held, [8e3]); await later(MIN); await go(39.4, 55); await later(MIN); await go(39.41, 55); assert.deepEqual(held, [8e3, 30e3, 30e3]); await web({ do: "leave", key: key("a"), code: w.d.code, live: L }); globalThis.setTimeout = real; }       // in a car (55 knots) the answer comes late, so the app sends less; a skier gets it at once
await drive(); w = await web({ do: "create", key: key("a"), name: "Ann", live: L }); await drive(); assert.equal(all.get(w.d.code).storage.data.get("group").people[0].away, true);       // a new group: at once there again
/* Traccar is on and nobody can tell it (no message address). The page asks: does it still send? */
{ await web({ do: "leave", key: key("a"), code: w.d.code, live: L }); await later(DAY + 864e5); kept.clear(); const ask = async () => { const { d } = await web({ do: "stopped", live: L }); return d.wait || d.stopped; }, beat = async (n) => { for (let i = 0; i < n; i++) { await send(at(39.7)); await later(60.5e3); } };
  assert.equal(await ask(), 150e3); await later(150e3); assert.equal(await ask(), true);       // off all the time: never red
  await later(2 * 864e5); await beat(30); assert.equal(await ask(), false);                    // forgotten: red at once
  await beat(3); assert.equal(await ask(), false); await beat(1); assert.equal(await ask(), 150e3 - 60.5e3);
  await later(150e3); assert.equal(await ask(), true);                                         // turned off by hand: no red any more, without a tap on the page
  await beat(30); await later(31 * MIN); assert.equal(await ask(), true); }                     // off for half an hour: at once
await later(DAY + 864e5); delete globalThis.caches; assert.ok([...all.values()].every((o) => !o.storage.data.size));
// with the owner's key: the server stops the app, and asks for a position. The message service is played here
const sentTo = [], realFetch = globalThis.fetch; let reply = { responses: [{ success: true }] }; env.TRACCAR_KEY = "k".repeat(20);
globalThis.fetch = async (u, o) => { assert.equal(u, "https://www.traccar.org/push/"); const b = JSON.parse(o.body); assert.ok(!o.body.includes(L)); assert.ok(b.registration_ids[0].startsWith("tok")); sentTo.push(b.data.command); return Response.json(reply); };
const TOK = "tok_" + "a".repeat(40), phone = () => all.get(L).storage.data, said = () => sentTo.splice(0).join();
w = await web({ do: "create", key: key("a"), name: "Ann", live: L }); assert.equal(w.d.remote, false); assert.equal(w.d.can, true); const c0 = w.d.code;       // the set-up: the address is not here yet ...
assert.equal(await send({ id: L, notificationToken: TOK }), "200 OK"); assert.equal(phone().get("token"), TOK);
assert.equal((await web({ do: "sync", key: key("a"), code: c0, live: L })).d.remote, true); await web({ do: "leave", key: key("a"), code: c0, live: L }); assert.equal(said(), "positionStop"); await later(16 * MIN);       // ... Traccar started again: now it is
w = await web({ do: "create", key: key("a"), name: "Ann", live: L }); assert.equal(w.d.remote, true); assert.equal(w.d.can, true); const c2 = w.d.code; assert.equal((await web({ do: "join", key: key("b"), name: "Ben", code: c2 })).d.remote, undefined);
await send(at(39.15)); await later(4 * MIN); w = await web({ do: "sync", key: key("b"), code: c2 }); await Promise.all(jobs); assert.equal(said(), "positionSingle"); assert.ok(!JSON.stringify(w.d).includes(L)); assert.equal(w.d.ask, undefined);
w = await web({ do: "leave", key: key("a"), code: c2, live: L }); assert.equal(w.d.stopped, true); assert.equal(said(), "positionStop"); const stopped = async () => { const { d } = await web({ do: "stopped", live: L }); return d.wait || d.stopped; }; assert.equal(await stopped(), 150e3);       // told, but not sure yet: ask again in 2.5 minutes
await later(5 * MIN); await send(at(39.15)); assert.equal(said(), ""); assert.equal(await stopped(), false); await later(16 * MIN); await send(at(39.15)); assert.equal(said(), "positionStop");       // it sends on: again after 15 min
assert.equal(await stopped(), 150e3); await later(150e3); assert.equal(await stopped(), true);       // now it is silent: off
w = await web({ do: "create", key: key("a"), name: "Ann", live: L }); w = await web({ do: "leave", key: key("a"), code: w.d.code, live: L }); assert.equal(w.d.stopped, true); assert.equal(said(), "positionStop"); await later(16 * MIN);       // "Leave group", then a new one
w = await web({ do: "create", key: key("a"), name: "Ann", live: L }); assert.equal(w.d.remote, true); await send(at(39.15)); assert.equal(said(), ""); assert.equal(all.get(w.d.code).storage.data.get("group").people[0].pos.lat, 39.15);
for (let i = 0; i < 16; i++) { await later(MIN); await web({ do: "sync", key: key("a"), code: w.d.code, pos: pos() }); } for (let i = 0; i < 12; i++) { await later(MIN); await web({ do: "sync", key: key("a"), code: w.d.code, pos: pos(0, 39.4) }); }
assert.equal(said(), ""); assert.equal(await stopped(), 150e3); assert.equal(said(), "positionStop");       // the page saw first that somebody left the resort: its question tells the app to stop
w = await web({ do: "create", key: key("a"), name: "Ann", live: L }); assert.equal(w.d.remote, true); await later(endOf(clock) - clock); assert.equal(said(), "positionStop"); await later(3 * MIN); assert.equal(await stopped(), true);       // 5 PM: by itself
await later(864e5); w = await web({ do: "create", key: key("a"), name: "Ann", live: L }); await send(at(39.15)); await later(16 * MIN); await send(at(39.15)); await later(3 * MIN); await send(at(39.4)); await later(6 * MIN); await send(at(39.5)); await later(6 * MIN); assert.equal(said(), ""); await send(at(39.6)); assert.equal(said(), "positionStop");       // gone home
await web({ do: "leave", key: key("a"), code: w.d.code, live: L }); await later(20 * MIN); said(); w = await web({ do: "create", key: key("a"), name: "Ann", live: L });       // "Go live" at home: told to stop after 10 minutes, by itself
for (let i = 0; i < 10; i++) { await send(at(39.4)); await later(MIN); } assert.equal(said(), ""); await send(at(39.4)); await Promise.all(jobs); await send(at(39.4)); await Promise.all(jobs); assert.equal(said(), "positionStop");
assert.equal((await web({ do: "sync", key: key("a"), code: w.d.code })).d.people[0].early, true); await later(16 * MIN);
reply = { responses: [{ success: false, error: { message: "Requested entity was not found. not registered" } }] }; await web({ do: "leave", key: key("a"), code: w.d.code, live: L }); await later(16 * MIN); await send(at(39.15)); assert.equal(phone().get("token"), undefined); said();       // the app was deleted
reply = {}; await send({ id: L, notificationToken: TOK }); await later(31 * 864e5); assert.ok([...all.values()].every((o) => !o.storage.data.size));       // 30 days later nothing is left
delete env.TRACCAR_KEY; await send({ id: L, notificationToken: TOK }); assert.equal(phone().size, 0); globalThis.fetch = realFetch;       // no key: nothing is kept
// the owner's numbers: only sums, written when somebody joins and when the group ends
const { DatabaseSync } = await import("node:sqlite"), db = new DatabaseSync(":memory:"); let batches = 0;
env.VISITS = { prepare: (q) => ({ q, v: [], bind: (...v) => ({ q, v }) }), batch: async (l) => { batches++; for (const { q, v } of l) db.prepare(q).run(...v); } };
const sums = async () => { await Promise.all(jobs); return Object.fromEntries(db.prepare("SELECT what, n FROM uses WHERE period = 'all time'").all().map((r) => [r.what, r.n])); };
clock = Date.parse("2027-01-10T10:00-07:00"); w = await web({ do: "create", key: key("a"), name: "Ann", live: L }); const c3 = w.d.code; assert.deepEqual(await sums(), { groups: 1, group_people: 1 });
await web({ do: "join", key: key("b"), name: "Ben", code: c3 }); assert.deepEqual(await sums(), { groups: 1, groups_2: 1, group_people: 2 }); assert.equal(batches, 2);
for (let i = 0; i <= 10; i++) { await send(at(39.16)); await later(MIN); }                       // 10 minutes shared with the helper app ...
await later(12 * MIN); await send(at(39.16));                                              // ... then 13 without a word: 10 of them grey
await web({ do: "sync", key: key("b"), code: c3, pos: pos() }); await later(2 * MIN); await web({ do: "sync", key: key("b"), code: c3, pos: pos() }); assert.equal(batches, 2);       // positions alone write nothing
await later(endOf(clock) - clock); let now5 = await sums(); assert.deepEqual(now5, { groups: 1, groups_2: 1, group_people: 2, positions: 14, min_all: 25, min_grey: 10, min_app: 23, min_app_grey: 10 }); assert.equal(batches, 3);
w = await web({ do: "create", key: key("a"), name: "Ann" }); await web({ do: "leave", key: key("a"), code: w.d.code }); now5 = await sums(); assert.equal(now5.groups, 2); assert.equal(now5.groups_2, 1); assert.equal(now5.group_people, 3);       // made alone and left
assert.ok(!/Ann|Ben|39\.|106|[0-9]{6}|0a0a/.test(JSON.stringify(db.prepare("SELECT what, n FROM uses").all()))); assert.ok([...all.values()].every((o) => !o.storage.data.get("group")));
// does "stop" work? Told and silent, told and still on, or no message address: each phone once
env.TRACCAR_KEY = "k".repeat(20); globalThis.fetch = async () => Response.json({ responses: [{ success: true }] }); const stops = async () => { const s = await sums(); return [s.stop_told, s.stop_late, s.stop_none]; };
const drive2 = async () => { await send(at(39.15)); await later(16 * MIN); await send(at(39.15)); for (let i = 0; i < 40; i++) { await later(MIN); await send(at(39.6)); } };       // 40 minutes in the car
w = await web({ do: "create", key: key("a"), name: "Ann", live: L }); await drive2(); assert.deepEqual(await stops(), [undefined, undefined, 1]); await web({ do: "leave", key: key("a"), code: w.d.code, live: L }); assert.deepEqual(await stops(), [undefined, undefined, 1]);       // the first day of Traccar
await send({ id: L, notificationToken: "tok_" + "a".repeat(40) }); w = await web({ do: "create", key: key("a"), name: "Ann", live: L }); await drive2(); assert.deepEqual(await stops(), [1, 1, 1]); await web({ do: "leave", key: key("a"), code: w.d.code, live: L }); assert.deepEqual(await stops(), [1, 1, 1]);
delete env.TRACCAR_KEY; globalThis.fetch = realFetch;
env.VISITS.batch = async () => { throw new Error("full"); }; const err = console.error; console.error = () => {}; w = await web({ do: "create", key: key("a"), name: "Ann" }); assert.equal(w.status, 200); await Promise.all(jobs); console.error = err; delete env.VISITS;       // the numbers fail: the group works
Date.now = realNow;
console.log("server: all good");

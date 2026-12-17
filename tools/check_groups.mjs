/* Checks the rules of a group (groups.js): node tools/check_groups.mjs */
import assert from "node:assert/strict";
import { answer, newCode, cleanCode, RULE } from "../groups.js";
const T = 1e12, MIN = 60e3, key = (c) => c.repeat(24);
let g = null;
const ask = (who, what, more = {}, at = T) => { const r = answer(g && structuredClone(g), { do: what, key: key(who), ...more }, at, "K7M4XP"); g = r.group; return r; };
const pos = (age = 0, lat = 39.15) => ({ lat, lon: -106.82, acc: 8, age });

assert.equal(ask("a", "sync").status, 404);                             // no group yet
assert.equal(ask("a", "create", { name: "   " }).status, 400); g = null;
let r = ask("a", "create", { name: "  Jo \n", pos: pos() });
assert.equal(r.status, 200); assert.equal(r.reply.people[0].name, "Jo"); assert.equal(r.reply.left, RULE.group);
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
for (const p of [{ lat: "x" }, { lat: 91, lon: 0, acc: 1, age: 0 }, { lat: 1, lon: 1, acc: NaN, age: 0 }, "here"]) assert.equal(ask("b", "sync", { pos: p }, T).reply.people[1].lat, undefined);
assert.equal(ask("b", "sync", {}, T + MIN + RULE.pos).reply.people[0].lat, undefined);       // 2 h old: deleted
assert.equal(g.people[0].pos, null);
for (let i = 4; i <= RULE.people; i++) assert.equal(ask(String.fromCharCode(96 + i), "join", { name: "P" }).status, 200);
assert.equal(ask("y", "join", { name: "Y" }).reply.why, "full");
assert.equal(ask("a", "leave").status, 200); assert.ok(!JSON.stringify(g).includes(key("a")));       // the maker leaves: the group stays
assert.equal(ask("y", "join", { name: "Y" }).reply.people.at(-1).n, RULE.people + 1);       // a number is never used again
assert.equal(ask("b", "sync", {}, T + RULE.group).status, 404); assert.equal(g, null);       // 24 h: over
ask("a", "create", { name: "A" }); ask("a", "leave"); assert.equal(g, null);                 // the last one leaves: deleted
assert.equal(ask("", "create", { name: "A" }).status, 400);
for (let i = 0; i < 1e4; i++) assert.equal(cleanCode(newCode())?.length, 6);
assert.equal(cleanCode(" k7m 4xp"), "K7M4XP"); assert.equal(cleanCode("K0M4XP"), null); assert.equal(cleanCode("K7M4X"), null);
console.log("groups: all good");

/* the public server (worker.js) with a storage in memory: the same storage for one code, deleted on time */
const { default: worker, Group } = await import("../worker.js"), HOME = "https://whereweskiing.com", all = new Map();
const realNow = Date.now; let clock = T; Date.now = () => clock;
class Store {
  data = new Map(); at = null; writes = 0;
  async get(k) { return structuredClone(this.data.get(k)); }
  async put(k, v) { this.data.set(k, structuredClone(v)); this.writes++; }
  async deleteAll() { this.data.clear(); }
  async getAlarm() { return this.at; }  async setAlarm(t) { this.at = t; }  async deleteAlarm() { this.at = null; }
}
const GROUPS = { idFromName: (n) => n, get: (n) => { if (!all.has(n)) { const storage = new Store(); all.set(n, { storage, it: new Group({ storage }) }); } return { fetch: (u, o) => all.get(n).it.fetch(new Request(u, o)) }; } };
const web = async (q, origin = HOME, method = "POST") => { const r = await worker.fetch(new Request(`${HOME}/group`, { method, headers: { Origin: origin }, ...(method === "POST" && { body: typeof q === "string" ? q : JSON.stringify(q) }) }), { GROUPS }, {}); return { status: r.status, d: await r.json().catch(() => null) }; };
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
await later(RULE.group); assert.equal(store.data.size, 0); assert.equal(store.at, null); assert.equal((await web({ do: "sync", key: key("a"), code })).status, 404);
w = await web({ do: "create", key: key("a"), name: "Ann" }); await web({ do: "leave", key: key("a"), code: w.d.code }); assert.equal(all.get(w.d.code).storage.data.size, 0); assert.equal(all.get(w.d.code).storage.at, null);
assert.equal((await web({ do: "sync", key: key("a"), code: "AAAAAA" })).d.why, "gone"); assert.equal(all.get("AAAAAA").storage.writes, 0);       // a guess leaves nothing
for (const bad of ["x", "null", "5", '{"do":"join","code":"AAAAA1"}']) assert.ok([400, 404].includes((await web(bad)).status));
assert.equal((await web({ do: "create", key: key("a"), name: "Ann" }, "https://other.example")).status, 404);
assert.equal((await web({}, HOME, "GET")).status, 404);
Date.now = realNow;
console.log("server: all good");

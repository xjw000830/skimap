/* Test of the friends function on this computer, without a resort and without a phone. server.py starts this program at the first
 * question and talks to it line by line: { path, body } in, { status, body } out.
 *   group   the real rules (groups.js), as the public server will use them; all groups live in memory, so a restart forgets them
 *   live    a position from the helper app Traccar Client, as worker.js takes it
 *   try     the test page (index.html here): fake friends who ski on real runs, two fake phones, and a clock that can jump */
import { readFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { answer, newCode, cleanCode } from "../../groups.js";

const ROOT = new URL("../../", import.meta.url), R = Math.PI / 180;
const dist = (a, b) => Math.hypot((a[0] - b[0]) * 110540, (a[1] - b[1]) * 111320 * Math.cos(a[0] * R));
let ahead = 0; const now = () => Date.now() + ahead;                    // the clock of the test
let groups = new Map(), bots = [];
const book = new Map();                                                 // helper app -> code of the group
function live(form) {
  const q = new URLSearchParams(form), id = q.get("id"), code = book.get(id);
  if (code && q.get("lat")) group({ do: "live", live: id, code, pos: { lat: +q.get("lat"), lon: +q.get("lon"), acc: +q.get("accuracy") || 50, age: 0, v: q.get("speed") * .5144, h: q.get("bearing") ? +q.get("bearing") : null }, slow: !(q.get("speed") >= 1) });
  return { status: 200, body: {} };
}
const PARTY = "123456";                                                 // a group that is always there: to try "Join with a code"

function group(q) {
  if (q.do === "stopped") return { status: 200, body: { stopped: false } };       // here nobody can stop the helper app
  let code = cleanCode(q.code);
  if (q.do === "create") do code = newCode(); while (groups.has(code));
  if (code === PARTY && !answer(groups.get(code) || null, { do: "sync", key: "x".repeat(20) }, now(), code).group) party();
  if (!code) return { status: 404, body: { why: "gone" } };
  const r = answer(groups.get(code) || null, q, now(), code);
  if (r.group) groups.set(code, r.group); else groups.delete(code);
  if (q.live && q.do !== "live" && r.status === 200) book.set(q.live, q.do === "leave" ? null : code);
  return { status: r.status, body: r.reply };
}

/* ---------- people on the mountain ---------- */
const HILL = {};
function hill(key) {                                                    // lifts and runs of a resort as lines that go the right way
  if (HILL[key]) return HILL[key];
  const geo = JSON.parse(readFileSync(new URL(`data/geo_${key}.json`, ROOT))), long = (l) => l.slice(1).reduce((s, p, i) => s + dist(l[i], p), 0);
  let open = null; try { open = new Set(JSON.parse(readFileSync(new URL(`data/live_${key}.json`, ROOT))).items.filter((x) => x.status === "open").flatMap((x) => x.osm)); } catch { /* all */ }
  const ways = (kind) => geo.map((g, i) => ({ ...g, i })).filter((g) => g.kind === kind && !g.area && g.lines.length === 1 && long(g.lines[0]) > 300 && (!open?.size || open.has(g.i))).map((g) => g.lines[0]);
  return (HILL[key] = { lifts: ways("lift"), runs: ways("run") });      // OpenStreetMap draws lifts upward and runs downward
}
const near = (list, p, end, some) => [...list].sort((a, b) => dist(a.at(end), p) - dist(b.at(end), p))[Math.floor(Math.random() * Math.min(some, list.length))];
const HOME = [39.7392, -104.9903];                                      // Denver
class Skier {
  constructor(resort) { this.go(resort); }
  go(resort) {
    this.resort = resort; this.still = resort === "home"; this.part = 0;
    if (this.still) { this.at = HOME; return; }
    const h = hill(resort); this.way = h.runs[Math.floor(Math.random() * h.runs.length)]; this.lift = false; this.at = this.way[0]; this.k = 1;
  }
  move(sec) {
    if (this.still) { this.v = 0; return; }
    const was = this.at;
    for (let left = sec; left > 0;) {
      const to = this.way[this.k];
      if (!to) {                                                        // the end: the nearest lift, or one of the nearest runs
        const h = hill(this.resort); this.lift = !this.lift;
        if (this.lift) this.way = near(h.lifts, this.at, 0, 1); else this.way = near(h.runs, this.at, 0, 5);
        this.k = 0; left -= 20; continue;                               // 20 s in the queue, or to look at the view
      }
      const d = dist(this.at, to), v = this.lift ? 4.5 : this.k ? 9 : 5, t = d / v;      // m/s
      if (t <= left) { this.at = to; this.k++; left -= t; } else { const f = left / t; this.at = [this.at[0] + (to[0] - this.at[0]) * f, this.at[1] + (to[1] - this.at[1]) * f]; left = 0; }
    }
    if (sec > .3) { this.v = Math.min(12, dist(was, this.at) / sec); this.h = (Math.atan2((this.at[1] - was[1]) * Math.cos(was[0] * R), this.at[0] - was[0]) / R + 360) % 360; }
  }
  fix() { const e = () => (Math.random() - .5) * 1e-4; return { lat: this.at[0] + e(), lon: this.at[1] + e(), acc: 8, age: 0, v: this.v ?? 0, h: this.h ?? null }; }       // about 5 m beside, as a real GPS
}

/* ---------- fake friends: they talk to the group as a real phone does ---------- */
let phones = {}, last = now(), speed = 1;
const PHONE = () => ({ skier: new Skier("aspen"), blocked: false, offline: false, locked: false });
const reset = () => { groups = new Map(); bots = []; ahead = 0; last = now(); speed = 1; phones = { A: PHONE(), B: PHONE() }; };
reset();
const key = () => [...crypto.getRandomValues(new Uint8Array(18))].map((b) => b.toString(16).padStart(2, "0")).join("");
function pass(at_once = false) {                                        // what happened since the last question
  const sec = Math.min((now() - last) / 1e3, 6 * 3600); if (sec < .5 && !at_once) return; last = now();
  for (const b of bots) {
    b.skier.move(sec * speed);
    if (!b.silent) group({ do: "sync", code: b.code, key: b.key, pos: b.skier.fix() });
  }
  for (const p of Object.values(phones)) p.skier.move(sec * speed);
}
function join(name, code, resort) {
  const b = { name, code, key: key(), skier: new Skier(resort), silent: false };
  b.skier.move(Math.random() * 900);
  const r = group({ do: "join", code, key: b.key, name, pos: b.skier.fix() });
  if (r.status === 200) { b.name = r.body.people.find((p) => p.n === r.body.you).name; bots.push(b); }
  return r.status === 200 ? "" : r.body.why === "full" ? "The group is full (12 people), as it should be." : r.body.why;
}
function party() {                                                      // Anna made it; Tom and Zoe are there too
  bots = bots.filter((b) => b.code !== PARTY);
  const b = { name: "Anna", code: PARTY, key: key(), skier: new Skier("aspen"), silent: false }; b.skier.move(Math.random() * 900);
  groups.set(PARTY, answer(null, { do: "create", key: b.key, name: b.name, pos: b.skier.fix() }, now(), PARTY).group); bots.push(b);
  for (const n of ["Tom", "Zoe"]) join(n, PARTY, "aspen");
}
const state = (say = "") => ({ say, speed, ahead: Math.round(ahead / 60e3), phones: Object.fromEntries(Object.entries(phones).map(([k, p]) => [k, { where: p.skier.resort, blocked: p.blocked, offline: p.offline, locked: p.locked }])),
  bots: bots.filter((b) => groups.get(b.code)?.people.some((p) => p.key === b.key)).map((b) => ({ name: b.name, where: b.skier.resort, silent: b.silent })),
  groups: [...groups.values()].map((g) => ({ code: g.code, people: g.people.map((p) => p.name) })) });
const bot = (name) => bots.find((b) => b.name === name);
const TRY = {
  state: () => "",
  reset: () => { reset(); return "Everything is new."; },
  where: ({ phone }) => phones[phone],                                  // a fake phone asks: where am I?
  phone: ({ phone, set }) => { const p = phones[phone]; if (set.where) p.skier.go(set.where); for (const k of ["blocked", "offline", "locked"]) if (k in set) p[k] = set[k]; return ""; },
  join: ({ name, code, resort }) => join(name, code, resort),
  go: ({ name, resort }) => { bot(name)?.skier.go(resort); return ""; },
  silent: ({ name, on }) => { const b = bot(name); if (b) b.silent = on; return ""; },
  leave: ({ name }) => { const b = bot(name); if (b) { group({ do: "leave", code: b.code, key: b.key }); bots = bots.filter((x) => x !== b); } return ""; },
  later: ({ min }) => { pass(); ahead += min * 60e3; return ""; },
  speed: ({ x }) => { pass(); speed = x; return ""; },
};
function test(q) {
  const say = TRY[q.do](q); pass(q.do !== "where" && q.do !== "state");
  if (q.do === "where") { const { skier, ...p } = phones[q.phone]; return { status: 200, body: { ...p, pos: skier.fix() } }; }
  return { status: 200, body: state(say) };
}

for await (const line of createInterface({ input: process.stdin })) {
  let out; try { const { path, body } = JSON.parse(line); if (path !== "try") pass(); out = path === "live" ? live(body) : path === "group" ? group(JSON.parse(body)) : test(JSON.parse(body)); }
  catch (e) { out = { status: 400, body: { why: String(e.message) } }; }
  process.stdout.write(JSON.stringify(out) + "\n");
}

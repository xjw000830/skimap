/* What does a busy ski day cost at Cloudflare?  node tools/ski_day.mjs [groups=34] [people in a group=5] [metres]
 * Plays ski days of 6 hours on real runs and lifts (data/geo_*.json). Each person has the helper app Traccar Client (a locked phone) and looks
 * at the page for one minute every 10 minutes. All questions go through the real worker.js, with a storage in memory and a fast clock.
 * The app's rule, read in its source (traccar-client-sdk, LocationFilter.kt), with stop detection off: iPhone: one position after `metres` or `minute` s,
 * also at rest; Android (every second person here): one every `android` s. After the day, 1 of 3 people forgets to stop the app and drives home. Not in this test: no signal, a GPS
 * that is wrong. */
import fs from "node:fs";
import worker, { Group, Door, Phone } from "../worker.js";
import { RULE } from "../groups.js"; Object.assign(RULE.today, { new: 1e9, join: 1e9 }); Object.assign(RULE.net, { new: 1e9, join: 1e9 });       // here as many people as asked
const [groups = 34, people = 5, metres = RULE.metres] = process.argv.slice(2).map(Number), HOURS = 6, HOME = "https://whereweskiing.com";
const R = Math.PI / 180, dist = (a, b) => Math.hypot((a[0] - b[0]) * 110540, (a[1] - b[1]) * 111320 * Math.cos(a[0] * R)), any = (l) => l[Math.floor(Math.random() * l.length)];
const hills = fs.readdirSync(new URL("../data", import.meta.url)).filter((f) => f.startsWith("geo_")).map((f) => {
  const geo = JSON.parse(fs.readFileSync(new URL(`../data/${f}`, import.meta.url))), ways = (kind) => geo.filter((g) => g.kind === kind).map((g) => g.lines.reduce((a, b) => (b.length > a.length ? b : a))).filter((l) => l.slice(1).reduce((s, p, i) => s + dist(l[i], p), 0) > 300);
  return { lifts: ways("lift"), runs: ways("run") };
}).filter((h) => h.lifts.length && h.runs.length);
const near = (list, p, some) => any([...list].sort((a, b) => dist(a[0], p) - dist(b[0], p)).slice(0, some));
function* day(h) {                                                      // a place for each second; rest = the phone does not move at all
  let at = any(h.lifts)[0], t = 0, lunch = false;
  function* go(line, v) { for (const to of line) { const from = at, d = dist(from, to); for (let s = v; s < d; s += v) { t++; yield { at: [from[0] + (to[0] - from[0]) * s / d, from[1] + (to[1] - from[1]) * s / d] }; } at = to; } }
  function* stay(sec, rest) { for (let i = 0; i < sec; i++) { t++; yield { at, rest }; } }
  for (;;) {
    const lift = near(h.lifts, at, 3); yield* go([lift[0]], 7); yield* stay(60 + Math.random() * 420); yield* go(lift, any([2.5, 5, 5]));
    if (!lunch && t > HOURS * 1600) { lunch = true; yield* stay(2700, true); }
    for (let i = 0; i < 4; i++) { const run = near(h.runs, at, 4); if (dist(run[0], at) > 250) break; yield* go(run, 6 + Math.random() * 6); yield* stay(Math.random() * 90); }
  }
}

let clock = Date.parse("2026-12-26T09:30-07:00"); Date.now = () => clock;
const n = { live: 0, group: 0, objects: 0, rows: 0 }, all = new Map();
class Store {
  data = new Map(); at = null;
  async get(k) { return structuredClone(this.data.get(k)); }
  async put(k, v) { this.data.set(k, structuredClone(v)); n.rows++; }
  async delete(k) { for (const x of [k].flat()) this.data.delete(x); n.rows++; }
  async deleteAll() { n.rows += this.data.size; this.data.clear(); }
  async getAlarm() { return this.at; }  async setAlarm(t) { this.at = t; n.rows++; }  async deleteAlarm() { this.at = null; }
}
const space = (Kind) => ({ idFromName: (k) => k, get: (k) => { const id = Kind.name + k; if (!all.has(id)) all.set(id, new Kind({ storage: new Store(), waitUntil() {} }, env)); return { fetch: (u, o) => { n.objects++; return all.get(id).fetch(new Request(u, o)); } }; } });
const env = { TRACCAR_KEY: "x" }; Object.assign(env, { GROUPS: space(Group), DOORS: space(Door), PHONES: space(Phone) }); let tells = 0; globalThis.fetch = async () => { tells++; return Response.json({ responses: [{ success: true }] }); };       // no cache here: the address book is asked each time (the worst case)
const ask = (path, body) => { n[path]++; return worker.fetch(new Request(`${HOME}/${path}`, { method: "POST", headers: { Origin: HOME, "CF-Connecting-IP": "1.1.1.1" }, body }), env, { waitUntil() {} }); };
const hex = () => [...crypto.getRandomValues(new Uint8Array(18))].map((b) => b.toString(16).padStart(2, "0")).join("");

const crowd = [], off = [], ages = []; let sent = 0;
for (let g = 0; g < groups; g++) {
  const h = any(hills); let code;
  for (let i = 0; i < people; i++) {
    const p = { key: hex(), live: hex(), walk: day(h), look: Math.floor(Math.random() * 600), next: 0, android: crowd.length % 2 }; p.now = p.walk.next().value;
    const r = await (await ask("group", JSON.stringify({ do: i ? "join" : "create", code, key: p.key, live: p.live, name: `P${i}` }))).json();
    await worker.fetch(new Request(`${HOME}/live`, { method: "POST", body: new URLSearchParams({ id: p.live, notificationToken: "t".repeat(40) }) }), env, { waitUntil() {} });
    p.code = code ||= r.code; p.n = r.you; p.friends = null; crowd.push(p);
  }
  for (const p of crowd.slice(-people)) p.mates = crowd.slice(-people);
}
for (let s = 1; s <= HOURS * 3600; s++) {
  clock += 1000;
  for (const p of crowd) {
    p.now = p.walk.next().value; const [lat, lon] = p.now.at;
    if (!p.last || (p.android ? s - p.lastAt >= RULE.android : dist(p.last, p.now.at) >= metres || s - p.lastAt >= RULE.minute)) {                  // the helper app
      p.last = p.now.at; p.lastAt = s; sent++;
      await ask("live", new URLSearchParams({ id: p.live, lat, lon, timestamp: Math.round(clock / 1e3), accuracy: 8, speed: p.now.rest ? 0 : 15 }));
    }
    if ((s + p.look) % 600 < 60) {                                      // looks at the page for a minute
      if ((s + p.look) % 600 === 0) p.next = s;
      if (s >= p.next) {
        const d = await (await ask("group", JSON.stringify({ do: "sync", code: p.code, key: p.key, pos: { lat, lon, acc: 8, age: 0 } }))).json(); p.next = s + d.next / 1e3;
        for (const f of d.people) if (f.n !== p.n) { const m = p.mates.find((x) => x.n === f.n); off.push(f.lat == null ? 1e4 : dist([f.lat, f.lon], m.now.at)); ages.push(f.age / 1e3); }
      }
    }
  }
}
/* The way home after 5 PM: some forgot to stop the helper app. 120 km = Keystone to Denver; every position is thrown away. */
const asked = tells; const FORGET = 1 / 3, KM = 120, skied = { ...n }, lost = crowd.filter(() => Math.random() < FORGET), cache = new Map();
globalThis.caches = { default: { async match(u) { const x = cache.get(u); return x && x.end > clock ? new Response(x.text) : undefined; }, async put(u, r) { cache.set(u, { text: await r.text(), end: clock + 1e3 * r.headers.get("Cache-Control").match(/\d+/)[0] }); }, async delete(u) { cache.delete(u); } } };
clock += 24 * 3600e3;
for (let m = metres; m <= KM * 1000; m += metres) { clock += metres / 25 * 1e3; for (const p of lost) await ask("live", new URLSearchParams({ id: p.live, lat: 39.7, lon: -105.5, timestamp: Math.round(clock / 1e3), accuracy: 8 })); }
const home = { live: n.live - skied.live, objects: n.objects - skied.objects }; Object.assign(n, skied);
const N = crowd.length, looks = N * HOURS * 6, other = Math.round(looks * 1.3), sum = n.live + n.group + other, pc = (x) => `${x.toLocaleString("en-US").padStart(7)}  ${(x / 1e3).toFixed(0).padStart(3)}%`, q = (l, f) => Math.round(l.sort((a, b) => a - b)[Math.floor(l.length * f)]);
console.log(`${N} people in ${groups} groups, ${HOURS} h, a position every ${metres} m or ${RULE.minute} s (Android: ${RULE.android} s)          of 100,000 a day`);
console.log(`  helper app, locked phone      ${pc(n.live)}   (${Math.round(sent / N)} a person)`);
console.log(`  page, positions of friends    ${pc(n.group)}`);
console.log(`  page, lifts and weather       ${pc(other)}   (estimate: 1.3 at each look)`);
console.log(`  = questions to the server     ${pc(sum)}`);
console.log(`  questions to the small stores ${pc(n.objects)}   (without a cache)`);
console.log(`  "send your position now": ${(asked / N / HOURS).toFixed(2)} for each phone and hour`);
console.log(`  saved rows                    ${pc(n.rows)}`);
console.log(`A friend on the map is ${q(off, .5)} m beside the real place (middle), ${q(off, .95)} m or less in 95%; the position is ${q(ages, .5)} s old (middle), 95%: ${q(ages, .95)} s`);
console.log(`Forgotten on the way home (${KM} km): ${lost.length} people = ${pc(home.live).trim()} more questions, ${home.objects} to the small stores. If all ${N} forget: ${pc(Math.round(N * KM * 1e3 / metres)).trim()}`);

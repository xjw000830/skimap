/* Rules of a group of friends who see each other on the map (page part: web/friends.js). Only the rules: no network, no storage.
 * So the same file runs in the test on this computer (tools/try) and on the public server (worker.js).
 *
 *   answer(group, question, now) -> { group, status, reply }      group: as saved before (null: there is none); null back: delete it
 *
 * question: { do: "create" | "join" | "sync" | "leave", key, name, pos: { lat, lon, acc, age } }
 *   key   a secret made by the phone; it tells who asks. Nobody else ever gets it: others see only a number.
 *   live  a second secret, only for the helper app Traccar Client, which sends the position while the phone is locked: { do: "live", live, pos }.
 *         It can only set the position of its person: no list, no names.
 *   age   how old the position is, in ms. Times of phones are not compared, because their clocks may be wrong.
 * To join = to share. To leave deletes the person and the position at once. Only the newest position is kept, never a track. */
export const RULE = { people: 12, pos: 2 * 3600e3, name: 20, near: 5e3, fast: 20e3, slow: 60e3, many: 2000, metres: 300 };       // metres: the helper app sends after this distance (tools/ski_day.mjs shows what it costs)

/* Every group ends at 5 PM in Colorado: the lifts are closed, and nobody shares a position by mistake on the way home. A group made from 4 PM on is
 * for night skiing (Keystone, Steamboat): it ends at 10 PM. One made from 9 PM on is for tomorrow: it ends at 5 PM. */
const CLOCK = new Intl.DateTimeFormat("en-GB", { timeZone: "America/Denver", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });
const until = (hour, t) => { const [h, m, s] = CLOCK.format(t).split(":").map(Number); return (hour * 3600 - h * 3600 - m * 60 - s) * 1000; };
export function endOf(made) {
  const hour = until(16, made) <= 0 && until(21, made) > 0 ? 22 : 17, d = until(hour, made), end = made + (d > 0 ? d : d + 24 * 3600e3);
  return end + until(hour, end);                                            // else 1 hour wrong on the 2 days when the clocks change
}

/* 6 digits: easy to type in the cold. Only 1,000,000 codes, so worker.js allows only a few wrong ones */
export function newCode() {
  return String(crypto.getRandomValues(new Uint32Array(1))[0] % 1e6).padStart(6, "0");
}
export const cleanCode = (t) => { const c = String(t ?? "").replace(/[\s-]/g, ""); return /^[0-9]{6}$/.test(c) ? c : null; };

export const cleanLive = (t) => (/^[0-9a-f]{36}$/.test(t) ? t : null);

const cleanName = (t) => [...String(t ?? "").replace(/[\p{C}\s]+/gu, " ").trim()].slice(0, RULE.name).join("").trim();
function freeName(people, want, self) {                                // a second Ben becomes "Ben 2"
  const used = new Set(people.filter((p) => p !== self).map((p) => p.name.toLowerCase()));
  let name = want; for (let i = 2; used.has(name.toLowerCase()); i++) name = `${want} ${i}`;
  return name;
}
function cleanPos(p, now) {
  if (!p || typeof p !== "object") return null;
  const { lat, lon, acc, age } = p, ok = [lat, lon, acc, age].every(Number.isFinite) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;
  return ok ? { lat: +lat.toFixed(5), lon: +lon.toFixed(5), acc: Math.round(Math.min(Math.max(acc, 0), 1e5)), at: now - Math.max(0, age) } : null;
}
/* what is too old goes away; null = the group is over */
export function tidy(group, now) {
  if (!group || !(now < group.ends) || !group.people.length) return null;
  for (const p of group.people) if (p.pos && now - p.pos.at >= RULE.pos) { p.pos = null; delete p.last; delete p.rest; }
  return group;
}
/* A phone with the helper app is silent: does its person rest, or is there no signal? While it moves, the app sends every 5 minutes at the latest.
 * When it comes to rest it sends one position more, earlier and nearer than its rule says; the next early one is the start again. */
const EVERY = 300e3;
function rest(p, slow, now) {
  const was = p.last, early = was && p.pos.at - was.at < EVERY - 10e3 && meters(was, p.pos) < RULE.metres * .95;
  p.rest = !!(early && slow && !p.rest); p.last = { lat: p.pos.lat, lon: p.pos.lon, at: p.pos.at }; p.heard = now;
}
const quiet = (p, now) => (p.rest ? { rest: now - p.last.at } : p.heard && now - Math.max(p.pos.at, p.heard) > EVERY + 60e3 ? { lost: true } : {});

/* when something has to be deleted next */
export const due = (group) => Math.min(group.ends, ...group.people.filter((p) => p.pos).map((p) => p.pos.at + RULE.pos));
/* When this phone should ask again. Often only when a friend is there too (a position newer than 90 s = the page is open there), or in the first
 * 10 minutes, when friends join. A friend with the helper app moves only every minute or two, so that is no reason to ask often.
 * After `many` positions (12 people on a normal day send about 1,300) the group asks slowly until it ends.
 * The server says it, so it can be changed here at any time, also for pages that are open. */
const meters = (a, b) => Math.hypot((a.lat - b.lat) * 110540, (a.lon - b.lon) * 111320 * Math.cos(a.lat * Math.PI / 180));
/* Two friends look at the page and are 30 to 500 m apart: they probably look for each other */
const search = (group, me, now) => group.people.some((p) => p !== me && p.pos && me.pos && now - p.page < 70e3 && meters(p.pos, me.pos) > 30 && meters(p.pos, me.pos) < 500);
const pace = (group, me, now) => ((group.sent || 0) < RULE.many && search(group, me, now) ? RULE.near : (group.sent || 0) < RULE.many && (now - group.made < 600e3 || group.people.some((p) => p !== me && p.pos && now - p.pos.at < 90e3 && !(now - p.heard < 600e3))) ? RULE.fast : RULE.slow);
const view = (group, me, now) => ({
  next: pace(group, me, now), metres: RULE.metres, ...(me.heard && { heard: now - me.heard }),       // heard: the last news from my helper app
  code: group.code, left: group.ends - now, you: me.n,
  people: group.people.map((p) => ({ n: p.n, name: p.name, ...(p.pos && { lat: p.pos.lat, lon: p.pos.lon, acc: p.pos.acc, age: now - p.pos.at, ...quiet(p, now) }) })),
});

export function answer(group, q, now, code) {
  group = tidy(group, now);
  const no = (status, why) => ({ group, status, reply: { why } });
  const take = (p) => { const pos = cleanPos(q.pos, now); if (!pos || now - pos.at >= RULE.pos || p.pos && pos.at < p.pos.at) return false; p.pos = pos; group.sent = (group.sent || 0) + 1; return true; };       // a late answer never puts somebody back
  if (q?.do === "live") {
    const p = cleanLive(q.live) && group?.people.find((x) => x.live === q.live);
    if (!p) return no(404, "gone");
    if (take(p)) rest(p, q.slow === true, now); else p.heard = now;
    return { group, status: 200, reply: {} };
  }
  if (typeof q?.key !== "string" || q.key.length < 20 || q.key.length > 64) return no(400, "bad");
  if (q.do === "create") {
    if (group) return no(409, "taken");                                // this code is in use: the server tries another one
    group = { code, made: now, ends: endOf(now), next: 1, people: [] };
  }
  if (!group) return no(404, "gone");
  let me = group.people.find((p) => p.key === q.key);
  if (q.do === "leave") {
    group.people = group.people.filter((p) => p !== me);
    return { group: tidy(group, now), status: 200, reply: {} };
  }
  if (!me) {
    if (q.do === "sync") return no(404, "gone");
    const name = cleanName(q.name);
    if (!name) return no(400, "name");
    if (group.people.length >= RULE.people) return no(403, "full");
    group.people.push(me = { n: group.next++, key: q.key, name: freeName(group.people, name), pos: null });
  } else if (cleanName(q.name)) me.name = freeName(group.people, cleanName(q.name), me);
  if (cleanLive(q.live)) me.live = q.live;
  if (take(me)) { me.page = now; if (me.rest && meters(me.last, me.pos) > 100) me.rest = false; }
  return { group, status: 200, reply: view(group, me, now) };
}

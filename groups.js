/* Rules of a group of friends who see each other on the map (page part: web/friends.js). Only the rules: no network, no storage.
 * So the same file runs in the test on this computer (tools/try) and on the public server (worker.js).
 *
 *   answer(group, question, now) -> { group, status, reply, ask }      group: as saved before (null: there is none); null back: delete it
 *                                                                  ask: helper apps that should send their position now (worker.js, class Phone)
 *
 * question: { do: "create" | "join" | "sync" | "again" | "leave", key, name, pos: { lat, lon, acc, age, v, h } }       v, h: speed (m/s) and direction, or null
 *   key   a secret made by the phone; it tells who asks. Nobody else ever gets it: others see only a number.
 *   live  a second secret, only for the helper app Traccar Client, which sends the position while the phone is locked: { do: "live", live, pos }.
 *         It can only set the position of its person: no list, no names.
 *   age   how old the position is, in ms. Times of phones are not compared, because their clocks may be wrong.
 * To join = to go live. "leave" (the button "Leave group") deletes the person and the position at once. "again" = the button "Resume" or "Go live" of somebody who is paused. A position is kept only at a resort, and only the newest one, never a track. */
/* The rules, simple on purpose:
 *   page open (screen on)   it sends its position and asks for the others every 10 s (`every`); after `many` positions in a group (a very busy day) every 60 s
 *   helper app (locked)     Traccar Client sends always, also while the person stands still. iPhone: after 100 m (`metres`) or 60 s (`minute`);
 *                           Android: every 30 s (`android`), because with a distance its GPS gives no point at all to somebody who stands still.
 *                           Its "stop detection" must be off: it takes a chairlift for rest and turns GPS off (a real ski day, 2026-12-21: grey for 30 to 40 min)
 *   on the map              coloured while the position is less than 3 minutes old, grey after that (web/friends.js) */
export const RULE = { people: 12, pos: 2 * 3600e3, name: 20, every: 10e3, slow: 60e3, many: 20000,
  metres: 100, minute: 60, android: 30,                                             // the helper app: after this distance (m) or this time (s); cost: tools/ski_day.mjs
  silent: 180e3, ask: 900e3,                                           // somebody looks at a friend whose app is silent for 3 min: ask that phone, at most every 15 min (iPhones allow only a few such messages an hour)
  /* How many people can start to share on one day (it ends at midnight UTC, as Cloudflare's free limits do: 5 PM in Colorado, 6 PM in summer). One shared hour costs up to
   * 0.28% of the free limit (measured on real ski days), so 75 people with 4 hours each fit, with some room for all other visits. The last places are only for friends of groups that
   * exist already: new = no new group from so many people on, join = nobody at all.
   * net: the same for one internet connection, so that one person or script cannot take all places; not too small, because a whole lodge can share one Wi-Fi */
  today: { new: 60, join: 75 }, net: { new: 15, join: 25 },
  settle: 900e3, away: 600e3 };                                        // 15 min at a resort = it is the own one; then 10 min outside of it = gone home; also 10 min of the helper app before any resort

/* The resorts: middle of the lifts and their reach in km (made from data/geo_*.json, checked by tools/check_groups.mjs) */
export const HILLS = [[39.628, -105.877, 1.6], [39.174, -106.845, 4.3], [39.6, -106.53, 4.6], [39.474, -106.078, 3.5], [39.478, -106.158, 2.6], [38.899, -106.946, 1.9], [39.941, -105.594, 1.4],
  [39.576, -105.936, 3.7], [39.678, -105.9, 2.3], [39.186, -106.949, 3.8], [40.453, -106.772, 2.7], [39.603, -106.355, 5.6], [39.864, -105.777, 3.3],
  [40.57, -111.653, 2.2], [40.579, -111.623, 1.8], [40.591, -111.579, 1.6], [40.613, -111.604, 1.6], [40.619, -111.484, 3.8], [41.201, -111.863, 2.0], [40.65, -111.546, 6.0], [41.382, -111.769, 4.2], [40.38, -111.588, 1.8],
  [37.912, -107.839, 3.5], [38.512, -106.34, 2.0]];
const within = (i, p) => { const [lat, lon, km] = HILLS[i]; return meters(p, { lat, lon }) < (km + 3) * 1000; };       // 3 km more: parking lots, the village, and a resort that is linked by a lift or run (Alta and Snowbird)
export const atResort = (p) => HILLS.some((_, i) => within(i, p));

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
  const { lat, lon, acc, age, v, h } = p, part = (x, max) => (Number.isFinite(x) && x >= 0 && x <= max ? +x.toFixed(1) : null), ok = [lat, lon, acc, age].every(Number.isFinite) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;
  return ok ? { lat: +lat.toFixed(5), lon: +lon.toFixed(5), acc: Math.round(Math.min(Math.max(acc, 0), 1e5)), at: now - Math.max(0, age), v: part(v, 60), h: part(h, 360) } : null;
}
/* what is too old goes away; null = the group is over */
export function tidy(group, now) {
  if (!group || !(now < group.ends) || !group.people.length) return null;
  for (const p of group.people) if (p.pos && now - p.pos.at >= RULE.pos) p.pos = null;
  return group;
}
/* One wild GPS point of a locked phone is not shown: faster than anybody skis. Two in a row: it is true */
const wild = (p, pos) => p.pos && pos.at - p.pos.at < 120e3 && meters(p.pos, pos) > 35 * (pos.at - p.pos.at) / 1e3 + 100 && (p.odd = !p.odd);
/* Friends see somebody only at a resort: a position from anywhere else (home, the road) is deleted here and never sent to them, they read "Not at a resort" (away).
 * Who is outside the own resort for 10 minutes is not live any more: nothing more is taken, and the helper app is told to stop. The same for a helper app that sends for 10 minutes and was at no resort yet (the evening before, or at home:
 * nobody sees anything of that, it only costs battery). Without the helper app nobody is paused before the resort: nothing runs then when the page is closed. No other resort brings somebody back,
 * only the button "Resume" (do: "again"). The own resort = the first one where somebody stays for 15 minutes, so who only drives past one in the morning (I-70 at
 * Loveland) does not belong to it. -> true: not live */
function home(p, now) {
  if (p.left) { p.pos = null; return true; }
  if (typeof p.hill !== "number") {
    const i = p.near && within(p.near.i, p.pos) ? p.near.i : HILLS.findIndex((_, k) => within(k, p.pos));
    if (i < 0) { delete p.near; p.pos = null; p.away = true; if (!p.heard) return false; p.out ??= now; if (now - p.out < RULE.away) return false; p.left = now; delete p.away; delete p.page; return true; }       // at no resort yet
    delete p.away; delete p.out; if (p.near?.i !== i) p.near = { i, at: now };
    if (now - p.near.at < RULE.settle) return false;
    p.hill = i; delete p.near;
  }
  if (within(p.hill, p.pos)) { delete p.out; delete p.away; return false; }
  p.out ??= now; p.pos = null; p.away = true; if (now - p.out < RULE.away) return false;
  p.left = now; delete p.away; delete p.page; return true;
}

/* Sums for the owner's numbers (worker.js, "Visitor numbers"): how long people shared, and how long of that they were grey for the others, because the next
 * position came later than 3 minutes. app: people with the helper app. Only sums of the whole group: no name, no place, not who */
function shared(group, ms, app) {
  const s = group.sum ??= { all: 0, grey: 0, app: 0, app_grey: 0 }, grey = Math.max(0, ms - RULE.silent);
  s.all += ms; s.grey += grey; if (app) { s.app += ms; s.app_grey += grey; }
}
export const totals = (group) => { const n = group.next - 1, s = group.sum || {}, min = (x) => Math.round((x || 0) / 60e3);
  return { groups: 1, groups_2: +(n > 1), group_people: n, positions: group.sent || 0, min_all: min(s.all), min_grey: min(s.grey), min_app: min(s.app), min_app_grey: min(s.app_grey) }; };

/* when something has to be deleted next */
export const due = (group) => Math.min(group.ends, ...group.people.filter((p) => p.pos).map((p) => p.pos.at + RULE.pos));
const meters = (a, b) => Math.hypot((a.lat - b.lat) * 110540, (a.lon - b.lon) * 111320 * Math.cos(a.lat * Math.PI / 180));
/* When this phone should ask again: every 10 s; slower only in a very busy group. The server says it, so it can be changed here at any time, also for pages that are open */
const pace = (group) => ((group.sent || 0) >= RULE.many ? RULE.slow : RULE.every);
const view = (group, me, now) => ({
  next: pace(group), metres: RULE.metres, minute: RULE.minute, android: RULE.android, ...(me.heard && { heard: now - me.heard }),       // heard: the last news from my helper app
  code: group.code, left: group.ends - now, you: me.n,
  people: group.people.map((p) => ({ n: p.n, name: p.name, ...(p.pos && { lat: p.pos.lat, lon: p.pos.lon, acc: p.pos.acc, age: now - p.pos.at, ...(now - p.pos.at < 120e3 && { v: p.pos.v, h: p.pos.h }) }), ...(p.away && { away: true }), ...(p.left && { left: now - p.left, ...(typeof p.hill !== "number" && { early: true }) }) })),       // left: not live since; early: was at no resort before that
});

export function answer(group, q, now, code) {
  group = tidy(group, now);
  const no = (status, why) => ({ group, status, reply: { why } });
  const take = (p) => { const pos = cleanPos(q.pos, now); if (!pos || now - pos.at >= RULE.pos || p.pos && pos.at < p.pos.at || q.do === "live" && wild(p, pos)) return false; p.odd = false; if (p.pos) shared(group, pos.at - p.pos.at, !!p.heard); p.pos = pos; group.sent = (group.sent || 0) + 1; return true; };       // a late answer never puts somebody back
  if (q?.do === "live") {
    const p = cleanLive(q.live) && group?.people.find((x) => x.live === q.live);
    if (!p) return no(404, "gone");
    p.heard = now; if (take(p) && home(p, now)) return no(404, "gone");
    return { group, status: 200, reply: {} };
  }
  if (typeof q?.key !== "string" || q.key.length < 20 || q.key.length > 64) return no(400, "bad");
  if (q.do === "create") {
    if (group) return no(409, "taken");                                // this code is in use: the server tries another one
    group = { code, made: now, ends: endOf(now), next: 1, people: [] };
  }
  if (!group) return no(404, "gone");
  let me = group.people.find((p) => p.key === q.key || p.more?.includes(q.key));       // more: the same person in another window
  if (q.do === "leave") {
    group.people = group.people.filter((p) => p !== me);
    return { group: tidy(group, now), status: 200, reply: {} };
  }
  if (!me) {
    if (q.do !== "create" && q.do !== "join") return no(404, "gone");
    const name = cleanName(q.name);
    if (!name) return no(400, "name");
    /* The name is in the group already: Safari and the Home Screen app of one iPhone do not know of each other, so somebody can join twice and
     * then has two dots. The page asks (twin: "ask"), and says "yes" = the same person, or "no" = another Ben. Pages from before Dec 22, 2026 do not say twin */
    const twin = group.people.find((p) => p.name.toLowerCase() === name.toLowerCase());
    if (twin && q.twin === "ask") return no(409, "twin");
    if (twin && q.twin === "yes") { twin.more = [...(twin.more || []), q.key].slice(-4); me = twin; }
    else if (group.people.length >= RULE.people) return no(403, "full");
    else group.people.push(me = { n: group.next++, key: q.key, name: freeName(group.people, name), pos: null });
  } else if (cleanName(q.name)) me.name = freeName(group.people, cleanName(q.name), me);
  if (cleanLive(q.live)) me.live = q.live;
  if (q.do === "again") for (const k of ["left", "out", "hill", "near", "away", "page"]) delete me[k];
  if (take(me) && !home(me, now)) me.page = now;
  const ask = group.people.filter((p) => p !== me && p.live && p.heard && p.pos && now - Math.max(p.heard, p.page || 0) > RULE.silent && !(now - p.asked < RULE.ask));
  for (const p of ask) p.asked = now;
  return { group, status: 200, reply: view(group, me, now), ask: ask.map((p) => p.live) };
}

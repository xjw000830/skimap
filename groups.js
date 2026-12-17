/* Rules of a group of friends who see each other on the map (page part: web/friends.js). Only the rules: no network, no storage.
 * So the same file runs in the test on this computer (tools/try) and on the public server (worker.js).
 *
 *   answer(group, question, now) -> { group, status, reply }      group: as saved before (null: there is none); null back: delete it
 *
 * question: { do: "create" | "join" | "sync" | "leave", key, name, pos: { lat, lon, acc, age } }
 *   key   a secret made by the phone; it tells who asks. Nobody else ever gets it: others see only a number.
 *   age   how old the position is, in ms. Times of phones are not compared, because their clocks may be wrong.
 * To join = to share. To leave deletes the person and the position at once. Only the newest position is kept, never a track. */
export const RULE = { people: 12, group: 24 * 3600e3, pos: 2 * 3600e3, name: 20 };
const SIGNS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";                        // 32, without 0 O 1 I: 6 of them = 1,073,741,824 codes

export function newCode() {
  return [...crypto.getRandomValues(new Uint8Array(6))].map((b) => SIGNS[b % 32]).join("");
}
export const cleanCode = (t) => { const c = String(t ?? "").toUpperCase().replace(/[\s-]/g, ""); return /^[A-HJ-NP-Z2-9]{6}$/.test(c) ? c : null; };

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
  if (!group || now - group.made >= RULE.group || !group.people.length) return null;
  for (const p of group.people) if (p.pos && now - p.pos.at >= RULE.pos) p.pos = null;
  return group;
}
/* when something has to be deleted next */
export const due = (group) => Math.min(group.made + RULE.group, ...group.people.filter((p) => p.pos).map((p) => p.pos.at + RULE.pos));
const view = (group, me, now) => ({
  code: group.code, left: group.made + RULE.group - now, you: me.n,
  people: group.people.map((p) => ({ n: p.n, name: p.name, ...(p.pos && { lat: p.pos.lat, lon: p.pos.lon, acc: p.pos.acc, age: now - p.pos.at }) })),
});

export function answer(group, q, now, code) {
  group = tidy(group, now);
  const no = (status, why) => ({ group, status, reply: { why } });
  if (typeof q?.key !== "string" || q.key.length < 20 || q.key.length > 64) return no(400, "bad");
  if (q.do === "create") {
    if (group) return no(409, "taken");                                // this code is in use: the server tries another one
    group = { code, made: now, next: 1, people: [] };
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
  const pos = cleanPos(q.pos, now);
  if (pos && now - pos.at < RULE.pos && (!me.pos || pos.at >= me.pos.at)) me.pos = pos;       // a late answer never puts somebody back
  return { group, status: 200, reply: view(group, me, now) };
}

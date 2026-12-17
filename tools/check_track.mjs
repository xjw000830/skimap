/* Does the dot sit on the right run or lift?  node tools/check_track.mjs [people for each resort = 6] [metres]
 * Plays 2 hours of skiing on the real maps (web/gen/*.bin) with the GPS errors of phones, and asks web/track.js. Compared with the old way:
 * the nearest line. The true place is known, because the skier is invented.
 *   errors     a slow drift of 4 to 6 m (PLoS One 2025), and every few minutes a wild point 40 to 130 m away
 *   on a run   the skier turns and uses the whole width: up to about 20 m beside the drawn line
 * Not in this test: skiing beside the runs, a map line that is wrong, long time without any GPS. */
import fs from "node:fs";
import { gunzipSync } from "node:zlib";
import "../web/track.js";
const [PEOPLE = 6, METRES = 100] = process.argv.slice(2).map(Number), R = Math.PI / 180, EXAG = 1.35, HOURS = 2;
let seed = 7; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; }, gauss = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());
const any = (l) => l[Math.floor(rnd() * l.length)], hyp = Math.hypot;

function open(key) {                                                    // the map file, read as web/map3d.js does
  const raw = gunzipSync(fs.readFileSync(new URL(`../web/gen/${key}.bin`, import.meta.url))), len = raw.readUInt32LE(0), m = JSON.parse(raw.subarray(4, 4 + len).toString());
  const n = m.nx * m.ny, H = new Float32Array(n), q = new Int32Array(n);
  for (let k = 0; k < n; k++) {
    const z = raw[4 + len + k] | raw[4 + len + n + k] << 8, W = k % m.nx ? q[k - 1] : 0, N = k >= m.nx ? q[k - m.nx] : 0;
    q[k] = (z & 1 ? -(z + 1) / 2 : z / 2) + (k % m.nx && k >= m.nx ? W + N - q[k - m.nx - 1] : W + N); H[k] = (q[k] * m.hq) * EXAG;
  }
  const high = (x, z) => { const i = Math.max(0, Math.min(m.nx - 1, Math.round((x - m.x0) / m.step))), j = Math.max(0, Math.min(m.ny - 1, Math.round((m.y1 + z) / m.step))); return H[j * m.nx + i]; };
  return Object.values(m.lines).map((f) => ({ ...f, pts: f.lines.map((a) => { const p = []; for (let k = 0, x = 0, y = 0; k < a.length; k += 2) { x += a[k] / 10; y += a[k + 1] / 10; p.push(x, high(x, -y), -y); } return p; }) }));
}

function* day(ways) {                                                   // the true place, second by second: { x, z, v, h, w }
  const lifts = ways.filter((w) => w.lift && w.len > 300), runs = ways.filter((w) => !w.lift && !w.area && w.len > 200 && w.down);
  const end = (w, last) => { const k = last ? w.n - 1 : 0; return [w.p[3 * k], w.p[3 * k + 2]]; }, top = (w) => end(w, w.down < 0), start = (w) => end(w, false);
  const near = (list, f, p, some) => any([...list].sort((a, b) => hyp(f(a)[0] - p[0], f(a)[1] - p[1]) - hyp(f(b)[0] - p[0], f(b)[1] - p[1])).slice(0, some)), gap = (a, b) => hyp(a[0] - b[0], a[1] - b[1]);
  const at = (w, s) => { s = Math.max(0, Math.min(w.len, s)); let k = 1; while (k < w.n - 1 && w.s[k] < s) k++; const t = (s - w.s[k - 1]) / (w.s[k] - w.s[k - 1] || 1), p = w.p, ax = p[3 * k - 3], az = p[3 * k - 1]; return [ax + t * (p[3 * k] - ax), az + t * (p[3 * k + 2] - az), Math.atan2(p[3 * k] - ax, -(p[3 * k + 2] - az)) / R]; };
  let p = start(any(lifts));
  function* move(to, v) { const d = gap(p, to), a = p, h = Math.atan2(to[0] - a[0], -(to[1] - a[1])) / R; for (let s = v; s < d; s += v) { p = [a[0] + (to[0] - a[0]) * s / d, a[1] + (to[1] - a[1]) * s / d]; yield { x: p[0], z: p[1], v, h, w: null }; } }
  function* stand(sec, w) { for (let i = 0; i < sec; i++) yield { x: p[0], z: p[1], v: 0, h: null, w }; }
  for (;;) {
    const lift = near(lifts, start, p, 3); yield* move(start(lift), 4); yield* stand(40 + rnd() * 300, null);
    for (let s = 0, v = any([2.5, 5, 5]); s < lift.len; s += v) { const q = at(lift, s); p = [q[0], q[1]]; yield { x: p[0], z: p[1], v, h: q[2], w: lift }; if (rnd() < .002) yield* stand(20 + rnd() * 60, lift); }
    for (let i = 0; i < 5; i++) {
      const run = near(runs, top, p, 5); if (gap(top(run), p) > 200) break; yield* move(top(run), 5);
      const v = 5 + rnd() * 8, phase = rnd() * 6; let side = 0;
      for (let s = 0; s < run.len; s += v * .85) {                      // turns of about 60 m, and a slow change of side
        side = side * .97 + gauss() * 2; const q = at(run, run.down < 0 ? run.len - s : s), h = q[2] + (run.down < 0 ? 180 : 0), b = Math.max(-20, Math.min(20, side + 7 * Math.sin(s / 10 + phase)));
        p = [q[0] + b * Math.cos(h * R), q[1] + b * Math.sin(h * R)]; yield { x: p[0], z: p[1], v, h: h + 35 * Math.cos(s / 10 + phase), w: run };
        if (rnd() < .012) yield* stand(10 + rnd() * 60, run);
      }
    }
  }
}

const geo = { lat: 39.5, lon: -106, ll: (x, z) => ({ lat: 39.5 - z / 110540, lon: -106 + x / (111320 * Math.cos(39.5 * R)) }), xz: (p) => ({ x: (p.lon + 106) * 111320 * Math.cos(39.5 * R), z: -(p.lat - 39.5) * 110540 }) };
const T = { all: 0 }, add = (k, v) => { (T[k] ||= []).push(v); }, mean = (k) => (T[k] || [0]).reduce((a, b) => a + b, 0) / (T[k]?.length || 1), pc = (k) => `${(100 * mean(k)).toFixed(1).padStart(5)}%`, q = (k, f) => T[k].sort((a, b) => a - b)[Math.floor(T[k].length * f)];
const same = (a, b) => a === b || !!a && !!b && a.f.name && a.f.name === b.f.name && a.lift === b.lift;
let ms = 0, steps = 0;
for (const file of fs.readdirSync(new URL("../web/gen", import.meta.url)).filter((f) => f.endsWith(".bin"))) {
  const net = Track.net(open(file.slice(0, -4)));
  const nearest = (x, z) => { let b = null; for (const w of net.ways) for (let k = 1; k < w.n; k++) { const p = w.p, ax = p[3 * k - 3] - x, az = p[3 * k - 1] - z; if (Math.abs(ax) > 600 || Math.abs(az) > 600) continue; const dx = p[3 * k] - x - ax, dz = p[3 * k + 2] - z - az, t = Math.max(0, Math.min(1, -(ax * dx + az * dz) / (dx * dx + dz * dz || 1))), d = hyp(ax + t * dx, az + t * dz); if (!b || d < b.d) b = { w, d }; } return b && b.d < 40 ? b.w : null; };
  for (let i = 0; i < PEOPLE; i++) {
    const tidy = Track.clean(), drift = [0, 0], size = any([4, 4, 6]); let me = null, pal = null, one = null, two = null, last = null, quiet = 0, sent = null, was = null, jump = 0, far = null, oldDot = null, rawDot = null;
    const walk = day(net.ways);
    for (let t = 0; t < HOURS * 3600; t++) {
      const p = walk.next().value; for (const c of [0, 1]) drift[c] = drift[c] * .98 + gauss() * size / 1.42 * .2;      // about `size` m in the middle
      if (!jump && rnd() < .004) { jump = 1 + Math.floor(rnd() * 2); const a = rnd() * 6.3, d = 40 + rnd() * 90; far = [d * Math.cos(a), d * Math.sin(a)]; }
      const e = jump ? (jump--, far) : drift, raw = { x: p.x + e[0] + gauss(), z: p.z + e[1] + gauss() };
      const fix = { ...geo.ll(raw.x, raw.z), acc: size * 1.5, v: Math.max(0, p.v + gauss() * .4), h: p.h == null ? null : (p.h + gauss() * 12 + 720) % 360, t: t * 1000 };
      const t0 = performance.now(), c = tidy(fix); if (c) me = net.follow(me, { ...geo.xz(c), acc: c.acc, v: c.v, h: c.h, t: c.t }); ms += performance.now() - t0; steps++;
      const kind = p.w ? (p.w.lift ? "lift" : "run") : null;
      if (t % 5 === 0 && kind) { add(`${kind} new`, +same(me.w, p.w)); add(`${kind} old`, +same(nearest(raw.x, raw.z), p.w)); if (me.w && me.w.lift !== p.w.lift) add(`${kind} mix`, 1); else add(`${kind} mix`, 0); }
      add("off new", hyp(me.at[0] - p.x, me.at[2] - p.z)); add("off raw", hyp(raw.x - p.x, raw.z - p.z));
      if (p.v === 0 && oldDot) { add("shake new", hyp(me.at[0] - oldDot[0], me.at[2] - oldDot[2])); add("shake raw", hyp(raw.x - rawDot.x, raw.z - rawDot.z)); } oldDot = p.v === 0 ? me.at : null; rawDot = raw;
      // the same person as a friend with a locked phone: a position after METRES, and one when the phone comes to rest
      quiet = p.v === 0 ? quiet + 1 : 0; const rest = quiet === 60;                   // the app notices a stop after 60 s
      if (!sent || !jump && (rest || hyp(raw.x - sent.x, raw.z - sent.z) >= METRES)) { sent = { ...raw, t }; const f = { ...raw, acc: fix.acc, v: rest ? 0 : fix.v, h: fix.h, t: t * 1000 }; pal = net.follow(pal, f); one = net.follow(null, f); two = last ? net.follow(net.follow(null, last), f) : one; last = f; }
      const g = net.ahead(pal, t - sent.t, METRES * .9); add("pal plain", hyp(sent.x - p.x, sent.z - p.z)); add("pal new", hyp(g[0] - p.x, g[2] - p.z)); if (kind && t % 5 === 0) { add(`pal ${kind}`, +same(pal.w, p.w)); add(`one ${kind}`, +same(one.w, p.w)); add(`two ${kind}`, +same(two.w, p.w)); }
      if (process.env.WHY) { const b = hyp(g[0] - p.x, g[2] - p.z); add(`why ${kind} ${p.v ? "moves" : quiet < 60 ? "just stopped" : "rests"} ${same(pal.w, p.w) ? "right" : "wrong"}`, b); const m = hyp(me.at[0] - p.x, me.at[2] - p.z); add(`me ${kind} ${p.v ? "moves" : "stands"} ${same(me.w, p.w) ? "right" : "wrong"}`, m); }
      was = p;
    }
  }
}
console.log(`${steps / 3600 | 0} hours of skiing on ${fs.readdirSync(new URL("../web/gen", import.meta.url)).filter((f) => f.endsWith(".bin")).length} maps`);
console.log(`my dot             nearest line (old)   new`);
console.log(`  right lift       ${pc("lift old")}              ${pc("lift new")}   (a run shown on a lift: ${pc("lift mix").trim()})`);
console.log(`  right run        ${pc("run old")}              ${pc("run new")}   (a lift shown on a run: ${pc("run mix").trim()})`);
console.log(`  beside the truth ${q("off raw", .5).toFixed(0)} m, 99%: ${q("off raw", .99).toFixed(0)} m      ${q("off new", .5).toFixed(0)} m, 99%: ${q("off new", .99).toFixed(0)} m`);
console.log(`  jumps while I stand, each second  ${mean("shake raw").toFixed(1)} m -> ${mean("shake new").toFixed(1)} m`);
console.log(`a friend, locked phone, every ${METRES} m: right lift ${pc("pal lift").trim()}, right run ${pc("pal run").trim()}`);
console.log(`  just opened the page, only the last position known: ${pc("one lift").trim()}, ${pc("one run").trim()}; the last two known: ${pc("two lift").trim()}, ${pc("two run").trim()}`);
console.log(`  beside the truth: last position ${q("pal plain", .5).toFixed(0)} m (95%: ${q("pal plain", .95).toFixed(0)} m), moved on along the line ${q("pal new", .5).toFixed(0)} m (95%: ${q("pal new", .95).toFixed(0)} m)`);
console.log(`  work for the phone: ${(ms / steps).toFixed(3)} ms for each point`);
if (process.env.WHY) for (const k of Object.keys(T).filter((k) => /^(why|me) /.test(k)).sort()) console.log(k.padEnd(36), String(T[k].length).padStart(7), `middle ${q(k, .5).toFixed(0)} m, 95% ${q(k, .95).toFixed(0)} m, 99% ${q(k, .99).toFixed(0)} m`);
if (mean("lift new") < .9 || mean("run new") < mean("run old")) { console.error("track: worse than expected"); process.exit(1); }

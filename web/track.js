/* Where is a skier really? Three parts, used for my own dot and for friends; no network, nothing is sent from here.
 *   Track.clean()   throws wild GPS points away and calms the dot while somebody stands
 *   Track.net()     the runs and lifts of a map; net.follow() finds the one a person is on, net.ahead() moves the dot on until the next news
 *   Track.gps       one GPS stream for the whole page, switched off while the page is hidden
 * Also runs in Node (tools/check_track.mjs plays ski days with GPS errors). Distances in metres, speeds in m/s, headings in degrees. */
"use strict";
globalThis.Track = (() => {
  const R = Math.PI / 180, clamp = (x, a, b) => Math.max(a, Math.min(b, x)), num = (x) => (Number.isFinite(x) && x >= 0 ? x : null);
  const off = (a, b) => [(b.lon - a.lon) * 111320 * Math.cos(a.lat * R), (b.lat - a.lat) * 110540];       // east, north from a to b
  const plus = (a, e, n) => ({ lat: a.lat + n / 110540, lon: a.lon + e / (111320 * Math.cos(a.lat * R)) });

  /* ---------- 1. clean ----------
   * Phones are about 4 to 6 m wrong on a ski run, but single points can be more than 100 m wrong (PLoS One 2025, doi 10.1371/journal.pone.0327896).
   *   wild      farther than a person can have moved since the last point. Three wild points at one place: the older place was the wrong one.
   *   standing  the mean of the last points, so the dot does not dance in the lift line.
   *   moving    half the new point, half the place where speed and direction lead: calm, and it does not stay behind. */
  const FAST = 35;                                                      // m/s: nobody skis faster here
  function clean() {
    let at = null, wild = [], still = 0;
    return (fix) => {                                                   // { lat, lon, acc, v, h, t (ms) } -> the same, calmer; null: do not use it
      const p = { ...fix, v: num(fix.v), h: num(fix.h) };
      if (!at || p.t - at.t > 30e3 || at.acc > 100 && p.acc * 3 < at.acc) {       // the first point is often a rough guess: the first good one replaces it at once
        wild = []; still = 0; return (at = p); }
      const dt = clamp((p.t - at.t) / 1e3, .2, 30), [e, n] = off(at, p), d = Math.hypot(e, n);
      const far = (p.v == null ? FAST : Math.max(p.v, at.v ?? 0) * 1.5 + 4) * dt + 10 + 1.5 * Math.min(p.acc, 40);
      if (d > far || p.acc > 150) {
        wild = wild.filter((w) => Math.hypot(...off(w, p)) < FAST * (p.t - w.t) / 1e3 + 30); wild.push(p);
        if (wild.length < 3 || p.acc > 150) return null;
        wild = []; still = 0; return (at = p);
      }
      wild = [];
      if (p.v == null ? d < Math.max(6, p.acc / 2) : p.v < .7) {
        still = Math.min(still + 1, 20); const k = d > Math.max(15, p.acc) ? .5 : 1 / (still + 1);
        return (at = { ...p, ...plus(at, e * k, n * k), v: p.v == null ? null : 0 });
      }
      still = 0;
      if (p.v == null || p.h == null) return (at = { ...p, ...plus(at, e * .7, n * .7) });
      const pe = p.v * dt * Math.sin(p.h * R), pn = p.v * dt * Math.cos(p.h * R);
      return (at = { ...p, ...plus(at, (e + pe) / 2, (n + pn) / 2) });
    };
  }

  /* ---------- 2. the right run or lift ----------
   * lines: [{ kind: "lift" | "run", area, name, pts: [[x, height, z, x, height, z, ...], ...] }], x = east, z = south. Lifts go from bottom to top.
   * The nearest line is often the wrong one: lifts cross runs, and runs lie side by side. So each line near the person gets a cost, from the
   * distance, from the direction of the movement, and from the price to get there from the line before (a lift is boarded at its bottom,
   * not in the middle). The cheapest line wins. This is a small "hidden Markov model", the usual way to put a GPS point on a road. */
  const CELL = 100, NEAR = 90;
  function net(lines) {
    const ways = [], cells = new Map();
    for (const f of lines) f.pts.forEach((p, part) => {
      const n = p.length / 3, s = new Float64Array(n); for (let k = 1; k < n; k++) s[k] = s[k - 1] + Math.hypot(p[3 * k] - p[3 * k - 3], p[3 * k + 2] - p[3 * k - 1]);
      const len = s[n - 1], drop = p[1] - p[3 * n - 2], lift = f.kind === "lift", w = { f, part, p, s, n, len, lift, area: !!f.area, down: lift ? 1 : f.area || Math.abs(drop) < .03 * len ? 0 : Math.sign(drop), id: ways.length };
      ways.push(w); if (n < 2) return;
      for (let k = 1; k < n; k++) {                                     // a piece stands in every cell that it can touch
        const x0 = Math.min(p[3 * k - 3], p[3 * k]), x1 = Math.max(p[3 * k - 3], p[3 * k]), z0 = Math.min(p[3 * k - 1], p[3 * k + 2]), z1 = Math.max(p[3 * k - 1], p[3 * k + 2]);
        for (let i = Math.floor((x0 - NEAR) / CELL); i <= Math.floor((x1 + NEAR) / CELL); i++) for (let j = Math.floor((z0 - NEAR) / CELL); j <= Math.floor((z1 + NEAR) / CELL); j++) {
          const c = i * 1e5 + j; let a = cells.get(c); if (!a) cells.set(c, a = []); a.push(w, k);
        }
      }
    });
    const inside = (w, x, z) => { let on = false; for (let k = 1; k < w.n; k++) { const az = w.p[3 * k - 1] - z, bz = w.p[3 * k + 2] - z, ax = w.p[3 * k - 3] - x, bx = w.p[3 * k] - x; if ((az > 0) !== (bz > 0) && 0 < (bx - ax) * -az / (bz - az) + ax) on = !on; } return on; };
    function around(x, z) {                                             // every way within NEAR: { w, d, s (metres along it), dir }
      const a = cells.get(Math.floor(x / CELL) * 1e5 + Math.floor(z / CELL)) || [], best = new Map();
      for (let i = 0; i < a.length; i += 2) {
        const w = a[i], k = a[i + 1], p = w.p, ax = p[3 * k - 3], az = p[3 * k - 1], dx = p[3 * k] - ax, dz = p[3 * k + 2] - az, L2 = dx * dx + dz * dz || 1;
        const t = clamp(((x - ax) * dx + (z - az) * dz) / L2, 0, 1), d = Math.hypot(ax + t * dx - x, az + t * dz - z), b = best.get(w);
        if (d < NEAR && (!b || d < b.d)) best.set(w, { w, d, s: w.s[k - 1] + t * Math.sqrt(L2), dir: Math.atan2(dx, -dz) / R });
      }
      for (const b of best.values()) if (b.w.area && inside(b.w, x, z)) b.d = Math.min(b.d, 12);      // inside a glade; a line close by wins from the area around it
      return [...best.values()];
    }
    function point(w, s) {                                              // the place after s metres
      s = clamp(s, 0, w.len); let a = 0, b = w.n - 1; while (b - a > 1) { const m = (a + b) >> 1; if (w.s[m] <= s) a = m; else b = m; }
      const t = (s - w.s[a]) / (w.s[b] - w.s[a] || 1), q = (c) => w.p[3 * a + c] + t * (w.p[3 * b + c] - w.p[3 * a + c]); return [q(0), q(1), q(2)];
    }
    const OFF = 4.5, JUMP = 8, SAME = .5, RUN = 2;                      // costs. OFF: beside every line = as bad as a line 40 m away
    const turn = (a, b) => 1 - Math.cos((a - b) * R);                   // 0 = the same direction, 2 = against it
    function seen(c, fix) {                                             // how badly the line fits to this point alone
      const { w, d } = c, go = fix.v > 1.5 && fix.h != null, wide = Math.hypot(Math.max(fix.acc, 4), w.lift ? 5 : 12);      // a run is about 40 m wide, and drawn as one line
      let cost = d * d / (2 * wide * wide);
      if (go && w.lift) cost += 3 * turn(fix.h, c.dir) + (fix.v > 7.5 ? 3 : 0);
      else if (go && w.down) cost += 1.2 * turn(fix.h, c.dir + (w.down < 0 ? 180 : 0));       // weak: skiers turn
      return cost;
    }
    function step(from, to) {                                           // the price to change from one line to another
      const bottom = (c) => c.s < 120, top = (c) => c.w.len - c.s < 150;
      if (!to) return !from?.w.lift || top(from) ? RUN : JUMP;
      if (!from) return !to.w.lift || bottom(to) ? RUN : JUMP;
      if (from.w.f.name && from.w.f.name === to.w.f.name && from.w.lift === to.w.lift) return SAME;
      if (to.w.lift) return bottom(to) ? RUN : JUMP;
      return from.w.lift && !top(from) ? JUMP : RUN;
    }
    /* A locked phone sends only every 100 m: much can happen in between, so a change costs less then (ease).
     * was: what follow() gave for this person before, or null. fix: { x, z, acc, v, h, t }. -> { w (null: beside every line), d, s, at: [x, height, z], c (costs), t } */
    function follow(was, fix) {
      const now = [null, ...around(fix.x, fix.z)], dt = was ? (fix.t - was.t) / 1e3 : 1e9, fresh = dt > 300;
      const same = was && Math.hypot(fix.x - was.x, fix.z - was.z) < 1.5, part = fresh ? 1 : clamp(dt / 4, .05, 1) * (same ? .25 : 1);      // points of one moment have the same error: they count together
      const ease = dt > 60 || was && Math.hypot(fix.x - was.x, fix.z - was.z) > 60 ? .2 : 1, costs = new Map(); let best = null, low = Infinity;
      for (const c of now) {
        const o = c ? seen(c, fix) : OFF; let before = 0;
        if (!fresh) { before = Infinity; for (const [w, b] of was.c) before = Math.min(before, b.cost + (w === (c?.w ?? null) ? 0 : ease * step(b.c, c))); }
        const cost = before + part * o; costs.set(c?.w ?? null, { cost, c }); if (cost < low) { low = cost; best = c; }
      }
      for (const b of costs.values()) b.cost = Math.min(b.cost - low, 14);
      const r = { x: fix.x, z: fix.z, t: fix.t, c: costs, w: best?.w ?? null, d: best?.d, s: best?.s, v: fix.v, h: fix.h, dir: best?.dir };
      r.at = place(r); return r;
    }
    /* A person on a lift is on its line. On a run the dot goes to the line when it is closer than 12 m (the GPS error), and stays beside it when far */
    function place(r) {
      if (!r.w || r.w.area) return [r.x, null, r.z];
      const q = point(r.w, r.s), d = Math.hypot(r.x - q[0], r.z - q[2]), keep = r.w.lift || d < 12 ? 0 : Math.min(1, (d - 12) / 33);
      return [q[0] + (r.x - q[0]) * keep, keep ? null : q[1], q[2] + (r.z - q[2]) * keep];       // no height: on the ground
    }
    /* sec after the last news: along the lift, or down the run. Never more than `most` metres: after that the phone would have sent a new
     * position. When that position is late, the person stopped somewhere on these metres: the dot waits in the middle of them */
    function ahead(r, sec, most = 90) {
      if (!r.w || r.w.area || !(r.v > 1) || sec <= 0) return r.at;
      const w = r.w, way = w.lift ? 1 : w.down || (r.h == null ? 0 : turn(r.h, r.dir) < 1 ? 1 : -1), pace = r.v * (w.lift ? 1 : .8), late = pace * sec > most * 1.5, go = late ? most / 2 : Math.min(pace * sec, most);
      if (w.lift && r.h != null && turn(r.h, r.dir) > 1) return r.at;
      const q0 = point(w, r.s), q = point(w, r.s + way * go); return [r.at[0] + q[0] - q0[0], r.at[1] == null ? null : q[1], r.at[2] + q[2] - q0[2]];
    }
    return { follow, ahead, ways };
  }

  /* ---------- 3. one GPS stream ----------
   * My dot and the group both need the position: one stream for both, only while somebody listens and the page is on the screen. iPhones
   * sometimes stop a stream after the page was in the background, so it starts new each time the page comes back, and after 40 s of silence. */
  const gps = (() => {
    const ears = new Set(); let id = null, tidy = clean(), last = 0, timer = 0;
    const stop = () => { if (id != null) navigator.geolocation.clearWatch(id); id = null; clearInterval(timer); };
    function go() {
      stop(); if (!ears.size || document.hidden) return;
      last = Date.now(); timer = setInterval(() => { if (Date.now() - last > 40e3) go(); }, 10e3);
      id = navigator.geolocation.watchPosition((p) => {
        const c = p.coords; last = Date.now();
        const fix = tidy({ lat: c.latitude, lon: c.longitude, acc: c.accuracy, v: c.speed, h: c.heading, t: Math.min(last, p.timestamp || last) });
        if (fix) for (const e of [...ears]) e.ok(fix);
      }, (e) => { last = Date.now(); if (e.code === 1) stop(); for (const x of [...ears]) x.bad?.(e); }, { enableHighAccuracy: true, maximumAge: 2000, timeout: 20e3 });
    }
    return {
      on(ok, bad) { const ear = { ok, bad }; if (!ears.size) { tidy = clean(); document.addEventListener("visibilitychange", go); } ears.add(ear); if (id == null) go(); return () => { ears.delete(ear); if (!ears.size) { document.removeEventListener("visibilitychange", go); stop(); } }; },
      get running() { return id != null; },
    };
  })();
  return { clean, net, gps };
})();

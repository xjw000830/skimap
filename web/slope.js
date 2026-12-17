/* The slope of the info page (about.js): small people and a dog, drawn in squares while the page is open.
 * dolls   = figures made of balls in 3D, seen by one camera and drawn in three tones of each colour. Every pose, size and direction is possible */
"use strict";
(() => {
  // ---- points in space: x = to the right of the picture, y = up, z = to the viewer. 45 units = one person
  const V = (x, y, z) => [x, y, z], add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
  const sum = (o, ...t) => t.reduce((s, [v, k]) => add(s, v, k), o), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], unit = (a) => mul(a, 1 / (Math.hypot(...a) || 1));
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], mix = (a, b, u) => a + (b - a) * u, mixv = (a, b, u) => [mix(a[0], b[0], u), mix(a[1], b[1], u), mix(a[2], b[2], u)];
  const turned = (v, k, w) => { const c = Math.cos(w), s = Math.sin(w), q = cross(k, v), d = dot(k, v) * (1 - c); return [v[0] * c + q[0] * s + k[0] * d, v[1] * c + q[1] * s + k[1] * d, v[2] * c + q[2] * s + k[2] * d]; };
  const X = V(1, 0, 0), Y = V(0, 1, 0), clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), soft = (u) => { u = clamp(u); return u * u * (3 - 2 * u); };

  // ---- colours: dark, normal, light
  const rgb = (s) => [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16)];
  const INK = Object.fromEntries(Object.entries({
    white: "9eaeca ced8e8 ffffff", black: "14151d 1f212c 3a3e52", gold: "a8700a d9960f f5b82e", taupe: "4a4440 655d56 80766c", skin: "c98f70 e6b394 f3c9ad", lens: "a08a12 d8c122 f6ea6a", strap: "1a1c26 2a2d3c 4a5064",
    coral: "c9492f ef6b4a ff9474", red: "a8332a d5503f ec7561", sheet: "8b93a3 c3c9d4 eef1f6", grey: "59606f 8a93a5 b4bccb",
    coat: "1f1a18 352c29 4e443f", flank: "6d5b4d 927d6b b39d88", tan: "8f5f35 bd8550 d9a56c", ear: "33231d 4f382d 6b4d3e", pink: "c9647a ef8fa2 ffb3c0", nose: "0d0d12 17171f 4a4a58", eye: "0d0d12 120d0a 1c1512",
    rose: "c45c94 de78ae f7a3cc", navy: "1c1e2c 262a3c 3e445c", helmet: "14151d 1a1c28 3a3e52", blue: "2c38c8 3a4eff 8caaff", orange: "ce4614 ff6c28 ff9a64",
    sky: "5f9ccd 8cc0e8 b4dcf6", cream: "cfc4b2 ece4d6 fbf6ec", plum: "3a2a66 5a3f96 8f74cc", hair: "5e3218 86492a a86a42", boot: "2c3044 3a4054 5e667e",
    indigo: "1e1848 30266a 4a3d90", mauve: "766480 9a86a3 bba9c2", sand: "aaa999 d6d4c3 f0eee2", dark: "14121a 2a242e 473d4b", visor: "3122a0 4f36e0 9c88ff", mitt: "474552 666372 8a8797",
  }).map(([k, v]) => [k, v.split(" ").map(rgb)]));

  // ---- the camera looks 10 degrees down. steep = how much of the snow it sees (0 = flat along it, as on the edge of the hill)
  const EYE = .17, CE = Math.cos(EYE), SE = Math.sin(EYE), LIGHT = unit(V(-.45, .75, .55));
  class Doll {
    constructor(q, steep = .66) {
      this.q = q; this.n = Math.ceil(150 * q); this.cx = this.n >> 1; this.cy = Math.round(this.n * .72); const k = this.n * this.n;
      this.z = new Float32Array(k).fill(-1e9); this.ink = new Array(k); this.tone = new Int8Array(k); this.id = new Uint8Array(k); this.part = 0; this.move = null;
      const w = Math.asin(steep) - EYE; this.down = V(0, -Math.sin(w), Math.cos(w)); this.up = V(0, Math.cos(w), Math.sin(w));
    }
    at(p) { if (this.move) p = this.move(p); return [this.cx + p[0] * this.q, this.cy - (p[1] * CE - p[2] * SE) * this.q, p[2] * CE + p[1] * SE]; }
    way(v) { return this.move ? add(this.move(v), this.move(V(0, 0, 0)), -1) : v; }
    dot_(x, y, z, ink, tone) {
      if (x < 0 || y < 0 || x >= this.n || y >= this.n) return; const i = y * this.n + x;
      if (z > this.z[i]) { this.z[i] = z; this.ink[i] = ink; this.tone[i] = tone; this.id[i] = this.part; }
    }
    ball(p, r, ink, paint) {                                // paint: gives another colour for a direction on the ball (head)
      const [x, y, z] = this.at(p), R = Math.max(r * this.q, .62);
      for (let j = Math.floor(y - R); j <= y + R; j++) for (let i = Math.floor(x - R); i <= x + R; i++) {
        const a = (i + .5 - x) / R, b = (j + .5 - y) / R, d = a * a + b * b; if (d > 1) continue;
        const c = Math.sqrt(1 - d), n = [a, -b * CE + c * SE, c * CE + b * SE], l = dot(n, LIGHT);
        this.dot_(i, j, z + c * r, paint ? paint(n) || ink : ink, l > .72 ? 2 : l < .12 ? 0 : 1);
      }
    }
    limb(a, ra, b, rb, ink, paint) {
      const n = Math.max(1, Math.ceil(Math.hypot(...add(b, a, -1)) * this.q / Math.max(.45, Math.min(ra, rb) * this.q * .16)));
      for (let i = 0; i <= n; i++) this.ball(mixv(a, b, i / n), mix(ra, rb, i / n), ink, paint);
    }
    curve(P, ra, rb, ink) { for (let i = 1; i < P.length; i++) this.limb(P[i - 1], mix(ra, rb, (i - 1) / (P.length - 1)), P[i], mix(ra, rb, i / (P.length - 1)), ink); }
    plate(c, along, across, up, half, wide, paint) {        // board or ski: paint(u, v, top) gives [ink, tone]
      const s = .55 / this.q; this.part++;
      for (let u = -half; u <= half; u += s) {
        const end = half - Math.abs(u), w = end < wide ? Math.sqrt(Math.max(0, wide * wide - (wide - end) ** 2)) : wide, lift = end < 5 ? (5 - end) ** 2 * .07 : 0;
        for (let v = -w; v <= w; v += s) for (const t of [1, 0]) {
          const [x, y, z] = this.at(sum(c, [along, u], [across, v], [up, lift + t * .7])), [ink, tone] = paint(u, v / wide, t); this.dot_(Math.floor(x), Math.floor(y), z, ink, tone);
        }
      }
    }
    picture() {                                             // the finished squares: a darker line where one part lies in front of another, a white line around everything
      const { n, z, ink, tone, id } = this, o = new Uint8ClampedArray(n * n * 4); let x0 = n, y0 = n, x1 = 0, y1 = 0;
      for (let y = 1; y < n - 1; y++) for (let x = 1; x < n - 1; x++) {
        const i = y * n + x;
        if (ink[i]) {
          let t = tone[i]; if (t) for (const k of [i - 1, i + 1, i - n, i + n]) if (ink[k] && id[k] !== id[i] && z[k] > z[i] + 1.3) { t = 0; break; }
          o.set(INK[ink[i]][t], i * 4); o[i * 4 + 3] = 255;
        } else if (ink[i - 1] || ink[i + 1] || ink[i - n] || ink[i + n] || ink[i - n - 1] || ink[i - n + 1] || ink[i + n - 1] || ink[i + n + 1]) o.fill(255, i * 4, i * 4 + 4);
        else continue;
        x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
      }
      return { w: n, h: n, ax: this.cx, ay: this.cy, data: o, box: [x0, y0, x1, y1] };
    }
  }
  // the middle joint of an arm or a leg: a and b are its ends, l its whole length, the joint goes to the side of "out"
  const joint = (a, b, l, out) => { const d = add(b, a, -1), n = Math.hypot(...d), h = Math.sqrt(Math.max(0, l * l - n * n)) / 2, o = unit(add(out, d, -dot(out, d) / (n * n || 1))); return sum(mixv(a, b, .5), [o, h]); };

  // ---- people. J = places of the joints and directions; every pose is such a list, so two poses can be mixed
  const LOOK = {
    violet: { deck: 2, jacket: "mauve", yoke: "indigo", pants: "sand", helmet: "white", lens: "visor", cuff: "mitt", glove: "black", boot: "black", tail: "dark", mask: "dark" },
    board: { deck: 1, jacket: "gold", pants: "taupe", helmet: "white", lens: "lens", glove: "black", boot: "black", hood: true, shirt: true },
    pink: { jacket: "rose", pants: "navy", helmet: "helmet", lens: "blue", glove: "strap", boot: "orange" },
    girl: { jacket: "sky", pants: "cream", helmet: "white", lens: "plum", glove: "plum", boot: "boot", hair: "hair", mask: "plum" },
  };
  function person(D, J, who) {
    const L = LOOK[who], axis = unit(add(J.hip2, J.hip1, -1)), spine = unit(add(J.neck, J.hip, -1)), side = unit(J.side), chest = unit(cross(side, spine));
    // what is on the feet
    if (L.deck) {
      const c = mixv(J.foot1, J.foot2, .5), al = unit(add(J.foot1, J.foot2, -1)), up = unit(add(J.sole, al, -dot(J.sole, al))), ac = cross(up, al);
      D.plate(add(c, up, -2.6), al, ac, up, 20.5, 3.3, L.deck === 2 ? (u, v, t) => (u > 9 ? ["orange", t ? 1 : 0] : t ? (u < -14 ? ["sheet", 2] : ["strap", Math.abs(v) > .7 ? 2 : 1]) : ["orange", Math.abs(v) > .7 ? 0 : 1]) : (u, v, t) => (t ? (Math.abs(v) > .72 ? ["red", 1] : Math.abs(u) > 13 ? ["sheet", 1] : ["sheet", 2]) : ["red", Math.abs(v) > .7 ? 0 : Math.abs(u) > 15 ? 2 : 1]));
    } else for (const i of [1, 2]) {
      const al = unit(J["ski" + i]), up = unit(add(J.sole, al, -dot(J.sole, al)));
      D.plate(sum(J["foot" + i], [up, -2.6], [al, 3.5]), al, cross(up, al), up, 20, 2.2, who === "pink" ? (u, v, t) => (t ? [Math.abs(v) > .6 ? "orange" : "strap", 1] : ["orange", 1]) : (u, v, t) => (t ? [Math.abs(v) > .7 ? "strap" : u > 11 || u < -13 ? "grey" : "white", 2] : ["grey", 2]));
    }
    for (const i of [1, 2]) {
      const f = J["foot" + i], toe = L.deck ? chest : unit(J["ski" + i]), up = unit(J.sole), k = joint(J["hip" + i], f, 21, J["knee" + i]);
      D.part++; D.limb(sum(f, [toe, -1.6], [up, -.4]), 2.1, sum(f, [toe, 2.8], [up, -.8]), 1.8, L.boot); D.limb(f, 2.3, add(f, unit(add(k, f, -1)), 3), 2.5, L.boot);
      D.part++; D.limb(J["hip" + i], 3.7, k, 3.2, L.pants); D.limb(k, 3.2, mixv(k, f, .78), 2.9, L.pants);
    }
    // jacket
    const sh = add(J.neck, spine, -3.2); D.part++; D.limb(sum(J.hip, [side, -2.6], [spine, -2.2]), 3.9, sum(J.hip, [side, 2.6], [spine, -2.2]), 3.9, L.jacket);
    D.limb(add(J.hip, spine, -1), 4.8, add(J.hip, spine, 6), 4.7, L.jacket); D.limb(add(J.hip, spine, 6), 4.7, sh, 4.2, L.jacket); for (const s of [-1, 1]) { D.limb(add(sh, side, s * 4.4), 2.7, sum(J.hip, [side, s * 2.4], [spine, -1]), 3.4, L.jacket); }
    if (L.yoke) { D.part++; for (const s of [-1, 1]) D.limb(sum(sh, [side, s * 4.6], [spine, .2]), 3.1, sum(sh, [side, s * 1.2], [spine, .7]), 4.3, L.yoke); D.ball(add(J.neck, spine, -1.6), 4.6, L.yoke); D.limb(add(J.neck, spine, -1), 3.4, add(J.neck, spine, .6), 3, L.yoke); }
    if (L.shirt) { D.limb(sum(J.neck, [chest, 2.4], [spine, -3]), 2.1, sum(J.hip, [chest, 4.2], [spine, 8]), .9, "white"); D.limb(sum(J.neck, [chest, 2.9], [spine, -1.5], [side, -1.5]), 1.1, sum(J.neck, [chest, 2.9], [spine, -1.5], [side, 1.5]), 1.1, "coral"); }
    if (L.hood) { D.part++; D.limb(sum(J.neck, [chest, -3.2], [spine, -2.2], [side, -2.2]), 2.5, sum(J.neck, [chest, -3.2], [spine, -2.2], [side, 2.2]), 2.5, "gold"); D.part++; D.ball(add(J.neck, spine, .2), 3.1, "white"); }
    // arms, poles
    for (const i of [1, 2]) {
      const s = i === 1 ? 1 : -1, a = sum(sh, [side, s * 5.2], [spine, .6]), h = J["hand" + i], e = joint(a, h, 14.5, sum(J.elbow || V(0, -1, 0), [side, s * .5], [chest, -.4]));
      D.part++; D.limb(a, L.yoke ? 2.9 : 2.6, e, 2.3, L.yoke || L.jacket); if (L.cuff) D.part++; D.limb(L.cuff ? mixv(e, h, .25) : e, 2.3, mixv(e, h, .8), L.cuff ? 2.3 : 2, L.cuff || L.jacket); D.ball(h, 2.2, L.glove);
      if (J.pole1) { D.part++; const p = J["pole" + i]; D.limb(add(h, unit(p), -2), .4, add(h, p), .4, "strap"); D.ball(add(h, p, .93), 1, "strap"); }
    }
    // head: helmet, goggles and face are places on the ball
    const F = unit(D.way(J.face)), U0 = D.way(unit(add(J.head, J.neck, -1))), U = unit(add(U0, F, -dot(U0, F))), S = cross(U, F); D.part++;
    if (L.hair) for (const s of [-1, 1]) D.curve([sum(J.neck, [side, s * 3], [spine, 2]), sum(J.neck, [side, s * 4], [chest, 1.6], [spine, -2]), sum(J.neck, [side, s * 4.2], [chest, 2.2], [spine, -7])], 1.7, .9, L.hair);
    if (L.tail) { const w = unit(cross(J.face, spine)); D.part++; D.curve([sum(J.head, [spine, -3], [w, 3], [J.face, 1]), sum(J.neck, [w, 4.6], [J.face, 2.4], [spine, -.5]), sum(J.neck, [w, 5.8], [J.face, 2], [spine, -4.5]), sum(J.neck, [w, 7.4], [J.face, .6], [spine, -8])], 1.9, 1, L.tail); }             // over one shoulder, a little in the wind
    D.part++; D.ball(J.head, 5, L.helmet, (n) => {
      const a = dot(n, F), b = dot(n, U), c = Math.abs(dot(n, S)), on = a > 0 && c < .88;
      if (b > -.1 && b < .44) return on ? L.lens : b > .02 && b < .34 && a > -.8 ? "strap" : L.helmet;
      if (b <= -.1) return a > .3 && c < .66 ? (b > -.2 ? "strap" : L.mask && b < (L.tail ? -.36 : -.5) ? L.mask : "skin") : b < -.55 && (L.hair || L.tail) ? L.hair || L.tail : L.helmet;
    });
  }
  // the snowboarder. h = direction on the snow (0 = to the viewer, + = to the right of the picture), lean = into the turn (+ = over the toes), low = bent knees
  function ride(D, h, lean, low = 0) {
    const f = sum(mul(D.down, Math.cos(h)), [X, Math.sin(h)]), s = sum(mul(D.down, Math.sin(h)), [X, -Math.cos(h)]), w = lean * 1.25;
    const up = unit(add(mul(Y, .8), D.up, .2)), B = unit(sum(mul(up, Math.cos(lean)), [s, Math.sin(lean)])), sole = sum(mul(D.up, Math.cos(w)), [s, Math.sin(w)]), across = sum(mul(s, Math.cos(w)), [D.up, -Math.sin(w)]), c = sum(V(0, 0, 0), [sole, 2.6], [D.up, 3.3 * Math.abs(Math.sin(w))]);
    const hip = sum(c, [B, 19.5 - low], [s, -1.5 * low / 4 + (lean > 0 ? 1 : -1.2) * Math.abs(lean) * 2]), neck = sum(hip, [B, 14.5], [Y, .8], [s, low * .5], [f, .6]), toe = clamp(lean * 3, -1, 1), face = unit(sum(mul(f, 1), [s, .55], [V(0, 0, 1), .35]));
    return { foot1: add(c, f, 7.4), foot2: add(c, f, -7.4), sole, across, hip, hip1: add(hip, f, 2.4), hip2: add(hip, f, -2.4), knee1: sum(s, [f, .5]), knee2: sum(s, [f, -.5]), neck, side: unit(add(f, s, -.25)), head: sum(neck, [B, 4.2], [Y, 1.2], [face, .8]), face,
      hand1: sum(hip, [s, 6.2 - 2 * toe], [f, 5 + 3.5 * toe], [B, 5 - 2.5 * toe]), hand2: sum(hip, [s, 6.5 - 3 * toe], [f, -2 - 3 * toe], [B, 2 - toe]), elbow: V(0, -1, 0) };
  }
  // the dog. step = place in one jump (0...1), h = direction, run = 1 running ... 0 standing, roll = turn around its own length (lies on the back at pi), wag = tail
  function dog(D, { step = 0, h = 0, run = 1, roll = 0, wag = 0, twist = 0, hop = 0, time = 0, turn = 0 }) {
    const t = 2 * Math.PI, f = sum(mul(D.down, Math.cos(h)), [X, Math.sin(h)]), s = sum(mul(D.down, Math.sin(h)), [X, -Math.cos(h)]), n = D.up, lie = (1 - Math.cos(roll)) / 2, g = Math.sin(step * t);
    const at = (a, b, c) => sum(V(0, 0, 0), [f, a], [s, b], [n, c]), high = 14 + run * 1.6 * Math.max(0, Math.cos((step - .85) * t)) + hop, tuck = lie * 5;
    if (roll || twist) D.move = (p) => { const c = at(0, 0, high), q = turned(add(p, c, -1), f, roll + twist * clamp(dot(p, f) / 20 + .6)); return sum(c, [q, 1], [n, -lie * 8.5 + Math.abs(Math.sin(roll)) * 1.5]); };
    const back = at(-8, 0, high + run * g * 1.6), front = at(8, 0, high + .6 - run * g * 1.6), mid = at(0, 0, high + .6 + run * 1.3 * Math.cos(step * t));
    const skin = (belly) => { const u = D.way(n); return (m) => { const a = dot(m, u); return a > -.05 ? "coat" : a > -.55 ? "flank" : belly; }; };
    // tail: up and curved, as in the video
    D.part++; const w = Math.sin(wag) * 3.5, up = run * 1.5; D.curve([add(back, f, -3.5), sum(back, [f, -7 - up], [n, 4.5], [s, w * .4]), sum(back, [f, -8.5 - up], [n, 9], [s, w]), sum(back, [f, -7 - up], [n, 13], [s, w * 1.6])], 1.5, 1.1, "coat");
    // legs: each foot goes forward through the air and back on the snow
    const foot = (p) => { const a = (step + p) * t; return [Math.cos(a) * 8.5 * run, Math.max(0, Math.sin(a)) * 5 * run]; }, paw = (i) => lie * 3 * Math.sin(time * 1.7 + i * 2);
    [[back, .52, 1, "flank"], [back, .62, -1, "flank"], [front, .02, 1, "coat"], [front, .16, -1, "coat"]].forEach(([b, p, sd, ink], i) => {
      const [a, c] = foot(p), hind = b === back, top = sum(b, [s, sd * (hind ? 2.3 : 2.1)], [n, -1.2], [f, hind ? 0 : 1]), end = add(at(dot(b, f) + (hind ? -1 : 2) + a * (1 - lie * .7) + paw(i), sd * (2.4 + lie * 1.5), 1 + c + tuck), V(0, 0, 0)), k = joint(top, end, 14.2, mul(f, hind ? -1 : .3));
      D.part++; D.limb(top, hind ? 2.8 : 2.1, k, 1.6, ink); D.limb(k, 1.5, mixv(k, end, .6), 1.15, i === 3 ? "white" : "tan"); D.limb(mixv(k, end, .6), 1.15, end, 1.2, "white"); D.ball(add(end, f, .7), 1.35, "white");
    });
    D.part++; D.limb(back, 3.9, mid, 4, "coat", skin("flank")); D.limb(mid, 4, front, 4.5, "coat", skin("white")); D.ball(sum(front, [f, 2.4], [n, -1.6]), 3.1, "white");
    // head: white line on the nose, black tip, tongue, big ears
    const nod = run * g * 1.2, neck = sum(front, [f, 4.5], [n, 4]), head = sum(front, [f, 8], [n, 7 + nod]), look = unit(sum(f, [V(0, 0, 1), .5 * Math.max(0, Math.cos(h))], [s, turn], [n, -.25])), hu = unit(add(n, look, -dot(n, look))), hs = unit(cross(hu, look));
    D.part++; D.limb(add(front, f, 1), 3.6, neck, 3, "coat"); D.part++;
    const A = D.way(look), B = D.way(hu), C = D.way(hs);
    D.ball(head, 3.7, "coat", (m) => { const a = dot(m, A), b = dot(m, B), c = Math.abs(dot(m, C)); return a > .2 && c < .16 ? "white" : a > .3 && b > .02 && b < .34 && c > .28 && c < .62 ? "eye" : a > .3 && c > .2 && b >= .34 && b < .56 ? "tan" : b < -.35 ? "white" : null; });
    D.part++; D.limb(sum(head, [look, 2.6], [hu, -1]), 1.9, sum(head, [look, 5.6], [hu, -1.6]), 1.5, "white"); D.ball(sum(head, [look, 6.9], [hu, -1.1]), .95, "nose");
    D.limb(sum(head, [look, 5.4], [hu, -3]), .9, sum(head, [look, 6], [hu, -5.4], [hs, Math.sin(step * t) * .5]), .95, "pink");
    const flap = run * Math.sin((step + .2) * t) * 1.6 + lie;
    for (const i of [1, -1]) { D.part++; D.limb(sum(head, [hs, i * 2.6], [hu, 2.2]), 1.4, sum(head, [hs, i * (5.6 + flap * .4)], [hu, 2.6 + flap + (i > 0 ? .8 : 0)], [look, -.6]), 1.1, "ear"); }
    D.move = null;
  }
  // ---- falling. The poses are mixed: ride -> tumble -> on the back with the feet in the air -> sit -> ride
  function lying(D, who, time, sd = 1) {                    // the head lies uphill at one side (sd), the feet are in the air, so the red side of the board is seen
    const n = D.up, a = unit(sum(mul(X, sd * .95), [D.down, .6])), s = cross(a, n), k = Math.sin(time * 1.3), hip = add(V(0, 0, 0), n, 4.3), neck = sum(hip, [a, -14.5], [n, -.3]), b = !!LOOK[who].deck, sp = b ? 6.8 : 4.5, c = sum(hip, [a, 13], [n, 9 + k * .8]);
    const J = { hip, neck, hip1: add(hip, s, 2.6), hip2: add(hip, s, -2.6), side: s, head: sum(neck, [a, -5.2], [n, .8]), face: unit(sum(n, [V(0, 0, 1), .8])), foot1: sum(c, [s, sp], [n, k * .8]), foot2: sum(c, [s, -sp], [n, -k * .8]), knee1: sum(n, [s, .3]), knee2: sum(n, [s, -.3]), sole: unit(sum(mul(a, -1), [n, .5])),
      hand1: sum(neck, [s, 14], [a, -4], [n, k - 1]), hand2: sum(neck, [s, -14], [a, 3], [n, -k - 1]), elbow: n };
    if (!b) Object.assign(J, { ski1: unit(sum(n, [s, .35 + k * .05], [a, .35])), ski2: unit(sum(n, [s, -.3 + k * .05], [a, .2])), pole1: sum(mul(s, 14), [a, 9]), pole2: sum(mul(s, -13), [a, -11]) });
    return J;
  }
  function sitting(D, who) {
    const d = D.down, n = D.up, hip = add(V(0, 0, 0), n, 4.8), b = !!LOOK[who].deck, sp = b ? 7 : 5, c = sum(hip, [d, 15], [n, b ? -.5 : -1.5]), neck = sum(hip, [Y, 14], [d, 2.5]);
    const J = { hip, neck, hip1: add(hip, X, 2.6), hip2: add(hip, X, -2.6), side: X, head: sum(neck, [Y, 5.2], [d, 1.2]), face: V(0, -.1, 1), foot1: add(c, X, sp), foot2: add(c, X, -sp), knee1: sum(n, [X, .25]), knee2: sum(n, [X, -.25]), sole: unit(sum(n, [d, -.7])), hand1: sum(hip, [X, 10], [d, -3], [n, -2.5]), hand2: sum(hip, [X, -10], [d, -3], [n, -2.5]), elbow: V(0, 0, -1) };
    if (!b) Object.assign(J, { ski1: unit(sum(d, [X, .5], [n, .3])), ski2: unit(sum(d, [X, -.5], [n, .3])), pole1: sum(mul(X, 16), [d, 4]), pole2: sum(mul(X, -16), [d, 4]) });
    return J;
  }
  // a skier as a doll, only to begin and to end a fall: h = direction, open = half of the angle between the skis
  function skier(D, h, lean, open) {
    const f = sum(mul(D.down, Math.cos(h)), [X, Math.sin(h)]), s = sum(mul(D.down, Math.sin(h)), [X, -Math.cos(h)]), w = open ? 9 : 3.6, B = unit(sum(mul(Y, Math.cos(lean)), [X, Math.sin(lean)])), hip = add(V(0, 0, 0), B, 20), neck = sum(hip, [B, 14.5], [f, 2]), ski = (a) => sum(mul(D.down, Math.cos(h + a)), [X, Math.sin(h + a)]);
    return { hip, neck, hip1: add(hip, s, -2.6), hip2: add(hip, s, 2.6), side: mul(s, -1), head: sum(neck, [B, 4.2], [Y, 1.2], [f, .8]), face: unit(add(f, V(0, 0, 1), .5)), foot1: sum(V(0, 0, 0), [s, -w], [D.up, 2.6]), foot2: sum(V(0, 0, 0), [s, w], [D.up, 2.6]), knee1: f, knee2: f, sole: D.up,
      ski1: ski(-open), ski2: ski(open), hand1: sum(hip, [s, -8], [f, 7], [B, 4]), hand2: sum(hip, [s, 8], [f, 7], [B, 4]), pole1: sum(mul(Y, -18), [s, -5], [f, -7]), pole2: sum(mul(Y, -18), [s, 5], [f, -7]) };
  }
  const blend = (A, B, u) => Object.fromEntries(Object.keys(A).filter((k) => B[k]).map((k) => [k, mixv(A[k], B[k], u)]));
  const TIMES = [7, 13, 6, 7], FALL = TIMES.reduce((a, b) => a + b);                                // pictures: tumble, lie, sit, stand up
  function fall(D, who, from, to, t, kind, sd) {            // t = pictures since the fall began; kind: 1 = over the head, 0 = to the back
    const [a, b, c, d] = TIMES; let J;
    if (t < a) {
      const u = t / a, e = soft(u); J = blend(from, lying(D, who, t, sd), e);
      const hop = Math.sin(u * Math.PI) * (kind ? 11 : 4), m = J.hip, r = kind ? 2 * Math.PI * (1 - Math.pow(1 - u, 1.6)) : 0; D.move = (p) => sum(m, [turned(add(p, m, -1), X, r), 1], [D.up, hop]);
    } else if (t < a + b) J = lying(D, who, (t - a) * clamp((a + b - t) / 3), sd);
    else if (t < a + b + c) J = blend(lying(D, who, 0, sd), sitting(D, who), soft((t - a - b) / c));
    else J = blend(sitting(D, who), to, soft((t - a - b - c) / d));
    person(D, J, who); D.move = null;
  }

  // ---- the slope: X = to the side, z = distance from the eye. A place is at row Y0 + HH / z and column WC + X * q, q = R / z = its size
  const R = 1.5, W = 204, H = 276, WC = W / 2, CREST = 28.5, Y0 = -108, HH = 375, ZTOP = HH / (CREST - Y0), ZEND = (HH - 84) / (H - Y0), ROUND = 14, LIFE = 170, STEEP = .66, TAU = 2 * Math.PI;
  const crest = (x) => CREST + 8.25 * ((x / R - 70) / 90) ** 2, rnd = (a, b) => a + Math.random() * (b - a), any = (...l) => l[Math.floor(Math.random() * l.length)];
  const MARK = [143, 176, 226, 165], SHADE = [143, 169, 214, 120], BAND = [143, 169, 214, 70], RIB = [143, 169, 214, 110], FLAKE = [[255, 255, 255, 255], [169, 195, 236, 255]];
  const FAR = 379, down = (z) => FAR * Math.log(ZTOP / Math.max(z, .4)), zOf = (s) => ZTOP * Math.exp(-s / FAR);                   // s = way down the slope in the units of the figures
  let art = null;                                           // about/people.json + .webp: the two skiers, drawn from the videos
  const wave = (F, k) => { const n = F.length, i = Math.floor(k), u = k - i; return F[((i % n) + n) % n] * (1 - u) + F[(((i + 1) % n) + n) % n] * u; };
  function sized(m, level, q) {                             // a drawing in a smaller size: each square takes the colour that covers most of it
    const [sx, sy, sw, sh, ax, ay] = m, k = q / level, w = Math.ceil(sw * k) + 1, h = Math.ceil(sh * k) + 1, fx = Math.round(ax * k) - ax * k, fy = Math.round(ay * k) - ay * k, d = new Uint8ClampedArray(w * h * 4), part = new Float32Array(art.ink.length);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const x0 = (x - fx) / k, x1 = x0 + 1 / k, y0 = (y - fy) / k, y1 = y0 + 1 / k, used = []; let all = 0;
      for (let j = Math.max(0, Math.floor(y0)); j < Math.min(sh, y1); j++) for (let i = Math.max(0, Math.floor(x0)); i < Math.min(sw, x1); i++) {
        const c = art.map[(sy + j) * art.w + sx + i]; if (!c) continue;
        const u = (Math.min(x1, i + 1) - Math.max(x0, i)) * (Math.min(y1, j + 1) - Math.max(y0, j)) * k * k; if (u <= 0) continue; if (!part[c]) used.push(c); part[c] += u; all += u;
      }
      let best = 0; for (const c of used) if (!best || part[c] * art.gain[c] > part[best] * art.gain[best]) best = c;
      if (best && all > (art.gain[best] > 1 ? .34 : .46)) { d.set(art.ink[best], (y * w + x) * 4); d[(y * w + x) * 4 + 3] = 255; }
      for (const c of used) part[c] = 0;
    }
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {                          // no single holes
      const i = (y * w + x) * 4, n = [i - 4, i + 4, i - w * 4, i + w * 4].filter((j) => d[j + 3]); if (!d[i + 3] && n.length > 2) d.set(d.subarray(n[0], n[0] + 4), i);
    }
    return edged({ w, h, ax: Math.round(ax * k), ay: Math.round(ay * k), data: d });
  }
  function edged(p) {                                       // the white line around a drawing
    const w = p.w + 2, h = p.h + 2, d = new Uint8ClampedArray(w * h * 4), on = (x, y) => x >= 0 && y >= 0 && x < p.w && y < p.h && p.data[(y * p.w + x) * 4 + 3];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4, j = ((y - 1) * p.w + x - 1) * 4;
      if (on(x - 1, y - 1)) d.set(p.data.subarray(j, j + 4), i); else if (on(x, y) || on(x - 1, y) || on(x - 2, y) || on(x, y - 1) || on(x - 2, y - 1) || on(x, y - 2) || on(x - 1, y - 2) || on(x - 2, y - 2)) d.fill(255, i, i + 4);
    }
    return { w, h, ax: p.ax + 1, ay: p.ay + 1, data: d };
  }
  const drawing = (set, k, q) => { let l = art.levels.length - 1; while (l && art.levels[l] < q - .001) l--; return sized(set[l][k], art.levels[l], q); };

  // ---- one figure: a = pictures since the feet passed the top of the hill (less than 0: still behind it)
  const run = (a) => Math.hypot(a, ROUND) - ROUND;
  class Figure {
    constructor(who) { this.who = who; this.deck = LOOK[who]?.deck; this.a = 1e9; this.v = .02; this.wait = 0; this.t = 0; this.fell = -1; this.rate = 1; this.dodge = this.dv = 0; this.slow = 1; this.tap = 0; }
    z(a) { return ZTOP - this.v * run(Math.max(a, 0)); }
    base(a) { return mix(this.x0, this.x1, clamp((ZTOP - this.z(a)) / (ZTOP - .8), -.3, 1.3)); }
    width(a) { return this.amp * (1 + this.vary * Math.sin(a * this.beat + this.phase)); }
    side(a) {                                               // the turns
      const p = this.turn(a);
      if (this.who === "pink") return 15 * this.width(a) * wave(art.side, p);
      if (this.who === "girl") return -20 * this.width(a) * Math.sin(TAU * p / 104);
      if (this.deck) return this.width(a) * Math.sin(p);
      return 0;
    }
    turn(a) { return this.phase + this.pace * (a + this.warp * Math.sin(a * this.beat * 1.7 + this.phase * 3)); }          // the turns are not all of the same length
    X(a) { return this.base(a) + this.side(a); }
    spot(k) { const a = this.a + (this.fell >= 0 ? 0 : k * this.rate); return [this.X(a) + this.dodge, a < 0 ? a * 1.5 : down(this.z(a))]; }     // where on the ground in k pictures
    place(a, dodge = this.dodge) { const z = this.z(a), q = R / z, x = WC + (this.X(a) + dodge) * q; return [x, Y0 + HH / z + (crest(x) - CREST) * clamp((z - 1) / (ZTOP - 1)) ** 1.5 + (a < 0 ? .8 * run(a) : 0), q]; }
    steep(a) { return STEEP * Math.max(.22, a / Math.hypot(a, ROUND)); }                       // on the edge of the hill the eye looks flat over the snow
    way(a) { a = Math.max(a, 1); const [x, y, q] = this.place(a - .7), [u, v] = this.place(a + .7); return Math.atan2(u - x + clamp(this.dv * 1.4, -2, 2) * q, Math.max(.1, v - y) / this.steep(a)); }
    heading(a) { return clamp(this.way(a) * 1.25, -1.3, 1.3); }
    lean(a) { return clamp((this.heading(a - 3) - this.heading(a + 3)) * .42, -.42, .42) * clamp(a / 8); }
    get first() { return -Math.sqrt((62 * .546 / .8 + ROUND) ** 2 - ROUND ** 2); }
    get last() { return Math.sqrt(((ZTOP - ZEND) / this.v + ROUND) ** 2 - ROUND ** 2); }
    get away() { return this.a > this.last; }
    get calm() { return this.fell < 0 && this.a > 0 && !this.away; }
    plan() {                                                // a new way down; the best of some random ones is taken (see start)
      const w = this.who; this.phase = this.deck ? rnd(0, TAU) : w === "girl" ? rnd(0, 104) : rnd(0, 26); this.vary = rnd(.1, .6); this.beat = rnd(.02, .06); this.warp = rnd(0, 5); this.dodge = this.dv = 0;
      this.x0 = rnd(-115, 115); this.x1 = rnd(-36, 36);
      if (w === "pink") { this.v = rnd(.017, .027); this.amp = rnd(.6, 1.8); this.pace = rnd(.7, 1.1); }
      if (w === "girl") { this.v = rnd(.0112, .0145); this.amp = rnd(.6, 1.5); this.pace = rnd(.8, 1.3); }
      if (w === "board") { this.v = rnd(.0135, .021); this.amp = rnd(9, 30); this.pace = TAU / rnd(42, 78) * any(1, -1); }
      if (w === "violet") { this.v = rnd(.0125, .018); this.amp = rnd(28, 54); this.pace = TAU / rnd(48, 74) * any(1, -1); }                // wide turns
    }
    foot(a) {                                               // pink skier: how far the feet are beside the middle of the drawing
      return this.who === "pink" ? wave(art.foot, this.turn(a)) : 0;
    }
    plough(a) {                                             // girl: [place of a foot, direction of its ski]
      const th = Math.cos(TAU * this.turn(a) / 104), u = Math.abs(th), w = .5585 * u, c = -1.76 * u, k = STEEP * Math.max(.22, a / Math.hypot(a, ROUND)), l = [c - 13.6 * Math.cos(w), -k * 13.6 * Math.sin(w)], r = [c + 13.6 * Math.cos(w), k * 13.6 * Math.sin(w)], m = (p) => [-p[0], p[1]];
      return { th, feet: th < 0 ? [[...m(r), .471 - .5585 * th], [...m(l), .471 + .5585 * th]] : [[...l, .471 - .5585 * th], [...r, .471 + .5585 * th]] };
    }
    // the parts of the track at this moment: [column, row, half width, kind]
    print(a) {
      const [x, y, q] = this.place(a), w = this.who;
      if (this.fell >= 0 && w !== "dog") return [[x, y, (7 + 10 * Math.sin(Math.PI * clamp((this.fell + 1) / 10))) * q, 2]];
      if (w === "pink") { const f = this.foot(a); return [[x + (f - 4) * q, y, .9 * q, 0], [x + (f + 4) * q, y, .9 * q, 0]]; }
      if (w === "girl") return this.plough(a).feet.map(([u, v, h]) => [x + u * q, y + v * q, Math.max(1.5, 19 * Math.abs(Math.sin(h))) * q, 1]);
      if (this.deck) return [[x, y, (1.8 + 13 * Math.abs(Math.sin(this.heading(a) - this.way(a))) + 9 * Math.abs(this.lean(a))) * q, 1]];
      return [];
    }
    mark(a0, a1) {                                          // the new piece of track between two moments, row by row
      const P = this.print(a0), Q = this.print(a1);
      const put = (x, y, c, f) => { x = Math.round(x); if (x >= 0 && x < W && y < H && y >= crest(x)) this.scene.marks.push([x, y, c, f, this.scene.t]); };
      if (P.length === Q.length) P.forEach((p, j) => {
        const n = Q[j]; if (n[3] !== p[3]) return; if (!this.row) this.row = []; let last = this.row[j] || Math.floor(p[1]), e = null;
        for (let y = last + 1; y <= n[1]; y++) {
          const u = clamp((y - p[1]) / Math.max(.01, n[1] - p[1])), c = mix(p[0], n[0], u), w = mix(p[2], n[2], u) * (n[3] === 2 ? rnd(.82, 1.05) : 1), l = Math.round(c - w), r = Math.round(c + w), o = this.ends?.[j] && y === last + 1 ? this.ends[j] : e || [l, r]; e = [l, r];
          if (!n[3]) for (let x = Math.min(l, o[0]); x <= Math.max(r, o[1]); x++) put(x, y, MARK, x <= Math.max(l, o[0]) ? 1 : .62);
          else {
            for (let x = l; x <= r; x++) put(x, y, BAND, 1);
            for (const i of [0, 1]) { const a = e[i], b = o[i]; for (let x = Math.min(a, b + (b < a)); x <= Math.max(a, b - (b > a)); x++) put(x, y, MARK, .8); }
            if (w > 4) for (const i of n[3] === 2 ? [-.7, -.3, .2, .6] : [-.45, .1, .55]) if ((Math.floor(a1 + 99 + i * 37) % 9) < 5) put(c + i * w, y, RIB, 1);
          }
          last = y;
        }
        this.row[j] = last; (this.ends = this.ends || [])[j] = e || this.ends?.[j];
      });
    }
    fallDown() {
      if (!this.calm) return false;
      this.fell = 0; this.kind = any(0, 1); this.sd = any(-1, 1); this.row = this.ends = null; this.tap = this.who === "dog" ? ROLL : FALL; return true;
    }
    step(all, snow) {
      this.t++;
      if (this.away) return;
      let want = this.slow;
      if (this.fell >= 0) {
        this.fell++; const slide = 8; want = 0; this.dv = 0; this.rate = this.fell < slide ? Math.max(0, 1 - this.fell / slide) : 0;
        if (this.fell >= this.tap) { this.fell = -1; this.row = this.ends = null; }
        this.snowfall(snow);
      } else this.rate += clamp(want - this.rate, -.25, .1);
      const a = this.a; this.a += this.rate; if (this.a > 0) this.dodge += this.dv * Math.max(this.rate, .25);
      if (this.a > 0 && this.rate > .02) for (let i = 0, b = Math.max(0, a); i < 3; i++) { const c = b + (this.a - b) / (3 - i); this.mark(b, c); b = c; }
      if (this.fell < 0 && this.a > 0 && this.rate > .3) this.spray(snow);
    }
    spray(snow) {                                           // snow flies away from the outer side of a turn
      const [x, y, q] = this.place(this.a), w = this.who, fly = (n, X, Y, sx, up, small) => { for (let i = 0; i < n; i++) snow.push({ x: x + (X + rnd(-3, 3)) * q, y: y + (Y + rnd(-1, 1)) * q, u: sx * rnd(.5, 1.7) * q, v: -up * rnd(.3, 1) * q, n: small, f: i % 3 ? 1 : 0 }); };
      if (w === "pink") { const l = wave(art.lean, this.turn(this.a)); if (Math.abs(l) > 4 && Math.random() < Math.abs(l) / 14) fly(4, this.foot(this.a) - Math.sign(l) * 5, 0, -Math.sign(l), 1.7, 8); }
      if (w === "girl") { const p = this.plough(this.a), i = p.th > 0 ? 1 : 0, f = p.feet[i]; if (Math.abs(p.th) > .35) fly(2, f[0] + Math.sign(p.th) * rnd(-14, 14), f[1], Math.sign(p.th) * .5, .9, 5); }
      if (this.deck) { const l = this.lean(this.a), h = this.heading(this.a); if (Math.abs(l) > .13) fly(Math.round(Math.abs(l) * 14), Math.sign(l) * 3 * Math.cos(h) + rnd(-12, 12) * Math.sin(h), 0, Math.sign(l) * 1.1, 1.9, 8); }
      if (w === "dog" && Math.random() < .6) fly(2, rnd(-3, 3), -3, rnd(-.6, .6), 1.3, 6);
    }
    snowfall(snow) {
      const [x, y, q] = this.place(this.a), f = this.fell, dog = this.who === "dog", n = dog ? (f < 20 ? 3 : f > 25 && f < 35 ? 7 : 0) : f < 9 ? 13 : f < 12 ? 4 : 0;
      for (let i = 0; i < n; i++) { const s = rnd(-1, 1); snow.push({ x: x + s * 12 * q, y: y - rnd(0, dog && f > 25 ? 16 : 6) * q, u: s * rnd(.6, 2.2) * q, v: -rnd(.5, dog ? 1.8 : 3.2) * q, n: 11, f: i % 3 ? 1 : 0 }); }
    }
    picture() {
      const a = this.a, q = Math.max(.25, Math.round(this.place(a)[2] * 24) / 24), w = this.who, b = Math.max(a, 0);
      if (this.fell >= 0 && w !== "dog") {
        const D = new Doll(q), h = w === "girl" ? -this.plough(b).th * .55 : this.heading(b), J = this.deck ? ride(D, h, this.lean(b), 1) : skier(D, h, w === "pink" ? wave(art.lean, this.turn(b)) * .02 : 0, w === "girl" ? .47 : 0);
        fall(D, w, J, J, this.fell, this.kind, this.sd); const p = D.picture(); p.ax -= Math.round(this.foot(b) * q); return p;
      }
      if (w === "pink") return drawing(art.pink, ((Math.round(this.turn(a)) % 26) + 26) % 26, q);
      if (w === "girl") {
        const p = ((this.turn(a) / 104 % 1) + 1) % 1, s = this.steep(a), i = art.steep.findIndex((k) => s < k + .035);
        return i >= 0 ? sized(art.edge[i][Math.round(p * 26) % 26], .62, Math.min(q, .62)) : drawing(art.girl, Math.round(p * 52) % 52, q);
      }
      const D = new Doll(q, clamp(this.steep(a), .18, STEEP)), h = this.heading(b);
      person(D, ride(D, h, this.lean(b), 1 + 3 * Math.abs(this.lean(b))), w);
      return D.picture();
    }
  }

  // how near two places on the ground are: less than 1 = too near. wide, long = the room that somebody needs to the side and along the slope.
  // On top the slope is seen flat, so people behind each other cover each other in the picture: more room there
  const gap = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
  const near = (p, q, wide, long) => Math.hypot((p[0] - q[0]) / wide, (p[1] - q[1]) / (long * (1 + 1.3 * Math.exp(-Math.max(0, Math.min(p[1], q[1])) / 70))));

  // ---- the dog runs where it wants: beside its owner, far ahead (then it waits), or away over the slope (then it chases the owner)
  const ROLL = 36;
  class Dog extends Figure {
    plan() { this.v = .017; this.amp = this.vary = this.warp = this.phase = this.pace = 0; this.beat = 1; this.x0 = this.x1 = clamp(this.owner.x0 + any(-1, 1) * rnd(46, 80), -120, 120); if (Math.abs(this.x0 - this.owner.x0) < 46) this.x0 = this.x1 = this.owner.x0 - Math.sign(this.x0) * rnd(46, 80); this.dodge = this.dv = 0; this.s = this.speed = 0; this.gait = 0; this.h = 0; this.face = 0; this.mode = "near"; this.left = 0; this.sign = any(-1, 1); this.gone = false; }
    get away() { return this.gone || this.a > 1e8; }
    get calm() { return this.fell < 0 && this.a > 0 && !this.away; }
    spot(k) { const v = this.fell >= 0 ? 0 : this.speed * k; return this.a < 0 ? [this.x0, this.a * 1.5] : [this.px + Math.sin(this.h) * v, this.s + Math.cos(this.h) * v]; }
    place() {
      if (this.a < 0) return super.place(this.a, 0);
      const z = zOf(this.s), q = R / z, x = WC + this.px * q; return [x, Y0 + HH / z + (crest(x) - CREST) * clamp((z - 1) / (ZTOP - 1)) ** 1.5, q];
    }
    steep() { if (this.a < 0) return STEEP * .22; const a = Math.sqrt((this.s / 2.3 + ROUND) ** 2 - ROUND ** 2); return STEEP * Math.max(.22, a / Math.hypot(a, ROUND)); }
    choose() {                                              // what to do next
      const b = this.owner, r = Math.random(), room = (x, s) => clamp(x, -82 * zOf(s) / 1.5, 82 * zOf(s) / 1.5), far = b.spot(0)[1]; this.sign = any(-1, 1);
      if (far > 300 || r < .25) { this.mode = "near"; this.left = rnd(35, 80); return; }
      if (r < .65) { const s = Math.min(390, Math.max(this.s, far) + rnd(110, 230)); this.mode = "ahead"; this.goals = [[room(rnd(-120, 120), s), s]]; this.left = 150; return; }
      this.mode = "away"; this.left = 130; const side = Math.sign(b.spot(0)[0] - this.px) || 1;             // to the other side, sometimes up the slope
      this.goals = [0, 1, 2].slice(0, any(2, 3)).map((i) => { const s = clamp(this.s + rnd(-70, 90) + i * 30, 70, 400); return [room(side * (i % 2 ? -1 : 1) * rnd(50, 130), s), s]; });
    }
    step(all, snow) {
      this.t++; if (this.away) return;
      if (this.a < 0) { this.a++; if (this.a >= 0) { this.px = this.x0; this.s = 0; this.choose(); } return; }
      this.a++; const b = this.owner, q = this.place()[2], base = 6.4 / zOf(this.s);
      if (this.fell >= 0) { this.fell++; this.speed *= .6; if (this.fell >= ROLL) { this.fell = -1; this.mode = "near"; this.left = 40; } this.snowfall(snow); this.go(this.h, this.speed, all); return; }
      // the goal, and how fast
      const [bx, bs] = b.spot(0), back = b.spot(2), me = [this.px, this.s]; let goal, want, wait = false; this.left--;
      if (b.away) { goal = [this.px * .98, this.s + 200]; want = base * 1.7; }
      else if (b.fell >= 0 && b.a > 0) { goal = [bx + (this.px > bx ? 34 : -34), bs - 4]; wait = gap(goal, me) < 12; want = Math.min(base * 1.9, gap(goal, me) * .2 + 1); }
      else if (this.mode === "near") {
        const v = this.owner.rate * 6.4 / b.z(Math.max(b.a, 0)); goal = [back[0] + this.sign * 38, back[1] + 8]; const d = gap(goal, me), ds = goal[1] - this.s;
        if (b.a < 0) { wait = true; } else want = clamp((ds > -10 ? v : v * .5) + (d > 25 ? d * .1 : 0) * Math.sign(ds + 12), 0, base * 1.9 + 1); goal = [goal[0], Math.max(goal[1], this.s) + 25]; if (want !== undefined && want < .8) wait = true; if (this.left < 0) this.choose();
      } else {
        goal = this.goals[0]; const d = gap(goal, me); want = Math.min(base * 1.9 + 1.5, d * .3 + 1);
        if (d < 14) { if (this.mode === "away" && this.goals.length > 1) this.goals.shift(); else if (this.mode === "away") { this.mode = "near"; this.left = rnd(40, 70); } else wait = true; }
        if (this.mode === "ahead" && wait && bs > this.s - 45) this.choose();                       // the owner is here: the next game
        if (this.left < 0) { this.mode = "near"; this.left = rnd(30, 60); }
      }
      // keeps away from everybody, also while it waits
      let vx = 0, vs = 0, alarm = 0;
      if (!wait) { const d = gap(goal, me) || 1; vx = (goal[0] - me[0]) / d * want; vs = (goal[1] - me[1]) / d * want; }
      for (const o of all) { if (o === this || o.away) continue; for (const k of [1, 5, 10]) { const p = o.spot(k), m = wait ? me : [me[0] + vx * k * .6, me[1] + vs * k * .6], d = near(m, p, 36, m[1] < p[1] ? 74 : 46); if (d < 1.35) { const c = (1.35 - d) * base * (2.6 - k * .12), dx = (me[0] - p[0]) / 34, ds = (me[1] - p[1]) / 46, n = Math.hypot(dx, ds) || 1; vx += c * (dx / n || this.sign); vs += c * ds / n * .6; alarm = Math.max(alarm, 1.35 - d); } } }
      const edge = 92 - Math.abs(this.px) * q; if (edge < 14) vx -= Math.sign(this.px) * (14 - edge) * .25;
      let v = Math.min(Math.hypot(vx, vs), base * 2 + 1.5); if (this.s < 12 && vs < 0) { vs = 0; }
      if (wait && alarm < .12) { this.speed *= .5; if (this.speed < .4) this.speed = 0; const to = Math.atan2(bx - this.px, bs - this.s); this.face = to; this.turnTo(clamp(to, -2, 2), .25); this.go(this.h, this.speed, all); return; }
      this.face = null; const to = Math.atan2(vx, vs), off = this.turnTo(to, .5); v *= Math.max(.15, Math.cos(Math.min(off, 1.5)));                // slower in a tight turn, so it always runs where it looks
      this.speed += clamp(v - this.speed, -base * .6, base * .35 + .3); this.go(this.h, this.speed, all);
      if (this.speed > 2 && Math.random() < .6) this.spray(snow);
      if (this.s > down(ZEND) + 30) this.gone = true;
    }
    turnTo(to, most) { let d = to - this.h; d = Math.atan2(Math.sin(d), Math.cos(d)); this.h += clamp(d, -most, most); this.h = Math.atan2(Math.sin(this.h), Math.cos(this.h)); return Math.abs(d); }
    go(h, v, all) {
      this.px += Math.sin(h) * v; this.s = Math.max(0, this.s + Math.cos(h) * v); this.v_ = v; this.gait += clamp(v * .035, 0, .28);
      for (const o of all) if (o !== this && !o.away && o.a > 0) { const p = o.spot(0), d = near([this.px, this.s], p, 30, this.s < p[1] ? 60 : 36); if (d < 1) { const c = Math.min(5, (1 - d) * 27); this.px += c * (Math.sign(this.px - p[0]) || this.sign); } }     // never through somebody
      const n = Math.floor(this.gait * 2), [x, y, q] = this.place(), put = (x, y, c, f) => { x = Math.round(x); y = Math.round(y); if (x >= 0 && x < W && y < H && y >= crest(x)) this.scene.marks.push([x, y, c, f, this.scene.t]); };
      if (this.fell >= 0 && this.fell < 26) { if (this.t % 2) for (let i = 0; i < 9; i++) put(x + rnd(-13, 13) * q, y + rnd(-7, 4) * q, BAND, 1.3); }
      else if (n !== this.paws) {                           // paws: two prints side by side, twice in a jump
        this.paws = n; const c = Math.cos(h), e = Math.sin(h), big = Math.max(1, Math.round(1.8 * q)), tall = Math.max(1, Math.round(1.1 * q));
        for (const d of [-2.5, 2.5]) for (let i = 0; i < big; i++) for (let j = 0; j < tall; j++) put(x + (d * c + (n % 2 ? 1 : -1) * e * 3) * q + i, y + (-d * e + (d > 0 ? 1 : -1) * c) * q * STEEP + j, MARK, 1);
      }
    }
    picture() {
      const [, , q0] = this.place(), q = Math.max(.25, Math.round(q0 * 24) / 24), D = new Doll(q, clamp(this.steep(), .18, STEEP)), f = this.fell, v = this.a < 0 ? 2 : this.speed;
      const h = Math.atan2(Math.sin(this.h) + this.pxq() * Math.cos(this.h), Math.cos(this.h));                  // seen from the eye, the way to the viewer opens to the sides
      const o = { step: (((this.a < 0 ? this.a * .1 : this.gait) % 1) + 1) % 1, h, run: clamp(v * .4), wag: this.t * (v < 1 ? 1.5 : .6), time: this.t };
      if (this.face !== null && v < 1) { const d = this.face - this.h; o.turn = clamp(Math.sin(d) * -1.2, -1, 1); }
      if (f >= 0) { o.run = clamp(1 - f / 3); o.h = mix(h, this.sd * 1.15, clamp(f / 4) * clamp((37 - f) / 4)); o.roll = f < 5 ? soft(f / 5) * Math.PI : f < 20 ? Math.PI + Math.sin(f * .9) * .55 : f < 25 ? Math.PI * (1 + soft((f - 20) / 5)) : 0; if (f > 25) o.twist = (f % 2 ? .6 : -.6) * clamp((36 - f) / 4); }
      dog(D, o); return D.picture();
    }
    pxq() { return this.a < 0 ? 0 : clamp(this.px / FAR, -.4, .4); }
  }

  // ---- everybody together
  const WIDE = 42, LONG = 66;                               // the room that a person needs
  class Scene {
    constructor() {
      const make = (C, w) => { const f = new C(w); f.scene = this; return f; }, pink = make(Figure, "pink"), girl = make(Figure, "girl"), board = make(Figure, "board"), violet = make(Figure, "violet"), pet = make(Dog, "dog"); pet.owner = board;
      this.all = [pink, girl, board, violet, pet]; this.people = [pink, girl, board, violet]; this.pet = pet; this.groups = [[girl], [board, pet], [pink], [violet]]; this.groups.forEach((g) => { g.rest = 99; }); this.snow = []; this.marks = []; this.t = 0; this.pause = 0;
      const dots = Array.from({ length: 64 }, () => [rnd(-150, 150), rnd(.95, 2.95)]); this.dots = [];
      for (const [x, z] of dots) for (let i = 0, n = Math.max(1, Math.round(5 * R / z)); i < n; i++) this.dots.push([Math.round(WC + x * R / z + i), Math.round(Y0 + HH / z)]);
      const many = rnd(150, 500), good = () => this.groups.filter((g) => !g[0].away && g[0].a > 12 && g[0].place(g[0].a)[1] < 190).length > 1;
      for (let i = 0; i < many || (i < 1500 && !good()); i++) this.step();                        // when the page opens, people are on the slope already
    }
    cost(f) {                                               // how near would this way down come to the others and to the sides of the picture?
      let c = 0; const others = this.people.filter((o) => o !== f && !o.away);
      for (let k = 0; f.first + k < f.last; k += 3) {
        const a = f.first + k, [x, , q] = f.place(a), me = [f.X(a), a < 0 ? a * 1.5 : down(f.z(a))]; c += Math.max(0, Math.abs(x - WC) - (WC - 17 * q)) * .5;
        for (const o of others) { const b = o.a + k; if (b > o.last) continue; const d = near(me, [o.X(b) + o.dodge, b < 0 ? b * 1.5 : down(o.z(b))], WIDE * 1.15, LONG * 1.15); if (d < 1) c += (1 - d) * 20 + 2; }
      }
      return c;
    }
    start(g, must) {
      const f = g[0]; let best = null, low = 1e9; f.rate = f.slow = 1; f.fell = -1; f.row = f.ends = null;
      for (let i = 0; i < 24; i++) { f.plan(); const c = this.cost(f); if (c < low) { low = c; best = { ...f }; } }
      if (low > 8 && !must) return false;                   // no free way: a little later
      for (const k of ["phase", "vary", "beat", "warp", "x0", "x1", "v", "amp", "pace"]) f[k] = best[k];
      f.a = f.first; f.rest = 0;
      if (g[1]) { const p = g[1]; p.plan(); p.fell = -1; const lead = any(rnd(8, 34), -rnd(5, 26)); p.a = f.first; if (lead > 0) f.a -= lead; else p.a += lead; }                     // the dog comes first, or some moments later
      return true;
    }
    who() {                                                 // who comes next, and when: somebody is always on the slope, seldom everybody
      const on = this.groups.filter((g) => !g.every((f) => f.away)), off = this.groups.filter((g) => { const o = g.every((f) => f.away); g.rest = o ? g.rest + 1 : 0; return o && g.rest > 22; });
      if (--this.pause > 0 || !off.length) return;
      const left = Math.max(0, ...on.map((g) => (g[0].away ? 0 : g[0].last - g[0].a))), must = left < 62;
      if (must || Math.random() < (on.length === 1 ? 1 / 70 : on.length === 2 ? 1 / 420 : on.length === 3 ? 1 / 2500 : 1)) { const g = off[Math.floor(Math.random() * off.length)]; this.pause = this.start(g, left < 30) ? 25 : 4; }
    }
    steer() {                                               // the rule of every resort: people below have the right of way, the one above goes around them or brakes
      for (const f of this.people) {
        f.slow = 1; let push = 0; if (f.away || f.fell >= 0) { f.dv = 0; continue; }
        const now = f.spot(0); if (f.a < -8) continue;
        for (const o of this.all) {
          if (o === f || o.away || (o === this.pet && o.fell < 0)) continue;                         // the dog looks out for itself
          const at = o.spot(0), ahead = at[1] - now[1], stop = o.fell >= 0 || o.rate < .3, wide = o === this.pet ? 34 : WIDE, long = o === this.pet ? 46 : LONG;
          const yields = ahead > 8 || stop || (Math.abs(ahead) <= 8 && this.all.indexOf(f) < this.all.indexOf(o)); if (!yields && ahead < -8) continue;
          for (const k of [0, 3, 6, 10, 15, 20, 26, 32]) {
            const p = f.spot(k), q = o.spot(k), d = near(p, q, wide, long); if (d >= 1) continue;
            const c = (1 - d) * (1 - k / 44), [x, , z] = f.place(Math.max(f.a, 0)); let s = Math.sign(p[0] - q[0]) || 1; if ((WC - Math.abs(x - WC)) / z < 34 && Math.sign(x - WC) === s && Math.abs(p[0] - q[0]) < 20) s = -s;       // not out of the picture
            push += s * c * 7; if (yields && ahead > -8) f.slow = Math.min(f.slow, clamp(1.05 - c * 1.5, k > 8 ? .35 : 0)); break;
          }
          if (yields && ahead > 0 && near(f.spot(2), o.spot(2), wide * .85, long * .8) < 1) { f.slow = 0; f.rate = Math.min(f.rate, Math.max(0, stop ? 0 : o.rate * .6)); }                 // no further
        }
        const [x, , q] = f.place(Math.max(f.a, 0)), over = Math.abs(x - WC) / q - (WC / q - 20); if (over > 0) push += Math.sign(WC - x) * Math.min(2, over * .15);
        f.dv += clamp(clamp(push, -3, 3) - f.dv, -.6, .6);
      }
    }
    step() {
      this.t++; this.steer(); for (const f of this.all) f.step(this.all, this.snow); this.who();
      if (this.t % 12 === 0) this.marks = this.marks.filter((m) => this.t - m[4] < LIFE);
      this.snow = this.snow.filter((s) => { s.x += s.u; s.y += s.v; s.v += .42 * Math.abs(s.u || 1) * .5 + .12; return --s.n > 0; });
    }
    draw(d) {                                               // d = the squares of the picture (W x H, 4 bytes each)
      d.fill(0);
      const put = (x, y, c, f = 1) => { x = Math.round(x); y = Math.round(y); if (x < 0 || y < 0 || x >= W || y >= H || y < crest(x)) return; const i = (y * W + x) * 4; d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = c[3] * f; };
      for (const [x, y] of this.dots) put(x, y, MARK, .8);
      for (const [x, y, c, k, t] of this.marks) { const e = Math.round(6 * clamp(1 - (this.t - t) / LIFE) * clamp((y - CREST + 15) / 39, .35, 1)) / 6; if (e) put(x, y, c, Math.min(1, k * e)); }
      const now = this.all.filter((f) => !f.away && f.a >= f.first).map((f) => [f, f.place(f.a)]);
      for (const [f, [x, y, q]] of now) if (f.a >= 0) { const w = (f.fell >= 0 && f.who !== "dog" ? 19 : f.who === "dog" ? 9 : 15), dy = f.who === "girl" ? 2 : -.6; for (const j of [0, 1]) for (let i = Math.trunc(x - (w - 3 * j) * q); i < x + (w - 3 * j) * q; i++) put(i, y + dy * q + j, SHADE); }
      now.sort((p, q) => (p[0].a >= 0 ? p[1][1] : -p[1][1]) - (q[0].a >= 0 ? q[1][1] : -q[1][1]));
      for (const [f, [x, y]] of now) {
        const p = f.picture(), x0 = Math.round(x) - p.ax, y0 = Math.round(y) - p.ay;
        for (let j = Math.max(0, -y0); j < p.h && y0 + j < H; j++) for (let i = Math.max(0, -x0); i < p.w && x0 + i < W; i++) {
          const s = (j * p.w + i) * 4; if (!p.data[s + 3] || (f.a < 0 && y0 + j >= crest(x0 + i))) continue;                // still behind the hill
          const k = ((y0 + j) * W + x0 + i) * 4; d[k] = p.data[s]; d[k + 1] = p.data[s + 1]; d[k + 2] = p.data[s + 2]; d[k + 3] = 255;
        }
      }
      for (const s of this.snow) put(s.x, s.y, FLAKE[s.f]);
    }
    near(x, y, reach) {                                     // the figure at this place of the picture
      let best = null, low = 1;
      for (const f of this.all) { if (!f.calm) continue; const [u, v, q] = f.place(f.a), h = f.who === "dog" ? 11 : 22, k = Math.hypot((x - u) / Math.max(reach, 17 * q), (y - v + h * q) / Math.max(reach, (h + 5) * q)); if (k < low) { low = k; best = f; } }
      return best;
    }
    tap(x, y, reach) { return this.near(x, y, reach)?.fallDown() || false; }
  }
  function learn(list, w, pixels) {                         // the picture with all drawings -> a number of the colour for each square
    const ink = [null], known = new Map(), map = new Uint8Array(pixels.length / 4), gain = [1];
    for (let i = 0; i < map.length; i++) { if (pixels[i * 4 + 3] < 128) continue; const k = (pixels[i * 4] << 16) | (pixels[i * 4 + 1] << 8) | pixels[i * 4 + 2]; let n = known.get(k); if (!n) { n = ink.length; known.set(k, n); ink.push([k >> 16, (k >> 8) & 255, k & 255]); gain.push((k >> 16) + ((k >> 8) & 255) + (k & 255) < 190 ? 1.5 : 1); } map[i] = n; }
    art = { ...list, w, ink, map, gain };
  }

  // ---- in the page: begin(canvas) loads the drawings once and gives { play(), stop() }
  const MS = 83;                                            // 12 pictures per second
  async function begin(canvas) {
    const g = canvas.getContext("2d"), out = g.createImageData(W, H), still = matchMedia("(prefers-reduced-motion: reduce)");
    const im = new Image(); im.src = "about/people.webp"; const [list] = await Promise.all([fetch("about/people.json").then((r) => r.json()), im.decode()]);
    const c = document.createElement("canvas"); c.width = im.width; c.height = im.height; const h = c.getContext("2d", { willReadFrequently: true }); h.drawImage(im, 0, 0); learn(list, c.width, h.getImageData(0, 0, c.width, c.height).data); c.width = 0;
    const scene = new Scene(); let on = false, last = 0, id = 0;
    const show = () => { scene.draw(out.data); g.putImageData(out, 0, 0); };
    const loop = (t) => { if (!on) return; id = requestAnimationFrame(loop); if (t - last < MS - 4) return; last = t - last > 2 * MS ? t : last + MS; scene.step(); show(); };
    const at = (e) => { const b = canvas.getBoundingClientRect(), k = W / b.width; return [(e.clientX - b.left) * k, (e.clientY - b.top) * k, 24 * k]; };
    canvas.addEventListener("pointerdown", (e) => { if (!still.matches) scene.tap(...at(e)); });
    canvas.addEventListener("pointermove", (e) => { if (e.pointerType === "mouse") canvas.style.cursor = !still.matches && scene.near(...at(e)) ? "pointer" : ""; });
    show(); return { scene, play() { if (on || still.matches) return; on = true; id = requestAnimationFrame(loop); }, stop() { on = false; cancelAnimationFrame(id); } };
  }
  window.Slope = { begin, learn, Scene, Figure, near, Doll, person, ride, dog, fall, skier, FALL };
})();

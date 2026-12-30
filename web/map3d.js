/* 3D drawn ski map (WebGL, three.js), made from data, not from the resort's painting.
 *
 * One file per resort, web/gen/<resort>.bin (its format: tools/gen_3d.py), gives:
 *   terrain   elevation grid, flat snow shading, ridge ink lines, haze, contours
 *   forest    cover map, and trees planted from it
 *   runs      OpenStreetMap lines, coloured by the resort's own difficulty and live status
 *   base      ski area boundary, roads, parking lots and buildings from OpenStreetMap
 *   names     SVG over the canvas: names in the straightest free stretch of each run, red blocks for lifts
 *
 * Use:
 *   const map = createMap(container, { onSelect(itemIdx[]), onDrag(), avoid() });   avoid: page elements over the map (no names under them)
 *   await map.load(resortKey, file, items)   file: promise of the bytes of web/gen/<resort>.bin.
 *                                        -> false when another load was started meanwhile; throws when the file is bad
 *   map.setItems(items)                  after a refresh
 *   map.selectItems([i, ...], zoom)      highlight (and fly to) the runs of these status items
 * Controls: drag = move, wheel = zoom to the mouse, double click = zoom in (with Shift: out), Cmd/Ctrl + drag or right-drag = turn and tilt, Q / E = turn.
 * Touch: see "touch" below; double tap = zoom in, a tap with two fingers = zoom out.
 */
import * as THREE from "three";
import { Line2 } from "three/addons/lines/Line2.js";
import { LineMaterial } from "three/addons/lines/LineMaterial.js";
import { LineGeometry } from "three/addons/lines/LineGeometry.js";

const EXAG = 1.35;            // height exaggeration (painted maps make peaks steeper)
const LINE_UP = 4;            // m: runs drawn just above the snow
const TREE_STEP = 9;          // m between trees
const TILE = 1536;            // m: ground and trees are built in squares of this size, and only the squares in view are drawn
const R = Math.PI / 180;
const COLOR = { novice: 0x2f9e44, easy: 0x2f9e44, intermediate: 0x1c7ed6, advanced: 0x1b1f24, expert: 0x1b1f24, freeride: 0x1b1f24 };
const TEXT = { novice: "#2b8a3e", easy: "#2b8a3e", intermediate: "#1864ab", advanced: "#1b1f24", expert: "#1b1f24", freeride: "#1b1f24" };
const FROM_RESORT = { green: "easy", blue: "intermediate", blueblack: "intermediate", black: "advanced", double: "expert" };
const DNAME = { novice: "Easiest", easy: "Easier", intermediate: "More difficult", advanced: "Most difficult", expert: "Experts only", freeride: "Freeride" };
const RANK = { open: 3, hold: 2, expected: 2, closed: 1, unknown: 0 };
const TOUCH = navigator.maxTouchPoints > 0;
const NS = "http://www.w3.org/2000/svg";
const el = (tag, attrs, parent) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); parent && parent.appendChild(e); return e; };
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

const CSS = `
.m3d { position: absolute; inset: 0; overflow: hidden; touch-action: none; -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; background: var(--sky); }
.m3d canvas { display: block; cursor: grab; }
.m3d canvas.drag { cursor: grabbing; }
.m3d .lay { position: absolute; inset: 0; pointer-events: none; }
/* a label that is new or goes away fades; labels that stay are not touched */
.m3d .lab { animation: m3d-in .2s; }
.m3d .lab.out { opacity: 0; transition: opacity .2s; }
.m3d .lab.out * { pointer-events: none; }
@keyframes m3d-in { from { opacity: 0; } }
.m3d .lbl { font-family: -apple-system, "Segoe UI", sans-serif; font-size: 11px; letter-spacing: .07em; text-transform: uppercase;
       paint-order: stroke; stroke: #fff; stroke-width: 3.2px; stroke-linejoin: round; pointer-events: auto; cursor: pointer; }
.m3d .lbl.closed { stroke-width: 2.4px; }
.m3d .arw { stroke: #fff; stroke-width: 2.2px; stroke-linejoin: round; paint-order: stroke; }
/* selected name: dark text on a white outline (readable on the yellow glow), thin orange glow around it */
.m3d .hl .lbl { fill: #111827; stroke: #fff; stroke-width: 4.5px; font-weight: 800; filter: drop-shadow(0 0 1.5px #e8590c) drop-shadow(0 0 1px #e8590c); }
.m3d .sign { pointer-events: auto; cursor: pointer; }
.m3d .hl .sign :is(circle, rect, polygon) { stroke: #ffd43b; stroke-width: 3.5; }
.m3d .lift-lbl { pointer-events: auto; cursor: pointer; }
.m3d .pl text { font-family: -apple-system, "Segoe UI", sans-serif; paint-order: stroke; stroke: #fff; stroke-linejoin: round; }
.m3d .pl.area text { font-size: 13px; font-style: italic; font-weight: 600; letter-spacing: .12em; text-transform: uppercase;
                     fill: #34476b; stroke-width: 3.5px; opacity: .9; }
.m3d .pl.peak text { font-size: 10.5px; font-weight: 700; letter-spacing: .05em; text-transform: uppercase; fill: #2b3445; stroke-width: 3px; }
.m3d .pl.peak text.ele { font-size: 9.5px; font-weight: 500; letter-spacing: 0; text-transform: none; fill: #5c6778; }
/* bases as on the resort maps: a box with big narrow capitals and a small second line; a pin joins it to the village */
.m3d .pl.base path { stroke-width: 1.6; } .m3d .pl.base circle { stroke: #fff; stroke-width: 1.3; }
.m3d .pl.base.light path { stroke: #111; } .m3d .pl.base.dark path { stroke: #161616; }
.m3d .pl.lot rect.p { fill: #1f63b8; stroke: #fff; stroke-width: 1.3; }
.m3d .pl.lot text.p { font: 700 11px -apple-system, "Segoe UI", sans-serif; fill: #fff; stroke: none; }
.m3d .pl.lot rect.n { fill: #fff; filter: drop-shadow(0 1px 1.5px #0004); }
.m3d .pl.lot text.n { font: 700 10.5px "Avenir Next Condensed", "Roboto Condensed", "Arial Narrow", sans-serif; letter-spacing: .02em;
  text-transform: uppercase; fill: #1b2230; stroke: none; }
.m3d .pl.base text { font-family: "Avenir Next Condensed", "Roboto Condensed", "Arial Narrow", sans-serif; stroke: none; }
.m3d .pl.base .t1 { font-size: 13.5px; font-weight: 700; letter-spacing: .02em; text-transform: uppercase; }
.m3d .pl.base .t2 { font-size: 10px; font-weight: 500; }
.m3d .pl.base.light rect { fill: #fff; filter: drop-shadow(0 1px 2px #0004); }
.m3d .pl.base.light text { fill: #111; }
.m3d .pl.base.dark rect { fill: #161616; stroke: #fff; stroke-width: 1.2; filter: drop-shadow(0 1px 2px #0004); }
.m3d .pl.base.dark text { fill: #fff; }
.m3d .lift-lbl text { font-family: -apple-system, "Segoe UI", sans-serif; font-size: 10.5px; font-weight: 800; letter-spacing: .06em;
                  text-transform: uppercase; fill: #fff; }
.m3d .lift-lbl rect { stroke: #fff; stroke-width: 1.2; }
.m3d .lift-lbl.hl rect { stroke: #ffd43b; stroke-width: 3.5; }
.m3d .turn { position: absolute; right: 12px; top: 12px; display: flex; align-items: center; gap: 8px; font-size: 12px; }
.m3d .by { background: var(--glass); border-radius: 12px; padding: 6px 9px; box-shadow: 0 1px 6px #0002; display: flex; align-items: center; gap: 7px; }
.m3d .by button { border: 0; color: var(--ink); background: var(--soft); border-radius: 8px; height: 28px; min-width: 28px; padding: 0; font-size: 19px; line-height: 1; cursor: pointer; }
.m3d .by .dir { width: 88px; color: var(--muted); }
/* the compass: a round button like the two under it (#me and #pals in style.css) */
.m3d .compass { width: 46px; height: 46px; padding: 0; border: 0; border-radius: 50%; background: var(--raised); box-shadow: 0 1px 6px #0004; cursor: pointer; }
.m3d .compass svg { display: block; width: 46px; height: 46px; } .m3d .compass text { font: 800 9.5px -apple-system, "Segoe UI", sans-serif; text-anchor: middle; fill: var(--ink); }
.m3d .tip { position: absolute; pointer-events: none; background: var(--raised); border-radius: 8px; padding: 4px 8px; font-size: 12.5px;
       box-shadow: 0 2px 8px #0003; white-space: nowrap; z-index: 3; }
.m3d .tip .pill { margin-left: 6px; }
.m3d .loading { position: absolute; inset: 0; display: grid; place-items: center; color: var(--muted); font-size: 14px; }
.m3d .help { position: absolute; right: 12px; bottom: 12px; font-size: 11px; line-height: 1.5; text-align: center; color: var(--muted); background: var(--glass);
        border-radius: 8px; padding: 3px 8px; pointer-events: none; }
/* "you are here": blue dot, accuracy on the ground, and a pointer for the direction you face */
.m3d .me { pointer-events: none; }
.m3d .me .acc { fill: #1a73e8; fill-opacity: .16; stroke: #1a73e8; stroke-opacity: .45; }
.m3d .me .dot { fill: #1a73e8; stroke: #fff; stroke-width: 3; filter: drop-shadow(0 1px 2px #0007); }
.m3d .me.named .dot { display: none; }       /* in a group my icon stands there */
.m3d .me .face { fill: #1a73e8; stroke: #fff; stroke-width: 1.5; }
.m3d .me.old .dot, .m3d .me.old .face { fill: #868e96; }
.m3d .me.hid .dot, .m3d .me.hid .face, .m3d .pal.hid { opacity: .45; }       /* behind a mountain */
/* friends: a dot with the first letter, and the name. Grey = the position is more than 3 minutes old */
.m3d .pal { pointer-events: auto; cursor: pointer; font-family: -apple-system, "Segoe UI", sans-serif; }
.m3d .pal circle { fill: var(--c); stroke: #fff; stroke-width: 2.5; filter: drop-shadow(0 1px 2px #0008); } .m3d .pal .tap { fill: transparent; stroke: none; filter: none; }
.m3d .pal .in { font-size: 12px; font-weight: 700; fill: #fff; text-anchor: middle; } .m3d .pal .nm { font-size: 12.5px; font-weight: 700; fill: var(--c); } .m3d .pal rect { fill: #fff; filter: drop-shadow(0 1px 1.5px #0006); }
.m3d .pal.old circle:not(.tap) { fill: #9aa2ab; } .m3d .pal.old .nm { fill: #6b737c; }       /* grey: no news for 3 minutes */
.m3d .pal.on circle:not(.tap) { stroke: #ffd43b; stroke-width: 3.5; }
@media (min-width: 701px) and (max-width: 1250px) { .m3d .help { bottom: 56px; } }       /* a narrow window: above the legend, not under it */
@media (max-width: 700px) {
  .m3d .by { display: none; }
  .m3d .help { top: 70px; bottom: auto; left: 50%; right: auto; transform: translateX(-50%); font-size: 12px; white-space: nowrap; background: var(--glass); }
  @media (max-width: 374px) { .m3d .help { left: calc(50% - 29px); } }       /* a narrow phone: in the middle of the place beside the buttons */
}
`;

export function createMap(container, { onSelect = () => {}, onDrag = () => {}, onFriend = () => {}, avoid = () => [], covered = () => 0 } = {}) {       // covered: pixels at the bottom of the map that lie under the sheet
  if (!document.getElementById("m3d-css")) { const s = document.createElement("style"); s.id = "m3d-css"; s.textContent = CSS; document.head.append(s); }
  const root = document.createElement("div"); root.className = "m3d";
  root.innerHTML = `
    <svg class="lay"></svg>
    <div class="turn">
      <div class="by"><button data-t="-30" title="Turn left (Q)">⟲</button><button data-t="30" title="Turn right (E)">⟳</button><span class="dir"></span></div>
      <button class="compass" title="Back to the resort's usual view" aria-label="Back to the resort's usual view"><svg viewBox="-23 -23 46 46"><g class="needle">
        <path d="M0,-7 L4.4,4 H-4.4Z" fill="#e5342b"/><path d="M0,15 L4.4,4 H-4.4Z" fill="#b8c0ca"/><text y="-9">N</text></g></svg></button>
    </div>
    <div class="help">${TOUCH ? "1 finger: move · 2 fingers: zoom, turn, tilt<br>Double tap: zoom in · 2-finger tap: zoom out" : `Drag: move · scroll or double-click: zoom<br>${/Mac/.test(navigator.userAgent) ? "⌘" : "Ctrl"} + drag: turn and tilt${window.GestureEvent ? "<br>Trackpad: pinch to zoom, twist to turn" : ""}`}</div>
    <div class="tip" hidden></div>
    <div class="loading">Drawing the mountain…</div>`;
  container.append(root);
  const q = (s) => root.querySelector(s);
  const ovEl = q(".lay"), tipEl = q(".tip"), needle = q(".needle"), dirEl = q(".dir");

  let fitted = false, M = null, Hgrid = null, F = {}, shown = [], mats = [], key = null, PLACES = null, places = [], placesFor = null;
  const V = { tx: 0, tz: 0, ty: 0, bearing: 205, tilt: 38, mpp: 5 };   // view: target, bearing, tilt (deg), metres per pixel
  // dirty: draw again; moved: the view changed; laid: labels and screen lines fit the view; round, cost: label layouts (count, ms)
  const S = { sel: new Set(), hov: null, glow: [], items: [], dirty: true, moved: false, laid: false, round: 0, cost: 0, ids: 0, anim: 0, loading: 0,
    dragged: false, touched: -1e9 };                     // dragged: this press moved the map; touched: time of the last touch (ms)
  const byTouch = () => performance.now() - S.touched < 800;   // the browser sends false mouse events after a touch
  const drop = (objs) => { for (const o of objs) { scene.remove(o); o.geometry.dispose(); } return []; };

  // keep the last frame: the map only redraws after a change, and the page may show the canvas again later
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  const DPR = TOUCH ? Math.min(devicePixelRatio, 2) : devicePixelRatio;   // phones: 2 is sharp enough and saves battery
  renderer.setPixelRatio(DPR);
  root.prepend(renderer.domElement);
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera();
  const EDGE_U = { tDepth: { value: null }, px: { value: new THREE.Vector2(1, 1) }, span: { value: 1 }, jump: { value: 50 }, paper: { value: new THREE.Vector3() } };
  // the mountain fades into the page's background at its edges: #eef2f8 by day, #1a2433 in the night version
  const DARK = matchMedia("(prefers-color-scheme: dark)"), setPaper = () => EDGE_U.paper.value.set(...(DARK.matches ? [0.102, 0.141, 0.2] : [0.933, 0.949, 0.973]));
  setPaper(); DARK.addEventListener("change", () => { setPaper(); S.dirty = true; });
  const DEPTH_U = { look: { value: new THREE.Vector3(0, -1, 0) }, dr: { value: new THREE.Vector2(0, 1) } };  // shared by terrain and trees
  const FAR_U = { far: { value: 0 } };                                                                        // 0 = close, 1 = far away: houses
  const JUMP = 1.2;
  let depthRT = null, liftMats = [], terrainMesh = null, treeMesh = null, coverMap = null, glowMat = null;

  /* ---------------- data ---------------- */
  const wy = (h) => (h - M.hmin) * EXAG;                    // world up from a height in metres
  function groundY(x, z, edge = false) {                     // terrain height (world units) under world x, z; edge: beside the map, take the nearest
    let gx = (x - M.x0) / M.step, gy = (M.y1 + z) / M.step;     // z = -north
    if (edge) { gx = Math.max(0, Math.min(M.nx - 1.001, gx)); gy = Math.max(0, Math.min(M.ny - 1.001, gy)); }
    else if (gx < 0 || gy < 0 || gx >= M.nx - 1 || gy >= M.ny - 1) return -1e9;
    const i = Math.floor(gx), j = Math.floor(gy), fx = gx - i, fy = gy - j, n = M.nx;
    const h = Hgrid[j * n + i] * (1 - fx) * (1 - fy) + Hgrid[j * n + i + 1] * fx * (1 - fy) + Hgrid[(j + 1) * n + i] * (1 - fx) * fy + Hgrid[(j + 1) * n + i + 1] * fx * fy;
    return wy(h);
  }
  /* a stored line [x, y, dx, dy, ...] (0.1 m) as world points [x, height, z, ...], up metres over the ground */
  function onGround(a, up) {
    const p = new Array(a.length / 2 * 3);
    for (let k = 0, x = 0, y = 0, n = 0; k < a.length; k += 2) {
      x += a[k] / 10; y += a[k + 1] / 10;
      p[n++] = x; p[n++] = groundY(x, -y, true) + up * EXAG; p[n++] = -y;
    }
    return p;
  }
  /* unpack web/gen/<resort>.bin (see tools/gen_3d.py) */
  async function unpack(file) {
    const gz = new DecompressionStream("gzip"), w = gz.writable.getWriter(); w.write(new Uint8Array(file)).catch(() => {}); w.close().catch(() => {});       // no Blob: an iPhone can put it on its disk and then fail to read it. A broken file fails in the next line
    const all = await new Response(gz.readable).arrayBuffer();
    const len = new DataView(all).getUint32(0, true), m = JSON.parse(new TextDecoder().decode(new Uint8Array(all, 4, len)));
    const n = m.nx * m.ny, lo = new Uint8Array(all, 4 + len, n), hi = new Uint8Array(all, 4 + len + n, n), q = new Int32Array(n), H = new Float32Array(n);
    for (let k = 0; k < n; k++) {
      const z = lo[k] | hi[k] << 8, west = k % m.nx ? q[k - 1] : 0, north = k >= m.nx ? q[k - m.nx] : 0;
      q[k] = (z & 1 ? -(z + 1) / 2 : z / 2) + (k % m.nx && k >= m.nx ? west + north - q[k - m.nx - 1] : west + north);
      H[k] = m.hmin + q[k] * m.hq;
    }
    return { m, H, cover: new Uint8Array(all, 4 + len + 2 * n, m.cw * m.ch) };
  }

  /* ---------------- scene ---------------- */
  function terrain(cover) {
    const { nx, ny, step, x0, y1 } = M;
    const shade = new Uint8Array(cover.length); for (let k = 0; k < shade.length; k++) shade[k] = cover[k] * 17;
    const tex = new THREE.DataTexture(shade, M.cw, M.ch, THREE.RedFormat);      // 0-15 -> 0-255
    tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.generateMipmaps = true; tex.anisotropy = 4; tex.needsUpdate = true;
    const pos = new Float32Array(nx * ny * 3), nor = new Int16Array(nx * ny * 4);           // nor: direction of the ground x 32767
    for (let j = 0, k = 0; j < ny; j++) for (let i = 0; i < nx; i++, k++) {
      pos[k * 3] = x0 + i * step; pos[k * 3 + 1] = wy(Hgrid[k]); pos[k * 3 + 2] = -(y1 - j * step);
      const w = i ? k - 1 : k, e = i < nx - 1 ? k + 1 : k, n = j ? k - nx : k, s = j < ny - 1 ? k + nx : k;      // neighbours
      const a = (Hgrid[w] - Hgrid[e]) * EXAG / ((e - w) * step), b = (Hgrid[n] - Hgrid[s]) * EXAG / ((s - n) / nx * step), u = 32767 / Math.sqrt(a * a + b * b + 1);
      nor[k * 4] = a * u; nor[k * 4 + 1] = u; nor[k * 4 + 2] = b * u;
    }
    const all = { position: new THREE.BufferAttribute(pos, 3), normal: new THREE.BufferAttribute(nor, 4, true) };
    const mat = new THREE.ShaderMaterial({
      uniforms: { cover: { value: tex }, L: { value: new THREE.Vector3(0, 1, 0) }, size: { value: new THREE.Vector2(M.x1 - M.x0, M.y1 - M.y0) },
                  ...DEPTH_U, ...EDGE_U },
      vertexShader: `
        uniform vec3 look; uniform vec2 dr;
        varying vec3 vN; varying float vH; varying vec2 vUv; varying float vD;
        void main() { vN = normal; vH = position.y / ${EXAG.toFixed(3)} + ${M.hmin.toFixed(1)};
                      vUv = vec2(position.x - (${x0.toFixed(1)}), ${y1.toFixed(1)} + position.z) / vec2(${(M.cw * M.cstep).toFixed(1)}, ${(M.ch * M.cstep).toFixed(1)});   // (0, 0) = north-west
                      vD = clamp((dot(position, look) - dr.x) / (dr.y - dr.x), 0.0, 1.0);   // 0 = nearest, 1 = farthest
                      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        uniform sampler2D cover; uniform vec3 L; uniform vec3 paper; uniform vec2 size; uniform vec3 look;
        uniform sampler2D tDepth; uniform vec2 px; uniform float span; uniform float jump;
        float far_(vec2 o) { return texture2D(tDepth, (gl_FragCoord.xy + o) * px).r * span; }
        varying vec3 vN; varying float vH; varying vec2 vUv; varying float vD;
        float iso(float h, float step) { float v = h / step; float w = fwidth(v); return 1.0 - smoothstep(0.0, w * 1.2, abs(fract(v - 0.5) - 0.5)); }
        void main() {
          vec3 N = normalize(vN);
          float lam = dot(N, L);
          // light level: flat ground is a pale blue-grey, only slopes that face the sun are white
          float t = smoothstep(0.15, 0.97, lam);
          t = mix(t, (floor(t * 5.0) + smoothstep(0.3, 0.7, fract(t * 5.0))) / 5.0, 0.55);   // soft painted bands
          vec3 snow = mix(vec3(0.55, 0.65, 0.84), vec3(1.0), t);
          // height tint: the highest snow is brightest, lower snow a little bluer
          snow *= mix(vec3(0.84, 0.89, 0.97), vec3(1.0), smoothstep(${(M.hmin + 300).toFixed(0)}.0, ${(M.hmax - 80).toFixed(0)}.0, vH));
          vec3 wood = mix(vec3(0.27, 0.45, 0.52), vec3(0.52, 0.71, 0.68), t);
          vec3 c = mix(snow, wood, texture2D(cover, vUv).r);
          // the far side of a ridge (ground turning away from the viewer) darkens
          float face = dot(N, -look);
          c = mix(c, vec3(0.36, 0.46, 0.68), 0.55 * (1.0 - smoothstep(0.10, 0.32, face)));
          // ink line on ridges: second difference of depth d(+o) + d(-o) - 2 d(0), zero on any plain slope
          float me = gl_FragCoord.z * span, j = 0.0;
          for (int k = 0; k < 4; k++) { float a = float(k) * 0.785398;
            vec2 o = vec2(cos(a), sin(a)) * 2.0 * ${devicePixelRatio.toFixed(1)};
            j = max(j, far_(o) + far_(-o) - 2.0 * me); }
          c = mix(c, vec3(0.24, 0.33, 0.55), 0.85 * smoothstep(jump, jump * 2.5, j));
          c = mix(c, vec3(0.80, 0.85, 0.92), 0.38 * smoothstep(0.15, 1.0, vD));                // haze far away
          c = mix(c, vec3(0.43, 0.55, 0.78), 0.07 * iso(vH, 40.0) + 0.12 * iso(vH, 200.0));    // faint blue contours
          vec2 e = min(vUv, 1.0 - vUv) * size;                                                    // soft fade at the edges
          c = mix(paper, c, smoothstep(0.0, 300.0, min(e.x, e.y)));
          gl_FragColor = vec4(c, 1.0);
        }`,
    });
    const out = Object.assign(new THREE.Group(), { material: mat }), n = Math.round(TILE / step);
    for (let j0 = 0; j0 < ny - 1; j0 += n) for (let i0 = 0; i0 < nx - 1; i0 += n) {
      const i1 = Math.min(i0 + n, nx - 1), j1 = Math.min(j0 + n, ny - 1), idx = new Uint32Array((i1 - i0) * (j1 - j0) * 6); let t = 0;
      for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) {
        const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
        idx[t++] = a; idx[t++] = c; idx[t++] = b; idx[t++] = b; idx[t++] = c; idx[t++] = d;
      }
      const g = new THREE.BufferGeometry();
      for (const k in all) g.setAttribute(k, all[k]);                                        // the same points for all squares
      g.setIndex(new THREE.BufferAttribute(idx, 1)); g.boundingSphere = around(x0 + i0 * step, x0 + i1 * step, j0 * step - y1, j1 * step - y1);
      const m = new THREE.Mesh(g, mat); m.layers.enable(1);                                  // layer 1 = terrain only, for the depth pass
      out.add(m);
    }
    return out;
  }
  function around(x0, x1, z0, z1) {                          // ball around a square of the map, from its lowest to its highest possible point
    const top = wy(M.hmax) + 30;
    return new THREE.Sphere(new THREE.Vector3((x0 + x1) / 2, top / 2, (z0 + z1) / 2), Math.hypot(x1 - x0, top, z1 - z0) / 2 + 15);
  }

  /* a tree every TREE_STEP metres, moved a little by chance, where the cover map has forest: 9 of 10 places, in glades 4 of 10 */
  function plant(cover, x0, y0) {                             // one square of the map; x0, y0: its first cover pixel
    const d = TREE_STEP / M.cstep, size = TILE / M.cstep, x1 = Math.min(x0 + size, M.cw), y1 = Math.min(y0 + size, M.ch);
    const out = new Float32Array(Math.ceil((x1 - x0) / d) * Math.ceil((y1 - y0) / d) * 3); let n = 0, r = 7 + x0 * 31 + y0;
    const rnd = () => (r = (r * 48271) % 2147483647) / 2147483647;      // the same trees at every visit
    for (let y = y0; y < y1; y += d) for (let x = x0; x < x1; x += d) {
      const cx = x + (rnd() - 0.5) * 0.9 * d, cy = y + (rnd() - 0.5) * 0.9 * d, luck = rnd();
      const c = cx < 0 || cy < 0 || cx >= M.cw || cy >= M.ch ? 0 : cover[Math.floor(cy) * M.cw + Math.floor(cx)];
      if (c < 7 || luck > (c < 12 ? 0.4 : 0.9)) continue;
      const wx = M.x0 + cx * M.cstep, wz = cy * M.cstep - M.y1;
      out[n++] = wx; out[n++] = groundY(wx, wz, true); out[n++] = wz;
    }
    return out.slice(0, n);
  }
  function trees(cover) {
    const mat = new THREE.ShaderMaterial({
      uniforms: { right: { value: new THREE.Vector3(1, 0, 0) }, paper: EDGE_U.paper, box: { value: new THREE.Vector4(M.x0, M.x1, -M.y1, -M.y0) }, ...DEPTH_U },
      vertexShader: `
        attribute vec3 offset; attribute float rnd; uniform vec3 right; uniform vec3 look; uniform vec2 dr; uniform vec4 box;
        varying vec2 vUv; varying float vR; varying float vD; varying float vE;
        void main() { vUv = position.xy; vE = min(min(offset.x - box.x, box.y - offset.x), min(offset.z - box.z, box.w - offset.z)); vR = rnd; float s = 0.8 + 0.45 * rnd;
          vD = clamp((dot(offset, look) - dr.x) / (dr.y - dr.x), 0.0, 1.0);
          vec3 p = offset + right * (position.x - 0.5) * 9.0 * s + vec3(0.0, 1.0, 0.0) * (position.y * 17.0 * s - 1.0);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`,
      fragmentShader: `
        varying vec2 vUv; varying float vR; varying float vD; varying float vE; uniform vec3 paper;
        void main() { float half_ = (1.0 - vUv.y) * 0.5; float dx = vUv.x - 0.5;
          if (abs(dx) > half_) discard;
          vec3 body = mix(vec3(0.141, 0.369, 0.392), vec3(0.18, 0.42, 0.40), vR);
          vec3 lit = mix(vec3(0.275, 0.518, 0.494), vec3(0.36, 0.61, 0.54), vR);
          vec3 c = dx < -half_ * 0.15 ? lit : body;
          c = mix(c, vec3(0.80, 0.85, 0.92), 0.38 * smoothstep(0.15, 1.0, vD));
          gl_FragColor = vec4(mix(paper, c, smoothstep(0.0, 300.0, vE)), 1.0); }`,      // soft fade at the edges, as the terrain
    });
    const out = Object.assign(new THREE.Group(), { material: mat }), size = TILE / M.cstep;
    const shape = new THREE.BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0]), 3), index = new THREE.BufferAttribute(new Uint16Array([0, 1, 2, 0, 2, 3]), 1);
    for (let y = 0; y < M.ch; y += size) for (let x = 0; x < M.cw; x += size) {
      const off = plant(cover, x, y), n = off.length / 3; if (!n) continue;
      const g = new THREE.InstancedBufferGeometry(), rnd = new Float32Array(n); for (let k = 0; k < n; k++) rnd[k] = Math.random();
      g.setAttribute("position", shape); g.setIndex(index); g.instanceCount = n;
      g.setAttribute("offset", new THREE.InstancedBufferAttribute(off, 3)); g.setAttribute("rnd", new THREE.InstancedBufferAttribute(rnd, 1));
      g.boundingSphere = around(M.x0 + x * M.cstep, M.x0 + (x + size) * M.cstep, y * M.cstep - M.y1, (y + size) * M.cstep - M.y1);
      out.add(new THREE.Mesh(g, mat));
    }
    return out;
  }

  function lineMat(color, width, opacity = 1) {
    // all line layers in the transparent pass: three.js draws opaque objects first, so a mix would put the
    // white edges on top of the coloured lines whatever the renderOrder
    const m = new LineMaterial({ color, linewidth: width, transparent: true, opacity, depthWrite: false });
    m.resolution.set(root.clientWidth || 1, root.clientHeight || 1);
    mats.push(m);
    return m;
  }

  /* run and lift features: geometry from the map file, status and difficulty from the resort's items */
  function buildFeatures(lines) {
    F = {};
    for (const [i, f] of Object.entries(lines)) {
      const ft = { ...f, objs: [], scr: [], pts: f.lines.map((l) => onGround(l, f.kind === "lift" ? 9 : LINE_UP)) };   // f.area: a glade drawn as an area (dashed outline)
      ft.id = i;
      findWays(ft);
      F[i] = ft;
    }
  }
  /* where the name of an area can stand: points spread over its inside, and its two ends (the points of the outline that are farthest apart) */
  const inRing = (r, x, y) => { let on = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > y) !== (r[j][1] > y) && x < (r[j][0] - r[i][0]) * (y - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) on = !on; return on; };
  function roomOf(f) {
    const r = []; for (let p = f.pts[0], k = 0; k < p.length; k += 3) r.push([p[k], p[k + 2]]);
    const X = r.map((p) => p[0]), Z = r.map((p) => p[1]), x0 = Math.min(...X), x1 = Math.max(...X), z0 = Math.min(...Z), z1 = Math.max(...Z), at = [];
    const up = (x, z) => [x, groundY(x, z, true) + 3, z], few = r.filter((_, i) => i % Math.ceil(r.length / 80) === 0);
    for (let step = Math.max(x1 - x0, z1 - z0) / 16; at.length < 25 && step > 1; step /= 2) {
      at.length = 0; for (let x = x0 + step / 2; x < x1; x += step) for (let z = z0 + step / 2; z < z1; z += step) if (inRing(r, x, z)) at.push(up(x, z));
    }
    let ends = null, far = -1; for (const a of few) for (const b of few) { const d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (d > far) { far = d; ends = [up(...a), up(...b)]; } }
    return { at, ends };
  }
  /* the ground inside an area as a thin sheet over the terrain: the outline is cut into squares, so the sheet follows the slope */
  function sheet(f) {
    const cut = (r, c, v, side) => {                          // the part of a ring on one side of a line (axis c, value v)
      const out = [], on = (p) => (p[c] - v) * side >= 0;
      r.forEach((p, i) => { const q = r[(i + 1) % r.length]; if (on(p)) out.push(p); if (on(p) !== on(q)) { const t = (v - p[c]) / (q[c] - p[c]); out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); } });
      return out;
    };
    let r = []; for (let p = f.pts[0], k = 0; k < p.length; k += 3) r.push([p[k], p[k + 2]]);
    if (r.length > 1 && r[0][0] === r.at(-1)[0] && r[0][1] === r.at(-1)[1]) r.pop();
    const lim = (r, c) => [Math.min(...r.map((p) => p[c])), Math.max(...r.map((p) => p[c]))], pos = [], size = M.step, UPW = LINE_UP * EXAG;
    const [x0, x1] = lim(r, 0);
    for (let x = Math.floor(x0 / size) * size; x < x1; x += size) {
      const col = cut(cut(r, 0, x, 1), 0, x + size, -1); if (col.length < 3) continue;
      const [z0, z1] = lim(col, 1);
      for (let z = Math.floor(z0 / size) * size; z < z1; z += size) {
        const c = cut(cut(col, 1, z, 1), 1, z + size, -1); if (c.length < 3) continue;
        const v = c.map((p) => new THREE.Vector2(p[0], p[1]));
        for (const t of THREE.ShapeUtils.triangulateShape(v, [])) for (const i of t) pos.push(c[i][0], groundY(c[i][0], c[i][1], true) + UPW, c[i][1]);
      }
    }
    return new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  }
  function applyItems() {
    for (const f of Object.values(F)) { f.itemIdx = []; f.items = []; f.status = "unknown"; }
    S.items.forEach((it, idx) => (it.osm || []).forEach((o) => {
      const f = F[o]; if (!f) return;
      f.itemIdx.push(idx); f.items.push(it);
      if (RANK[it.status] > RANK[f.status]) f.status = it.status;
    }));
    for (const f of Object.values(F)) {
      f.difficulty = f.osmDifficulty ?? (f.osmDifficulty = f.difficulty);
      const rd = f.items.find((x) => x.difficulty && x.difficulty !== "park");
      if (rd && FROM_RESORT[rd.difficulty]) { f.difficulty = FROM_RESORT[rd.difficulty]; f.sym = rd.difficulty === "blueblack" ? "blueblack" : f.difficulty; }
      else f.sym = f.difficulty;
      f.ex = f.items.some((x) => x.ex);
      f.park = f.items.length > 0 && f.items.every((x) => x.difficulty === "park");
      // one status item for the piece: use its name when it says more ("The Taco / Curecanti" -> "The Taco";
      // "Village Way" -> "Village Way - Bowl", one part of a long run)
      const one = f.items.length === 1 ? f.items[0].name : null;
      f.label_name = one && (/ \/ | - /.test(f.name || "") || one.startsWith((f.name || "") + " - ")) ? one : f.name;
      f.open = f.status === "open";
      f.quiet = !!S.only && f.kind !== "lift" && !f.items.some((x) => x.status === "open" && S.only(x));     // the terrain filter: not one of the chosen runs
      f.shown = f.items.length > 0 || !!f.show;     // show: on the resort map but not on its status list (data/edits.json)
    }
    shown = Object.values(F).filter((f) => f.shown);
    const ids = Object.keys(F).filter((i) => F[i].shown).join(); if (ids !== netOf) { netOf = ids; net = null; people.clear(); }       // other lines: look again where everybody is
    const zones = shown.filter((f) => f.area); for (const f of shown) f.areaToo = f.area ? null : zones.filter((a) => a.itemIdx.some((i) => f.itemIdx.includes(i)));      // the same item is also drawn as an area
    buildLines(); findPlaces(); highlight();
  }
  function buildLines() {
    for (const f of Object.values(F)) { f.objs = drop(f.objs); for (const o of f.tint || []) o.material.dispose(); f.tint = drop(f.tint || []); }
    for (const m of mats) m.dispose(); mats = [];
    const dashed = (color, width) => { const m = lineMat(color, width); m.dashed = true; m.dashSize = 16; m.gapSize = 10; return m; };
    const areaMat = {}; for (const [d, c] of Object.entries(COLOR)) areaMat[d] = dashed(c, 2.4);
    const areaClosed = dashed(0x8d97a3, 2);
    const areaEdge = dashed(0xffffff, 5);              // white edge under the dashes: they stay visible on dark trees
    const MAT = {
      liftCase: lineMat(0xffffff, 7, 1), case: lineMat(0xffffff, 7, 1), caseClosed: lineMat(0xffffff, 3, 0.45),
      closed: lineMat(0xa9b2bd, 1.5), lift: lineMat(0xe03131, 3), liftClosed: lineMat(0xa9b2bd, 1.6), park: lineMat(0xf2780c, 3.8),
    };
    liftMats = [[MAT.lift, 3], [MAT.liftCase, 7]];     // thinner when zoomed out, see updateCamera()
    glowMat = lineMat(0xffd43b, 11, 0.6);
    const byDiff = {};
    for (const [d, c] of Object.entries(COLOR)) byDiff[d] = lineMat(c, 3.8);
    // terrain filter: the open runs of this kind are bold, all other open runs slim; each keeps its colour
    const boldMat = {}, slimMat = {}, boldArea = {}, slimArea = {}, boldCase = lineMat(0xffffff, 9), slimCase = lineMat(0xffffff, 4.4, 0.9), boldEdge = dashed(0xffffff, 7.5), slimEdge = dashed(0xffffff, 3.6);
    if (S.only) for (const [d, c] of Object.entries({ ...COLOR, park: 0xf2780c })) { boldMat[d] = lineMat(c, 6); slimMat[d] = lineMat(c, 2.3); boldArea[d] = dashed(c, 4.5); slimArea[d] = dashed(c, 1.7); }
    // only what is on the resort's list is drawn; closed first, open on top, lifts on top of runs
    const z = (f) => (f.kind === "lift" ? 4 : 0) + (f.open ? 2 : 0) + (f.quiet ? 0 : 1);
    let ro = 10;
    for (const f of [...shown].sort((a, b) => z(a) - z(b))) {
      const d = f.park ? "park" : f.difficulty, pick = S.only && f.open && f.kind !== "lift" && (f.quiet ? [slimCase, slimMat[d], slimEdge, slimArea[d]] : [boldCase, boldMat[d], boldEdge, boldArea[d]]);
      if (f.area && f.open && !f.quiet) {                 // an open area has a light colour, one that the terrain filter chose a strong one
        const m = new THREE.MeshBasicMaterial({ color: COLOR[f.difficulty] ?? 0x8d97a3, transparent: true, opacity: (S.only ? 0.4 : 0.14) * (TEXT[f.difficulty] === "#1b1f24" ? 0.8 : 1), depthWrite: false, side: THREE.DoubleSide });
        const o = new THREE.Mesh(sheet(f), m); o.renderOrder = 4; o.layers.set(2); scene.add(o); f.tint.push(o);
      }
      if (f.area) { f.mats = [[pick ? pick[2] : areaEdge, ro], [(pick ? pick[3] : f.open && areaMat[f.difficulty]) || areaClosed, ro + 1]]; drawLine(f, null); ro += 2; continue; }
      const lift = f.kind === "lift";
      const line = lift ? (f.open ? MAT.lift : MAT.liftClosed)
                        : !f.open ? MAT.closed : f.park ? MAT.park : byDiff[f.difficulty] || MAT.closed;
      f.mats = pick ? [[pick[0], ro], [pick[1] || line, ro + 1]] : [[f.open ? (lift ? MAT.liftCase : MAT.case) : MAT.caseClosed, ro], [line, ro + 1]];
      drawLine(f, null);
      ro += 2;
    }
  }

  /* the way a lift goes (up) and a run goes (down), shown by an arrow beside the name of every run and lift (not glade areas).
     Way: from the heights of the two ends of the piece; when they differ by less than ARROW_LEVEL metres, the order in which
     OpenStreetMap draws the line (lifts bottom to top, runs top to bottom, by its rules) */
  const ARROW_LEVEL = 5;
  function findWays(f) {
    f.dirs = f.pts.map((p) => {
      if (p.length < 6) return 0;
      const dh = (p[p.length - 2] - p[1]) / EXAG, lift = f.kind === "lift";
      return Math.abs(dh) >= ARROW_LEVEL && (lift ? dh < 0 : dh > 0) ? -1 : 1;     // -1: the way is against the point order
    });
    f.arrow = !f.area && f.dirs.some((d) => d);
  }
  /* +1 when one goes along the line from world point a to b (label ends: [sx, sy, x, y, z]), -1 the other way,
     0 no arrow */
  function travel(f, a, b) {
    if (!f.arrow) return 0;
    const mx = (a[2] + b[2]) / 2, mz = (a[4] + b[4]) / 2; let best = null;
    f.pts.forEach((p, part) => { for (let k = 0; k < p.length; k += 3) { const d = Math.hypot(p[k] - mx, p[k + 2] - mz); if (!best || d < best.d) best = { d, part, k: k / 3 }; } });
    const dir = f.dirs[best.part]; if (!dir) return 0;
    const p = f.pts[best.part], n = p.length / 3, k0 = Math.max(0, best.k - 1), k1 = Math.min(n - 1, best.k + 1);
    const tx = (p[k1 * 3] - p[k0 * 3]) * dir, tz = (p[k1 * 3 + 2] - p[k0 * 3 + 2]) * dir;
    return tx * (b[2] - a[2]) + tz * (b[4] - a[4]) >= 0 ? 1 : -1;
  }
  const ARROW_D = "M-5,-1.3H0.6V-4L5,0L0.6,4V1.3H-5Z";        // an arrow pointing right, 10 wide (label units)

  /* place names (web/places.json): peaks and bases at a point, areas in the middle of the area's runs */
  function findPlaces() {
    const has = key + S.items.length; if (has === placesFor) return;      // a new status does not move the names
    placesFor = has; places = [];
    const P = PLACES?.[key]; if (!P || !M) return;
    const at = ground;
    for (const b of P.bases || []) {
      let pos = null;
      if (b.lift) {                                  // the lowest station of this lift
        for (const f of Object.values(F)) if (f.kind === "lift" && (f.name === b.lift || f.items.some((x) => x.name === b.lift)))
          for (const p of f.pts) for (const k of [0, p.length - 3]) if (!pos || p[k + 1] < pos[1]) pos = [p[k], p[k + 1], p[k + 2]];
        if (pos) pos[1] = groundY(pos[0], pos[2]);
      } else pos = at(b.lat, b.lon);
      if (pos) places.push({ kind: "base", name: b.name, sub: b.sub, style: P.baseStyle || "light", pos });
    }
    const near = (x, z, dx, dz) => {                  // 7 x 7 places around a point, dx and dz metres to each side; the point itself first
      const out = [[0, 0]];
      for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) if (i || j) out.push([i / 3 * dx, j / 3 * dz]);
      return out.map(([u, v]) => [x + u, groundY(x + u, z + v) + 3, z + v]);
    };
    const area = (name, x, z, dx, dz, ok = () => true) => { const ats = near(x, z, dx, dz).filter((p, i) => !i || ok(p)); places.push({ kind: "area", name, lines: twoLines(name), pos: ats[0], ats }); };
    for (const p of P.spots || []) { const [x, , z] = at(p.lat, p.lon); area(p.name, x, z, 200, 200); }
    for (const p of P.peaks || []) places.push({ kind: "peak", name: p.name, ele: p.ele, pos: at(p.lat, p.lon) });
    const byArea = {};                               // run points per feed area
    for (const f of Object.values(F)) {
      if (f.kind !== "run") continue;
      for (const a of new Set(f.items.map((x) => x.area))) {
        if (!a) continue;
        const l = (byArea[a] ||= { x: [], z: [] });
        for (const p of f.pts) for (let k = 0; k < p.length; k += 12) { l.x.push(p[k]); l.z.push(p[k + 2]); }       // every 4th point (20 m) is enough
      }
    }
    const part = (v, t) => { const s = [...v].sort((a, b) => a - b); return s[Math.floor((s.length - 1) * t)]; };   // 0.5 = the middle value
    for (const [a, l] of Object.entries(byArea)) {
      const name = P.areas && a in P.areas ? P.areas[a] : a;
      if (!name || l.x.length < 10) continue;
      // only places nearer to a run of this area than to any other run: the name does not move over a ridge
      const gapTo = (b, [x, , z]) => { let d = Infinity; for (let i = 0; i < b.x.length; i++) { const u = b.x[i] - x, v = b.z[i] - z; d = Math.min(d, u * u + v * v); } return d; };
      const own = (p) => { const d = gapTo(l, p); return Object.values(byArea).every((b) => b === l || gapTo(b, p) > d); };
      const half = (v) => (part(v, 0.8) - part(v, 0.2)) / 2;      // the name stays in the inner part of the area
      area(name, part(l.x, 0.5), part(l.z, 0.5), half(l.x), half(l.z), own);
    }
    for (const p of places) if (p.kind !== "area") p.pos[1] += 3;
  }
  function twoLines(name) {                          // "Montezuma Bowl" -> two lines, cut at the space nearest to the middle
    const cuts = [...name.matchAll(/ /g)].map((m) => m.index).filter((i) => i > 3 && name.length - i > 4);
    if (name.length < 11 || !cuts.length) return [name];
    const c = cuts.sort((a, b) => Math.abs(a - name.length / 2) - Math.abs(b - name.length / 2))[0];
    return [name.slice(0, c), name.slice(c + 1)];
  }
  function isSeen(x, y, z) {                         // true when no terrain lies between the point and the viewer
    const top = wy(M.hmax) + 5, skip = Math.max(1, Math.floor((BLOCK - 1) * M.step / (12 * Math.max(Math.abs(E.lx), Math.abs(E.lz))))) * 12;
    for (let t = 12; ;) {
      const yy = y - E.ly * t, px = x - E.lx * t, pz = z - E.lz * t; if (!(yy <= top)) return true;       // written so that it also ends when a number is broken (NaN)
      const i = Math.floor((px - M.x0) / M.step / BLOCK), j = Math.floor((M.y1 + pz) / M.step / BLOCK);
      if (i >= 0 && j >= 0 && i < high.w && j < high.h && high.y[j * high.w + i] < yy + 2) { t += skip; continue; }       // free air: all ground around is lower
      if (groundY(px, pz) > yy + 2) return false;
      t += 12;
    }
  }
  /* the highest ground in squares of BLOCK x BLOCK points, each with the 8 squares around it: isSeen() is asked for thousands of points each time the map turns */
  const BLOCK = 8; let high = null;
  function highest() {
    const w = Math.ceil(M.nx / BLOCK), h = Math.ceil(M.ny / BLOCK), one = new Float32Array(w * h).fill(-1e9), y = new Float32Array(w * h).fill(-1e9);
    for (let j = 0; j < M.ny; j++) for (let i = 0; i < M.nx; i++) { const b = (j >> 3) * w + (i >> 3), v = Hgrid[j * M.nx + i]; if (v > one[b]) one[b] = v; }
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      let m = -1e9; for (let b = Math.max(0, j - 1); b <= Math.min(h - 1, j + 1); b++) for (let a = Math.max(0, i - 1); a <= Math.min(w - 1, i + 1); a++) m = Math.max(m, one[b * w + a]);
      y[j * w + i] = wy(m) + 0.01;
    }
    high = { w, h, y };
  }

  /* (Re)build the 3D lines of a run; hide[part][point] = true leaves a gap there (under its name) */
  function drawLine(f, hide) {
    f.objs = drop(f.objs); f.gap = hide && hide.map((h) => h.join("")).join("|");
    f.pts.forEach((p, pi) => {
      const h = hide?.[pi], runs = []; let cur = [];
      for (let k = 0; k < p.length / 3; k++) {
        if (h?.[k]) { if (cur.length >= 6) runs.push(cur); cur = []; }
        else cur.push(p[k * 3], p[k * 3 + 1], p[k * 3 + 2]);
      }
      if (cur.length >= 6) runs.push(cur);
      for (const qq of runs) for (const [m, r] of f.mats) {
        const g = new LineGeometry(); g.setPositions(qq);
        const o = new Line2(g, m); o.renderOrder = r; if (m.dashed) o.computeLineDistances();
        if (f.area) o.layers.set(2);                    // glade outlines: drawn over the trees (see draw())
        scene.add(o); f.objs.push(o);
      }
    });
    S.dirty = true;
  }

  /* ---------------- camera ---------------- */
  // The view has no perspective: screen x runs along `right` (r), screen y along `up` (u), metres / V.mpp = pixels.
  // E holds these directions, the direction of view (l) and the screen size for the current view.
  const E = { w: 1, h: 1 };
  const toScreen = (x, y, z) => [(x * E.rx + z * E.rz) / V.mpp + E.ox, E.oy - (x * E.ux + y * E.uy + z * E.uz) / V.mpp];
  function updateCamera() {
    if (!M) return;
    const b = V.bearing * R, a = V.tilt * R, sb = Math.sin(b), cb = Math.cos(b), sa = Math.sin(a), ca = Math.cos(a);
    const w = root.clientWidth, h = root.clientHeight, t = new THREE.Vector3(V.tx, V.ty, V.tz);
    Object.assign(E, { w, h, rx: cb, rz: sb, ux: sb * sa, uy: ca, uz: -cb * sa, lx: sb * ca, ly: -sa, lz: -cb * ca });
    E.ox = w / 2 - (t.x * E.rx + t.z * E.rz) / V.mpp; E.oy = h / 2 + (t.x * E.ux + t.y * E.uy + t.z * E.uz) / V.mpp;
    const look = new THREE.Vector3(E.lx, E.ly, E.lz);
    camera.left = -w / 2 * V.mpp; camera.right = w / 2 * V.mpp; camera.top = h / 2 * V.mpp; camera.bottom = -h / 2 * V.mpp;
    camera.position.copy(t).addScaledVector(look, -8000); camera.lookAt(t);
    camera.near = 1; camera.far = 20000; camera.updateProjectionMatrix();
    // sun at the viewer's front-left, whatever the direction of view
    terrainMesh.material.uniforms.L.value.set(-0.60 * cb - 0.30 * sb, 0.74, -0.60 * sb + 0.30 * cb).normalize();
    DEPTH_U.look.value.copy(look);
    // haze runs from the near edge of the screen to well past the far edge, so it changes across any view
    const dc = look.dot(t), half = (h / 2) * V.mpp / sa;
    DEPTH_U.dr.value.set(dc - half, dc + half * 2.2);
    EDGE_U.span.value = camera.far - camera.near;
    EDGE_U.jump.value = JUMP * V.mpp;                   // metres of depth bend, scaled with zoom
    // open lifts: full width from 3 metres a pixel (close), down to 60% of it at 9 (the whole resort on a phone)
    const thin = 1 - 0.4 * Math.min(1, Math.max(0, (V.mpp - 3) / 6));
    for (const [m, width] of liftMats) m.linewidth = width * thin;
    roadWidths();
    const near = V.mpp < 2.6;                           // zoomed out: flat forest colour only (trees would be noise)
    if (near && !treeMesh) scene.add(treeMesh = trees(coverMap));              // made when first needed
    if (treeMesh) { treeMesh.visible = near; treeMesh.material.uniforms.right.value.set(cb, 0, sb); }
    needle.setAttribute("transform", `rotate(${-V.bearing})`);
    dirEl.textContent = "Looking " + ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"][Math.round(((V.bearing % 360) + 360) % 360 / 22.5) % 16];
  }
  function moved() {                                    // the view changed: drawn in the next frame, names checked soon
    if (!M) return;
    S.moved = S.dirty = true; S.laid = false; tipEl.hidden = true;
    S.timer ||= setTimeout(() => { S.timer = 0; layout(); }, Math.max(120, S.cost * 10));   // at most 1/10 of the time goes to names
  }
  function fit() {
    // frame what the resort lists (runs and lifts), not the whole elevation box
    const xs = [], zs = [];
    for (const f of shown) for (const p of f.pts) for (let k = 0; k < p.length; k += 3) { xs.push(p[k]); zs.push(p[k + 2]); }
    const lo = (a) => a.reduce((m, v) => Math.min(m, v), Infinity), hi = (a) => a.reduce((m, v) => Math.max(m, v), -Infinity);
    const [x0, x1, z0, z1] = xs.length ? [lo(xs), hi(xs), lo(zs), hi(zs)] : [M.x0, M.x1, -M.y1, -M.y0];
    V.tx = (x0 + x1) / 2; V.tz = (z0 + z1) / 2; V.ty = wy((M.hmin + M.hmax) / 2) * 0.6;
    // size on screen of the turned box: across = width along the screen's x, deep = along the view, foreshortened by the tilt
    const b = V.bearing * R, dx = x1 - x0, dz = z1 - z0;
    const across = Math.abs(dx * Math.cos(b)) + Math.abs(dz * Math.sin(b)), deep = Math.abs(dx * Math.sin(b)) + Math.abs(dz * Math.cos(b));
    V.mpp = Math.max(across / root.clientWidth, (deep * Math.sin(V.tilt * R) + (M.hmax - M.hmin) * EXAG * Math.cos(V.tilt * R)) / root.clientHeight) * 1.12;
  }
  function groundAt(e) {                                // world x, z under the mouse, on the level plane through the target
    const c = renderer.domElement.getBoundingClientRect(), b = V.bearing * R;
    const across = (e.clientX - c.left - c.width / 2) * V.mpp, deep = (c.height / 2 - e.clientY + c.top) * V.mpp / Math.sin(V.tilt * R);
    return { x: V.tx + across * Math.cos(b) + deep * Math.sin(b), z: V.tz + across * Math.sin(b) - deep * Math.cos(b) };
  }
  function holdGround(g, e) { const n = groundAt(e); V.tx += g.x - n.x; V.tz += g.z - n.z; moved(); }   // ground point g stays under the mouse

  /* ---------------- names (SVG over the map) ----------------
     Each label belongs to a ground point and keeps its size. While the map moves, follow() puts every label back
     on its point in each frame and turns it with its run, so nothing is stretched. layout() runs a few times a
     second during a move and once after it: a label that still fits stays where it is; only labels that no longer
     fit fade out, and new ones fade in. */
  const labels = new Map(), leaving = new Set();                           // key -> label on the map; labels fading out
  const layer = { run: el("g", {}, ovEl), lift: el("g", {}, ovEl), place: el("g", {}, ovEl) };
  const COND = '"Avenir Next Condensed", "Roboto Condensed", "Arial Narrow", sans-serif', SANS = '-apple-system, "Segoe UI", sans-serif';
  const FS = 11, FL = 10.5;                                                 // text size of runs and lifts (px)
  let grid = null, buttons = [], lots = [], edges = [];       // edges: outlines of the ski area

  /* Which names are shown, by zoom (metres a pixel; smaller = closer). From far away only the names that tell where
     you are; the rest comes in steps. A chosen run or lift always has its name. */
  const SHOW = {
    open: 8.8,        // open lifts and runs
    detail: 5,        // second line of a base, height of a peak, parking lots
    closedLift: 4, closedRun: 2.6,
    area: 1.5,        // closer than this: no area names (the area fills the screen)
  };
  /* size of all names: full when closer than 3 m a pixel, 80% from 8 m a pixel on (the mountain is small there) */
  const size = () => 1 - 0.2 * Math.max(0, Math.min(1, Math.log(V.mpp / 3) / Math.log(8 / 3)));

  const ctx2 = document.createElement("canvas").getContext("2d"), widths = new Map();
  function measure(text, font, spacing) {                                  // text width in px (each text is measured once)
    const k = font + text;
    if (!widths.has(k)) { ctx2.font = font; widths.set(k, ctx2.measureText(text).width + text.length * spacing); }
    return widths.get(k);
  }
  const textW = (s, fs, weight) => measure(s.toUpperCase(), `${weight} ${fs}px ${SANS}`, 0.07 * fs);

  function Grid(cell) {                                                     // taken circles [x, y, radius], for overlap tests
    const m = new Map(), k = (x, y) => Math.floor(x / cell) * 4096 + Math.floor(y / cell);
    return {
      hit: (cs) => cs.some(([x, y, r]) => {
        for (let dx = -cell; dx <= cell; dx += cell) for (let dy = -cell; dy <= cell; dy += cell)
          for (const [u, v, s] of m.get(k(x + dx, y + dy)) || []) if (Math.hypot(u - x, v - y) < r + s) return true;
        return false; }),
      add(cs) { for (const c of cs) { const kk = k(c[0], c[1]); if (m.has(kk)) m.get(kk).push(c); else m.set(kk, [c]); } },
    };
  }
  /* take this place if it is free. Buttons over the map: a new place keeps 25 px away from them, the place a name has
     now (stay) may touch them; else a name next to a button would move on in many small steps */
  const claim = (cs, stay) => !grid.hit(cs) && !buttons.some(([x0, y0, x1, y1]) => cs.some(([x, y, r]) => {
    const d = r + (stay ? 0 : 25); return x > x0 - d && x < x1 + d && y > y0 - d && y < y1 + d; })) && (grid.add(cs), true);

  /* how much is drawn at each place of the screen (squares of 6 px): open lines count more than closed ones */
  const CELL = 6; let ink = null, inkW = 0, inkH = 0;
  function paintInk() {
    inkW = Math.ceil(E.w / CELL); inkH = Math.ceil(E.h / CELL); ink = new Float32Array(inkW * inkH);
    for (const f of shown) {
      const v = f.open ? 3 : 0.6;
      for (const p of f.scr) for (let i = 1; i < p.length; i++) {
        const [ax, ay] = p[i - 1], dx = p[i][0] - ax, dy = p[i][1] - ay, n = Math.ceil(Math.hypot(dx, dy) / CELL);
        for (let k = 0; k < n; k++) {
          const x = Math.floor((ax + dx * k / n) / CELL), y = Math.floor((ay + dy * k / n) / CELL);
          if (x >= 0 && y >= 0 && x < inkW && y < inkH && ink[y * inkW + x] < v) ink[y * inkW + x] = v;
        }
      }
    }
  }
  function inkUnder(x, y, w, h) {                                          // sum in a box with its middle at x, y
    let t = 0;
    for (let j = Math.max(0, Math.floor((y - h / 2) / CELL)); j < Math.min(inkH, (y + h / 2) / CELL); j++)
      for (let i = Math.max(0, Math.floor((x - w / 2) / CELL)); i < Math.min(inkW, (x + w / 2) / CELL); i++) t += ink[j * inkW + i];
    return t;
  }
  const inside = (x, y, w, h) => x - w / 2 > 4 && y - h / 2 > 4 && x + w / 2 < E.w - 4 && y + h / 2 < E.h - 4;
  const row = (x, y, w, r, step = r, ux = 1, uy = 0) => {                  // circles along a straight label of width w
    const cs = []; for (let d = -w / 2; d < w / 2 + step; d += step) { const e = Math.min(d, w / 2); cs.push([x + ux * e, y + uy * e, r]); } return cs;
  };

  /* Lines on screen: points [screen x, y, world x, y, z, ...]; a "way" is an evenly spaced line with its distances */
  const cum = (p) => { const s = [0]; for (let i = 1; i < p.length; i++) s.push(s[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1])); return s; };
  const pathD = (pts) => "M" + pts.map((p) => p[0].toFixed(1) + "," + p[1].toFixed(1)).join("L");
  const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, a[3] + (b[3] - a[3]) * t, a[4] + (b[4] - a[4]) * t];
  function pointAt({ p, s }, d) {
    let lo = 1, hi = s.length - 1;
    while (lo < hi) { const m = (lo + hi) >> 1; if (s[m] < d) lo = m + 1; else hi = m; }
    return mix(p[lo - 1], p[lo], Math.max(0, Math.min(1, (d - s[lo - 1]) / (s[lo] - s[lo - 1] || 1))));
  }
  function stretch(way, a, b, step = 6) {                                   // the part between distances a and b
    const n = Math.max(1, Math.round((b - a) / step)), out = [];
    for (let i = 0; i <= n; i++) out.push(pointAt(way, a + (b - a) * i / n));
    return out;
  }
  function toWay(p) {                                                       // even spacing removes tiny zig-zags of the 3D line
    const raw = { p, s: cum(p) }, q = stretch(raw, 0, raw.s.at(-1)), s = cum(q);
    return { p: q, s, len: s.at(-1) };
  }
  function bend(p, a = 0, b = p.length - 1) {                               // largest distance from the chord (px)
    const ax = p[a][0], ay = p[a][1], dx = p[b][0] - ax, dy = p[b][1] - ay, c = Math.hypot(dx, dy) || 1;
    let dev = 0; for (let i = a + 1; i < b; i++) dev = Math.max(dev, Math.abs(dy * (p[i][0] - ax) - dx * (p[i][1] - ay)) / c);
    return dev;
  }
  function spots({ p, s, len }, L, maxBend) {    // where a name of length L fits: nearly straight, not steep, near the middle
    const out = []; let b = 0;
    for (let a = 0; a < p.length - 1; a++) {
      while (b < p.length - 1 && s[b] - s[a] < L) b++;
      if (s[b] - s[a] < L) break;
      const k = bend(p, a, b) / L; if (k > maxBend) continue;
      const dx = p[b][0] - p[a][0], dy = p[b][1] - p[a][1], mid = (s[a] + s[b]) / 2;
      out.push({ mid, score: 4 * k + 0.35 * (1 - Math.abs(dx) / (Math.hypot(dx, dy) || 1)) + 0.4 * Math.abs(mid / len - 0.5) });
    }
    return out.sort((x, y) => x.score - y.score).slice(0, 12).map((o) => o.mid);
  }
  function oldSpot({ p, s }, old) {                                         // distance along the way where its label is now
    if (!old) return null;
    const [x, y] = toScreen(...old.at); let best = null, bd = 6;
    for (let i = 1; i < p.length; i++) {
      const ax = p[i - 1][0], ay = p[i - 1][1], dx = p[i][0] - ax, dy = p[i][1] - ay, L2 = dx * dx + dy * dy || 1;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / L2)), d = Math.hypot(ax + t * dx - x, ay + t * dy - y);
      if (d < bd) { bd = d; best = s[i - 1] + (s[i] - s[i - 1]) * t; }
    }
    return best;
  }

  /* angle on screen of a label's ground direction (from -> to); flat when it has none */
  function angleOf(l) {
    if (!l.from) return 0;
    const a = toScreen(...l.from), b = toScreen(...l.to);
    return Math.atan2(b[1] - a[1], b[0] - a[0]) / R;
  }
  const turnDiff = (a, b) => Math.abs(((a - b) % 360 + 540) % 360 - 180);
  /* true when text from a to b would read right to left; close to vertical the label keeps the side it has */
  function backwards(a, b, old) {
    const dx = b[0] - a[0], dy = b[1] - a[1];
    if (old?.from && Math.abs(dx) < 0.25 * Math.hypot(dx, dy)) return turnDiff(Math.atan2(dy, dx) / R, angleOf(old)) > 90;
    return dx < 0;
  }

  const world = (p) => [p[2], p[3], p[4]];
  function moveLabel(l) {
    const [x, y] = toScreen(...l.at);
    l.node.setAttribute("transform", `translate(${x.toFixed(2)},${y.toFixed(2)})` + (l.from ? ` rotate(${angleOf(l).toFixed(2)})` : "") + ` scale(${size().toFixed(3)})`);
  }
  function follow() { drawHere(); drawFriends(); for (const l of labels.values()) moveLabel(l); for (const l of leaving) moveLabel(l); }
  function leave(l) {
    l.node.classList.add("out"); leaving.add(l);
    setTimeout(() => { l.node.remove(); leaving.delete(l); }, 220);
  }
  /* ---------------- where people are (web/track.js) ---------------- */
  let net = null, netOf = ""; const people = new Map();     // who ("me", or the number of a friend) -> the run or lift, from net.follow()
  function track(who, p) {                               // p: { lat, lon, acc, v, h, t }
    const was = people.get(who), [x, z] = flat(p.lat, p.lon); if (was && was.x === x && was.z === z && Math.abs(was.t - p.t) < 3000) return was;       // the same position again
    net ||= Track.net(shown); const r = net.follow(was && p.t > was.t ? was : null, { x, z, acc: p.acc, v: p.v, h: p.h, t: p.t });
    people.set(who, r); return r;
  }
  function spot(r, sec, most) {                          // the point on the map, sec after the last news
    const [x, y, z] = sec > 0 ? net.ahead(r, sec, most) : r.at, g = groundY(x, z); return [x, y ?? (g > -1e8 ? g + LINE_UP * EXAG : g), z];
  }
  /* what the page says about a person: { items, status, d: metres beside it, on, lift, left: metres to the top of the lift, lot: name of the parking lot ("" = it
   * has none; null = in no lot), in: inside the ski area }; beside every line: the nearest one (not on) */
  function where(who) {
    const r = people.get(who); if (!r) return null;
    const f = r.w?.f, n = f?.items.length ? { items: f.itemIdx, status: f.status, d: r.w.area ? Math.min(r.d, 5) : r.d, on: true, lift: r.w.lift, left: r.w.len - r.s } : nearest(r.x, r.z);
    const riding = n?.lift && n.d < 15 && r.v > 1;         // a gondola can go over a parking lot
    let lot = null, low = Math.min(10, n?.d ?? 10);        // up to 10 m beside a lot counts too: the GPS error
    if (!riding) for (const l of lots) { const d = toRing(l.ring, r.x, r.z); if (d < low) { low = d; lot = l.name || ""; } }
    return n && { ...n, lot, in: edges.filter((e) => !toRing(e, r.x, r.z)).length % 2 === 1 };
  }
  function toRing(p, x, z) {                               // metres to an outline [x, z, x, z, ...]; 0 = inside
    let d = Infinity, inside = false;
    for (let k = 0, j = p.length - 2; k < p.length; j = k, k += 2) {
      const ax = p[j] - x, az = p[j + 1] - z, bx = p[k] - x, bz = p[k + 1] - z, dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, -(ax * dx + az * dz) / (dx * dx + dz * dz || 1)));
      d = Math.min(d, Math.hypot(ax + t * dx, az + t * dz));
      if ((az > 0) !== (bz > 0) && 0 < (bx - ax) * -az / (bz - az) + ax) inside = !inside;
    }
    return inside ? 0 : d;
  }
  /* The dots glide to their new place instead of jumping, about 12 pictures a second; a move of less than a pixel is not drawn */
  const gliding = new Set(); let glideT = 0;
  function glide(o, to, ms = 950) {
    const px = o.at ? Math.hypot(to[0] - o.at[0], to[1] - o.at[1], to[2] - o.at[2]) / V.mpp : 1e9;
    if (px < 1 || px > 250 || document.hidden) { o.at = to; gliding.delete(o); return; }
    Object.assign(o, { from: o.at, to, t0: performance.now(), ms }); gliding.add(o); glideT ||= setTimeout(glideOn, 80);
  }
  function glideOn() {
    const now = performance.now();
    for (const o of gliding) { const f = Math.min(1, (now - o.t0) / o.ms); o.at = o.from.map((a, i) => a + (o.to[i] - a) * f); if (f === 1) gliding.delete(o); }
    glideT = gliding.size ? setTimeout(glideOn, 80) : 0; drawHere(); drawFriends(); if (!glideT) veil();
  }
  const behind = (at) => !isSeen(at[0], at[1] + 8, at[2]);
  function veil() {                                      // pale when a mountain is in front: after a move of the dot or of the map
    if (here && here.at[1] > -1e8) hereEl.classList.toggle("hid", here.hid = behind(here.at));
    for (const p of friends) p.node.classList.toggle("hid", behind(placeOf(p)));
  }
  /* ---------------- friends (web/friends.js) ---------------- */
  let friends = [];                                      // { n, at: ground point, node }
  const friendsEl = el("g", {}, ovEl);
  let palsOf = "";
  /* In a group I have the same icon as my friends (mine), also with the position button on: it then stands on the exact place of "here", which
   * adds the circle of the accuracy and the arrow of the direction. The blue dot is only for who is in no group. */
  const placeOf = (p) => p.mine && here && here.at[1] > -1e8 ? here.at : p.at;
  function setFriends(list) {                            // [{ n, name, letter, color, lat, lon, acc, v, h, t, sec: since the last news, most, look: live | old | gone, on }]
    list = !M ? [] : list.map((p) => ({ ...p, to: spot(track(p.n, p), p.sec, p.most) })).filter((p) => p.to[1] > -1e8).sort((a, b) => !!b.mine - !!a.mine || a.n - b.n);      // only those on this map
    const same = JSON.stringify(list.map((p) => [p.n, p.name, p.letter, p.color, p.look, p.on]));
    if (same === palsOf) { list.forEach((p, i) => glide(friends[i], p.to)); if (!gliding.size) { drawFriends(); veil(); } return; }       // only new places
    palsOf = same; const old = new Map(friends.map((p) => [p.n, p])); for (const p of friends) gliding.delete(p);
    friendsEl.replaceChildren(); friends = list.map((p) => ({ ...p, at: old.get(p.n)?.at || p.to }));
    for (const p of friends) {
      p.node = el("g", { class: `pal ${p.look}${p.on ? " on" : ""}`, style: `--c:${p.color}` }, friendsEl);
      p.node.innerHTML = `<g class="tag"><rect y="-9" height="18" rx="9"/><text class="nm" y="4.4">${esc(p.name)}</text></g><circle class="tap" r="20"/><circle r="10.5"/><text class="in" y="4.2">${esc(p.letter)}</text>`;
      p.tag = p.node.querySelector(".tag"); p.w = p.tag.lastChild.getComputedTextLength() + 23; p.tag.firstChild.setAttribute("width", p.w); p.side = 0;
      p.node.addEventListener("click", (e) => { e.stopPropagation(); onFriend(p.n); });
      glide(p, p.to);
    }
    const mine = friends.some((p) => p.mine); hereEl.classList.toggle("named", mine); faceEl.setAttribute("d", mine ? "M0,-27 L8,-13 L-8,-13Z" : FACE);      // the icon is larger than the dot
    drawFriends(); veil();
  }
  function drawFriends() {
    const done = [];
    for (const p of friends) {
      let [x, y] = toScreen(...placeOf(p));
      while (done.some(([a, b]) => Math.hypot(a - x, b - y) < 21.5)) y += 22;      // on the same chair: one under the other
      done.push([x, y]); p.node.setAttribute("transform", `translate(${x.toFixed(1)},${y.toFixed(1)})`);
    }
    const hit = (i, s) => done.some(([a, b], j) => j !== i && Math.abs(b - done[i][1]) < 19 && (a - done[i][0]) * s > 0 && (a - done[i][0]) * s < friends[i].w + 9);      // another dot in the way of the name
    friends.forEach((p, i) => {                            // the name is at the right; at the left when only that side is free, or at the edge of the screen
      const full = done[i][0] + p.w > E.w - 4;
      let side = (hit(i, 1) || full) && !hit(i, -1) ? -1 : 1;
      if (p.mine && here?.face != null && !full) side = Math.abs(here.turn) < .5 ? p.side || side : here.turn > 0 ? -1 : 1;      // my arrow points to one side: my name stands at the other
      if (side === p.side) return;
      p.side = side; p.tag.firstChild.setAttribute("x", side > 0 ? 0 : -p.w); p.tag.lastChild.setAttribute("x", side > 0 ? 14 : 9 - p.w);
    });
  }
  function goTo(lat, lon, n) { const [x, y, z] = friends.find((p) => p.n === n)?.at || ground(lat, lon); if (y > -1e8) flyTo(x, z, Math.min(V.mpp, 2.4)); }
  /* ---------------- "you are here" ---------------- */
  let here = null;                                       // { at: the dot now (it glides), to: its place, acc: metres, face: compass degrees or null, hid: behind a mountain }
  const FACE = "M0,-21 L6.5,-11 L-6.5,-11Z";
  const hereEl = el("g", { class: "me", visibility: "hidden" }); ovEl.insertBefore(hereEl, friendsEl);      // under the icons
  const accEl = el("ellipse", { class: "acc" }, hereEl), faceEl = el("path", { class: "face", d: FACE }, hereEl);
  el("circle", { class: "dot", r: 7.5 }, hereEl);
  const flat = (lat, lon) => [(lon - M.center[1]) * 111320 * Math.cos(M.center[0] * R), -(lat - M.center[0]) * 110540];   // lat, lon -> world x, z
  const ground = (lat, lon) => { const [x, z] = flat(lat, lon); return [x, groundY(x, z), z]; };                          // ... and the point on the terrain
  function drawHere() {
    const on = M && here && here.at[1] > -1e8;             // -1e9 = outside this map
    hereEl.setAttribute("visibility", on ? "visible" : "hidden");
    if (!on) return;
    const [x, y, z] = here.at, [sx, sy] = toScreen(x, y, z), r = here.acc / V.mpp;
    hereEl.setAttribute("transform", `translate(${sx.toFixed(1)},${sy.toFixed(1)})`);
    accEl.setAttribute("rx", r.toFixed(1)); accEl.setAttribute("ry", (r * Math.sin(V.tilt * R)).toFixed(1));   // a circle lying on the ground
    faceEl.setAttribute("visibility", here.face == null ? "hidden" : "inherit");
    if (here.face != null) {
      const a = here.face * R, p = toScreen(x + 100 * Math.sin(a), y, z - 100 * Math.cos(a));
      const turn = Math.atan2(p[0] - sx, sy - p[1]); here.turn = Math.sin(turn);
      faceEl.setAttribute("transform", `rotate(${(turn / R).toFixed(1)})`);
    }
  }
  /* p: { lat, lon, acc, v, h, t, face, old } or null; returns the height of the ground there (m), or null outside this map */
  function setHere(p) {
    if (!M || !p) { if (here) gliding.delete(here); here = null; people.delete("me"); }
    else { const to = spot(track("me", p), 0); here = Object.assign(here || {}, { acc: p.acc, face: p.face }); if (to[1] > -1e8) glide(here, to); else { gliding.delete(here); here.at = to; } }
    hereEl.classList.toggle("old", !!p?.old); drawHere(); if (friends.some((p) => p.mine)) drawFriends(); if (here && !gliding.size) veil();
    const y = here && groundY(here.at[0], here.at[2]); return here && y > -1e8 ? y / EXAG + M.hmin : null;
  }
  const hereHidden = () => !!here?.hid;
  /* the nearest run or lift with a resort status: { items (their indexes), status, d (m; 0 inside a glade) } */
  function nearest(x, z) {
    let best = null;
    for (const f of shown) if (f.items.length) for (const p of f.pts) {
      let d = Infinity, inside = false;
      for (let k = 3; k < p.length; k += 3) {                // the place is (0, 0); a, b = ends of this piece
        const ax = p[k - 3] - x, az = p[k - 1] - z, bx = p[k] - x, bz = p[k + 2] - z, dx = bx - ax, dz = bz - az;
        const t = Math.max(0, Math.min(1, -(ax * dx + az * dz) / (dx * dx + dz * dz || 1)));
        d = Math.min(d, Math.hypot(ax + t * dx, az + t * dz));
        if ((az > 0) !== (bz > 0) && 0 < (bx - ax) * -az / (bz - az) + ax) inside = !inside;
      }
      if (f.area && inside) d = Math.min(d, 5);              // a line closer than 5 m wins from the area around it
      if (!best || d < best.d) best = { items: f.itemIdx, status: f.status, d };
    }
    return best;
  }
  let aim = null;                                        // the zoom that goHere wants: a question of the phone can stop the first flight; then the next one goes on
  function goHere(near) {                                // move the map to the dot; near = also zoom in
    if (near) aim = { mpp: Math.min(V.mpp, 2.4) }; else if (aim && (aim.n !== S.anim || V.mpp < aim.mpp * 1.02)) aim = null;       // there, or the person moved the map
    if (!here || here.at[1] < -1e8) return;
    const [x, y] = toScreen(...here.at), up = covered() / 2;       // the middle of the part that is not under the sheet
    if (!aim && Math.hypot(x - E.w / 2, y - E.h / 2 + up) < Math.min(E.w, E.h - 2 * up) * 0.2) return;    // still near the middle: do not move (saves battery)
    const mpp = aim?.mpp ?? V.mpp, k = up * mpp / Math.sin(V.tilt * R), b = V.bearing * R;
    animate({ tx: here.at[0] - k * Math.sin(b), tz: here.at[2] + k * Math.cos(b), ty: Math.max(groundY(here.at[0], here.at[2]), 0), mpp }, 550);
    if (aim) aim.n = S.anim;
  }
  function clearLabels() { for (const l of [...labels.values(), ...leaving]) l.node.remove(); labels.clear(); leaving.clear(); }

  /* Show a label. new: {key, kind (layer), cls, sig (its look), at (ground point), from, to (direction), f, draw(node), shape(node)}
     The label on the map is kept when it looks the same and is at the same place; else the two cross-fade. */
  function put(l) {
    const old = labels.get(l.key);
    let keep = false;
    if (old?.sig === l.sig) {
      const a = toScreen(...old.at), b = toScreen(...l.at);
      keep = Math.hypot(a[0] - b[0], a[1] - b[1]) < 8 && turnDiff(angleOf(old), angleOf(l)) < 20;
    }
    if (keep) l.node = old.node;
    else {
      if (old) leave(old);
      l.node = el("g", { class: "lab " + l.cls }, layer[l.kind]);
      l.draw(l.node);
      if (l.f) hookLabel(l.node, l.f);
    }
    l.shape?.(l.node); moveLabel(l);
    if (l.f) { l.f.label = l; l.node.classList.toggle("hl", isOn(l.f)); }
    l.round = S.round; labels.set(l.key, l);
  }

  /* screen points of every drawn line, without the parts that the terrain hides. Hidden or not depends only on
     the direction of view, so it is kept until the map turns or tilts */
  function project() {
    const dir = V.bearing + "," + V.tilt, fresh = dir !== S.dir; S.dir = dir;
    for (const f of shown) {
      if (fresh || !f.seen) f.seen = f.pts.map((p) => new Uint8Array(p.length / 3));     // 0 not known, 1 seen, 2 hidden
      f.scr = [];
      f.pts.forEach((p, part) => {
        const seen = f.seen[part]; let cur = [];
        const end = () => { if (cur.length > 1) f.scr.push(cur); cur = []; };
        for (let k = 0; k < seen.length; k++) {
          const x = p[k * 3], y = p[k * 3 + 1], z = p[k * 3 + 2], [sx, sy] = toScreen(x, y, z);
          if (sx < -50 || sy < -50 || sx > E.w + 50 || sy > E.h + 50) { end(); continue; }
          if (!seen[k]) seen[k] = isSeen(x, y, z) ? 1 : 2;
          if (seen[k] === 1) cur.push([sx, sy, x, y, z, part, k]); else end();
        }
        end();
      });
      if (f.area) { const p = f.pts[0]; f.ring = []; for (let k = 0; k < p.length; k += 3) f.ring.push(toScreen(p[k], p[k + 1], p[k + 2])); }   // for "mouse inside the area"
    }
  }

  function layout() {
    if (!M || !root.clientWidth) return;
    const t0 = performance.now();
    updateCamera(); project();
    grid = Grid(30); S.round++; paintInk();
    const box = root.getBoundingClientRect();
    buttons = [q(".turn"), ...avoid()].map((e) => e.getBoundingClientRect()).filter((r) => r.width).map((r) => [r.left - box.x, r.top - box.y, r.right - box.x, r.bottom - box.y]);
    const best = new Map();                              // one label per name: where it is now, else the longest visible line
    for (const f of shown) {
      f.label = null;
      const lift = f.kind === "lift";
      if (!f.label_name || !f.scr.length || (!isSel(f) && V.mpp > (f.open ? SHOW.open : lift ? SHOW.closedLift : SHOW.closedRun))) continue;
      f.ways = f.scr.map(toWay).sort((a, b) => b.len - a.len);
      const key = f.area ? "area:" + f.id : f.kind + ":" + f.label_name;        // a lift and a run may share a name (Corona); each area has its own name
      const c = { f, key, old: labels.get(key), len: f.ways[0].len }; c.here = c.old?.f === f;
      const b = best.get(key);
      if (!b || (c.here !== b.here ? c.here : c.len > b.len)) best.set(key, c);
    }
    const put1 = (c) => (c.f.kind === "lift" ? placeLift : c.f.area ? placeArea : placeRun)(c);
    const rank = ({ f, old }) => (f.kind === "lift" ? 0 : 10) + (f.open ? 0 : 20) + (f.quiet ? 5 : 0) + (old ? 0 : 1) - (f.area ? 2 : 0);
    const all = [...best.values()].sort((a, b) => rank(a) - rank(b) || b.len - a.len), first = ({ f }) => f.kind === "lift" && f.open;
    // the order says who wins a place: chosen, bases and peaks, open lifts, areas, open runs, closed ones, parking lots
    all.filter((c) => isSel(c.f)).forEach(put1);
    placePoints();
    all.filter((c) => first(c) && !isSel(c.f)).forEach(put1);
    placeAreas();
    all.filter((c) => !first(c) && !isSel(c.f)).forEach(put1);
    placeLots();                                         // parking lots last: they give way to everything
    for (const l of [...labels.values()]) if (l.round !== S.round) { labels.delete(l.key); leave(l); }
    for (const f of shown) if (f.gap && !f.label) drawLine(f, null);
    veil(); S.laid = true; S.cost = performance.now() - t0;
  }

  /* what a run's label shows: difficulty sign + name */
  function runLook(f) {
    const big = S.only && f.open && !f.quiet, fs = big ? 13.5 : FS, weight = big ? 900 : !f.open ? 500 : S.only ? 600 : 700;      // the terrain filter: names go with their lines
    const sg = signShapes(f), nw = textW(f.label_name, fs, weight), lead = sg ? sg.w + fs * 0.45 : 0, aw = f.arrow ? 14 : 0;
    if (sg && big) { sg.svg = `<g transform="scale(1.2)">${sg.svg}</g>`; }
    return { sg, aw, fs, weight, lead, w: nw + lead + aw, name: lead + nw / 2,      // total width (aw: room for the arrow); middle of the name from the sign's left end
      sig: [f.label_name, f.open, f.park, f.difficulty, f.sym, f.ex, fs].join("|"),
      text: { class: "lbl" + (f.open ? "" : " closed"), fill: !f.open ? "#a0a9b4" : f.park ? "#d9480f" : TEXT[f.difficulty] || "#333", "font-weight": weight, style: `font-size:${fs}px` } };
  }
  function placeRun({ f, key, old }) {                  // along the run, in its straightest free stretch
    if (f.areaToo?.some((a) => a.label)) return;         // the area of this run already shows the name
    const k = runLook(f), z = size(), L = (k.w + 12) * z, sel = isSel(f), limit = sel ? 0.2 : 0.07;
    const tryAt = (way, d, stay) => {
      let w = stretch(way, d - L / 2, d + L / 2);
      const cs = w.filter((_, i) => i % 2 === 0 || i === w.length - 1).map((p) => [p[0], p[1], k.fs * 0.72 * z + gap()]);
      if (!claim(cs, stay)) return false;
      if (backwards(w[0], w.at(-1), old)) w.reverse();
      const at = pointAt(way, d), a = w[0], b = w.at(-1), g = Math.atan2(b[1] - a[1], b[0] - a[0]), c = Math.cos(g), s = Math.sin(g);
      const flat = w.map(([x, y]) => [((x - at[0]) * c + (y - at[1]) * s) / z, ((y - at[1]) * c - (x - at[0]) * s) / z, 0, 0, 0]);    // in the label's own frame
      const own = { p: flat, s: cum(flat) }, start = (own.s.at(-1) - k.w) / 2, id = `m3d-p${S.ids++}`;
      // the arrow: after the name when one goes the way the name reads, else before the sign
      const side = k.aw ? travel(f, a, b) : 0, off = side < 0 ? k.aw : side > 0 ? 0 : k.aw / 2;
      const along = (d0, d1) => {                        // translate + rotate onto the path between two distances
        const u = pointAt(own, d0), v = pointAt(own, d1), m = pointAt(own, (d0 + d1) / 2);
        return `translate(${m[0].toFixed(1)},${m[1].toFixed(1)}) rotate(${(Math.atan2(v[1] - u[1], v[0] - u[0]) / R).toFixed(1)})`;
      };
      put({ key, f, kind: "run", cls: "run", sig: k.sig + "|" + side, at: world(at), from: world(a), to: world(b),
        draw(n) {
          el("path", { id, fill: "none" }, n);
          const tp = el("textPath", { href: "#" + id, "text-anchor": "middle" }, el("text", k.text, n));
          el("tspan", { dy: k.fs * 0.36 }, tp).textContent = f.label_name;
          if (k.sg) el("g", { class: "sign" }, n).innerHTML = k.sg.svg;
          if (side) el("path", { class: "arw", d: ARROW_D, fill: k.text.fill }, n);
        },
        shape(n) {
          n.querySelector("path").setAttribute("d", pathD(flat));
          n.querySelector("textPath").setAttribute("startOffset", (start + off + k.name).toFixed(1));
          if (k.sg) n.querySelector(".sign").setAttribute("transform", along(start + off, start + off + k.sg.w));
          if (side > 0) n.querySelector(".arw").setAttribute("transform", along(start + k.w - 10, start + k.w));
          if (side < 0) n.querySelector(".arw").setAttribute("transform", along(start + 10, start) );
        } });
      cutGap(f, w, k.w * z);
      return true;
    };
    for (const way of f.ways) {
      const d = oldSpot(way, old);
      if (d != null && d >= L / 2 && d <= way.len - L / 2 && bend(stretch(way, d - L / 2, d + L / 2)) / L <= Math.max(limit, 0.12) && tryAt(way, d, true)) return;
    }
    for (const way of f.ways) for (const d of spots(way, L, limit)) if (tryAt(way, d)) return;
  }
  /* the name of an area stands inside its outline: level when there is room (in one line or two), else along the area.
     Of the places that fit, the one with the most room around it and the fewest lines under it wins */
  function placeArea({ f, key, old }) {
    const k = runLook(f), z = size(), fs = k.fs, ring = f.ring.filter((_, i) => i % Math.ceil(f.ring.length / 90) === 0), big = S.only && !f.quiet || isSel(f);
    const { at, ends } = f.room ||= roomOf(f), names = twoLines(f.label_name), e = ends.map((p) => toScreen(...p));
    const side = !!old?.from && backwards(e[0], e[1], old) || !old?.from && e[1][0] < e[0][0] ? [ends[1], ends[0]] : ends, along = { from: side[0], to: side[1] };
    const shapes = [[f.label_name], ...(names.length > 1 ? [names] : [])].flatMap((lines, i) => {
      const tw = Math.max(...lines.map((t) => textW(t, fs, k.weight))), w = tw + k.lead, h = fs * (lines.length > 1 ? 2.3 : 1.2);
      return [{ lines, tw, w, h, dir: {}, cost: i * 6 }, { lines, tw, w, h, dir: along, cost: 20 + i * 6 }];
    });
    const free = (x, y) => {                              // px to the outline; negative: outside
      let d = 1e9; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [ax, ay] = ring[j], dx = ring[i][0] - ax, dy = ring[i][1] - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
        d = Math.min(d, Math.hypot(ax + t * dx - x, ay + t * dy - y)); }
      return inRing(ring, x, y) ? d : -d;
    };
    const fit = (s, x, y, part) => {                      // the least room along the name (part: how much of its length must be inside); null: too narrow
      const g = angleOf(s.dir) * R, c = Math.cos(g), n = Math.sin(g), w = s.w * z, h = s.h * z; let min = 1e9;
      if (!inside(x, y, Math.abs(w * c) + Math.abs(h * n), Math.abs(w * n) + Math.abs(h * c))) return null;
      for (const t of [0, -1, 1, -0.5, 0.5]) { const u = free(x + t * c * w * part / 2, y + t * n * w * part / 2); if (u < h * 0.55) return null; min = Math.min(min, u); }
      return { s, x, y, g, min };
    };
    const twin = (x, y) => [...labels.values()].some((l) => l.round === S.round && l.f !== f && l.f?.area && l.f.label_name === f.label_name && Math.hypot(...toScreen(...l.at).map((v, i) => v - [x, y][i])) < 200);
    const show = (o, p, stay) => {
      if (twin(o.x, o.y) || !claim(row(o.x, o.y, Math.max(1, (o.s.w - o.s.h * 0.6) * z), o.s.h * 0.55 * z + gap(), fs * z, Math.cos(o.g), Math.sin(o.g)), stay)) return false;
      const { lines, w, tw, dir } = o.s, x = (w - tw) / 2, y0 = -(lines.length - 1) * fs * 0.55;
      put({ key, f, kind: "run", cls: "run", sig: k.sig + "|" + lines.length + (dir.from ? "a" : ""), at: p, ...dir, lines: lines.length, draw(n) {
        lines.forEach((t, i) => { el("text", { ...k.text, x: x.toFixed(1), y: (y0 + i * fs * 1.1 + fs * 0.36).toFixed(1), "text-anchor": "middle" }, n).textContent = t; });
        if (k.sg) el("g", { class: "sign", transform: `translate(${(x - textW(lines[0], fs, k.weight) / 2 - k.lead + k.sg.w / 2).toFixed(1)},${y0.toFixed(1)})` }, n).innerHTML = k.sg.svg;
      } });
      return true;
    };
    const cost = (o, part) => o.s.cost + (part < 1 ? 25 : 0) - Math.min(30, o.min) + 0.4 * inkUnder(o.x, o.y, o.s.w * z * Math.abs(Math.cos(o.g)) + 10, o.s.h * z + o.s.w * z * Math.abs(Math.sin(o.g)));
    const spots = at.map((p) => [p, ...toScreen(...p)]).filter(([, x, y]) => x > 0 && y > 0 && x < E.w && y < E.h).map((s) => [...s, free(s[1], s[2])]).filter((s) => s[3] > fs * 0.6 * z).sort((a, b) => b[3] - a[3]).slice(0, 30).filter(([p]) => isSeen(...p));
    const all = [], add = (s, p, x, y, stay) => { for (const part of [1, big ? 0.6 : 0.8]) { const o = fit(s, x, y, part); if (o) { all.push([cost(o, part) - (stay ? 12 : 0), o, p, stay]); return; } } };
    if (old && isSeen(...old.at)) { const s = shapes.find((s) => s.lines.length === old.lines && !!s.dir.from === !!old.from); if (s) add(s, old.at, ...toScreen(...old.at), true); }      // it stays where it is until another place is clearly better
    for (const s of shapes) for (const [p, x, y] of spots) add(s, p, x, y, false);
    for (const [, o, p, stay] of all.sort((a, b) => a[0] - b[0]).slice(0, 12)) if (show(o, p, stay)) return;
  }
  function placeLift({ f, key, old }) {                 // red block (grey when closed), centred on the drawn lift line
    const aw = f.arrow ? 12 : 0, way = f.ways[0], T = way.len, bw = textW(f.label_name, FL, 800) + 9 + aw, bh = FL * 1.6, z = size(), w = bw * z, h = bh * z;
    if (w > T * (V.mpp > 3 && !isSel(f) ? (old ? 0.85 : 0.7) : 1.1)) return;   // zoomed out, part of the lift line must stay visible
    const fit = (d) => Math.max(w / 2, Math.min(T - w / 2, d)), now = oldSpot(way, old);
    const tries = [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8].map((t) => fit(t * T));
    if (now != null && Math.abs(fit(now) - now) < 1) tries.unshift(now);
    for (const d of tries) {
      const at = pointAt(way, d); let a = pointAt(way, d - w / 2), b = pointAt(way, d + w / 2);
      if (backwards(a, b, old)) [a, b] = [b, a];
      const g = Math.atan2(b[1] - a[1], b[0] - a[0]);
      if (!claim(row(at[0], at[1], w, h * 0.55 + gap(), h * 0.6, Math.cos(g), Math.sin(g)), d === now)) continue;
      const side = aw ? travel(f, a, b) : 0;            // a white arrow in the box, at the end the lift goes to
      put({ key, f, kind: "lift", cls: "lift-lbl", sig: f.label_name + f.open + side, at: world(at), from: world(a), to: world(b), draw(n) {
        el("rect", { x: -bw / 2, y: -bh / 2, width: bw, height: bh, rx: 2.5, fill: f.open ? "#d92c2c" : "#6c7786" }, n);
        el("text", { "text-anchor": "middle", dy: FL * 0.36, x: -side * aw / 2 }, n).textContent = f.label_name;
        if (side) el("path", { d: ARROW_D, fill: "#fff", transform: `translate(${side * (bw / 2 - 8)},0) scale(${side * 0.8},0.8)` }, n);
      } });
      return;
    }
  }
  /* an upright label at a fixed ground point: on screen and not behind a mountain */
  function upright(key, at, margin) {
    const [x, y] = toScreen(...at), m = labels.has(key) ? 0 : margin;      // one that is shown may ride to the edge
    return x >= m && y >= m && x <= E.w - m && y <= E.h - m && isSeen(...at) ? [x, y] : null;
  }
  const gap = () => (V.mpp > 3 ? 3 : 0);                 // px kept free around a name: more when zoomed out
  /* Try places for a name and take the best free one. tries: [{ x, y (middle), w, h, cost, ...}] in px on the screen;
     lines under the name add to the cost. The place it has now is kept until another one is clearly better.
     A new name must be whole on the screen; one that moves over the edge gets a higher cost, so it changes its place */
  function bestPlace(tries, isOld) {
    for (const t of tries) {
      const cut = Math.max(0, t.w / 2 - t.x, t.x + t.w / 2 - E.w);
      t.cost += inkUnder(t.x, t.y, t.w, t.h);
      if (isOld(t)) t.cost = t.cost * 0.5 - 15 + 3 * cut;
    }
    return tries.sort((a, b) => a.cost - b.cost).find((t) => (isOld(t) || inside(t.x, t.y, t.w, t.h)) && claim(row(t.x, t.y, Math.max(1, t.w - t.h), t.h / 2 + gap(), 8), isOld(t)));
  }
  function placePoints() {                               // bases and peaks: a mark at the point, the name beside it
    const z = size(), more = V.mpp < SHOW.detail;
    for (const pl of places) {
      if (pl.kind === "area") continue;
      const key = pl.kind + ":" + pl.name, xy = upright(key, pl.pos, 8), old = labels.get(key); if (!xy) continue;
      const base = pl.kind === "base", sub = base && more ? pl.sub : "", ele = !base && more && pl.ele;
      const w = base ? Math.max(measure(pl.name.toUpperCase(), `700 13.5px ${COND}`, 0.27), sub ? measure(sub, `500 10px ${COND}`, 0) : 0) + 12
                     : measure(pl.name.toUpperCase(), `700 10.5px ${SANS}`, 0.53);
      const h = base ? (sub ? 30 : 19) : 11, v = h / 2 + 8, side = w / 2 + 10;
      // middle of the name seen from the point, best first
      const at = base ? [[0, v], [-w * 0.35, v], [w * 0.35, v], [0, v + 16], [-side, 4], [side, 4], [-w * 0.35, v + 16], [w * 0.35, v + 16], [0, -v]]
                      : [[0, -v], [side, 0], [-side, 0], [0, v]];
      const t = bestPlace(at.map(([dx, dy], i) => ({ x: xy[0] + dx * z, y: xy[1] + dy * z, w: w * z, h: h * z, cost: i * 1.5, dx, dy, i })), (t) => old?.spot === t.i);
      if (!t) continue;
      grid.add([[xy[0], xy[1], base ? 4 : 7 * z]]);
      put({ key, kind: "place", cls: `pl ${pl.kind} ${base ? pl.style : ""}`, sig: [pl.name, sub, ele, t.i].join("|"), at: pl.pos, spot: t.i, draw(n) {
        const { dx, dy } = t, text = (y, cls, s) => { el("text", { class: cls, x: dx.toFixed(1), y: (dy + y).toFixed(1), "text-anchor": "middle" }, n).textContent = s; };
        if (base) {
          const ex = Math.max(dx - w / 2 + 3, Math.min(dx + w / 2 - 3, 0)), ey = Math.max(dy - h / 2, Math.min(dy + h / 2, 0));
          el("path", { d: `M0,0L${ex.toFixed(1)},${ey.toFixed(1)}` }, n);
          el("circle", { r: 3.4, fill: pl.style === "dark" ? "#161616" : "#111" }, n);
          el("rect", { x: (dx - w / 2).toFixed(1), y: dy - h / 2, width: w.toFixed(1), height: h, rx: 1.5 }, n);
          text(sub ? -2 : 4.8, "t1", pl.name);
          if (sub) text(10.5, "t2", sub);
        } else {
          el("polygon", { points: "0,-6 6,4 -6,4", fill: "#3b4658", stroke: "#fff", "stroke-width": 1.4 }, n);
          text(3.8, "", pl.name);
          if (ele) el("text", { x: t.i === 3 ? dx : 0, y: t.i === 3 ? dy + 15 : 15, "text-anchor": "middle", class: "ele" }, n).textContent = Math.round(ele * 3.28084).toLocaleString() + " ft";
        }
      } });
    }
  }
  function placeAreas() {                                // area names: at the emptiest of the area's places (findPlaces)
    if (V.mpp < SHOW.area) return;
    const z = size();
    for (const pl of places) {
      if (pl.kind !== "area") continue;
      const key = "area-name:" + pl.name, old = labels.get(key);
      const w = (Math.max(...pl.lines.map((t) => measure(t.toUpperCase(), `italic 600 13px ${SANS}`, 1.56)))) * z, h = pl.lines.length * 14 * z;
      const mid = toScreen(...pl.pos), tries = [];
      for (const at of pl.ats) {
        const [x, y] = toScreen(...at);
        if (x > 0 && y > 0 && x < E.w && y < E.h && isSeen(...at)) tries.push({ x, y, w, h, at, cost: 0.12 * Math.hypot(x - mid[0], y - mid[1]) });
      }
      const t = bestPlace(tries, (t) => old?.at === t.at); if (!t) continue;
      put({ key, kind: "place", cls: "pl area", sig: pl.name, at: t.at, draw(n) {
        pl.lines.forEach((s, i) => { el("text", { y: (4.6 + (i - (pl.lines.length - 1) / 2) * 14).toFixed(1), "text-anchor": "middle" }, n).textContent = s; });
      } });
    }
  }
  /* parking lots: a blue "P" sign, with the lot's name in a white box when OpenStreetMap has one.
     Big lots first; unnamed lots only when bigger than 2500 m2; names only when zoomed in (under 3 m a pixel). */
  function placeLots() {
    if (V.mpp > SHOW.detail) return;
    const z = size();
    lots.forEach((lot, i) => {
      if (!lot.name && lot.area < 2500) return;
      const [x, yN] = lot.at, at = [x, groundY(x, -yN, true) + 2, -yN], key = "lot:" + i, xy = upright(key, at, 15); if (!xy) return;
      const name = lot.name && V.mpp < 3 ? lot.name : "", nw = name ? measure(name.toUpperCase(), `700 10.5px ${COND}`, 0.2) + 10 : 0;
      if (!claim(row(xy[0] + nw / 2 * z, xy[1], (16 + nw) * z, 9 * z), labels.has(key))) return;
      put({ key, kind: "place", cls: "pl lot", sig: name, at, draw(n) {
        if (name) {
          el("rect", { class: "n", x: 4, y: -8, width: nw.toFixed(1), height: 16, rx: 1.5 }, n);
          el("text", { class: "n", x: 10, y: 3.8 }, n).textContent = name;
        }
        el("rect", { class: "p", x: -8, y: -8, width: 16, height: 16, rx: 2.5 }, n);
        el("text", { class: "p", y: 4, "text-anchor": "middle" }, n).textContent = "P";
      } });
    });
  }
  /* difficulty sign as small shapes, as tall as the capital letters; grey when closed; EX written inside */
  function signShapes(f, forceOpen) {
    if (f.park) return null;
    const kinds = { easy: ["c"], novice: ["c"], intermediate: ["s"], advanced: ["d"], expert: ["d", "d"], freeride: ["d", "d"], blueblack: ["s", "d"] }[f.sym];
    if (!kinds) return null;
    const closed = !forceOpen && !f.open, h = 8.2 * (f.ex ? 1.15 : 1);
    const col = (k) => closed ? "#b3bbc5" : k === "c" ? "#2f9e44" : k === "s" ? "#1c7ed6" : "#1b1f24";
    const step = h * 0.92, w = h + step * (kinds.length - 1);
    let svg = "", x = -w / 2 + h / 2;
    kinds.forEach((k, i) => {
      const st = `fill="${col(k)}" stroke="#fff" stroke-width="1.3" paint-order="stroke"`;
      if (k === "c") svg += `<circle cx="${x}" cy="0" r="${h / 2}" ${st}/>`;
      else if (k === "s") svg += `<rect x="${x - h * 0.44}" y="${-h * 0.44}" width="${h * 0.88}" height="${h * 0.88}" ${st}/>`;
      else svg += `<polygon points="${x},${-h / 2 * 1.1} ${x + h / 2},0 ${x},${h / 2 * 1.1} ${x - h / 2},0" ${st}/>`;
      if (f.ex) svg += `<text x="${x}" y="${h * 0.19}" text-anchor="middle" font-size="${h * 0.52}" font-weight="800" fill="#fff"
                        font-family="-apple-system, sans-serif">${"EX"[i] || ""}</text>`;
      x += step;
    });
    return { w, svg };
  }
  function cutGap(f, w, tw) {                    // the points of a run under its name are left out of its line
    const s = cum(w), T = s[s.length - 1], cut = (T - tw - 6) / 2;
    const span = w.filter((_, i) => s[i] >= cut && s[i] <= T - cut);
    if (span.length < 2) return;
    const hide = f.pts.map((p) => new Array(p.length / 3).fill(0));
    for (const st of f.scr) for (const qq of st) {
      for (let i = 1; i < span.length; i++) {
        const [ax, ay] = span[i - 1], dx = span[i][0] - ax, dy = span[i][1] - ay, L2 = dx * dx + dy * dy || 1;
        const t = Math.max(0, Math.min(1, ((qq[0] - ax) * dx + (qq[1] - ay) * dy) / L2));
        if (Math.hypot(ax + t * dx - qq[0], ay + t * dy - qq[1]) < 5) { hide[qq[5]][qq[6]] = 1; break; }
      }
    }
    if (f.gap !== hide.map((h) => h.join("")).join("|")) drawLine(f, hide);
  }
  function hookLabel(node, f) {
    node.addEventListener("mouseenter", () => setHover(f));
    node.addEventListener("mouseleave", () => setHover(null));
    node.addEventListener("mousemove", moveTip);
    node.addEventListener("click", (e) => { e.stopPropagation(); pickFeature(f); });
  }

  /* ---------------- highlight: the line glows and its name stands out ---------------- */
  const isSel = (f) => f.itemIdx.some((i) => S.sel.has(i));
  const isOn = (f) => f === S.hov || isSel(f);
  function highlight() {
    S.glow = drop(S.glow);
    for (const l of labels.values()) if (l.f) l.node.classList.toggle("hl", isOn(l.f));
    for (const f of shown) if (isOn(f)) for (const p of f.pts) {
      if (p.length < 6) continue;
      const g = new LineGeometry(); g.setPositions(p);
      const o = new Line2(g, glowMat); o.renderOrder = 5; if (f.area) o.layers.set(2);
      scene.add(o); S.glow.push(o);
    }
    S.dirty = true;
  }
  function tipHTML(f) {
    const it = f.items[0];
    const sg = f.kind === "run" ? signShapes(f, true) : null;
    const kind = f.kind === "lift" ? esc(it?.type || "Lift")
      : (sg ? `<svg width="${sg.w + 3}" height="11" viewBox="${-sg.w / 2 - 1.5} -5.5 ${sg.w + 3} 11" style="vertical-align:-1px">${sg.svg}</svg> ` : "") +
        (f.park ? "Terrain park" : f.ex ? "Extreme terrain" : DNAME[f.difficulty] || "Run");
    const names = [...new Set(f.items.map((x) => x.name))].join(" · ") || f.name;
    return `<b>${esc(names)}</b><span class="pill ${f.status}">${f.items.length ? f.status : "not on status list"}</span>` +
           `<div style="color:var(--muted);font-size:12px;margin-top:2px">${kind}${it?.hours ? " · " + esc(it.hours) : ""}` +
           `${it?.night ? " · stopped for the night" : ""}</div>`;
  }
  let quiet = null;                                      // a run whose choice was just ended: it does not glow again until the mouse has left it
  function setHover(f) {
    if (f !== quiet) quiet = null; else f = null;
    if (f === S.hov || (f && byTouch())) return;
    S.hov = f; tipEl.hidden = !f; if (f) tipEl.innerHTML = tipHTML(f);
    renderer.domElement.style.cursor = f ? "pointer" : "";
    highlight();
  }
  function moveTip(e) { const r = root.getBoundingClientRect(); tipEl.style.left = e.clientX - r.left + 14 + "px"; tipEl.style.top = e.clientY - r.top - 34 + "px"; }
  function pick(e) {                               // the drawn line nearest to the mouse (screen px), if close enough
    const c = renderer.domElement.getBoundingClientRect(), x = e.clientX - c.left, y = e.clientY - c.top;
    let best = null, bd = byTouch() ? 18 : 7;        // a finger is less exact
    for (const f of shown) for (const p of f.scr) for (let i = 1; i < p.length; i++) {
      const [ax, ay] = p[i - 1], [bx, by] = p[i], dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy || 1;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / L2));
      const d = Math.hypot(ax + t * dx - x, ay + t * dy - y);
      if (d < bd || (d < bd + 1.5 && best && f.kind === "lift" && best.kind !== "lift")) { bd = d; best = f; }
    }
    if (!best) for (const f of shown) {                     // inside a glade area
      if (!f.area || !f.ring) continue;
      if (inRing(f.ring, x, y)) { best = f; break; }
    }
    return best;
  }
  /* A click on the map: the run glows at once, where the eye is. The page hears of it TAP ms later and shows the card, so a double click on a run
     zooms without a card that comes and goes. A click on the chosen run, or beside the runs, ends the choice */
  const TAP = 300, mark = (idx) => { S.sel = new Set(idx); highlight(); }; let cardT = 0;
  function pickFeature(f) {
    const again = f && isSel(f), idx = f && !again ? f.itemIdx : [];
    if (again) { setHover(null); quiet = f; }
    mark(idx); clearTimeout(cardT); cardT = setTimeout(onSelect, TAP, idx);
  }
  function selectItems(idx, zoom = true) {
    clearTimeout(cardT); mark(idx || []);
    const fs = shown.filter(isSel);
    if (fs.length && zoom) {
      const xs = [], zs = []; for (const f of fs) for (const p of f.pts) for (let k = 0; k < p.length; k += 3) { xs.push(p[k]); zs.push(p[k + 2]); }
      const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
      flyTo((x0 + x1) / 2, (z0 + z1) / 2, Math.max(1.2, Math.min(4, Math.max(x1 - x0, z1 - z0) / Math.min(450, root.clientWidth * 0.85))));
    } else if (fs.some((f) => !f.label)) layout();
    return fs.length > 0;
  }
  // smooth move to a new centre and zoom; aims at the ground there (a high glade would sit at the screen's top)
  const flyTo = (tx, tz, mpp) => animate({ tx, tz, ty: Math.max(groundY(tx, tz), 0), mpp }, 550);
  function animate(to, ms = 450, then = moved) {                          // then: after each step
    const from = { ...V }, t0 = performance.now(), me = ++S.anim;          // a newer move or the mouse stops this one
    const step = (t) => {
      if (me !== S.anim) return;
      const k = Math.max(0, Math.min(1, (t - t0) / ms)), e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      for (const n in to) V[n] = n === "mpp" ? from.mpp * Math.pow(to.mpp / from.mpp, e) : from[n] + (to[n] - from[n]) * e;
      then(); if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  /* ---------------- controls ---------------- */
  const cv = renderer.domElement;
  const limitZoom = (m) => Math.min(30, Math.max(0.35, m));
  const onMap = (e) => e.target === cv || ovEl.contains(e.target);   // the map and its names move the map
  root.addEventListener("wheel", (e) => {
    if (!M || !onMap(e)) return;
    e.preventDefault();
    S.anim++;
    const g = groundAt(e);
    V.mpp = limitZoom(V.mpp * Math.exp(e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)));       // ctrlKey: two fingers on a trackpad (Chrome, Firefox), which send small numbers
    holdGround(g, e);
  }, { passive: false });
  /* After the hand lets go in the middle of a movement, the map goes on a little and slows down, as in other maps. trail: the views of the last 0.1 s.
     how: "pan", "turn" (mouse) or "pinch" (zoom and turn around the ground between the fingers) */
  let trail = [], drag = null; const CALM = matchMedia("(prefers-reduced-motion: reduce)");
  const note = () => { const t = performance.now(); trail = trail.filter((p) => t - p.t < 100); trail.push({ ...V, t }); };
  function speedNow() {                                  // for each ms; null: the hand stood still before it let go
    const a = trail[0], b = trail.at(-1), dt = b ? b.t - a.t : 0;
    if (dt < 15 || performance.now() - b.t > 40 || CALM.matches) return null;
    return { x: (b.tx - a.tx) / dt, z: (b.tz - a.tz) / dt, turn: (b.bearing - a.bearing) / dt, zoom: Math.log(b.mpp / a.mpp) / dt };
  }
  function coast(how, v, ground, at) {
    if (!v) return;
    const from = { ...V }, t0 = performance.now(), me = ++S.anim, long = how === "pan" ? 220 : 120, most = (n, m) => Math.max(-m, Math.min(m, n));
    const px = Math.hypot(v.x, v.z) / V.mpp, slow = Math.min(1, 2 / px), turn = most(v.turn, 0.12), zoom = most(v.zoom, 0.003);       // at most 2 pixels a ms, 15 degrees and 1.4 x: the mountain stays on the screen
    if (how === "pan" ? px < 0.1 : Math.abs(turn) < 0.02 && Math.abs(zoom) < 0.0003) return;
    // not beyond the edge of the map: both directions stop together, so the path stays straight
    const room = (n, old, lo, hi) => (n > 0 ? Math.max(0, hi - old) / n : n < 0 ? Math.max(0, old - lo) / -n : Infinity);
    const end = Math.min(room(v.x * slow, from.tx, M.x0, M.x1), room(v.z * slow, from.tz, -M.y1, -M.y0));
    const step = (t) => {
      if (me !== S.anim) return;
      const s = Math.max(0, t - t0), k = long * (1 - Math.exp(-s / long));
      if (how === "pan") { const n = Math.min(k, end); V.tx = from.tx + v.x * slow * n; V.tz = from.tz + v.z * slow * n; moved(); }
      else { V.bearing = from.bearing + turn * k; if (how === "pinch") { V.mpp = limitZoom(from.mpp * Math.exp(zoom * k)); holdGround(ground, at); } else moved(); }
      if (s < long * 5) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
  /* Zoom by f around a point of the screen: the ground there stays there. Several double taps in a row add up, although a new touch stops the movement */
  let goal = null;
  const learnt = () => { if (TOUCH) q(".help").hidden = true; };       // the hint goes away with the first movement of the map
  function zoomAt({ clientX, clientY }, f) {
    learnt();
    const at = { clientX, clientY }, ground = groundAt(at), t = performance.now(), mpp = limitZoom((goal && t - goal.t < 600 ? goal.mpp : V.mpp) * f);
    goal = { t, mpp }; animate({ mpp }, 300, () => holdGround(ground, at));
  }
  /* A drag is not a click (S.dragged is cleared when the next press starts). Two clicks or taps at one place = zoom in, as in other maps:
     then the choice of the first one is taken back, before its card came (see pickFeature) */
  let tap = null;
  root.addEventListener("click", (e) => {
    if (!M || !onMap(e)) return;
    const first = tap; tap = null;
    if (S.dragged) return e.stopPropagation();
    if (first && performance.now() - first.t < TAP && Math.hypot(e.clientX - first.x, e.clientY - first.y) < 30) {
      e.stopPropagation(); clearTimeout(cardT); quiet = null; mark(first.sel); zoomAt(e, e.shiftKey ? 2 : 0.5);
    } else tap = { t: performance.now(), x: e.clientX, y: e.clientY, sel: [...S.sel] };
  }, true);
  root.addEventListener("contextmenu", (e) => { if (onMap(e)) e.preventDefault(); });
  root.addEventListener("mousedown", (e) => {
    if (!M || !onMap(e) || byTouch()) return;
    S.dragged = false; trail = [];
    drag = { x: e.clientX, y: e.clientY, turn: e.metaKey || e.ctrlKey || e.button === 2, v: { ...V }, g: groundAt(e) };
    S.anim++;
    cv.classList.add("drag");
  });
  addEventListener("mousemove", (e) => {
    if (!drag) {
      if (M && S.laid && e.target === cv) { setHover(pick(e)); if (S.hov) moveTip(e); }
      return;
    }
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (Math.abs(dx) + Math.abs(dy) > 3 && !S.dragged) { S.dragged = true; onDrag(); }
    if (drag.turn) {                         // ⌘ + drag: turn (the near side goes with the mouse, as in other maps) and tilt (up-down)
      V.bearing = drag.v.bearing + dx * 0.3;
      setTilt(drag.v.tilt + dy * 0.25);
    } else holdGround(drag.g, e);            // drag: the ground point under the mouse follows the mouse
    note();
  });
  addEventListener("mouseup", () => {
    cv.classList.remove("drag"); if (drag && S.dragged) coast(drag.turn ? "turn" : "pan", speedNow()); drag = null;
  });

  /* touch: one finger moves the map; two fingers zoom, turn (twist) and tilt (both up or down). The ground under
     the fingers stays under them. g: the gesture since the number of fingers last changed */
  /* How far the map turns when two fingers have turned by `now` degrees (clockwise = +) and moved apart by `scale` since the start g. A hand that zooms
     also twists a little: that does not turn the map. Without a zoom 5 degrees are enough. The map starts behind the fingers, without a jump, and has
     caught up 25 degrees later */
  function twistOf(g, now, scale) {
    if (!g.off && Math.abs(now) > (Math.abs(scale - 1) > 0.12 ? 10 : 5)) g.off = Math.sign(now) * (Math.abs(scale - 1) > 0.12 ? 10 : 5);
    if (!g.off) return 0;
    g.late = Math.min(g.late, Math.max(0, 1 - (Math.abs(now) - Math.abs(g.off)) / 25));
    return now - g.off * g.late;
  }
  /* Two fingers on the trackpad of a Mac: zoom and turn around the mouse. Only Safari tells a page about them; Chrome, Edge and Firefox send a pinch as a
     "wheel" (above) and nothing for a twist. An iPhone sends these events too, but there the pointer events below do the work. No tilt, as in Apple Maps */
  if (!TOUCH) {
    root.addEventListener("gesturestart", (e) => {
      if (!M || !onMap(e)) return;
      e.preventDefault(); S.anim++; trail = [];          // without preventDefault Safari enlarges the whole page
      const on = e.target, at = { clientX: e.clientX, clientY: e.clientY }, two = { v: { ...V }, off: 0, late: 1 }, ground = groundAt(at); note();
      const change = (e) => {
        e.preventDefault(); S.anim++;
        V.mpp = limitZoom(two.v.mpp / e.scale); V.bearing = two.v.bearing - twistOf(two, e.rotation, e.scale);
        holdGround(ground, at); note();
      };
      on.addEventListener("gesturechange", change);      // on the thing under the mouse: Safari sends all to it, also when it is a name that goes away while the map turns
      on.addEventListener("gestureend", (e) => { e.preventDefault(); on.removeEventListener("gesturechange", change); coast("pinch", speedNow(), ground, at); }, { once: true });
    });
  }
  const fingers = new Map(); let g = null, lifted = null;       // lifted: one of two fingers left the map a moment ago
  const setTilt = (t) => { V.tilt = Math.max(18, Math.min(80, t)); moved(); };
  const pair = () => {
    const [a, b] = [...fingers.values()], dx = b.clientX - a.clientX, dy = b.clientY - a.clientY;
    return { a, b, clientX: (a.clientX + b.clientX) / 2, clientY: (a.clientY + b.clientY) / 2, d: Math.hypot(dx, dy) || 1, turn: Math.atan2(dy, dx) / R };
  };
  const newTrail = () => { trail = []; if (fingers.size) note(); };
  /* Keep a finger although the name under it may go away. false: this finger is not on the screen any more, and the phone did not tell its end */
  const hold = (id) => { try { root.setPointerCapture(id); return true; } catch { return false; } };
  function startTouch() {
    if (!fingers.size) { g = null; return; }
    const p = fingers.size > 1 ? pair() : [...fingers.values()][0];
    g = { p, v: { ...V }, ground: groundAt(p), mode: null, off: 0, late: 1, t: performance.now(), two: fingers.size > 1 };
  }
  root.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "mouse" || !M || !onMap(e)) return;
    S.touched = performance.now(); S.anim++; lifted = null;
    if (e.isPrimary) fingers.clear();                    // the first finger on the screen: an older one is a finger whose end was never told. With it, one finger would zoom
    if (!fingers.size) S.dragged = false;
    if (fingers.size < 2) { fingers.set(e.pointerId, e); startTouch(); newTrail(); }
    if (fingers.size > 1) { S.dragged = true; learnt(); }
  });
  root.addEventListener("pointermove", (e) => {
    if (!fingers.has(e.pointerId)) return;
    fingers.set(e.pointerId, e); S.touched = performance.now();
    if (fingers.size === 1) {
      if (!S.dragged) {                                  // a tap may shake a little
        const dx = e.clientX - g.p.clientX, dy = e.clientY - g.p.clientY, way = Math.hypot(dx, dy); if (way < 8) return;
        S.dragged = true; onDrag(); learnt();
        g.ground = groundAt({ clientX: g.p.clientX + dx * 8 / way, clientY: g.p.clientY + dy * 8 / way });       // only these 8 pixels are lost: a busy phone puts a long way into its first report
      }
      hold(e.pointerId);
      holdGround(g.ground, e); note();
      return;
    }
    const turned = (p, o) => (p.turn - o.turn + 540) % 360 - 180;
    const p = pair();
    if (g.mode !== "tilt") {
      /* What do the fingers do? Split their way since the start (g.p) into the part they share and half the part in
         which they differ. Shared, and more up-down than sideways = tilt. The phone reports the fingers one after the
         other, so "only one moves" is not clear yet: wait. A "zoom" that did not zoom or turn so far may still become a tilt. */
      const o = g.p, ax = p.a.clientX - o.a.clientX, ay = p.a.clientY - o.a.clientY, bx = p.b.clientX - o.b.clientX, by = p.b.clientY - o.b.clientY;
      const cx = (ax + bx) / 2, cy = (ay + by) / 2, both = Math.hypot(cx, cy), differ = Math.hypot(bx - ax, by - ay) / 2;
      const way = Math.hypot(ax, ay) + Math.hypot(bx, by), twist = turned(p, o);
      let mode = g.mode;
      if (both > (mode ? 20 : 8) && differ < both / 2 && Math.abs(cy) > Math.abs(cx) && Math.abs(p.d / o.d - 1) < 0.15 && Math.abs(twist) < 12 && !g.off) mode = "tilt";
      else if (!mode && (way > 26 || (way > 8 && differ > 1.2 * both) || (way > 20 && differ < both / 2))) mode = "zoom";
      if (!mode) return;
      if (mode !== g.mode) { for (const id of [...fingers.keys()]) if (!hold(id)) fingers.delete(id); if (fingers.size < 2) { startTouch(); return; } }       // only one finger is really there: it moves the map
      if (mode !== g.mode) {                             // from here on, so the map does not jump. A zoom loses only the first 8 pixels between the fingers, a turn is counted from the start
        startTouch();
        if (mode === "zoom") { g.p.d = o.d + Math.max(-8, Math.min(8, p.d - o.d)); g.p.turn = o.turn; }
      }
      g.mode = mode;
      twistOf(g, turned(p, g.p), p.d / g.p.d);           // may start the turn
    }
    if (g.mode === "tilt") { setTilt(g.v.tilt + (p.clientY - g.p.clientY) * 0.3); return; }
    V.mpp = limitZoom(g.v.mpp * g.p.d / p.d);
    if (g.off) V.bearing = g.v.bearing - twistOf(g, turned(p, g.p), p.d / g.p.d);
    g.last = p; holdGround(g.ground, p); note();
  });
  for (const t of ["pointerup", "pointercancel"]) addEventListener(t, (e) => {
    if (!fingers.delete(e.pointerId)) return;
    if (e.type === "pointerup" && g?.two && !g.mode && performance.now() - g.t < TAP) zoomAt(g.p, 2);       // a short tap with two fingers
    const t = S.touched = performance.now();
    if (g?.two && g.mode === "zoom") lifted = { t, v: speedNow(), ground: g.ground, at: g.last };
    else if (e.type === "pointerup" && !fingers.size && lifted && t - lifted.t < 120) coast("pinch", lifted.v, lifted.ground, lifted.at);       // both fingers left almost together
    else if (e.type === "pointerup" && !fingers.size && S.dragged && g && !g.two && !lifted) coast("pan", speedNow());
    startTouch(); newTrail();
  });
  cv.addEventListener("click", (e) => { if (S.laid) pickFeature(pick(e)); });
  const turnBy = (d) => M && animate({ bearing: V.bearing + d });
  root.querySelectorAll("[data-t]").forEach((b) => b.addEventListener("click", () => turnBy(+b.dataset.t)));
  q(".compass").addEventListener("click", () => M && animate({ bearing: M.bearing + Math.round((V.bearing - M.bearing) / 360) * 360, tilt: M.tilt || 38 }));
  addEventListener("keydown", (e) => {
    if (e.target.tagName === "INPUT" || root.offsetParent === null) return;
    if (e.key === "q" || e.key === "Q") turnBy(-30);
    if (e.key === "e" || e.key === "E") turnBy(30);
  });

  function resize() {
    const w = root.clientWidth, h = root.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h);
    const dw = Math.round(w * DPR), dh = Math.round(h * DPR);
    depthRT?.dispose();
    depthRT = new THREE.WebGLRenderTarget(dw, dh, { depthTexture: new THREE.DepthTexture(dw, dh, THREE.FloatType) });
    EDGE_U.tDepth.value = depthRT.depthTexture; EDGE_U.px.value.set(1 / dw, 1 / dh);
    for (const m of [...mats, ...baseMats]) m.resolution.set(w, h);
    ovEl.setAttribute("viewBox", `0 0 ${w} ${h}`); ovEl.setAttribute("width", w); ovEl.setAttribute("height", h);
    if (M && !fitted) { fitted = true; fit(); layout(); }      // the first view of a resort. Only here, where the map has a size: somebody may read the weather while it loads
    moved();
  }
  new ResizeObserver(resize).observe(root);
  cv.addEventListener("webglcontextrestored", resize);       // a phone may drop the drawing while the page is in the background

  /* passes: the terrain's depth alone (for the ridge lines), then the map; then glade outlines (layer 2) over
     the trees: the depth is cleared and refilled from the terrain only, so only the mountain itself hides them */
  const depthOnly = new THREE.MeshBasicMaterial({ colorWrite: false });
  function draw() {
    if (!M || !depthRT) return;
    camera.layers.set(1); scene.overrideMaterial = depthOnly;
    renderer.setRenderTarget(depthRT); renderer.clear(); renderer.render(scene, camera);
    scene.overrideMaterial = null; camera.layers.set(0);
    renderer.setRenderTarget(null); renderer.render(scene, camera);
    if (!shown.some((f) => f.area)) return;
    renderer.autoClear = false; renderer.clearDepth();
    camera.layers.set(1); scene.overrideMaterial = depthOnly; renderer.render(scene, camera);
    scene.overrideMaterial = null; camera.layers.set(2); renderer.render(scene, camera);
    camera.layers.set(0); renderer.autoClear = true;
  }
  const loop = () => {
    if (S.dirty && root.offsetParent !== null) {
      if (S.moved) { updateCamera(); follow(); S.moved = false; }
      draw(); S.dirty = false;
    }
    requestAnimationFrame(loop);
  };
  loop();

  /* ---------------- base areas: ski area boundary, roads, parking lots, buildings ---------------- */
  let baseObjs = [], baseMats = [], roadMats = [], houseMat = null;
  /* roads by class (see tools/gen_base.py): [fill, edge, width (m), least width (px)]. The width follows the zoom, as a
     real road does, but never under the least width; highways warm yellow, other roads white with a grey edge */
  const ROAD = [[0xf6d07a, 0xc4913c, 12, 3.2], [0xfbe6ad, 0xc6a565, 8.5, 2.6], [0xffffff, 0xa3acb7, 5.5, 2], [0xf9fafb, 0xb5bcc5, 3.5, 1.4]];
  function roadWidths() {
    // from far away (4 to 8 m a pixel) the small streets get thinner and the snow roofs browner: else a town is one white spot
    const far = FAR_U.far.value = Math.max(0, Math.min(1, (V.mpp - 4) / 4));
    for (const [m, metres, least, most, small] of roadMats) m.linewidth = Math.min(most, Math.max(least * (small ? 1 - 0.55 * far : 1), metres / V.mpp));
  }
  function buildBase(b) {
    baseObjs = drop(baseObjs);
    for (const m of baseMats) m.dispose(); houseMat?.dispose(); houseMat = null;
    baseMats = []; roadMats = []; lots = []; edges = [];
    if (!b) return;
    const add = (o, layer) => { if (layer) o.layers.set(layer); scene.add(o); baseObjs.push(o); return o; };
    const mat = (color, width, dash) => {
      const m = new LineMaterial({ color, linewidth: width, transparent: true, depthWrite: false });
      if (dash) { m.dashed = true; m.dashSize = dash[0]; m.gapSize = dash[1]; }
      m.resolution.set(root.clientWidth || 1, root.clientHeight || 1); baseMats.push(m); return m;
    };
    const line = (p, up, m, ro, layer) => {
      const g = new LineGeometry(); g.setPositions(onGround(p, up)); const o = new Line2(g, m); o.renderOrder = ro;
      if (m.dashed) o.computeLineDistances(); return add(o, layer);
    };
    // roads: an edge under a fill, both under the runs; the edge is 1.2 m (at least 0.8 px) wider on each side
    const rm = ROAD.map(([fill, edge, w, least], cls) => {
      const e = mat(edge, 1), f = mat(fill, 1); roadMats.push([e, w + 2.4, least + 1.6, 19, cls > 1], [f, w, least, 16, cls > 1]);      // not wider: the slope beside a road in a cut bites into it
      return [e, f];
    });
    b.roads.forEach((p, i) => { const [e, f] = rm[b.road_class?.[i] ?? 2]; line(p, 1.5, e, 2); line(p, 1.5, f, 3); });
    // road tunnels: a faint dashed line over the mountain, and a portal where the road goes in
    const tDash = mat(0x7d8792, 1.6, [9, 7]);
    for (const t of b.tunnels || []) line(t.p, 3, tDash, 6, 2);
    portals(b.tunnels || [], add);
    roadWidths();
    // ski area boundary: red dashes on a white edge, over the trees (layer 2, like the glade outlines)
    const bEdge = mat(0xffffff, 5, [26, 16]), bLine = mat(0xe03131, 2.4, [26, 16]);
    for (const p of b.boundary) { line(p, 3, bEdge, 6, 2); line(p, 3, bLine, 7, 2); }
    // parking lots: light asphalt with a white curb and white rows
    const pos = [], idx = []; const pEdge = mat(0xffffff, 2.2), pRow = mat(0xffffff, 1.1);
    lots = b.parking.sort((a, c) => c.area - a.area);
    const ring = (a) => { const p = []; for (let k = 0, x = 0, y = 0; k < a.length; k += 2) p.push(x += a[k] / 10, -(y += a[k + 1] / 10)); return p; };       // for where()
    for (const lot of lots) lot.ring = ring(lot.p);
    edges = b.boundary.map(ring);
    for (const lot of lots) {
      if (lot.deck) continue;                                        // a garage: one of the buildings
      const p = onGround(lot.p, 1.5);
      for (const r of lot.rows || []) line(r, 3.3, pRow, 4);       // above the lot surface (it is pulled forward by polygonOffset)
      const n = p.length / 3, base = pos.length / 3, c = [];
      for (let k = 0; k < n; k++) { c.push(new THREE.Vector2(p[k * 3], -p[k * 3 + 2])); pos.push(p[k * 3], p[k * 3 + 1], p[k * 3 + 2]); }
      for (const t of THREE.ShapeUtils.triangulateShape(c, [])) idx.push(base + t[0], base + t[1], base + t[2]);
      line(lot.p, 3.3, pEdge, 4);
    }
    if (pos.length) {
      const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
      // flat between its outline points, so a lot on a hump may pass over its own white lines: it does not hide
      // them (no depth written), and it is drawn after the terrain (renderOrder), over the snow
      const o = add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0xaeb6bf, side: THREE.DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })));
      o.renderOrder = 1;
    }
    if (b.houses?.length) add(houses(b.houses));
    S.dirty = true;
  }

  /* The houses, as one mesh. A building is [lowest ground, middle ground, height, kind, outline, angle, wings, courtyards] (tools/houses.py).
     Walls stand on the outline, 1.5x their real height (as painted maps draw them). Every wing has a pitched roof with snow:
     two slopes over its long side, a little wider than the walls, on a dark board that shows as the edge of the roof.
     Corner data: pos; nrm (direction of the face x 127); col; win = place on the wall in windows and floors (x < 0: no windows). */
  const rgb = (hex) => [hex >> 16, hex >> 8 & 255, hex & 255, 255];
  const WALLS = [0xb07a52, 0x96674a, 0xc79f72, 0xa58c72, 0xbfa88c, 0x8d7763, 0xad6250, 0x8b999c].map(rgb);        // houses: wood, a few red and grey ones
  const LODGE = [0xc09668, 0xb08a68, 0xcdb48f, 0xa88c70].map(rgb), PLAIN = [0xdccdb4, 0xcfbfa8, 0xc7b8a6].map(rgb);
  const SNOW = rgb(0xffffff), BOARD = rgb(0x7a5844), DECK = rgb(0xaeb6bf), CONCRETE = rgb(0xd2cfc9);
  function houses(list) {
    const pos = [], nrm = [], col = [], win = [], idx = [], UP = 1.5, OUT = 0.7;
    // a flat face; its direction comes from its corners (counter-clockwise from outside)
    const face = (pts, c, w) => {
      const v = pos.length / 3, [a, b2, d] = pts, ux = b2[0] - a[0], uy = b2[1] - a[1], uz = b2[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, L = 127 / (Math.hypot(nx, ny, nz) || 1);
      pts.forEach((p, k) => { pos.push(p[0], p[1], p[2]); nrm.push(nx * L, ny * L, nz * L, 0); col.push(...c); win.push(w ? w[k * 2] : -9, w ? w[k * 2 + 1] : 0); });
      for (let k = 2; k < pts.length; k++) idx.push(v, v + k - 1, v + k);
    };
    const flat = (ring, holes, y, c) => {                      // a level face over an outline with courtyards
      const v = pos.length / 3;
      for (const q of [ring, ...holes].flat()) { pos.push(q.x, y, -q.y); nrm.push(0, 127, 0, 0); col.push(...c); win.push(-9, 0); }
      for (const f of THREE.ShapeUtils.triangulateShape(ring, holes)) idx.push(v + f[0], v + f[1], v + f[2]);
    };
    const ringOf = (p) => { const o = []; for (let k = 0, x = 0, y = 0; k < p.length; k += 2) o.push(new THREE.Vector2(x += p[k] / 10, y += p[k + 1] / 10)); return o.filter((q, k) => !q.equals(o[(k + 1) % o.length])); };       // without double corners: a wall of 0 m has no direction
    list.forEach(([h0, hm, h, kind, outline, angle = 0, wings = [], yards = []], n) => {
      const ring = ringOf(outline), holes = yards.map(ringOf); if (ring.length < 3) return;
      if (THREE.ShapeUtils.area(ring) < 0) ring.reverse();
      for (const q of holes) if (THREE.ShapeUtils.area(q) > 0) q.reverse();
      const luck = (n * 7919 + ring.length * 31) % 97, wall = kind === 0 ? WALLS[luck % WALLS.length] : kind === 1 ? LODGE[luck % LODGE.length] : kind === 3 ? CONCRETE : PLAIN[luck % PLAIN.length];
      const y0 = wy(h0 - 2), floors = Math.max(1, Math.round(h / 3.2)), y1 = wy(hm) + h * UP, fl = h * UP / floors;
      for (const q of [ring, ...holes]) q.forEach((a, k) => {
        const c = q[(k + 1) % q.length], L = Math.hypot(c.x - a.x, c.y - a.y), m = Math.floor(L / 3.4), low = (y0 - y1) / fl;
        const w = kind === 3 ? [0.5, low, 0.5, low, 0.5, 0, 0.5, 0] : [0, low, m, low, m, 0, 0, 0];      // garage: one long opening on every floor
        face([[a.x, y0, -a.y], [c.x, y0, -c.y], [c.x, y1, -c.y], [a.x, y1, -a.y]], wall, w);
      });
      if (kind === 3) { flat(ring, holes, y1, DECK); return; }
      if (kind === 4) {                                          // a yurt: a tent roof
        const cx = ring.reduce((s, q) => s + q.x, 0) / ring.length, cy = ring.reduce((s, q) => s + q.y, 0) / ring.length, top = y1 + Math.min(5, Math.sqrt(THREE.ShapeUtils.area(ring)) * 0.28) * UP;
        ring.forEach((a, k) => { const c = ring[(k + 1) % ring.length]; face([[a.x, y1, -a.y], [c.x, y1, -c.y], [cx, top, -cy]], SNOW); });
        return;
      }
      if (wings.length === 1) {                                 // the roof slopes inward on all sides and is flat in the middle
        const t = wings[0], y2 = y1 + t * 0.6 * UP, N = ring.length, nn = ring.map((a, k) => { const c = ring[(k + 1) % N], L = Math.hypot(c.x - a.x, c.y - a.y); return [-(c.y - a.y) / L, (c.x - a.x) / L]; });
        const inner = ring.map((a, k) => { const n1 = nn[k], n0 = nn[(k + N - 1) % N], f = t / (1 + n1[0] * n0[0] + n1[1] * n0[1]); return new THREE.Vector2(a.x + (n1[0] + n0[0]) * f, a.y + (n1[1] + n0[1]) * f); });
        ring.forEach((a, k) => { const c = ring[(k + 1) % N], i0 = inner[k], i1 = inner[(k + 1) % N]; face([[a.x, y1, -a.y], [c.x, y1, -c.y], [i1.x, y2, -i1.y], [i0.x, y2, -i0.y]], SNOW); });
        flat(inner, [], y2, SNOW); return;
      }
      flat(ring, holes, y1, SNOW);
      for (let k = 0; k < wings.length; k += 5) {
        const a = angle + (wings[k + 4] ? Math.PI / 2 : 0), ux = Math.cos(a), uy = Math.sin(a), cx = (outline[0] + wings[k]) / 10, cy = (outline[1] + wings[k + 1]) / 10, l = wings[k + 2] / 10, s = wings[k + 3] / 10;
        const rise = Math.min(s * 0.62, 6) * UP, drop = rise / s * OUT, ridge = y1 + rise;       // 6 m: a wide lodge has a flatter roof
        const at = (t, w2, y) => [cx + ux * t - uy * w2, y, -(cy + uy * t + ux * w2)];
        face([at(l, -s, y1), at(l, s, y1), at(l, 0, ridge)], wall); face([at(-l, s, y1), at(-l, -s, y1), at(-l, 0, ridge)], wall);      // gables
        for (const [c, e, up] of [[BOARD, 0.35, 0], [SNOW, 0, 0.75]]) {                                           // the board, then the snow on it
          const L = l + OUT + e, w2 = s + OUT + e, y = y1 - drop - e * rise / s + up, top = ridge + up;
          face([at(-L, -w2, y), at(L, -w2, y), at(L, 0, top), at(-L, 0, top)], c); face([at(L, w2, y), at(-L, w2, y), at(-L, 0, top), at(L, 0, top)], c);
        }
      }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("nrm", new THREE.BufferAttribute(new Int8Array(nrm), 4, true));
    g.setAttribute("col", new THREE.BufferAttribute(new Uint8Array(col), 4, true)); g.setAttribute("win", new THREE.Float32BufferAttribute(win, 2)); g.setIndex(idx);
    return new THREE.Mesh(g, houseMat = new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      uniforms: { L: terrainMesh.material.uniforms.L, paper: EDGE_U.paper, box: { value: new THREE.Vector4(M.x0, M.x1, -M.y1, -M.y0) }, ...FAR_U, ...DEPTH_U },
      vertexShader: `
        attribute vec4 nrm; attribute vec4 col; attribute vec2 win; uniform vec3 look; uniform vec2 dr;
        varying vec3 vN; varying vec3 vC; varying vec2 vW; varying vec2 vP; varying float vD;
        void main() { vN = nrm.xyz; vC = col.rgb; vW = win; vP = position.xz;
          vD = clamp((dot(position, look) - dr.x) / (dr.y - dr.x), 0.0, 1.0);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        uniform vec3 L; uniform vec3 paper; uniform vec4 box; uniform float far;
        varying vec3 vN; varying vec3 vC; varying vec2 vW; varying vec2 vP; varying float vD;
        void main() {
          float t = smoothstep(-0.35, 0.85, dot(normalize(vN), L));
          vec3 c = vC * mix(vec3(0.62, 0.68, 0.84), vec3(1.0), t);                       // the side away from the sun is bluer and darker
          if (vW.x > -1.0) {                                                                // windows; from far away only their mean colour
            vec2 f = fract(vW), w = fwidth(vW) + 1e-4;
            vec2 q = smoothstep(vec2(0.27, 0.25) - w, vec2(0.27, 0.25) + w, f) * (1.0 - smoothstep(vec2(0.73, 0.75) - w, vec2(0.73, 0.75) + w, f));
            float on = mix(q.x * q.y, 0.23, smoothstep(0.25, 0.6, max(w.x, w.y)));
            c = mix(c, vec3(0.27, 0.34, 0.43), 0.8 * on);
            c = mix(c, vec3(0.48, 0.35, 0.27), 0.7 * smoothstep(-0.16 - w.y, -0.16, vW.y));      // a dark board under the roof
          }
          c = mix(c, vec3(0.62, 0.50, 0.42), 0.6 * far);
          c = mix(c, vec3(0.80, 0.85, 0.92), 0.38 * smoothstep(0.15, 1.0, vD));             // haze, as the trees
          float e = min(min(vP.x - box.x, box.y - vP.x), min(vP.y - box.z, box.w - vP.y));    // soft fade at the edges, as the terrain
          gl_FragColor = vec4(mix(paper, c, smoothstep(0.0, 300.0, e)), 1.0);
        }`,
    }));
  }

  /* a tunnel portal: a concrete wall across the road with a dark arch, set into the slope; a long tunnel (over 1 km,
     like the Eisenhower Tunnel) also has its ventilation building over the portal. Heights 1.5x, as the buildings */
  function portals(tunnels, add) {
    const P = [], C = [], I = [], col = new THREE.Color();
    const quad = (a, b, c2, d, hex, f = 1) => {
      const v = P.length / 3; P.push(...a, ...b, ...c2, ...d); col.setHex(hex).multiplyScalar(f);
      for (let k = 0; k < 4; k++) C.push(col.r, col.g, col.b); I.push(v, v + 1, v + 2, v, v + 2, v + 3);
    };
    const block = (cx, cz, dx, dz, w, depth, y0, y1, wall, top) => {     // box from (cx, cz) along (dx, dz), w wide
      const nx = -dz, nz = dx, at = (s, t, y) => [cx + nx * s + dx * t, y, cz + nz * s + dz * t];
      const c = [[-w / 2, 0], [w / 2, 0], [w / 2, depth], [-w / 2, depth]];
      c.forEach(([s, t], k) => { const [s2, t2] = c[(k + 1) % 4]; quad(at(s, t, y0), at(s2, t2, y0), at(s2, t2, y1), at(s, t, y1), wall, [1, 0.8, 0.62, 0.8][k]); });
      quad(...c.map(([s, t]) => at(s, t, y1)), top);
    };
    for (const t of tunnels) {
      const p = onGround(t.p, 0), n = p.length / 3; if (n < 2) continue;
      const W = [22, 17, 12, 9][t.c] ?? 12, hole = W * 0.55;
      for (const [on, k0, k1] of [[t.a, 0, Math.min(3, n - 1)], [t.b, n - 1, Math.max(0, n - 4)]]) {
        if (!on) continue;
        const x = p[k0 * 3], z = p[k0 * 3 + 2], L = Math.hypot(p[k1 * 3] - x, p[k1 * 3 + 2] - z) || 1;
        const dx = (p[k1 * 3] - x) / L, dz = (p[k1 * 3 + 2] - z) / L, g = groundY(x, z, true), H = hole * 1.25 * 1.5;
        block(x, z, dx, dz, W, 6, g - 4, g + H, 0xd8d4cc, 0xc9c4ba);                 // the wall, 6 m into the slope
        // the dark arch on its face: straight sides, then a half circle
        const fx = x - dx * 0.2, fz = z - dz * 0.2, nx = -dz, nz = dx, r = hole / 2, side = hole * 0.6 * 1.5, v0 = P.length / 3;
        const pts = [[0, 0]]; pts.push([-r, 0], [-r, side]);
        for (let k = 1; k < 12; k++) { const a = Math.PI - k * Math.PI / 12; pts.push([r * Math.cos(a), side + r * Math.sin(a) * 1.5]); }
        pts.push([r, side], [r, 0]);
        col.setHex(0x23272e);
        for (const [s, h] of pts) { P.push(fx + nx * s, g + h, fz + nz * s); C.push(col.r, col.g, col.b); }
        for (let k = 1; k < pts.length - 1; k++) I.push(v0, v0 + k, v0 + k + 1);
        if (t.L > 1000) block(x + dx * 6, z + dz * 6, dx, dz, W + 10, 18, g - 2, g + H + 10 * 1.5, 0xf3ede3, 0x8f7769);
      }
    }
    if (!P.length) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(C, 3)); g.setIndex(I);
    add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })));
  }

  /* ---------------- public ---------------- */
  async function load(k, file, items) {
    const me = ++S.loading;                          // a newer load wins
    if (k !== key) {
      q(".loading").hidden = false;
      try {
        const [{ m, H, cover }, pl] = await Promise.all([file.then(unpack), PLACES || fetch("places.json").then((r) => r.json()).catch(() => null)]);
        if (me !== S.loading) return false;
        // drop the old resort
        terrainMesh?.material.uniforms.cover.value.dispose();
        for (const o of [terrainMesh, treeMesh]) if (o) { scene.remove(o); for (const m of o.children) m.geometry.dispose(); o.material.dispose(); }
        for (const f of Object.values(F)) drop(f.objs);
        clearLabels(); setHere(null); setFriends([]); netOf = "";
        key = k; M = m; Hgrid = H; PLACES = pl; highest();
        terrainMesh = terrain(cover); treeMesh = null; coverMap = cover; scene.add(terrainMesh);
        buildBase(M.base); buildFeatures(M.lines);
        clearTimeout(cardT); S.sel = new Set(); S.hov = null; S.anim++; V.bearing = M.bearing; V.tilt = M.tilt || 38;
        fitted = false;
      } finally { if (me === S.loading) q(".loading").hidden = true; }
    }
    S.items = items || []; applyItems();
    if (fitted) moved(); else resize();
    return true;
  }
  function setItems(items, only) { S.items = items || []; S.only = only || null; applyItems(); moved(); }
  const itemsOnMap = (k) => (k === key ? new Set(shown.flatMap((f) => f.itemIdx)) : null);   // status items with a drawn line (null: map of k not loaded yet)
  /* a run drawn as an area is tree skiing when forest covers 60% of it or more (else an open bowl or chutes): share of the cover map's points inside it */
  function woodShare(f) {
    const woodAt = (x, z) => coverMap[Math.floor((z + M.y1) / M.cstep) * M.cw + Math.floor((x - M.x0) / M.cstep)] >= 7;        // as in plant()
    let n = 0, wood = 0;
    for (const p of f.pts) {
      const X = [], Z = []; for (let k = 0; k < p.length; k += 3) { X.push(p[k]); Z.push(p[k + 2]); }
      const step = M.cstep * 2, x1 = Math.max(...X), z1 = Math.max(...Z);
      for (let x = Math.min(...X); x <= x1; x += step) for (let z = Math.min(...Z); z <= z1; z += step) {
        let on = false; for (let i = 0, j = X.length - 1; i < X.length; j = i++) if ((Z[i] > z) !== (Z[j] > z) && x < (X[j] - X[i]) * (z - Z[i]) / (Z[j] - Z[i]) + X[i]) on = !on;
        if (on) { n++; if (woodAt(x, z)) wood++; }
      }
    }
    return n ? wood / n : 0;
  }
  const isZone = (it) => (it.osm || []).some((o) => F[o]?.area && F[o].items.includes(it) && (F[o].wood ??= woodShare(F[o])) >= 0.6);
  const liftOf = (it) => { const f = (it.osm || []).map((o) => F[o]).find((f) => f?.kind === "lift"); return f && { type: f.lift_type, seats: f.seats, fast: f.fast }; };       // from OpenStreetMap
  const lost = () => renderer.getContext().isContextLost();           // the phone took the drawing away
  return { lost, load, setItems, selectItems, itemsOnMap, isZone, liftOf, track, where, hereHidden, setHere, goHere, setFriends, goTo, _debug: { V, S, E, woodShare, shown: () => shown, labels, leaving, layout, moved, toScreen } };
}

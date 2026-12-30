/* Where We Skiing: tabs, weather graphs, run list, my location. The map itself is web/map3d.js.
 * Data: api/*.json, from server.py (on this computer) or build_site.py (public page); same paths, same content. */
"use strict";

const TZ = "America/Denver";
const DIFF_NAME = { green: "Easier", blue: "More difficult", blueblack: "Advanced intermediate", black: "Most difficult",
                    double: "Experts only", park: "Terrain park" };
const DIFF_ORDER = ["green", "blue", "blueblack", "black", "double", "park", null];
const RANK = { open: 3, hold: 2, expected: 2, closed: 1, unknown: 0 };

const S = {
  resorts: {}, pass: new Set(), states: new Set(), cur: null, live: {},
  sel: null, q: "", filter: "open", terrain: "", asking: 0,
};
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const FMT = {};                                  // one formatter per option set (making one is slow)
const fmt = (t, opt) => (FMT[JSON.stringify(opt)] ||= new Intl.DateTimeFormat("en-US", { timeZone: TZ, ...opt })).format(new Date(t));
const SHORT = { "Arapahoe Basin": "A-Basin", "Copper Mountain": "Copper" };
/* The season passes of the visitor, each one on or off: only their resorts are shown. Kept on this device; "?pass=epic" or
   "?pass=ikon,other" in a link sets them too. */
const PASSES = [["ikon", "Ikon"], ["epic", "Epic"], ["other", "Other"]];
const PASS_HEAD = { ikon: "Ikon Pass", epic: "Epic Pass", other: "Other resorts" };
const passOf = (k) => S.resorts[k].pass || "other";
/* The states, on or off like the passes, beside them and kept on this device too; the first visit starts with Colorado. "?state=ut" or "?state=co,ut" in a link sets them */
const STATES = [["co", "Colorado"], ["ut", "Utah"]];
const stateOf = (k) => S.resorts[k].state || "co";
const inState = () => Object.keys(S.resorts).filter((k) => S.states.has(stateOf(k)));
const mine = () => PASSES.flatMap(([p]) => inState().filter((k) => S.pass.has(p) && passOf(k) === p));      // Ikon, Epic, other; in each Colorado first
/* Temperatures in °F or °C, chosen in the ⋮ menu and kept on this device. The data are whole °F; everything else stays in inches, feet and mph */
let celsius = localStorage.getItem("skiprep.unit") === "C";
const deg = (f) => `${(celsius ? Math.round((f - 32) / 1.8) : f) || 0}°`, unit = () => (celsius ? "°C" : "°F");       // || 0: no "-0"
const shortName = (key) => SHORT[S.resorts[key].name] || S.resorts[key].name;

async function getJSON(url) {
  const r = await fetch(url, { cache: "no-cache" });   // ask for a newer copy each time
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return r.json();
}
async function loadLive(key, refresh = false) {
  const old = S.live[key]?.items ? S.live[key] : await savedLive(key), d = await getJSON(`api/live/${key}.json${refresh ? "?refresh=1" : ""}`);
  d.wx_fetched ||= d.fetched;                    // the two parts may have different ages, see freshen()
  if (old?.items && d.items && new Date(old.fetched) > new Date(d.fetched)) {      // only the status: the lines on the map (osm) come from the file
    const id = (x) => [x.kind, x.area, x.name].join("|"), was = new Map(old.items.map((x) => [id(x), x]));
    for (const it of d.items) for (const k of ["status", "night", "hours", "groomed", "moguls", "note"]) if (was.has(id(it))) it[k] = was.get(id(it))[k];
    Object.assign(d, { summary: old.summary, fetched: old.fetched });
  }
  if (old?.weather && new Date(old.wx_fetched) > new Date(d.wx_fetched)) Object.assign(d, { weather: old.weather, wx_fetched: old.wx_fetched });
  FILE.add(key);
  return (S.live[key] = d);
}
const FILE = new Set();                          // resorts whose file is loaded; the public page never needs it twice, it changes only when the page is published
const needFile = (k, refresh) => (SERVER ? refresh || !S.live[k]?.items : !FILE.has(k));
/* The public page: the file above may be hours old, so ask the resort and weather.gov directly (direct.js) when a part is
   older than 5 minutes (a resort that is not on the screen: 30). server.py does this itself. -> true when something is newer now; also kept for use without signal */
const SERVER = /^876\d$/.test(location.port);
const ASK = {};                                  // questions on their way: never two for the same resort
async function freshen(key, refresh = false, all = [], quiet = false) {       // all: resorts to ask for in one question; quiet: not on the screen
  const d = S.live[key];
  if (SERVER || !d || (!refresh && Date.now() - Math.min(new Date(d.fetched), new Date(d.wx_fetched)) < (quiet ? 30 : 5) * 60e3)) return false;
  if (!quiet) S.asking++;                        // no "hours old" warning while newer data are on the way
  try { return await (ASK[key] ||= ask(key, d, all).finally(() => { delete ASK[key]; })); } finally { if (!quiet) S.asking--; }
}
async function ask(key, d, all) {
  const n = await Direct.newest(d, { all });
  if (S.live[key] !== d || (n.fetched === d.fetched && n.wx_fetched === d.wx_fetched)) return false;
  S.live[key] = n; saveLive(key);
  return true;
}
/* The other resorts, after the one on the screen is done, so that their tabs open with new data */
async function freshenOthers() {
  const all = mine().filter((k) => k !== S.cur && FILE.has(k)), todo = [...all];       // at the start the files are still on their way: then start() calls this
  const one = async () => { for (let k; (k = todo.shift());) if (await freshen(k, false, all, true).catch(() => false)) renderTabs(); };
  await Promise.all([one(), one(), one()]);
}
// the copy for use without signal, in the same place as sw.js keeps it
const liveURL = (key) => new URL(`api/live/${key}.json`, location.href).href;
const savedLive = async (key) => { try { return await (await (await caches.open("live")).match(liveURL(key)))?.json(); } catch { return null; } };
function saveLive(key) {
  if (navigator.serviceWorker?.controller) caches.open("live").then((c) => c.put(liveURL(key),
    new Response(JSON.stringify(S.live[key]), { headers: { "Content-Type": "application/json" } }))).catch(() => {});
}
// age of what this tab shows; as_of = time of the status itself, when the source says it (Epic resorts)
const stamp = (k) => { const d = S.live[k]; return S.cur === "weather" ? d?.wx_fetched : d?.summary?.as_of || d?.fetched; };
const MAPS = {};                                 // map files, as promises of bytes; asked for once
const mapFile = (key) => (MAPS[key] ||= fetch(`gen/${key}.bin`).then((r) => { if (!r.ok) throw new Error(`map file: ${r.status}`); return r.arrayBuffer(); })
  .catch((e) => { delete MAPS[key]; throw e; }));
const items = () => S.live[S.cur]?.items || [];
let M3 = null;                                   // the 3D map, made when first needed
const THREE_URL = "lib/three-0.160.0/";           // an unchanged copy of three.js, on our own address
let program = null;
function mapProgram() {                          // map3d.js and its libraries: all asked for at once, not one after the other
  if (program) return program;
  for (const f of ["three.module.min.js", ...["Line2", "LineMaterial", "LineGeometry", "LineSegments2", "LineSegmentsGeometry"].map((x) => `lines/${x}.js`)]) {
    document.head.append(Object.assign(document.createElement("link"), { rel: "modulepreload", href: THREE_URL + f }));
  }
  program = import("./map3d.js");
  program.catch(() => { program = null; });
  return program;
}

/* ================= selection ================= */
// sel = [i, ...]: the chosen status items (one from the list, sometimes more from the map), or null
function select(sel, zoom = true) {
  if (S.cur === "weather") return;
  if (sel && small()) { $("#q").blur(); showPanel(false); }
  S.sel = sel; if (sel) globalThis.Used?.("run");
  const drawn = M3?.selectItems(sel || [], zoom);
  renderList();
  showInfo(sel && popHTML(sel) + (drawn ? "" : `<div class="meta"><i>Not drawn on this map.</i></div>`));
  if (sel && !small()) document.querySelector(".row.sel")?.scrollIntoView({ block: "nearest" });       // on a phone the list is below the screen: this would push the whole page up
}

/* Info about the selected run: a small bar at the bottom of the map, so the map around the run stays visible. */
function showInfo(html) {
  const el = $("#info");
  el.hidden = !html;
  if (html) el.innerHTML = `<button class="x" title="Close (Esc)">×</button>` + html;
}

function popHTML(idx) {
  const its = items();
  return `<div class="pop">` + idx.map((i, k) => {
    const it = its[i];
    const d = it.kind === "lift" ? liftWords(it) : (DIFF_NAME[it.difficulty] || "Run");
    // one row under the name, wrapped only when the card is full: kind · area · hours, then the icons
    const parts = [d, it.area && esc(it.area), it.hours && esc(it.hours), it.night && "Stopped for the night"].filter(Boolean);
    return `<div class="${k ? "multi" : ""}"><h4>${sym(it)} ${esc(it.name)} <span class="pill ${it.status}">${it.status}</span></h4>` +
           (it.note ? `<p class="note">${esc(it.note)}</p>` : "") + `<div class="meta">${parts.map((x) => `<span>${x}</span>`).join(" · ")}${feats(it, true)}</div></div>`;
  }).join("") + `</div>`;
}

/* what a run is like: groomed today (from the resort), moguls and trees (from the resort, else from OpenStreetMap). The signs mean the same as in the resorts'
   own reports, but are our own drawings: a snowcat, trees, and the orange oval that marks a terrain park everywhere; for moguls each resort has another sign */
const FEAT = [
  ["groomed", "Groomed", '<path fill-rule="evenodd" d="M4.500 9.700V8.400c0-.8.6-1.400 1.400-1.400h.9V2.700C6.800 1.800 7.500 1.100 8.400 1.100h7.300c.7 0 1.300.5 1.500 1.200l1.500 5.200c.2.6.3 1 .3 1.500v.7zM8.500 7h2.400V2.800H8.500zM12.500 7h4.300l-1.200-4.200h-3.100z"/><path fill-rule="evenodd" d="M5.200 10.700h12.600a3.300 3.300 0 0 1 0 6.600H5.200a3.300 3.300 0 0 1 0-6.600zM5.700 12.900a1.100 1.100 0 1 0 0 2.200 1.100 1.100 0 0 0 0-2.200zM9.600 12.900a1.100 1.100 0 1 0 0 2.200 1.100 1.100 0 0 0 0-2.200zM13.400 12.900a1.100 1.100 0 1 0 0 2.200 1.100 1.100 0 0 0 0-2.200zM17.300 12.900a1.100 1.100 0 1 0 0 2.200 1.100 1.100 0 0 0 0-2.200z"/><path d="M21.400 8.600h1.700v5.300l.9.700v2.300l-2.600-1.700z"/>'],
  ["glades", "Trees", '<path d="M8.200.4 4 5.800h1.900L2.700 10.300h2L1.500 14.700h5.700V17.600h2V14.700h5.700l-3.200-4.400h2l-3.200-4.500h1.900z"/><path d="M18.600 5.400l-3.300 4.300h1.400l-1.300 2 2.300 3h.1V17.600h1.700V14.700h4.300l-2.600-3.500h1.600L20.500 7.900"/>'],
  ["moguls", "Moguls", '<path d="M7.4 8C8.55 3.95 10.39 2.6 12 2.6s3.45 1.35 4.6 5.4zM0.6 16.6C1.95 11.65 4.11 10 6 10s4.05 1.65 5.4 6.6zM12.6 16.6C13.95 11.65 16.11 10 18 10s4.05 1.65 5.4 6.6z"/>'],
];
const has = (it, k) => !!it[k] || (it.kind !== "lift" && (k === "glades" ? /\bglades?\b|\btrees$/i.test(it.name) || !!M3?.isZone(it)          // trees: also from the name, or an area on the map with forest
  : k === "park" && (it.difficulty === "park" || /\bterrain park\b/i.test(it.name))));                                              // Telluride and Solitude list their parks as normal runs
const feats = (it, words) => FEAT.filter(([k]) => has(it, k)).map(([, t, d]) =>
  `<span class="ft" title="${t}"><svg viewBox="0 0 24 18" aria-hidden="true">${d}</svg>${words ? t : ""}</span>`).join("");

const PARK = ["park", "Park", '<rect x="1.500" y="4" width="21" height="10.500" rx="5.250" class="oval"/>'], TERRAIN = [...FEAT, PARK];          // the row of buttons
const HILL = '<path fill-rule="evenodd" d="M.8 16.600 8.300 4.100c.4-.6 1.200-.6 1.600 0l2.300 3.700 1.700-2.600c.4-.6 1.200-.6 1.600 0l7.700 11.400zM9.100 6.200 6.700 10.200l1.500.9 1-.9 1.300 1.100 1.100-1z"/>';

/* what kind of lift, as a small sign (sym) and in words (liftWords) ("High-speed quad chair"), like the legend of a resort's trail map.
   From the resort's own word for it (e.g. "High-Speed 6 Chair", "quad", "conveyor"), else from OpenStreetMap (type and seats).
   High-speed: when the resort or OpenStreetMap says so, the name has "Express" (not for doubles and triples: "Pony Express" is a slow double),
   or the chair has 6 or more seats (those are all detachable). Aspen, Snowmass and Loveland give no type and OpenStreetMap has no seats there: "Chairlift" */
/* Lift signs drawn after the trail map of Copper: a white box with a red edge and simple red people. A chair hangs from a hook and has one person
   for each seat; on a carpet one person stands on the sloping belt; a T-bar and a platter are only the bar; a cabin has windows. Units: 16 high */
const signBox = (w, inner) => `<svg viewBox="0 0 ${w} 16" width="${(w * 1.3).toFixed(1)}" height="20.8" aria-hidden="true">${inner}</svg>`;
const frame = (w, y) => `<rect x=".8" y="${y}" width="${(w - 1.6).toFixed(1)}" height="${(15.2 - y).toFixed(1)}" rx="2.4" class="bx"/>`;
const hook = (x) => `<path d="M${x} 3V1h2.4" class="l"/>`;
const person = (x, y) => `<circle cx="${x.toFixed(1)}" cy="${(y - 6.9).toFixed(1)}" r="1.5" class="f"/><path d="M${(x - 1.75).toFixed(2)} ${(y - 3.1).toFixed(1)}a1.75 1.75 0 0 1 3.5 0l-.75 3.1h-2z" class="f"/>`;       // y: the feet
const cabin = (w, n) => signBox(w, `${hook(w / 2)}<rect x=".8" y="3" width="${w - 1.6}" height="12.4" rx="3" class="f"/>` +
  [...Array(n)].map((_, i) => `<rect x="${(2.6 + i * (w - 4) / n).toFixed(1)}" y="5.2" width="${((w - 4) / n - 1.2).toFixed(1)}" height="4.6" rx=".8" class="h"/>`).join(""));
const LIFT = {
  chair: (n) => { const k = n || 1, w = Math.max(14, k * 4.3 + 4); return signBox(w, hook(w / 2) + frame(w, 3) + [...Array(k)].map((_, i) => person(w / 2 + (i - (k - 1) / 2) * 4.3, 13.4)).join("")); },
  gondola: () => cabin(16, 2),
  tram: () => cabin(23, 3),
  mixed: (n) => LIFT.chair(n) + LIFT.gondola(),
  tbar: () => signBox(16, frame(16, .8) + '<path d="M8 3.6v8.4M4.4 12h7.2" class="l b"/>'),
  platter: () => signBox(16, frame(16, .8) + '<path d="M8 3.6v7" class="l b"/><ellipse cx="8" cy="11.7" rx="3.4" ry="1.5" class="f"/>'),
  surface: () => LIFT.tbar(),
  rope: () => signBox(16, frame(16, .8) + '<path d="M2.6 10.6 13.4 7.2" class="l"/>' + person(8, 13.4)),
  carpet: () => signBox(16, frame(16, .8) + '<path d="M1.6 13.3 14.4 10.9" class="l b"/>' + person(8, 11.6)),
};
const SEATS = { 1: "single", 2: "double", 3: "triple", 4: "quad", 6: "six-seat", 8: "eight-seat" };
const OSM_LIFT = { chair_lift: "chair", gondola: "gondola", mixed_lift: "mixed", cable_car: "tram", "t-bar": "tbar", "j-bar": "tbar", platter: "platter", drag_lift: "surface", rope_tow: "rope", magic_carpet: "carpet" };
function liftKind(it) {
  const w = (it.type || "").toLowerCase(), o = M3?.liftOf(it) || {};
  const word = /telemix|chondola|mixed/.test(w) ? "mixed" : /gondola|cabriolet/.test(w) ? "gondola" : /\btram\b/.test(w) ? "tram" : /carpet|conveyor/.test(w) ? "carpet"
    : /t-?\s?bar/.test(w) ? "tbar" : /platter|poma/.test(w) ? "platter" : /rope/.test(w) ? "rope" : /surface|drag/.test(w) ? "surface"
    : /chair|single|double|triple|quad|six|eight|\b[2-8]\b/.test(w) ? "chair" : null;
  const named = /carpet/i.test(it.name) ? "carpet" : /gondola/i.test(it.name) ? "gondola" : /t-bar/i.test(it.name) ? "tbar" : null;       // "Treehouse Carpet"
  const kind = word || OSM_LIFT[o.type] || named;
  const n = { single: 1, double: 2, triple: 3, quad: 4, six: 6, eight: 8 }, m = w.match(/\b(single|double|triple|quad|six|eight|[2-8])\b/);
  const seats = kind === "chair" || kind === "mixed" ? (m ? n[m[1]] || +m[1] : o.seats) || null : null;
  const fast = kind === "chair" && (/high[- ]?speed|express|detach/.test(w) || o.fast === true || /\bexpress\b/i.test(it.name) && !(seats <= 3) || seats >= 6);
  return { kind, seats, fast, word: /cabriolet/.test(w) ? "Cabriolet" : /\bsled\b/.test(w) ? "Sled lift" : null };
}
function liftWords(it) {                          // -> the words, or the resort's own word when the kind is not known
  const k = liftKind(it);
  if (!k.kind) return it.type ? esc(it.type) : "Lift";
  const say = k.word || { chair: [k.fast && "high-speed", SEATS[k.seats], "chair"].filter(Boolean).join(" "), gondola: "Gondola", mixed: "Chairs and gondola cabins", tram: "Tram",
    tbar: "T-bar", platter: "Platter lift", surface: "Surface lift", rope: "Rope tow", carpet: "Magic carpet" }[k.kind];
  const text = say === "chair" ? "Chairlift" : say[0].toUpperCase() + say.slice(1);       // "High-speed quad chair", "Triple chair", "Gondola"
  return esc(text);
}

/* the sign in front of a name: the difficulty of a run, the kind of a lift */
function sym(it) {
  const k = it.kind === "lift" ? liftKind(it) : {};
  return k.kind ? `<span class="lt">${LIFT[k.kind](k.seats)}</span>` : `<i class="sym ${it.kind === "lift" ? "lift" : it.difficulty || "none"}"></i>`;
}

/* ================= right panel ================= */
const PLANNED = new Set(["snowbird", "alta", "brighton", "powdermountain"]);       // at night their reports tell what opens next, see sources.py
/* the 24 hours of the new snow: up to 5 AM, when the resorts measure. Alta counts anew every hour */
const snowEnd = (k) => { const day = snowDay(k), at = k === "alta" && S.live[k]?.summary?.snow_at; return at ? `24hr to ${fmt(at, { hour: "numeric" })}` : day ? `to ${day} 5 AM` : "24hr to 5 AM"; };
function renderStats(key) {
  const d = S.live[key], its = d?.items || [], sm = d?.summary || {};
  const lifts = its.filter((i) => i.kind === "lift"), runs = its.filter((i) => i.kind === "run");
  const open = (a) => a.filter((i) => i.status === "open").length, epic = S.resorts[key].pass === "epic", snow = (v) => (v == null ? "–" : `${v}"`);
  $("#stats").innerHTML = `<div class="stats">
    <div><b>${open(lifts)}<small>/${lifts.length}</small></b><span>lifts open</span></div>
    <div><b>${open(runs)}<small>/${runs.length}</small></b><span>runs open</span></div>
    <div><b class="${snowDay(key) ? "past" : ""}">${snow(newSnow(key))}</b><span>${snowEnd(key)}</span></div>
    <div><b>${snow(sm.base_depth_in)}</b><span>base</span></div></div>` +
    (sm.night ? `<div class="muted" style="font-size:12px;margin:4px 0 0">Lifts are stopped for the night. Open = ${(epic && key !== "telluride") || PLANNED.has(key) ? "planned for the next ski day" : "runs today"}.</div>` : "") +
    (key === "aspen" ? `<div class="muted" style="font-size:12px;margin:4px 0 0">Aspen Mountain, Highlands and Buttermilk. Snow = the highest number of the three.</div>` : "") +
    (key === "alta" && sm.night ? `<div class="muted" style="font-size:12px;margin:4px 0 0">At night, Alta names only the groomed runs. The others follow in the morning.</div>` : "") +
    (key === "loveland" ? `<div class="muted" style="font-size:12px;margin:4px 0 0">Loveland's report does not show short stops (wind, repairs) during the day.</div>` : "");
}

/* weather icon drawn as SVG (32 x 32): sun, moon, cloud, snow, rain, storm, fog, wind */
function wxKind(short, day) {
  const s = short.toLowerCase();
  if (s.includes("thunder")) return "storm";
  if (s.includes("snow") || s.includes("flurr")) return s.includes("chance") || s.includes("partly") ? (day ? "snowsun" : "snow") : "snow";
  if (s.includes("rain") || s.includes("drizzle")) return "rain";
  if (s.includes("fog")) return "fog";
  if (s.includes("blowing") || s.includes("wind")) return "wind";
  if (s.includes("mostly cloudy") || s === "cloudy" || s.includes("overcast")) return "cloud";
  if (s.includes("partly") || s.includes("mostly sunny") || s.includes("mostly clear")) return day ? "partsun" : "partmoon";
  if (s.includes("sunny") || s.includes("clear")) return day ? "sun" : "moon";
  return "cloud";
}
function wxIcon(short, day, size = 32) {
  const k = wxKind(short, day);
  const sun = (x, y, r) => `<g stroke="#f59f00" stroke-width="2" stroke-linecap="round">${[0, 45, 90, 135, 180, 225, 270, 315].map((a) => {
      const c = Math.cos(a * Math.PI / 180), s = Math.sin(a * Math.PI / 180);
      return `<line x1="${x + c * (r + 2.5)}" y1="${y + s * (r + 2.5)}" x2="${x + c * (r + 5)}" y2="${y + s * (r + 5)}"/>`; }).join("")}</g>
      <circle cx="${x}" cy="${y}" r="${r}" fill="#fcc419"/>`;
  const moon = (x, y, r) => `<path d="M${x + r * 0.3},${y - r} a${r},${r} 0 1,0 ${r * 0.7},${r * 1.55} a${r * 0.8},${r * 0.8} 0 0,1 ${-r * 0.7},${-r * 1.55}z" fill="#ffd43b"/>`;
  const cloud = (dy = 0, col = "#ced4da") => `<path d="M8,${24 + dy} h16 a5,5 0 0,0 0,-10 a7,7 0 0,0 -13,-2 a5,5 0 0,0 -3,12z" fill="${col}" stroke="#fff" stroke-width="1.2"/>`;
  const flakes = `<g fill="#4dabf7"><circle cx="11" cy="28.5" r="1.7"/><circle cx="17" cy="30" r="1.7"/><circle cx="23" cy="28.5" r="1.7"/></g>`;
  const drops = `<g stroke="#4dabf7" stroke-width="2" stroke-linecap="round"><line x1="11" y1="27" x2="10" y2="30"/><line x1="17" y1="27" x2="16" y2="30"/><line x1="23" y1="27" x2="22" y2="30"/></g>`;
  const body = {
    sun: sun(16, 16, 6.5), moon: moon(14, 16, 8),
    partsun: sun(12, 11, 5) + cloud(2), partmoon: moon(10, 10, 6) + cloud(2),
    cloud: cloud(0, "#adb5bd").replace("M8,24", "M4,22") + cloud(3),
    snow: cloud(-3, "#adb5bd") + flakes, snowsun: sun(11, 9, 4.5) + cloud(-2) + flakes,
    rain: cloud(-3, "#adb5bd") + drops,
    storm: cloud(-3, "#868e96") + `<path d="M17,21 l-4,6 h4 l-2,5 l6,-7 h-4 l2,-4z" fill="#fcc419"/>`,
    fog: `<g stroke="#adb5bd" stroke-width="2.4" stroke-linecap="round"><line x1="5" y1="11" x2="27" y2="11"/><line x1="8" y1="17" x2="24" y2="17"/><line x1="5" y1="23" x2="27" y2="23"/></g>`,
    wind: `<g fill="none" stroke="#868e96" stroke-width="2.2" stroke-linecap="round"><path d="M4,12 h16 a4,4 0 1,0 -4,-4"/><path d="M4,18 h21 a4,4 0 1,1 -4,4"/><path d="M4,24 h10"/></g>`,
  }[k];
  return `<svg class="wxi" width="${size}" height="${size}" viewBox="0 0 32 32" aria-label="${esc(short)}">${body}</svg>`;
}
const gustCls = (g) => (g >= 40 ? "hi" : g >= 25 ? "mid" : "");
const HR = 3600e3;
const skyWord = (c) => (c == null ? "" : c < 15 ? "Clear" : c < 40 ? "Mostly clear" : c < 70 ? "Partly cloudy" : c < 90 ? "Mostly cloudy" : "Cloudy");
const hm = (ms) => fmt(ms, { hour: "numeric" });                         // "11 PM"
const localHour = (ms) => +fmt(ms, { hour: "numeric", hourCycle: "h23" }) % 24;

/* sun up? simple sunrise/sunset formula (good to about 15 minutes) */
function daylight(ms, lat, lon) {
  const d = new Date(ms), n = (ms - Date.UTC(d.getUTCFullYear(), 0, 0)) / 864e5;
  const dec = 23.44 * Math.PI / 180 * Math.sin(2 * Math.PI * (284 + n) / 365), la = lat * Math.PI / 180;
  const half = Math.acos(Math.max(-1, Math.min(1, -Math.tan(la) * Math.tan(dec)))) * 12 / Math.PI;   // hours from noon
  let dt = Math.abs(d.getUTCHours() + d.getUTCMinutes() / 60 - (12 - lon / 15)) % 24;
  if (dt > 12) dt = 24 - dt;
  return dt < half;
}

/* snow blocks (6 h each) still to come; a block more than half over is left out */
const blocks = (w, from) => (w.snow || []).map((b) => ({ ...b, a: +new Date(b.t), z: +new Date(b.t) + b.h * HR }))
  .filter((b) => (b.a + b.z) / 2 >= from);
const snowTotal = (w, from) => blocks(w, from).reduce((s, b) => s + b.in, 0);

/* one weather line in the side bar; the full forecast is on the Weather tab */
function renderWxLine(key) {
  const d = S.live[key], w = d?.weather, el = $("#wx");
  if (!w?.hourly?.length) { el.innerHTML = `<div class="muted">${d ? "No forecast at the moment." : "Weather loading…"}</div>`; return; }
  const h = w.hourly[0], t = +new Date(h.t), tot = snowTotal(w, t), txt = h.short || skyWord(h.sky);
  el.innerHTML = `<div class="wxline">${wxIcon(txt, daylight(t + HR / 2, w.lat, w.lon), 34)}
    <div><b class="tc">${deg(h.temp_f)}</b> <span class="muted">feels ${deg(h.feel_f ?? h.temp_f)}</span> · ${esc(txt)}<br>
    Wind ${h.wind_mph} mph${h.gust_mph ? `, gusts <span class="g ${gustCls(h.gust_mph)}">${h.gust_mph}</span>` : ""} ·
    ${tot >= 0.1 ? `<b class="sn">${tot.toFixed(1)}"</b> snow next 7 days` : "no snow next 7 days"}</div>
    <button class="go" title="Open the Weather tab">7 days ›</button></div>`;
  el.querySelector(".go").onclick = () => show("weather");
}

/* two filters. Open | All: only the list. Terrain: the list and the map, where the open runs of this kind are bold and the other open runs slim;
   the button on the map opens the list at these buttons, and tells the choice; only its × ends the choice */
const onlyTerrain = () => (S.terrain ? (it) => has(it, S.terrain) : null), signOf = (d) => `<svg viewBox="0 0 24 18" aria-hidden="true">${d}</svg>`;
function setFilter(f) { S.filter = f; renderList(); }
function setTerrain(t) { S.terrain = t; if (t) globalThis.Used?.("terrain"); M3?.setItems(items(), onlyTerrain()); renderList(); $("#list").scrollTop = 0; }
function renderTerrain() {
  const runs = items().filter((i) => i.kind === "run"), kinds = TERRAIN.filter(([k]) => runs.some((i) => has(i, k) && (k !== "groomed" || i.status === "open")));   // groomed: only when a run is open
  if (runs.length && S.terrain && !kinds.some(([k]) => k === S.terrain)) { S.terrain = ""; M3?.setItems(items()); }          // this resort names no such run
  $("#terrain").hidden = $("#only").hidden = !kinds.length; if (!kinds.length) return;
  $("#terrain div").innerHTML = [["", "All", HILL], ...kinds].map(([k, t, d]) => `<button data-t="${k}" aria-pressed="${k === S.terrain}">${signOf(d)}${t}</button>`).join("");
  const now = kinds.find(([k]) => k === S.terrain), [open, end] = $("#only").children; end.hidden = !now; $("#only").classList.toggle("on", !!now);
  open.innerHTML = now ? `${signOf(now[2])}${now[1]} · ${runs.filter((i) => i.status === "open" && has(i, S.terrain)).length} open` : `${signOf(HILL)}Terrain`;
}
function openTerrain() {                                    // the button on the map: the list comes up (or goes down again), and the terrain buttons blink once
  const p = $("#panel"), up = listOpen() && !p.classList.contains("fr"); if (up && sheet()) return showPanel(false);
  p.classList.remove("fr"); if ($("#q").value) { $("#q").value = ""; search(""); } showPanel(true); $("#list").scrollTop = 0;
  const row = $("#terrain"); row.classList.remove("look"); row.offsetWidth; row.classList.add("look");
}
function renderList() {
  renderTerrain(); $("#listSeg").querySelectorAll("button").forEach((x) => x.classList.toggle("on", x.dataset.f === S.filter));
  const its = items(), q = S.q.trim().toLowerCase(), sel = new Set(S.sel), drawn = M3?.itemsOnMap(S.cur);
  const onMap = (i) => (drawn ? drawn.has(i) : its[i].osm.length > 0);
  const shown = its.map((it, i) => ({ it, i }))
    .filter(({ it }) => (q || ((S.filter === "all" || it.status === "open") && (!S.terrain || (it.kind !== "lift" && has(it, S.terrain))))) && matches(it.name, q));
  const groups = [["Lifts", shown.filter((x) => x.it.kind === "lift")]];
  for (const d of DIFF_ORDER) {
    groups.push([d ? DIFF_NAME[d] : "Other", shown.filter((x) => x.it.kind === "run" && (x.it.difficulty || null) === d), d]);
  }
  let html = "";
  for (const [title, xs, d] of groups) {
    if (!xs.length) continue;
    xs.sort((a, b) => RANK[b.it.status] - RANK[a.it.status] || a.it.name.localeCompare(b.it.name));
    html += `<div class="grp">${title === "Lifts" ? '<i class="sym lift"></i>' : `<i class="sym ${d || "none"}"></i>`}${title} · ${xs.length}</div>`;
    for (const { it, i } of xs) {
      const showPill = q || S.filter === "all";
      html += `<div class="row ${it.status} ${sel.has(i) ? "sel" : ""}" data-i="${i}">` +
              `<span class="nm">${markQ(it.name, q)}</span>` + (it.kind === "lift" ? "" : feats(it, false)) +
              `${onMap(i) ? "" : '<span class="tag" title="Not drawn on this map">not on map</span>'}` +
              `${showPill ? `<span class="pill ${it.status}">${it.status}</span>` : (it.hours && it.kind === "lift" ? `<span class="tag">${esc(it.hours)}</span>` : "")}</div>`;
    }
  }
  $("#list").innerHTML = html || `<p class="muted" style="padding:10px">${its.length ? (q ? "No match." : "None open now.") : "Loading…"}</p>`;
}
const matches = (name, q) => !q || q.split(/\s+/).every((w) => name.toLowerCase().includes(w));
function markQ(name, q) {
  let s = esc(name);
  for (const w of (q || "").split(/\s+/).filter(Boolean)) {
    s = s.replace(new RegExp(`(${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})`, "ig"), "<mark>$1</mark>");
  }
  return s;
}

/* ================= weather tab: one graph per resort, all on one time line ================= */
// All parameters share one plot: clouds = grey area, snow = bars, wind = band (steady to gust), temperature = line with dots.
const WX = { H: 118, TOP: 15, BOT: 112 };      // TOP: room for a number above the highest line
const WX_PARTS = [["snow", "Snow", "in per 6 h"], ["temp", "Temp<em>erature</em>", unit], ["wind", "Wind<em> to gusts</em>", "mph"], ["sky", "Clouds", "%"]];
const wxOn = Object.assign({ snow: true, temp: true, wind: true, sky: true }, JSON.parse(localStorage.getItem("skiprep.wx") || "{}"));

let touch = false;                                         // was the last press a finger? Kept for the whole page: the graphs are drawn again now and then
document.addEventListener("pointerdown", (e) => { touch = e.pointerType !== "mouse"; }, true);
function renderWeatherTab() {
  if (S.slide) { S.later = true; return; }                 // a finger holds the line: draw when it lets go
  const el = $("#weather"), at = [el.scrollLeft, el.scrollTop], keys = mine();
  const ws = keys.map((k) => S.live[k]?.weather).filter((w) => w?.hourly?.length);
  if (!ws.length) { el.innerHTML = `<div class="muted">${keys.length ? "Loading…" : `${S.states.size ? "All passes are" : "Colorado and Utah are"} off. Switch one on at the top.`}</div>`; return; }
  const t0 = Math.min(...ws.map((w) => +new Date(w.hourly[0].t)));
  const t1 = Math.max(...ws.map((w) => +new Date(w.hourly.at(-1).t) + HR));
  // one scale for all resorts, so the rows can be compared
  const temps = ws.flatMap((w) => w.hourly.map((h) => h.temp_f));
  const sc = { t0, t1, tlo: Math.min(...temps) - 4, thi: Math.max(...temps) + 2,
    gmax: Math.max(40, ...ws.flatMap((w) => w.hourly.map((h) => h.gust_mph || h.wind_mph || 0))),
    smax: Math.max(1, ...ws.flatMap((w) => blocks(w, t0).map((b) => b.in))) };
  el.innerHTML = `<div class="wxhead">
      <div class="sws">${WX_PARTS.map(([p, n, u]) => `<button class="swb ${p}" data-p="${p}" aria-pressed="${wxOn[p]}"><i></i><span>${n}</span> <small>${u === unit ? u() : u}</small></button>`).join("")}</div>
      <button class="rf" title="Get the newest data now (R)"></button></div>
    <div class="wxt ${S.pass.size > 1 ? "many" : ""}"><div class="wxr hd"><div class="plot"></div></div>
    ${PASSES.map(([p]) => [p, keys.filter((k) => passOf(k) === p)]).filter(([, ks]) => ks.length).map(([p, ks]) => `<section class="wxp ${p}" aria-label="${PASS_HEAD[p]}">${ks.map((k) => `<div class="wxr" data-k="${k}"><div class="inf"></div><div class="plot"></div><div class="det" hidden></div></div>`).join("")}</section>`).join("")}</div>`;
  el.insertAdjacentHTML("beforeend", `<div class="own muted"><b>Snow:</b> total for each 6 hours<br><b>Wind:</b> steady (thin number) to gusts (bold number)<br><b>Dark blue:</b> night<br>${S.pass.size > 1 ? "<b>Colour beside a name:</b> blue Ikon, orange Epic, grey other<br>" : ""}<span class="cam">${CAM}</span><b>Snow stake:</b> picture of the new snow, from the resort</div>`);
  if (S.card) el.insertAdjacentHTML("afterbegin", cardHTML());
  el.querySelector(".sws").onclick = (e) => {
    const b = e.target.closest(".swb"); if (!b) return;
    wxOn[b.dataset.p] = !wxOn[b.dataset.p];
    localStorage.setItem("skiprep.wx", JSON.stringify(wxOn));
    renderWeatherTab();
    el.querySelector(`.swb[data-p="${b.dataset.p}"]`).focus({ preventScroll: true });
  };
  const hd = el.querySelector(".wxr.hd .plot");
  sc.W = hd.clientWidth; sc.x = (t) => (t - t0) / (t1 - t0) * sc.W;
  hd.innerHTML = axisSVG(sc, ws[0].lat, ws[0].lon); wxScale = sc;
  for (const k of keys) fillWxRow(el.querySelector(`.wxr[data-k="${k}"]`), k, sc);
  renderRefresh();
  el.style.setProperty("--wxhead", `${el.querySelector(".wxhead").offsetHeight}px`);       // the date row stays right under the buttons
  el.scrollTo(...at);                                       // a phone scrolls the graphs sideways and down: stay there
}

/* The text of weather.gov gives temperatures without a unit ("a high near 28. Wind chill values as low as -5."). In each sentence, the
   numbers after a temperature word get °F, or are changed to °C; numbers with their own unit (mph, %, 5pm) stay. Inches become ", as in the rest of the page: "1 to 3 inches" = 1 to 3" */
const withUnits = (text) => text.replace(/\b(?:high|low|temperatures?|wind chill|heat index)\b[^.]*/gi, (part) =>
  part.replace(/(^|[^\d.:-])(-?\d+)(?![\d:]|\s?(?:mph|%|percent|inch|feet|ft|am\b|pm\b))/g, (_, before, n) => before + deg(+n) + (celsius ? "C" : "F")))
  .replace(/\b(?:a )?half (?:an |a )?inch\b/gi, '0.5"').replace(/\b(?:one|an) inch\b/gi, '1"').replace(/(\d) ?inch(?:es)?\b/gi, '$1"');
/* The snow stake under the graph: the newest picture, loaded from the resort's own camera service, only after a tap. It shows the snow
   since the stake was swept off, so it says since when. Time of the picture: some services tell it to any page, some only to a server
   (relay/stake,<resort> of worker.js); the others tell none, so there it is the time of loading (measured: each has a new picture about every 5 minutes or sooner).
   "_ts" in the address asks for a fresh picture: Ski Utah's server (Brighton) refuses any other word there */
const CAM = '<svg viewBox="1 3 28 24"><path class="bd" d="M5 7h4.6l1.9-3h7l1.9 3H25a3 3 0 0 1 3 3v13a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3V10a3 3 0 0 1 3-3z"/><path class="fl" d="M15 16.3L15 9.3M13 10.9L15 12.9L17 10.9M15 16.3L21.1 12.8M18.7 11.9L17.9 14.6L20.7 15.3M15 16.3L21.1 19.8M20.7 17.3L17.9 18L18.7 20.7M15 16.3L15 23.3M17 21.7L15 19.7L13 21.7M15 16.3L8.9 19.8M11.3 20.7L12.1 18L9.3 17.3M15 16.3L8.9 12.8M9.3 15.3L12.1 14.6L11.3 11.9"/></svg>';      // a camera with a snowflake on it
const stakes = {};                                         // resort -> { box, n }: the same picture for 5 minutes, also when the row is drawn again
function stakeBox(k) {
  const s = S.resorts[k].stake, n = Math.floor(Date.now() / 3e5); if (stakes[k]?.n === n) return stakes[k].box;
  const times = [...(s.cleared || "").matchAll(/(\d+):?(\d*) ([AP])M/g)].map(([say, h, m, half]) => ({ say, t: lastAt(h % 12 + (half === "P" ? 12 : 0), +m || 0) }));       // Alta: twice a day
  const last = times.sort((a, b) => b.t - a.t)[0], day = (x) => fmt(x, { day: "numeric" });
  const clock = (x) => fmt(x, { hour: "numeric", minute: "2-digit" }), link = `href="${s.page}" target="_blank" rel="noopener"`, url = `${s.img}${s.img.includes("?") ? "&" : "?"}_ts=${n}`;
  const box = document.createElement("div"); box.className = "stake";
  box.innerHTML = `<div class="hr"><b>Snow stake</b>${last ? ` · snow since ${day(last.t) === day(Date.now()) ? "" : "yesterday, "}about ${last.say}` : ""}</div>
    <a class="pic" ${link}><img alt="Snow stake at ${esc(shortName(k))}" src="${url}" style="aspect-ratio:auto ${s.shape || "16/9"}${s.light ? `;filter:brightness(${s.light})` : ""}"></a>
    <div class="txt"><span class="when">Loading…</span> · <a ${link}>${esc(shortName(k))} cameras ↗</a></div><button class="x" title="Close">×</button>`;
  const when = box.querySelector(".when"), img = box.querySelector("img");
  const time = /ipcamlive|cache\.snow\.com|storage\.googleapis/.test(url) ? fetch(url, { method: "HEAD" }).then((r) => r.headers.get("last-modified"))
    : ["copper", "loveland", "monarch", "snowbird", "snowbasin", "brighton"].includes(k) ? fetch(`relay/stake,${k}`).then((r) => (r.ok ? r.json() : {})).then((a) => a.at) : Promise.resolve();
  img.onload = async () => {
    const now = Date.now(), at = Date.parse(await time.catch(() => "") || ""), old = Math.floor((now - at) / HR);
    when.textContent = !at ? `Live picture, loaded ${clock(now)}` : old >= 1 ? `Old picture: ${fmt(at, { weekday: "short", hour: "numeric", minute: "2-digit" })}` : `Picture from ${clock(at)}`; when.classList.toggle("late", old >= 1);
  };
  img.onerror = () => { box.querySelector(".pic").remove(); when.textContent = "No picture at the moment"; delete stakes[k]; };
  pinch(box.querySelector(".pic"));
  stakes[k] = { box, n }; return box;
}
/* Two fingers make the picture larger inside its frame and move it; when only one is left it can still move it. When both are off it goes back */
function pinch(pic) {
  const img = pic.firstElementChild; let v = null, from = null, until = 0;      // v: enlargement and place now; from: the same and the fingers when their number last changed
  const at = ({ touches: [a, b = a] }) => { const r = pic.getBoundingClientRect(); return { d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), x: (a.clientX + b.clientX) / 2 - r.left, y: (a.clientY + b.clientY) / 2 - r.top }; };
  pic.addEventListener("touchstart", (e) => {
    if (!v && (e.touches.length < 2 || !e.cancelable)) return;
    if (e.cancelable) e.preventDefault();
    v ||= { s: 1, x: 0, y: 0 }; from = { ...at(e), v }; img.style.transition = "none";
  }, { passive: false });
  pic.addEventListener("touchmove", (e) => {
    if (!v) return;
    if (e.cancelable) e.preventDefault();
    const now = at(e), s = Math.min(6, Math.max(1, from.v.s * (now.d && from.d ? now.d / from.d : 1))), f = s / from.v.s;
    const inside = (p, size) => Math.min(0, Math.max(size * (1 - s), p));     // the frame is always full
    v = { s, x: inside(now.x - (from.x - from.v.x) * f, pic.clientWidth), y: inside(now.y - (from.y - from.v.y) * f, pic.clientHeight) };      // the spot between the fingers stays between them
    img.style.transform = `translate(${v.x}px, ${v.y}px) scale(${s})`;
  }, { passive: false });
  const off = (e) => {
    if (!v) return;
    if (e.touches.length) { from = { ...at(e), v }; return; }
    v = null; until = Date.now() + 400; img.style.transition = ""; img.style.transform = "";
  };
  pic.addEventListener("touchend", off); pic.addEventListener("touchcancel", off);
  pic.addEventListener("click", (e) => { if (Date.now() < until) e.preventDefault(); });      // letting go is not a tap on the link
}
let wxScale = null;
function wxRow(k) {                                        // only this resort has new data: draw its graph again, with the scale of the others
  const row = $(`#weather .wxr[data-k="${k}"]`);
  if (S.cur !== "weather") return;
  if (S.slide) { S.later = true; return; }
  if (row && wxScale) fillWxRow(row, k, wxScale); else renderWeatherTab();
}
/* The details of one hour, under its graph: { k: resort, ms: hour, touch }. A finger gets the numbers and the forecast text, and
   the next tap anywhere closes both. A mouse reads the numbers by pointing, so a click opens only the text */
function openHour(h) {
  const old = S.hour; S.hour = h; if (h?.stake) globalThis.Used?.("stake");
  for (const k of new Set([old?.k, h?.k])) { const row = k && $(`#weather .wxr[data-k="${k}"]`); row?.draw?.(); }
  if (h?.touch || h?.stake) $(`#weather .wxr[data-k="${h.k}"] .det`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
}
/* Tops and bottoms of a line: the places where it turns by 2 degrees or more. (The lowest hour of a night is no bottom when it gets
   colder all night and still colder in the morning.) size = the smaller of the two changes beside it */
function turns(v) {
  const out = []; let lo = 0, hi = 0, dir = 0;             // dir: 1 = going up since the last turn, -1 = down
  for (let i = 1; i < v.length; i++) {
    if (v[i] > v[hi]) hi = i;
    if (v[i] < v[lo]) lo = i;
    if (dir >= 0 && v[hi] - v[i] >= 2) { out.push({ i: hi, up: true }); dir = -1; lo = i; }
    else if (dir <= 0 && v[i] - v[lo] >= 2) { out.push({ i: lo, up: false }); dir = 1; hi = i; }
  }
  out.forEach((t, n) => { t.size = Math.min(...[out[n - 1], out[n + 1]].filter(Boolean).map((q) => Math.abs(v[q.i] - v[t.i]))); });
  for (const t of out) { let z = t.i; while (v[z + 1] === v[t.i]) z++; t.at0 = t.i === 0; t.i = (t.i + z) >> 1; }       // the middle of a flat top
  return out.filter((t) => !t.at0);                        // the first hour is only where the forecast starts
}
function daySegs(sc) {                                    // local days [start, end) inside the range
  const cuts = [sc.t0];
  for (let t = sc.t0 + HR; t < sc.t1; t += HR) if (localHour(t) === 0) cuts.push(t);
  cuts.push(sc.t1);
  return cuts.slice(0, -1).map((a, i) => [a, cuts[i + 1]]);
}

function nights(sc, lat, lon) {                             // [sunset, sunrise] in whole hours, inside the range
  const out = [];
  for (let t = sc.t0; t < sc.t1; t += HR) if (!daylight(t + HR / 2, lat, lon)) { if (out.at(-1)?.[1] === t) out.at(-1)[1] = t + HR; else out.push([t, t + HR]); }
  return out;
}
function axisSVG(sc, lat, lon) {                          // day names, hours, night hours shaded
  const { x, W } = sc;
  let g = "";
  for (const [a, b] of nights(sc, lat, lon)) g += `<rect x="${x(a)}" y="18" width="${x(b) - x(a)}" height="16" class="night"/>`;
  for (const [a, b] of daySegs(sc)) {
    const w = x(b) - x(a);
    if (a !== sc.t0) g += `<line x1="${x(a)}" x2="${x(a)}" y1="0" y2="34" class="mid"/>`;
    if (w >= 46) g += `<text x="${(x(a) + x(b)) / 2}" y="14" text-anchor="middle" class="dn">${fmt(a, { weekday: "short" })} <tspan class="muted">${fmt(a, { day: "numeric" })}</tspan></text>`;
    if (w >= 110) for (let t = a; t < b; t += HR) {
      const hr = localHour(t);
      if (hr === 6 || hr === 12 || hr === 18) g += `<text x="${x(t)}" y="28" text-anchor="middle" class="tk">${hr === 12 ? "noon" : hr === 6 ? "6 AM" : "6 PM"}</text>`;
    }
  }
  return `<svg width="${W}" height="34">${g}</svg>`;
}

function fillWxRow(row, k, sc) {
  const d = S.live[k], w = d?.weather, plot = row.querySelector(".plot"), ok = w?.hourly?.length;
  const tot = ok ? snowTotal(w, sc.t0) : 0, past = newSnow(k), day = snowDay(k);
  row.querySelector(".inf").innerHTML = `<button class="rn" title="Open the map">${esc(shortName(k))}<i>›</i></button>` +
    `<div title="New snow in the 24 hours up to the resort's own report of about 5 AM; snow after that is in the next report"><b class="${day ? "past" : past ? "sn" : ""}">${past == null ? "–" : `${past}"`}</b> <small>${snowEnd(k)}</small></div>` +
    (ok ? `<div title="Total new snow in the whole forecast, at ${w.elev_ft?.toLocaleString() ?? "?"} ft"><b class="sn">${tot.toFixed(1)}"</b> <small>next 7 days</small></div>` : "") +
    (S.resorts[k].stake ? `<button class="sk" title="Snow stake: picture" aria-label="Snow stake, ${esc(shortName(k))}">${CAM}<span>Snow stake</span></button>` : "");
  row.querySelector(".rn").onclick = () => show(k);
  row.querySelector(".sk")?.addEventListener("click", (e) => { e.hour = true; openHour(S.hour?.stake && S.hour.k === k ? null : { k, stake: true, touch }); });
  const drawStake = () => { const on = !!S.hour?.stake && S.hour.k === k, det = row.querySelector(".det"); row.querySelector(".sk")?.setAttribute("aria-expanded", on); if (on) { det.replaceChildren(stakeBox(k)); det.hidden = false; } return on; };
  if (!ok) {
    row.draw = () => { if (!drawStake()) row.querySelector(".det").hidden = true; }; row.draw();
    plot.innerHTML = `<div class="muted" style="padding:34px 12px 20px">${d ? "No forecast at the moment." : "Loading…"}</div>`;
    return;
  }
  const { x, W } = sc, { H, TOP, BOT } = WX, dx = x(sc.t0 + HR) - x(sc.t0), bl = blocks(w, sc.t0);
  const hs = w.hourly.map((h) => ({ ...h, ms: +new Date(h.t) }));
  hs.forEach((h) => { h.cx = x(h.ms) + dx / 2; });
  const scale = (lo, hi, top = TOP) => (v) => BOT - (v - lo) / (hi - lo) * (BOT - top);
  const yT = scale(sc.tlo, sc.thi), yW = scale(0, sc.gmax), yC = scale(0, 100, 0);
  const yS = scale(0, sc.smax, wxOn.temp || wxOn.wind ? BOT - 0.55 * (BOT - TOP) : TOP);   // bars stay low when lines are on
  const path = (f, pts = hs) => pts.map((h, i) => `${i ? "L" : "M"}${h.cx.toFixed(1)},${f(h).toFixed(1)}`).join("");
  let g = nights(sc, w.lat, w.lon).map(([a, b]) => `<rect x="${x(a).toFixed(1)}" width="${(x(b) - x(a)).toFixed(1)}" height="${BOT}" class="night"/>`).join(""), labels = [];

  if (wxOn.sky) g += `<path d="${path((h) => yC(h.sky ?? 0))}L${hs.at(-1).cx},${BOT}L${hs[0].cx},${BOT}Z" class="sky"/>`;
  for (const [a] of daySegs(sc).slice(1)) g += `<line x1="${x(a)}" x2="${x(a)}" y1="0" y2="${H}" class="mid"/>`;
  g += `<line x1="0" x2="${W}" y1="${BOT}" y2="${BOT}" class="base"/>`;

  if (wxOn.snow) for (const b of bl) {                     // one bar per block; its number = total for the block
    if (b.in < 0.1) continue;
    const xa = Math.max(0, x(b.a)), xz = Math.min(W, x(b.z)), y = Math.min(BOT - 3, yS(b.in));
    g += `<rect x="${xa + 1}" y="${y}" width="${Math.max(2, xz - xa - 2)}" height="${BOT - y}" rx="2" class="snow"/>`;
    labels.push({ x: (xa + xz) / 2, ys: [y - 4, ...(BOT - y > 15 ? [y + 12] : []), y - 16, y - 28], t: `${b.in.toFixed(1)}"`, c: "snow", must: true });
  }
  if (wxOn.wind) {                                         // band: lower edge = steady wind, upper edge = gusts
    const gust = (h) => yW(Math.max(h.gust_mph || 0, h.wind_mph));
    g += `<path d="${path(gust)}${path((h) => yW(h.wind_mph), [...hs].reverse()).replace("M", "L")}Z" class="band"/><path d="${path(gust)}" class="gust"/><path d="${path((h) => yW(h.wind_mph))}" class="steady"/>`;
    // strongest gust of each day from 15 mph, and the steady wind of the same hour; of two close together (one storm around midnight) only the higher one
    const peaks = daySegs(sc).map(([a, b]) => hs.filter((h) => h.ms >= a && h.ms < b)
      .reduce((p, h) => ((h.gust_mph || 0) > (p?.gust_mph || 0) ? h : p), null)).filter((h) => h?.gust_mph >= 15);
    const kept = [];
    for (const m of peaks.sort((p, q) => q.gust_mph - p.gust_mph)) if (!kept.some((q) => Math.abs(q.cx - m.cx) < 50)) kept.push(m);
    for (const m of kept) labels.push({ x: m.cx, ys: [gust(m) - 5, gust(m) + 14, gust(m) - 17], t: `${m.gust_mph}`, u: "mph", c: "wind" },
      { x: m.cx, ys: [yW(m.wind_mph) + 13, yW(m.wind_mph) - 4], t: `${m.wind_mph}`, u: "mph", c: "wind st" });
  }
  if (wxOn.temp) {
    g += `<path d="${path((h) => yT(h.temp_f))}" class="temp"/>` +
      hs.filter((h) => localHour(h.ms) % 3 === 0).map((h) => `<circle cx="${h.cx.toFixed(1)}" cy="${yT(h.temp_f).toFixed(1)}" r="2.4" class="dot"/>`).join("");
    const tops = turns(hs.map((h) => h.temp_f)), seen = [];
    for (const { i, up, size } of tops.sort((p, q) => q.size - p.size || q.up - p.up)) {       // the big ones first; a small one close to another gets no number
      const e = hs[i], y = yT(e.temp_f);
      if (size < 4 && seen.some((q) => Math.abs(q - e.cx) < 30)) continue;
      seen.push(e.cx);
      labels.push({ x: e.cx, ys: up ? [y - 7, y - 19, y + 16] : [y + 16, y + 28, y - 7], t: deg(e.temp_f), u: celsius ? "C" : "F", c: "temp" });
    }
  }
  // labels: snow first (every bar gets its number), then temperature and wind; each takes the first free place.
  // Temperature and wind are left out if all their places are taken (hover has every value).
  const put = [], rank = { snow: 0, temp: 1, wind: 2, "wind st": 3 };
  for (const l of labels.sort((p, q) => rank[p.c] - rank[q.c])) {
    const hw = [...l.t].reduce((s, c) => s + (c >= "0" && c <= "9" ? 7 : c === "." ? 3.2 : 5.2), (l.u?.length || 0) * 5.6) / 2 + 1, lx = Math.max(hw, Math.min(W - hw, l.x));
    const y = l.ys.find((v) => v > 9 && v < BOT - 1 && !put.some((q) => Math.abs(q.x - lx) < q.hw + hw && Math.abs(q.y - v) < 12)) ?? (l.must ? l.ys[0] : null);
    if (y == null) continue;
    put.push({ x: lx, y, hw });
    g += `<text x="${lx.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="middle" class="l ${l.c}">${l.t}${l.u ? `<tspan class="u">${l.u}</tspan>` : ""}</text>`;
  }
  plot.innerHTML = `<svg width="${W}" height="${H}" class="wxs">${g}<rect class="blk" visibility="hidden" y="0" height="${BOT}" rx="3"/>
    <line class="cur" visibility="hidden" y1="0" y2="${BOT}"/><g class="knob" visibility="hidden"><circle r="9"/><path d="M-2.5 -3.5L-6 0L-2.5 3.5M2.5 -3.5L6 0L2.5 3.5"/></g></svg><div class="grip" hidden></div><div class="tip" hidden></div>`;

  // mouse: pointing reads one hour. Click or tap: see openHour()
  const svg = plot.querySelector("svg"), cur = svg.querySelector(".cur"), tip = plot.querySelector(".tip"), blk = svg.querySelector(".blk"), knob = svg.querySelector(".knob"), grip = plot.querySelector(".grip");
  const at = (e) => {
    const ms = sc.t0 + (e.clientX - svg.getBoundingClientRect().left) / W * (sc.t1 - sc.t0);
    return hs.find((h) => ms >= h.ms && ms < h.ms + HR);
  };
  const snowAt = (h) => bl.find((q) => h.ms >= q.a && h.ms < q.z && q.in >= 0.1);
  const mark = (h) => {                                    // a line at this hour, and the whole snow block it is in
    const b = h && wxOn.snow && snowAt(h), xa = b ? Math.max(0, x(b.a)) : 0;
    cur.setAttribute("visibility", h ? "visible" : "hidden"); blk.setAttribute("visibility", b ? "visible" : "hidden");
    if (h) { cur.setAttribute("x1", h.cx); cur.setAttribute("x2", h.cx); }
    if (b) { blk.setAttribute("x", xa); blk.setAttribute("width", Math.min(W, x(b.z)) - xa); }
  };
  const head = (h) => `<b>${fmt(h.ms, { weekday: "short", hour: "numeric" })}</b> · ${esc(h.short || skyWord(h.sky))}`;
  const parts = (h) => { const b = (w.snow || []).map((q) => ({ in: q.in, a: +new Date(q.t), z: +new Date(q.t) + q.h * HR })).find((q) => h.ms >= q.a && h.ms < q.z); return [["temp", `${deg(h.temp_f).slice(0, -1)}${unit()}, feels ${deg(h.feel_f ?? h.temp_f)}`], ["wind", `${h.wind_mph} mph ${h.dir}${h.gust_mph ? `, gusts ${h.gust_mph} mph` : ""}`],
    ["sky", h.sky != null ? `${h.sky}% clouds` : "no cloud data"], ["snow", b ? `${b.in >= 0.1 ? b.in.toFixed(1) : 0}" snow, ${hm(b.a)}–${hm(b.z)}` : "no snow data"]]; };
  /* A finger: a tap opens the line. The line has a wide invisible grip: a finger that starts there moves the line, and the page stays
     still (touch-action in style.css, and touchmove here); near the edge of the screen the graphs scroll on. A finger that starts
     anywhere else scrolls the days or the page, as always */
  let from = null, slid = false, fx = 0, off = 0;          // off = from the finger to the line: the line does not jump to the finger
  const slide = () => {
    const ms = sc.t0 + (fx + off - svg.getBoundingClientRect().left) / W * (sc.t1 - sc.t0), h = hs.find((q) => ms < q.ms + HR) || hs.at(-1);
    if (S.hour?.k === k && h.ms !== S.hour.ms) { S.hour = { k, ms: h.ms, touch: true }; row.draw(); }
  };
  const edge = () => {
    if (from == null || !slid || !svg.isConnected) return;
    const el = $("#weather"), b = el.getBoundingClientRect(), over = Math.max(0, fx - b.right + 44) - Math.max(0, b.left + 44 - fx);
    if (over) { el.scrollLeft += over / 7; slide(); }
    requestAnimationFrame(edge);
  };
  grip.addEventListener("pointerdown", (e) => {
    if (!e.isPrimary) return;
    const l = cur.getBoundingClientRect(); from = fx = e.clientX; off = l.left + l.width / 2 - fx; slid = false; S.slide = true; grip.setPointerCapture(e.pointerId);
  });
  grip.addEventListener("pointermove", (e) => {
    if (from == null || !e.isPrimary) return;
    fx = e.clientX;
    if (!slid) { if (Math.abs(fx - from) < 6) return; slid = true; edge(); }
    slide();
  });
  for (const end of ["pointerup", "pointercancel"]) grip.addEventListener(end, () => {
    from = null;
    setTimeout(() => { S.slide = false; if (S.later) { S.later = false; if (S.cur === "weather") renderWeatherTab(); } }, 80);      // after the click that ends the slide
  });
  grip.addEventListener("touchmove", (e) => { if (e.cancelable) e.preventDefault(); }, { passive: false });
  grip.addEventListener("click", (e) => { if (slid) e.hour = true; slid = false; });       // the end of a slide is not a tap
  svg.addEventListener("pointermove", (e) => {
    if (e.pointerType !== "mouse") return;                 // the box beside the line is only for a mouse
    const h = at(e); mark(h); tip.hidden = !h; if (!h) return;
    tip.innerHTML = head(h) + parts(h).map(([c, t]) => `<div><i class="${c}"></i>${t}</div>`).join("");
    tip.style.left = `${h.cx + 14 + 200 > W ? h.cx - 14 - 200 : h.cx + 14}px`;
  });
  svg.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse") { mark(null); tip.hidden = true; } });
  const period = (ms) => w.periods.find((q) => ms >= +new Date(q.start) && ms < +new Date(q.end));
  svg.addEventListener("click", (e) => {
    const h = at(e), o = S.hour;
    if (touch && o) return;                                // open: this tap only closes it, see start()
    openHour(!h || (!touch && (!period(h.ms) || (o?.k === k && period(o.ms) === period(h.ms)))) ? null : { k, ms: h.ms, touch });
    e.hour = true;                                         // this click is used up
  });
  row.draw = () => {
    if (drawStake()) { mark(null); grip.hidden = true; knob.setAttribute("visibility", "hidden"); return; }
    const o = S.hour?.k === k ? S.hour : null, det = row.querySelector(".det"), h = o && hs.find((q) => q.ms === o.ms), p = h && period(h.ms);
    det.hidden = !h; if (o?.touch || !o) mark(o?.touch ? h : null);
    grip.hidden = !(h && o.touch); knob.setAttribute("visibility", h && o.touch ? "visible" : "hidden");
    if (h) { knob.setAttribute("transform", `translate(${h.cx} ${BOT - 4})`); grip.style.left = `${Math.max(0, Math.min(W - 48, h.cx - 24))}px`; }
    if (h) det.innerHTML = (o.touch ? `<div class="hr">${head(h)}</div><div class="nums">${parts(h).map(([c, t]) => `<span><i class="${c}"></i>${t}</span>`).join("")}</div>` : "")
      + (p ? `<div class="txt"><b>${esc(p.name)}:</b> ${esc(withUnits(p.detail))} <a href="${w.link}" target="_blank" rel="noopener">weather.gov ↗</a></div>` : "") + '<button class="x" title="Close">×</button>';
  };
  row.draw();                                              // drawn again while open (new data, other unit): it stays open
}

/* ================= my location (phones) =================
   The phone gives a position about once a second; web/track.js cleans it and finds the run or lift. Everything is worked out here in the page; this position is not
   sent anywhere (a group of friends: see friends.js). Button: on and centred -> (map dragged: no longer centred) -> centred again -> off. */
const ME = { watch: null, pos: null, face: null, follow: false, first: false, far: false, note: "", at: 0 };
const DECL = { co: 8, ut: 11 };                  // compasses show magnetic north; it lies this many degrees east of true north
const OLD_FIX = 30e3;                             // a position older than this (ms) is drawn grey
const NEAR = 120;                                 // m: closer than this to a run or lift, the label says "Near <its name>"
/* Where a person is, for my label and for friends. n = M3.where(), acc = GPS error in metres. In a parking lot: the lot. On a run or lift: its name; close to one:
   near, only inside the ski area (the red dashed line). Else null: a run says nothing to somebody at home or in the village */
function placeName(n, acc) {                      // -> { name (safe), lot, near } or null
  if (n.lot != null) return { name: esc(n.lot || "Parking lot"), lot: true };
  const name = esc(items()[n.items[0]]?.name);
  if (!n.in) return n.on && n.d <= 25 ? { name } : null;
  return n.on || n.d <= Math.max(40, Math.min(acc, 80)) ? { name } : n.d <= NEAR ? { name, near: true } : null;
}

function tapMe() { globalThis.Used?.("gps");
  if (ME.watch == null) {
    Object.assign(ME, { follow: true, first: true, far: false, note: "Looking for GPS…", pos: null });
    ME.watch = Track.gps.on(gotPos, noPos);                                                        // clean points, see track.js
    ME.timer = setInterval(() => { if (ME.pos) updateMe(); }, 10e3);                                // turn grey when no news comes
    const D = window.DeviceOrientationEvent;                                                      // iPhone asks once for the compass
    if (D?.requestPermission) D.requestPermission().then((r) => { if (r === "granted") addEventListener("deviceorientation", turned); }).catch(() => {});
  } else if (!ME.follow && !ME.far) { ME.follow = true; ME.first = true; updateMe(); }
  else {
    ME.watch(); clearInterval(ME.timer); removeEventListener("deviceorientation", turned);
    Object.assign(ME, { watch: null, pos: null, face: null, compass: null, follow: false, note: "" }); updateMe();
  }
  renderMe(); Friends.draw();
}
function gotPos(p) {
  ME.pos = p; ME.at = p.t;
  if (ME.compass == null && p.v > 1 && p.h != null) ME.face = p.h;    // no compass: the way you move
  updateMe();
}
function noPos(e) {
  if (e.code === 1) { tapOff("Location is blocked. On iPhone: Settings › Privacy &amp; Security › Location Services › Safari Websites › While Using."); return; }
  if (!ME.pos) { ME.note = "No GPS yet. It works best outside."; renderMe(); }
}
function tapOff(note) { ME.follow = true; tapMe(); ME.note = note; renderMe(); setTimeout(() => { if (ME.note === note) { ME.note = ""; renderMe(); } }, 12e3); }
function turned(e) {
  if (e.webkitCompassHeading == null || e.webkitCompassAccuracy < 0) return;
  const h = (e.webkitCompassHeading + DECL[S.resorts[S.cur]?.state || "co"]) % 360;
  ME.compass = h;
  if (ME.pos && (ME.face == null || Math.abs((h - ME.face + 540) % 360 - 180) > 3)) { ME.face = h; drawMe(); }       // small shakes are left out
}

// the dot on the map; returns the ground height there (m) or null
const drawMe = () => M3?.setHere(ME.pos && { ...ME.pos, face: ME.face, old: Date.now() - ME.at > OLD_FIX }) ?? null;
function updateMe() {
  if (S.cur === "weather" || !M3?.itemsOnMap(S.cur)) return;         // no map yet: show() calls this again
  const h = drawMe(), p = ME.pos;
  if (p) {
    const n = M3.where("me"), miles = n && Math.round(n.d / 1609), old = Date.now() - ME.at > OLD_FIX;
    const gps = old ? `position is ${Math.round((Date.now() - ME.at) / 60e3) || "<1"} min old` : `GPS ±${Math.round(p.acc)} m`;
    const on = n && (n.d < 2000 || n.lot != null);            // farther than 2 km from every run, and in none of its parking lots: not at this resort
    if (!on) ME.note = `You are ${n ? miles + (miles === 1 ? " mile" : " miles") : "far"} from ${esc(shortName(S.cur))}`;
    else {
      const at = placeName(n, p.acc), where = at ? `${at.near ? "Near " : ""}<b>${at.name}</b>${at.near || at.lot ? "" : ` <span class="pill ${n.status}">${n.status}</span>`}` : "";
      ME.note = (where ? where + "<br>" : "") + `<small>${h ? Math.round(h * 3.28084).toLocaleString() + " ft · " : ""}${gps}${M3.hereHidden() ? "<br>Behind the mountain: turn the map" : ""}</small>`;
    }
    ME.far = !on;
    if (!on) { ME.follow = false; ME.first = false; }
    else if (ME.follow) { M3.goHere(ME.first); ME.first = false; }
  }
  renderMe();
}
function renderMe() {
  $("#me").className = ME.watch == null ? "" : ME.follow ? "on follow" : "on";
  $("#here").hidden = !ME.note; $("#here").innerHTML = ME.note;
}

/* ================= use without signal (sw.js keeps the files) ================= */
const VERSION = document.querySelector("meta[name=version]").content;
let newVersion = "";                                       // number of a newer page that is saved and ready; the menu offers it
function initOffline() {
  if (!("serviceWorker" in navigator) || SERVER) return;       // not while working on the code (server.py)
  const sw = navigator.serviceWorker;
  /* sw.js saves a newer version in the background and then takes over; this page stays the old one until it is loaded again. A home-screen
     app is hardly ever loaded again by itself, so the menu offers it. "./" is the saved page: its number tells if it is newer */
  const look = async () => {
    const v = sw.controller && (await (await fetch("./")).text()).match(/name="version" content="([^"]*)"/)?.[1];
    if (!v || v === VERSION || v === newVersion) return;
    newVersion = v;
    if (performance.now() < 15e3 && ME.watch == null && sessionStorage.getItem("skiprep.fresh") !== v) {       // just opened: show the newer one at once
      sessionStorage.setItem("skiprep.fresh", v); location.reload(); return;
    }
    renderMore();
  };
  const check = () => look().catch(() => {});
  sw.register("sw.js").then((r) => {
    const ask = () => { if (!document.hidden) { if (!newVersion) r.update().catch(() => {}); check(); } };
    document.addEventListener("visibilitychange", ask); $("#more").addEventListener("click", ask);
  }).catch((e) => console.warn("no offline copy:", e));
  sw.addEventListener("controllerchange", check);
  sw.addEventListener("controllerchange", () => { for (const k in S.live) if (S.live[k].items) saveLive(k); });       // the first visit, or a new version: sw.js saved the files only
  sw.ready.then(() => { $("#offline").hidden = false; navigator.storage?.persist?.(); });       // sw.js starts only when every file is saved
  const want = sessionStorage.getItem("skiprep.update"); sessionStorage.removeItem("skiprep.update");       // the user asked for this version
  if (want) toast(want === VERSION ? `Updated to version ${VERSION}` : "Not updated. Swipe the app away, then open it again.", want === VERSION ? 3500 : 12e3, want === VERSION ? "ok" : "warn");
}
function update() {
  sessionStorage.setItem("skiprep.update", newVersion);
  toast("Updating…"); location.reload();
}

/* ================= view switching ================= */
/* The places: one row of buttons. A phone shows the open lifts under each name; the row slides sideways there */
/* new snow from the resort's own report: the 24 h up to about 5 AM, when the resort measures; a report older than 36 h says nothing about today */
function newSnow(k) {
  const s = S.live[k]?.summary;
  return s?.new_24h_in == null || (s.snow_at && Date.now() - new Date(s.snow_at) > 36 * HR) ? null : s.new_24h_in;
}
/* The latest moment when the clock in Colorado and Utah showed this time */
function lastAt(h, min = 0) {
  const now = Date.now(), [H, M] = fmt(now, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).split(":").map(Number), ago = (H % 24 - h) * 60 + M - min;
  return now - (ago < 0 ? ago + 1440 : ago) * 60e3 - now % 60e3;
}
/* Who looks early must not take yesterday's number for the new one. From 2 AM until the report of this morning is there, the number is
   grey with its day: "Tue". New = made after 4 AM: some resorts change small things on their report page at night. "" = up to date, or no time known. Aspen Snowmass
   gives only the time of the last change of any kind, all day long, so there nothing counts as new before 6 AM. This time also jumps back to 1 AM
   in the middle of the day, so from 8 AM every report of today is good there. Telluride the same: its time is always now, its number changes at about 5:15 AM */
function snowDay(k) {
  const at = Date.parse(S.live[k]?.summary?.snow_at || ""), h = localHour(Date.now()), aspen = ["aspen", "snowmass", "telluride"].includes(k), from = aspen ? 6 : 4;
  if (aspen && h >= 8 && at >= lastAt(0)) return "";
  if (k === "alta" && Date.now() - at < 3 * HR) return "";              // counts anew every hour, and the page tells up to when
  return at && ((h >= 2 && h < from) || at < lastAt(from)) ? fmt(at - from * HR, { weekday: "short" }) : "";      // made at 1 AM on Thursday = still the number of Wednesday
}
let tabsHTML = "";
function renderTabs() {
  const line = (k) => {
    if (k === "weather") return "7 days";
    const lifts = (S.live[k]?.items || []).filter((i) => i.kind === "lift"), n = newSnow(k);
    if (lifts.length && !lifts.some((i) => i.status === "open")) return "closed";
    const day = snowDay(k);
    return n != null ? `<b class="${day ? "past" : n ? "sn" : ""}">${n}"</b> ${day || "new"}` : "&nbsp;";
  };
  const all = [["weather", "Weather"], ...mine().map((k) => [k, shortName(k)])], group = (k) => S.resorts[k]?.pass;
  const html = all.map(([k, n], i) => `<button${i && group(k) !== group(all[i - 1][0]) ? ' data-first' : ""} data-k="${k}"${S.cur === k ? ' class="on" aria-current="page"' : ""}>${esc(n)}<small>${line(k)}</small></button>`).join("");
  if (html !== tabsHTML) $("#tabs").innerHTML = tabsHTML = html;       // the same again would stop the row while it slides
}
/* State and Pass: two words at the top, each with a bar under it: one part for every choice, coloured when it is on. A tap opens a list, where every line turns on or off; it stays open for the next tap */
const PICKS = { state: ["State", STATES, stateOf, () => S.states], pass: ["Pass", PASSES, passOf, () => S.pass] };
function renderPicks() {
  for (const [what, [title, list, of, on]] of Object.entries(PICKS)) {
    const el = $(`#${what}`), now = list.filter(([k]) => on().has(k));
    if (!el.firstChild) el.innerHTML = `<button class="ask" aria-haspopup="true" aria-expanded="false">${title}<span class="parts"></span></button><div class="drop" role="group" aria-label="${title}" hidden>${list.map(([k, n]) => `<button data-x="${k}">${what === "pass" ? `<span class="n ${k}"><svg aria-hidden="true"><use href="#p-${k}"/></svg></span>` : `<span class="n"><u class="${k}"></u>${n}</span>`}<small></small><i>${ICON.check}</i></button>`).join("")}</div>`;
    el.querySelector(".parts").innerHTML = list.map(([k]) => `<u class="${k}${on().has(k) ? "" : " off"}"></u>`).join("");       // what is off keeps its place, so the width stays the same
    el.querySelector(".ask").setAttribute("aria-label", `${title}: ${now.map(([, n]) => n).join(", ") || "none"}`);
    el.querySelector(".ask").title = now.map(([, n]) => n).join(", ") || "None";
    list.forEach(([k, n]) => { const b = el.querySelector(`[data-x="${k}"]`); b.setAttribute("aria-pressed", on().has(k)); b.setAttribute("aria-label", n);
      const many = (what === "pass" ? inState() : Object.keys(S.resorts)).filter((r) => of(r) === k).length; b.querySelector("small").textContent = `${many} resort${many === 1 ? "" : "s"}`; });       // a pass: only in the chosen states
  }
}
function openPick(what) {                                   // no name: close both
  for (const k of Object.keys(PICKS)) { $(`#${k} .drop`).hidden = k !== what; $(`#${k} .ask`).setAttribute("aria-expanded", k === what); }
}
const menuOpen = () => !$("#menu").hidden || Object.keys(PICKS).some((k) => !$(`#${k} .drop`).hidden), closeMenus = () => { openPick(); openMenu(false); };
function tapPick(what, b) {
  if (b.className === "ask") openPick($(`#${what} .drop`).hidden ? what : null); else switchOn(what, b.dataset.x);
}
/* the files of the other resorts: the new snow under their names */
const loadRest = () => Promise.all(inState().filter((k) => needFile(k)).map((k) => loadLive(k).then(renderTabs).catch(() => {}))).then(freshenOthers);
function switchOn(what, x) {                                // a state or a pass: on <-> off, like the buttons of the weather graph
  const [set, list] = what === "state" ? [S.states, STATES] : [S.pass, PASSES];
  if (!set.delete(x)) set.add(x);
  const on = list.map(([k]) => k).filter((k) => set.has(k));
  localStorage.setItem(`skiprep.${what}`, on.length === list.length ? "all" : on.join());        // all off: the next visit starts as the first one
  renderPicks();
  if (S.cur === "weather" || !mine().includes(S.cur)) show("weather");
  else { renderTabs(); tabInView(); }
  if (what === "state" && set.has(x)) loadRest();
}
/* The address always names what is on the screen: "?go=vail" = that resort, "?pass=ikon" = the Weather page of these passes, "?state=ut" = that of Utah, "?state=co,ut" = of both.
   So the share button, and also the share menu of the browser, send friends to the same place */
function address() {
  const p = [...S.pass], q = [[...S.states].join() !== "co" && S.states.size && `state=${STATES.map(([k]) => k).filter((k) => S.states.has(k))}`, p.length && p.length < PASSES.length && `pass=${PASSES.map(([k]) => k).filter((k) => S.pass.has(k))}`].filter(Boolean);
  return S.cur !== "weather" ? `?go=${S.cur}` : q.length ? `?${q.join("&")}` : location.pathname;
}
async function share(url = new URL(address(), location.href).href) {
  globalThis.Used?.("share");
  if (navigator.share && matchMedia("(pointer: coarse)").matches) {          // a phone: its own menu (Copy, WhatsApp, WeChat, ...)
    try { await navigator.share({ title: document.title, url }); return; } catch (e) { if (e.name === "AbortError") return; }      // closed by the user
  }
  let ok = true;                                            // a computer, or a browser inside a chat app: copy the link
  try { await navigator.clipboard.writeText(url); } catch {
    const t = Object.assign(document.createElement("textarea"), { value: url, readOnly: true });
    document.body.append(t); t.select(); ok = document.execCommand("copy"); t.remove();
  }
  ok ? toast("Link copied", 2500, "ok") : toast(url);
}

/* Add to Home Screen. Android: the browser opens its own question. iPhone: a page may not open Apple's menu, so a small
   window shows the steps for this browser. No button on a computer, or when the page was opened from the home screen */
const ICON = {
  add: '<svg viewBox="0 0 24 24"><rect x="3.5" y="3.5" width="17" height="17" rx="4.5"/><path d="M12 8v8M8 12h8"/></svg>',
  share: '<svg viewBox="0 0 24 24"><path d="M12 15V3M7.5 7 12 2.5 16.5 7M8 10.5H5.5V21h13V10.5H16"/></svg>',
  down: '<svg viewBox="0 0 24 24"><path d="M5 9l7 7 7-7"/></svg>',
  check: '<svg viewBox="0 0 24 24"><path d="M5.5 12.5 10 17l8.5-9.5"/></svg>',
  back: '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>',
  lines: '<svg viewBox="0 0 24 24"><path d="M4 6h16M4 12h16M4 18h10"/></svg>',
  page: '<svg viewBox="0 0 24 24"><rect x="4" y="3" width="16" height="10" rx="2.5"/><path d="M4 17h16M4 21h10"/></svg>',
  again: '<svg viewBox="0 0 24 24"><path d="M19 13a7 7 0 1 1-7-7h2M11 2.5 14.5 6 11 9.5"/></svg>',
  tabs: '<svg viewBox="0 0 24 24"><rect x="9" y="9" width="12" height="12" rx="2.5"/><path d="M5.5 15A2.5 2.5 0 0 1 3 12.5V5.5A2.5 2.5 0 0 1 5.5 3h7A2.5 2.5 0 0 1 15 5.5"/></svg>',
  temp: '<svg viewBox="0 0 24 24"><path d="M14 14V5a2.5 2.5 0 0 0-5 0v9a4.5 4.5 0 1 0 5 0zM11.5 9v8"/></svg>',
  gift: '<svg viewBox="0 0 24 24"><path d="M12 3l2.200 5.600L20 11l-5.800 2.400L12 19l-2.200-5.600L4 11l5.800-2.400zM19 16.500v4M17 18.500h4"/></svg>',
  flag: '<svg viewBox="0 0 24 24"><path d="M4 5.5A1.5 1.500 0 0 1 5.500 4h13A1.500 1.500 0 0 1 20 5.500v9a1.500 1.500 0 0 1-1.500 1.500H11l-4.500 4v-4h-1A1.500 1.500 0 0 1 4 14.500zM12 7v3.500M12 13v.01"/></svg>',
  dots: '<svg viewBox="0 0 24 24"><path d="M5 12h.01M12 12h.01M19 12h.01" stroke-width="4"/></svg>',
  dotsUp: '<svg viewBox="0 0 24 24"><path d="M12 5v.01M12 12v.01M12 19v.01" stroke-width="4"/></svg>',
};
const UA = navigator.userAgent, IPHONE = /iPhone|iPad|iPod/.test(UA) || (/Macintosh/.test(UA) && navigator.maxTouchPoints > 1);
let question = null;                                        // Android: the browser's own "Install" question
window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); question = e; });
window.addEventListener("appinstalled", () => { question = null; renderMore(); endCard(); });
const canAdd = () => (IPHONE || /Android/.test(UA)) && !navigator.standalone && !matchMedia("(display-mode: standalone)").matches;
function addSteps() {                                       // as few words as possible
  const add = `Tap ${ICON.add} <b>Add to Home Screen</b><small>Not there? Tap ${ICON.down} <b>View More</b> or scroll down.</small>`;
  // Safari has two bars (seen on two iPhones in December 2026): the menu is "..." at the right, or three lines in the address.
  // A page cannot read which one it is, so both are drawn, with a ring around the button
  const bar = (left, right) => `<span class="bar" aria-hidden="true"><i>${ICON.back}</i><i>${left}<span>whereweskiing.com</span>${ICON.again}</i>${right}</span>`;
  const bars = bar(ICON.page, `<b>${ICON.dots}</b>`) + `<small class="or">or</small>` + bar(`<b>${ICON.lines}</b>`, `<i>${ICON.tabs}</i>`);
  if (/MicroMessenger|FBA[NV]|Instagram|Line\//.test(UA)) return [`Tap ${ICON.dots} at the top right`, `Tap <b>Open in ${IPHONE ? "Safari" : "Browser"}</b>`, `Tap ${ICON.dotsUp} there again`];      // a chat app cannot add a page
  if (!IPHONE) return [`Tap ${ICON.dotsUp} in the browser`, "Tap <b>Add to Home screen</b> or <b>Install</b>"];
  // Safari 26 and later has the share button behind "..."; before that, and in Chrome, it is on the screen
  return [/Version\/(2[6-9]|[3-9]\d)/.test(UA) && /iPhone/.test(UA) ? `In Safari's bar, tap ${ICON.dots} or ${ICON.lines}<br>Then tap ${ICON.share} <b>Share</b>${bars}` : `In the <b>browser's own bar</b>, tap ${ICON.share} <b>Share</b>`, add, "Tap <b>Add</b>"];
}
/* The button at the right end of the top bar, on every page. A phone's browser: "⋮" with Share and Add to Home Screen.
   When only Share is left (a computer, or opened from the home screen), the button is Share itself */
function renderMore() {
  $("#more").innerHTML = ICON.dotsUp; $("#more").classList.toggle("new", !!newVersion);
  $("#menu").innerHTML = `${newVersion ? `<button role="menuitem" class="up">${ICON.again}Update to ${esc(newVersion)}</button>` : ""}<button role="menuitem">${ICON.share}Share</button>${canAdd() ? `<button role="menuitem" class="add">${ICON.add}Add to Home Screen</button>` : ""}<button role="menuitem" class="unit" aria-label="Temperature in ${unit()}, change">${ICON.temp}Temp<span class="seg2"><b${celsius ? "" : ' class="on"'}>°F</b><b${celsius ? ' class="on"' : ""}>°C</b></span></button><button role="menuitem" class="news">${ICON.gift}What's new</button><button role="menuitem" class="say">${ICON.flag}Report a problem</button><small>Version ${esc(VERSION)}</small>`;
}
function switchUnit() {                                     // the menu stays open, so the change can be seen
  celsius = !celsius; localStorage.setItem("skiprep.unit", celsius ? "C" : "F");
  renderMore(); if (S.cur === "weather") renderWeatherTab(); else renderWxLine(S.cur);
}
function openMenu(on) {
  if ($("#menu").hidden === !on) return;
  $("#menu").hidden = !on; $("#more").setAttribute("aria-expanded", on);
}
async function addToHome() {
  endCard();
  if (question) { const q = question; question = null; q.prompt(); return; }       // it can be shown only once; the next tap shows the steps
  const el = $("#how");
  el.innerHTML = `<i class="veil"></i><div class="app"><img src="icon-180.png?v=2" alt=""><div><b>We Skiing</b><span>Opens like an app, also without signal</span></div></div>
    <ol>${addSteps().map((t) => `<li><div>${t}</div></li>`).join("")}</ol><button class="ok">OK</button>`;
  el.onclick = (e) => { if (e.target === el || e.target.closest(".ok")) el.close(); };
  el.showModal();
}
/* "Report a problem": one sentence for the owner (web/report.js). At the top of the screen, because the keyboard covers the lower half. What was typed stays when it is closed or not sent */
let said = "";
function sayProblem() {
  const el = $("#say"), a = Report.about(), where = a.part === "weather" ? "Weather" : S.resorts?.[a.part] ? shortName(a.part) : "start";
  el.innerHTML = `<h3>Report a problem</h3><textarea maxlength="500" rows="4" placeholder="What went wrong?" aria-label="What went wrong?"></textarea><p class="bad" role="alert" hidden></p>
    <p class="muted">Sent with it: version ${esc(a.version)}, ${esc(a.device)}, ${esc(where)}. No name, no position. Deleted after 30 days.</p><div><button class="no">Cancel</button><button class="ok">Send</button></div>`;
  const box = el.querySelector("textarea"), bad = el.querySelector(".bad"), ok = el.querySelector(".ok"); box.value = said;
  const ready = () => { said = box.value; ok.disabled = !said.trim(); bad.hidden = true; }; ready(); box.oninput = ready;
  el.onkeydown = (e) => e.stopPropagation();               // the keys of the page (R, L, /) rest while somebody types
  el.onclick = async (e) => {
    e.stopPropagation(); if (e.target.closest(".no")) return el.close(); if (!e.target.closest(".ok")) return;
    ok.disabled = true;
    try { const saved = await Report.note(said.trim()); said = ""; el.close(); toast(saved ? "Thank you, sent" : "Sent, but the test page keeps nothing", 4000, saved ? "ok" : "warn"); }
    catch { ok.disabled = false; bad.innerHTML = `${SIGNS.bad}Not sent. Try again with signal.`; bad.hidden = false; }
  };
  el.showModal(); box.focus();
}
/* One slim line at the top of the Weather page tells about this, and "⋮" gets a ring, because few people open "⋮". Only in a phone's
   browser, from the first visit on. A tap on the line opens the menu; × or "Add to Home Screen" ends it for good ("skiprep.card" = "no") */
const CARD = "skiprep.card", cardDue = () => canAdd() && localStorage.getItem(CARD) !== "no";
const cardHTML = () => `<div class="keep"><button class="how"><img src="icon-180.png?v=2" alt=""><span><b>Save to your Home Screen</b>Works like an app. Tap ${ICON.dotsUp} above.</span></button><button class="x" title="Close" aria-label="Close">×</button></div>`;
function setCard(on) { S.card = on; $("#more").classList.toggle("ring", on); if (!on) $(".keep")?.remove(); }
function endCard() { localStorage.setItem(CARD, "no"); setCard(false); }
function tapCard(e) {
  const b = e.target.closest(".keep button"); if (!b) return;
  if (b.className === "x") return endCard();
  e.stopPropagation(); openMenu($("#menu").hidden);        // else the same tap would close the menu again
}
let toastT = 0;
/* The signs of all messages: ok = green check, warn = yellow triangle, bad = red cross, say = "i" */
const SIGNS = Object.fromEntries(Object.entries({ ok: '<circle cx="8" cy="8" r="8"/><path d="M4.3 8.300l2.500 2.500 5-5.300"/>', warn: '<path class="b" d="M8 1.600L15 14H1z"/><path d="M8 6v3.800M8 12v.1"/>',
  bad: '<circle cx="8" cy="8" r="8"/><path d="M5.200 5.200l5.600 5.600M10.800 5.200l-5.600 5.600"/>', say: '<circle cx="8" cy="8" r="8"/><path d="M8 7.300v4M8 4.600v.1"/>' }).map(([k, d]) => [k, `<svg class="sg ${k}" viewBox="0 0 16 16" aria-hidden="true">${d}</svg>`]));
function toast(text, ms = 3500, kind = "say") {            // a few words, with a sign
  const el = $("#toast"), link = /^https?:/.test(text); el.textContent = text; el.hidden = false; el.className = link ? "link" : kind;       // link: to be copied by hand
  if (!link) el.insertAdjacentHTML("afterbegin", SIGNS[kind]);
  placeToast(el); clearTimeout(toastT); toastT = setTimeout(() => { el.hidden = true; }, ms);
}
/* A message never covers the places at the top or the sheet. It stands in the free part of the map: left of the round buttons; while the sheet is up,
   the map is not in use, so there it may cover them. The sheet is at the top: over the logo (taps go through). The Weather page: at the lower edge */
function placeToast(el) {
  const map = $(".mapwrap").getBoundingClientRect(), p = $("#panel"), here = $("#here"), wx = S.cur === "weather", high = sheet() && p.dataset.at !== "low";
  const up = !high ? 1e4 : p.classList.contains("typing") ? 0 : p.classList.contains("fr") ? +p.dataset.up || 0 : p.dataset.at === "half" ? p.offsetHeight * .46 : 0;
  const end = Math.min(map.bottom - 60, sheet() ? p.parentElement.getBoundingClientRect().top + p.offsetTop + up : 1e4);
  const free = wx ? 12 : sheet() && high ? 12 : 72, x0 = (wx ? 0 : map.left) + free, x1 = (wx ? innerWidth : map.right) - free;       // the same space left and right (72: the round buttons), so the message stands in the middle
  el.style.maxWidth = `${x1 - x0}px`; el.style.left = `${(x0 + x1) / 2}px`;
  const h = el.offsetHeight, y = [...(here.hidden ? [] : [here.getBoundingClientRect().bottom + 8]), map.top + 12].find((v) => v + h + 4 < end);       // no place under the GPS box: over it
  el.style.top = `${wx ? innerHeight - 74 - h : y ?? Math.max(4, $(".brand").getBoundingClientRect().top + ($(".brand").offsetHeight - h) / 2)}px`;
}
let opened = false;
function tabInView() {                                      // the chosen tab goes to the middle, so its neighbours can be seen
  const row = $("#tabs"), b = row.querySelector(".on");
  row.scrollTo({ left: b.offsetLeft - row.offsetLeft - (row.clientWidth - b.offsetWidth) / 2, behavior: opened ? "smooth" : "instant" }); opened = true;       // at once at the start: the tabs are drawn again then, which would stop a slow move
}

/* The refresh button shows the age of the data. It is on the Weather page and on the map, not in the top bar */
function renderRefresh() {
  for (const b of document.querySelectorAll(".rf")) {
    b.classList.toggle("spin", !!S.busy);
    b.innerHTML = `<svg viewBox="0 0 24 24"><path d="M20 11a8 8 0 1 0-2.3 6.7M20 5v6h-6"/></svg><span>${S.busy ? `Updating${S.part ? ` ${S.part}` : "…"}` : S.when ? `<i>Updated </i>${S.when}` : "Refresh"}</span>`;
  }
}
function renderUpdated() {
  const keys = S.cur === "weather" ? mine() : [S.cur];
  const ts = keys.map(stamp).filter(Boolean).sort((a, b) => new Date(a) - new Date(b));
  const age = ts.length ? (Date.now() - new Date(ts[0])) / HR : 0, clock = { hour: "numeric", minute: "2-digit" };
  renderTabs();
  const when = ts.length ? fmt(ts[0], age > 12 ? { weekday: "short", ...clock } : clock) : "";
  S.when = when; renderRefresh();
  // only what a visitor should know, in plain words; the technical reason stays in S.live[k].errors
  const wx = S.cur === "weather", part = wx ? "weather" : "items", what = wx ? "forecast" : "lift and run status", errs = [];
  const names = (l) => l.map(shortName).join(", "), none = keys.filter((k) => S.live[k] && !S.live[k][part]);
  const old = keys.filter((k) => stamp(k) && Date.now() - new Date(stamp(k)) > 3 * HR);
  if (none.length) errs.push(`No ${what} for ${names(none)} at the moment.`);
  if (old.length && !S.asking) errs.push(`The ${what}${wx && old.length < keys.length ? ` for ${names(old)}` : ""} is ${Math.round(age)} hours old and may have changed.`);
  if (S.bad) errs.push(S.bad); else if (S.lost && !wx) errs.push("The 3D map stopped. Press ↻ to show it again.");
  $("#errors").innerHTML = errs.map((e) => `<div class="err">⚠ ${esc(e)}</div>`).join("");
}

/* the right column (numbers, weather, run list) can be hidden so the map gets the full width.
   On an upright phone it is a sheet that lies over the map; the map itself never moves. It stands at one of three places: "low" (grip
   and numbers), "half", "full"; at half and full the list scrolls. It is low at the start, and again when a run is chosen, so the run can be seen */
const SMALL = matchMedia("(max-width: 700px), (max-height: 500px)"), small = () => SMALL.matches;
const UPRIGHT = matchMedia("(max-width: 700px)"), sheet = () => UPRIGHT.matches;
const listOpen = () => (sheet() ? $("#panel").dataset.at !== "low" : !$("#panel").hidden);
function putSheet(at) {                                     // the places themselves are in style.css; the sheet glides there
  const p = $("#panel");
  p.hidden = false; p.dataset.at = at; p.classList.remove("drag"); p.style.transform = "";
  if (at === "low") { $("#list").scrollTop = 0; p.classList.remove("fr"); }      // low: always the numbers, not the friends
  if (at !== "full") { p.classList.remove("typing"); if (document.activeElement?.matches(BOX)) document.activeElement.blur(); }
  clearTimeout(fitT); if (at === "half" && $("#list").clientHeight > p.offsetHeight * .5) fitT = setTimeout(fitList, 330); else fitList();      // from the top: only after the glide, so no gap shows below
  $("#grip").setAttribute("aria-expanded", at !== "low");
}
/* At half the lower part of the sheet is below the screen. The list must end at the edge of the screen, else its last rows could not be reached */
let fitT = 0;
function fitList(half = $("#panel").dataset.at === "half") {
  const p = $("#panel"), v = window.visualViewport, typing = p.classList.contains("typing");
  const rise = p.classList.contains("fr") ? +p.dataset.up || 0 : p.offsetHeight * .46;
  const below = !sheet() ? 0 : typing && v ? $("#resort").getBoundingClientRect().bottom - v.offsetTop - v.height : half || p.classList.contains("fr") ? rise - $("#offline").offsetHeight : 0;
  p.style.paddingBottom = below > 0 ? `${below}px` : "";
}
/* Search on a phone. The keyboard covers the lower half of the screen, and an iPhone pushes the whole page up if the search box is under it.
   So the sheet glides up together with the keyboard, and the numbers fold away: the box and the results fill the place above the
   keyboard (fitList). Without the keyboard the sheet glides back to where it was */
const BOX = "#q, #friends input";                           // the boxes in the sheet for which this is done
let typedFrom = "half";
function startTyping(q = $("#q")) {
  const p = $("#panel");
  if (sheet() && !p.classList.contains("typing")) {
    typedFrom = p.dataset.at === "full" ? "full" : "half";
    p.classList.add("typing"); putSheet("full");
  }
  if (document.activeElement !== q) q.focus({ preventScroll: true });
}
function stopTyping() {                                     // a little later: a tap on a result must first reach its row
  setTimeout(() => {
    const p = $("#panel"); if (!p.classList.contains("typing") || document.activeElement?.matches(BOX)) return;
    p.classList.remove("typing"); putSheet(typedFrom);
  }, 80);
}
function keyboardMoved() {
  if (!$("#panel").classList.contains("typing")) return;
  if (window.scrollY || window.visualViewport.offsetTop) window.scrollTo(0, 0);      // the iPhone pushed the page up after all
  fitList();
}
function search(text) { S.q = text; $("#qx").hidden = !text; renderList(); $("#list").scrollTop = 0; }
function clearSearch() { $("#q").value = ""; search(""); startTyping(); }
function dragSheet() {                                      // the sheet follows the finger; let go: it glides to the nearest place, or on in the direction of a quick push
  let list = $("#list");                                     // what scrolls in the sheet: the runs, or the friends
  const p = $("#panel"), places = () => {
    const h = p.offsetHeight, low = h - ($("#resort").getBoundingClientRect().bottom - $(".mapwrap").getBoundingClientRect().bottom) - 18;      // 18: see style.css
    const fr = p.classList.contains("fr"), up = +p.dataset.up || 0;       // the friends card: as high as what is in it
    return fr ? { full: up, half: up, low } : { full: 0, half: h * 0.46, low };
  };
  let d = null;
  p.addEventListener("touchstart", (e) => {
    const t = e.touches[0], foot = parseFloat(getComputedStyle(document.body).getPropertyValue("--foot")) || 0;
    if (t.clientY > $("#resort").getBoundingClientRect().bottom - Math.max(20, foot)) { d = null; return; }      // at the bottom edge: the swipe to the phone's home screen, not for the sheet
    list = (p.classList.contains("fr") && $("#people")) || $("#list");
    d = sheet() && e.touches.length === 1 ? { x: t.clientX, y: t.clientY, from: new DOMMatrix(getComputedStyle(p).transform).m42, at: places(), inList: list.contains(e.target), trail: [] } : d;
  }, { passive: true });
  p.addEventListener("touchmove", (e) => {
    if (!d) return;
    const t = e.touches[0], dy = t.clientY - d.y;
    if (!d.on) {
      const scrolls = p.dataset.at !== "low" && d.inList && (dy < 0 ? list.scrollHeight > list.clientHeight + 1 : list.scrollTop > 0);      // the finger moves the list, not the sheet
      if (dy && !scrolls && e.cancelable) e.preventDefault();
      if (Math.hypot(dy, t.clientX - d.x) < 6) return;
      if (scrolls || Math.abs(t.clientX - d.x) > Math.abs(dy)) { d = null; return; }
      d.on = true; d.y = t.clientY; p.classList.add("drag"); clearTimeout(fitT); fitList(false);
    }
    if (e.cancelable) e.preventDefault();
    const want = d.from + t.clientY - d.y;
    d.now = Math.max(d.at.full, Math.min(d.at.low, want));
    p.style.transform = `translateY(${d.now}px)`;
    if (d.inList) list.scrollTop = Math.max(0, -want);      // the sheet is at the top: the same finger goes on to scroll the list
    d.trail = [...d.trail.filter(([, s]) => e.timeStamp - s < 90), [t.clientY, e.timeStamp]];
  }, { passive: false });
  const end = (e) => {
    const on = e.type === "touchend" && d && !d.on && e.target;      // a tap: the sheet must move before the box gets the focus
    if (on && on === $("#qx")) { e.preventDefault(); clearSearch(); }
    else if (on && on === $("#q") && document.activeElement !== on) { e.preventDefault(); startTyping(); }
    else if (on && on.matches("#friends input") && document.activeElement !== on) { e.preventDefault(); startTyping(on); }
    if (d?.on && e.type === "touchcancel") putSheet(p.dataset.at);      // the phone took the finger (home screen, a call): back to where it was
    else if (d?.on) {
      const [a, b] = [d.trail[0], d.trail.at(-1)], v = b[1] > a[1] ? (b[0] - a[0]) / (b[1] - a[1]) : 0;      // px per ms, + = down
      const to = d.now + Math.max(-1, Math.min(1, v)) * 220, at = Object.entries(d.at);
      putSheet(at.reduce((m, q) => (Math.abs(q[1] - to) < Math.abs(m[1] - to) ? q : m))[0]);
    }
    d = null;
  };
  p.addEventListener("touchend", end); p.addEventListener("touchcancel", end);
  $("#grip").onclick = () => showPanel(!listOpen());
  $("#stats").addEventListener("click", () => { if (sheet() && !listOpen()) showPanel(true); });
}
function showPanel(on) {
  if (sheet()) return putSheet(on ? "half" : "low");
  $("#panel").hidden = !on;
  $("#side").innerHTML = on ? "›" : "‹<span>Runs &amp; lifts</span>";
  $("#side").title = (on ? "Hide" : "Show") + " the list (L)";
  $("#side").setAttribute("aria-expanded", on);
  if (!small()) localStorage.setItem("skiprep.panel", on ? "1" : "0");
}

async function show(key, refresh = false) {
  if (key !== "weather" && !mine().includes(key)) { S.states.add(stateOf(key)); S.pass.add(passOf(key)); renderPicks(); }      // from a link or a friend: also shows its state and pass
  S.cur = key; S.sel = null; S.q = ""; S.bad = ""; $("#q").value = ""; $("#qx").hidden = true; showInfo(null);
  localStorage.setItem("skiprep.cur", key); history.replaceState(null, "", address()); globalThis.Report?.alive();
  if (key !== "weather" && M3?.lost() && canReload()) return location.reload();       // the phone took the drawing away, for example while somebody read the weather: a new page has a new map
  renderTabs(); tabInView();
  const wx = key === "weather"; globalThis.Used?.(wx ? "weather" : "map"); if (!wx) globalThis.Used?.(`map_${key}`);
  if (!wx) S.hour = null;
  setCard(wx && cardDue());                                 // decided here only, so it never appears while somebody reads
  $("#weather").hidden = !wx; $("#resort").hidden = wx;
  if (wx) {
    const keys = mine(), files = keys.filter((k) => needFile(k, refresh));
    S.asking++;                                              // until the end: no "hours old" warning now
    renderWeatherTab(); renderUpdated();
    await Promise.all(files.map((k) => loadLive(k, refresh).catch((e) => { if (!S.live[k]?.items) S.live[k] = { errors: { load: e.message } }; }).then(() => wxRow(k))));
    if (files.length && S.cur === "weather") { renderWeatherTab(); renderUpdated(); }
    // each resort is drawn as soon as its answer is here. The ones on the screen are asked first; the others follow when these
    // are done, after 1 second at the latest. Until then their old numbers are pale
    const el = $("#weather"), box = el.getBoundingClientRect(), row = (k) => el.querySelector(`.wxr[data-k="${k}"]`);
    const seen = keys.filter((k) => { const r = row(k)?.getBoundingClientRect(); return r && r.bottom > box.top && r.top < box.bottom; });
    let done = 0;
    const part = () => { if (S.busy) { S.part = `${done}/${keys.length}`; renderRefresh(); } };
    if (refresh && !SERVER) for (const k of keys) row(k)?.classList.add("old");
    part();
    const one = async (k) => { const x = await freshen(k, refresh, mine()).catch(() => false); done++; if (x) wxRow(k); row(k)?.classList.remove("old"); part(); return x; };
    const first = Promise.all(seen.map(one));
    await Promise.race([first, new Promise((r) => setTimeout(r, 1000))]);
    const newer = [await Promise.all(keys.filter((k) => !seen.includes(k)).map(one)), await first].flat();
    S.part = ""; S.asking--;
    if (S.cur === "weather") { if (newer.some(Boolean)) renderWeatherTab(); renderUpdated(); }        // all again: with one scale for all graphs
    mapProgram().catch(() => {});                           // the weather is shown: get ready for the next tab
    return;
  }
  $("#list").innerHTML = '<p class="muted" style="padding:10px">Loading…</p>';
  // the status, the map program and the map file at the same time; the list is shown first
  const lib = mapProgram(), file = mapFile(key), live = needFile(key, refresh) ? loadLive(key, refresh) : null;
  file.catch(() => {}); lib.catch(() => {});                // a failure is reported below
  let bad = "";
  const status = () => { renderStats(key); renderWxLine(key); renderUpdated(); renderList(); };
  if (live) {
    S.asking++;
    if (S.live[key]?.items) status();                       // the saved copy, until the file is here
    try { await live; } catch (e) { bad = S.live[key]?.items ? "" : e.message; }
    S.asking--;
  }
  if (S.cur !== key) return;
  const newer = freshen(key, refresh).then((x) => { if (S.cur === key) { if (x) status(); else renderUpdated(); } return x; });
  status();
  try {
    M3 ||= (await lib).createMap($("#m3d"), { onSelect: (idx) => select(idx.length ? idx : null, false), onDrag: () => { closeMenus(); ME.follow = false; renderMe(); }, onFriend: (n) => Friends.pick(n, false),
      avoid: () => document.querySelectorAll(".mapwrap > :not(#m3d)"), covered: () => (sheet() && $("#panel").dataset.at === "half" ? $("#panel").offsetHeight * .54 : 0) });
    if (!(await M3.load(key, file, items())) || S.cur !== key) return;
    S.drawn = true; globalThis.Report?.alive();
  } catch (e) { console.error(e); globalThis.Report?.error(e); bad = /WebGL/.test(e.message) ? "This browser cannot draw the 3D map now. Close the browser, open it again, then press ↻." : `The map did not load (${e.message}). Check the connection, then press ↻.`; }
  if (S.cur !== key) return;
  if (bad) { S.bad = bad; renderUpdated(); }                // stays until another view or a refresh
  renderList();
  if (ME.watch != null) { ME.first = ME.follow; updateMe(); }
  Friends.draw();
  if (await newer && S.cur === key) { M3?.setItems(items(), onlyTerrain()); renderList(); updateMe(); }
  freshenOthers();
}

/* A phone may take the 3D drawing away to get memory. Most give it back at once, and the map draws itself again. If not after 4 s, the page loads itself again, at most once in 10 minutes and not while somebody types;
 * else it says it, and ↻ loads the page again. In the weather nobody sees the map: show() loads the page again on the way to a resort */
let lostTimer = 0;
const canReload = () => navigator.onLine || !!navigator.serviceWorker?.controller;       // no signal, and nothing saved on this phone: the page would be gone
function mapAgain() {
  try {
    if (!canReload() || /^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName) || Date.now() - sessionStorage.getItem("skiprep.maplost") < 600e3) return false;
    sessionStorage.setItem("skiprep.maplost", Date.now());
  } catch { return false; }                                 // it cannot remember this: it could load again and again
  location.reload(); return true;
}
const lookMap = (wait) => { clearTimeout(lostTimer); lostTimer = setTimeout(() => {
  const lost = !!M3?.lost(); if (document.hidden || lost === !!S.lost) return;
  if (lost && (S.cur === "weather" || mapAgain())) return;
  S.lost = lost; renderUpdated(); if (lost) globalThis.Report?.error("The phone stopped the 3D picture and did not give it back");
}, wait); };
addEventListener("webglcontextlost", () => lookMap(4000), true); addEventListener("webglcontextrestored", () => lookMap(0), true);
document.addEventListener("visibilitychange", () => lookMap(4000));

async function refresh() {
  if (S.lost && S.cur !== "weather") return location.reload();
  if (S.busy) return;
  S.busy = true; renderRefresh();
  const key = S.cur;
  try {
    if (SERVER || key === "weather" || S.bad || !S.live[key]?.items) return await show(key, true);
    const x = await freshen(key, true);                      // a resort: only the numbers change; the chosen run, the search and the map stay
    if (x && S.cur === key) { renderStats(key); renderWxLine(key); M3?.setItems(items(), onlyTerrain()); renderList(); updateMe(); }
    freshenOthers();
  } finally { S.busy = false; S.part = ""; renderUpdated(); }
}

async function start() {
  S.resorts = await getJSON("api/resorts.json");
  const link = new URLSearchParams(location.search), asked = link.get("pass"), go = link.get("go")?.toLowerCase();
  const read = (list, t) => list.map(([k]) => k).filter((k) => t === "all" || t?.toLowerCase().split(",").includes(k));
  const pick = (what, list, first) => {                     // the link first, then what this device kept
    const wish = read(list, link.get(what)); if (wish.length) localStorage.setItem(`skiprep.${what}`, wish.join());
    return new Set([wish, read(list, localStorage.getItem(`skiprep.${what}`)), read(list, first)].find((a) => a.length));
  };
  S.pass = pick("pass", PASSES, "all"); S.states = pick("state", STATES, "co");
  renderPicks(); renderMore();
  for (const what of ["state", "pass"]) $(`#${what}`).addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) tapPick(what, b); });
  document.addEventListener("click", (e) => { if (!e.target.closest(".pick")) openPick(); });
  addEventListener("click", (e) => {                        // an open menu (State, Pass, ⋮): a tap anywhere else only closes it, nothing under the finger is chosen
    if (!menuOpen() || e.target.closest(".pick, #more, #menu")) return;
    e.preventDefault(); e.stopImmediatePropagation(); closeMenus();
  }, true);
  $("#tabs").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) show(b.dataset.k); });
  document.addEventListener("click", (e) => {                // weather details: the next tap anywhere closes them; with a mouse the ×
    if (S.hour && !e.hour && !e.target.closest(".det a, .rf, .swb, #more, #menu") && (S.hour.touch || e.target.closest(".det .x"))) openHour(null);
  });
  document.addEventListener("click", (e) => { if (e.target.closest(".rf")) refresh();
    const b = e.target.closest("#more, #menu button"), open = !$("#menu").hidden;       // the menu closes after any tap
    if (b?.id === "more" && !open) { openMenu(true); return; }
    if (b?.className === "unit") return switchUnit();
    openMenu(false);
    if (b?.className === "up") update(); else if (b && b.className === "add") addToHome(); else if (b?.className === "say") sayProblem(); else if (b?.className === "news") NEWS.show(); else if (b && !(b.id === "more" && open)) share(); });
  $("#info").addEventListener("click", (e) => { if (e.target.closest(".x")) select(null); });
  $("#listSeg").addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    setFilter(b.dataset.f);
  });
  $("#terrain").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) setTerrain(b.dataset.t); });
  $("#only").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b === $("#only").lastElementChild) setTerrain(""); else if (b) openTerrain(); });
  $("#q").addEventListener("input", (e) => search(e.target.value));
  $("#qx").onclick = clearSearch;
  $("#q").addEventListener("keydown", (e) => {
    if (e.key === "Enter" && small()) e.target.blur();      // a phone: the keyboard goes away, the results stay
    else if (e.key === "Enter") { const r = document.querySelector("#list .row"); if (r) select([+r.dataset.i]); }
    if (e.key === "Escape") { e.target.value = ""; search(""); select(null); }
  });
  $("#list").addEventListener("click", (e) => { const r = e.target.closest(".row"); if (r) select([+r.dataset.i]); });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { openMenu(false); const a = $('.pick .ask[aria-expanded="true"]'); if (a) { openPick(); a.focus(); } }
    if (e.target.tagName === "INPUT") return;
    if (S.cur !== "weather") {
      if (e.key === "/") { e.preventDefault(); showPanel(true); $("#q").focus(); }
      if ((e.key === "l" || e.key === "L") && !e.metaKey && !e.ctrlKey) showPanel(!listOpen());
    }
    if (e.key === "r" || e.key === "R") refresh();
    if (e.key === "Escape") select(null);
  });
  $("#side").onclick = () => showPanel(!listOpen());
  dragSheet();
  const firstPanel = () => showPanel(!small() && localStorage.getItem("skiprep.panel") !== "0");
  firstPanel(); SMALL.addEventListener("change", firstPanel); UPRIGHT.addEventListener("change", firstPanel);
  $("#q").addEventListener("focus", () => startTyping()); $("#q").addEventListener("blur", stopTyping);
  for (const e of ["resize", "scroll"]) window.visualViewport?.addEventListener(e, keyboardMoved);
  $("#me").hidden = !(navigator.geolocation && navigator.maxTouchPoints > 0);
  $("#me").onclick = tapMe;
  document.addEventListener("visibilitychange", () => {           // back to the page after a while: newer status
    const t = S.live[S.cur === "weather" ? mine()[0] : S.cur]?.[S.cur === "weather" ? "wx_fetched" : "fetched"];
    if (!document.hidden && t && Date.now() - new Date(t) > 15 * 60e3) refresh();
  });
  const last = localStorage.getItem("skiprep.cur");
  $("#weather").addEventListener("click", tapCard);
  let resizeT = 0;
  window.addEventListener("resize", () => { clearTimeout(resizeT); resizeT = setTimeout(() => { fitList(); if (S.cur === "weather") renderWeatherTab(); }, 150); });
  // what this device saved last time is on the screen at once; newer data follow
  if (!SERVER) await Promise.all(Object.keys(S.resorts).map(async (k) => { const d = await savedLive(k); if (d?.items) { d.wx_fetched ||= d.fetched; S.live[k] = d; } }));
  const first = Object.hasOwn(S.resorts, go ?? "") ? go : !asked && !link.get("state") && last && mine().includes(last) ? last : "weather";       // the link first, then the last page
  Friends.start();
  await show(first === "weather" && Friends.invited() ? mine()[0] : first);       // an invitation needs a map
  loadRest();
  NEWS.start(Friends.sharing() || Friends.invited() || S.cur !== "weather" && $("#panel").classList.contains("fr"));
  initOffline();                                            // after the first view, so that saving does not slow it
}
start();

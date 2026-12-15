/* Ski Prep page. Map per resort:
 *  - 3D drawn map (web/map3d.js): terrain, forest, runs and lifts drawn from data, coloured by live status.
 *    Needs web/gen/<resort>_3d/ (tools/fetch_dem.py + tools/gen_3d.py).
 *  - Topo (fallback for a resort without 3D data): OpenStreetMap run/lift lines on a relief map.
 * Data: api/*.json, from server.py (on this computer) or build_site.py (public page); same paths, same content. */
"use strict";

const TZ = "America/Denver";
const COLORS = { green: "#1fa463", blue: "#1f6fe5", blueblack: "#1f6fe5", black: "#111827", double: "#111827",
                 park: "#f2780c", lift: "#d0213a", hold: "#e5a00d", closed: "#a3acb9", hl: "#ffd400" };
const DIFF_NAME = { green: "Easier", blue: "More difficult", blueblack: "Advanced intermediate", black: "Most difficult",
                    double: "Experts only", park: "Terrain park" };
const DIFF_ORDER = ["green", "blue", "blueblack", "black", "double", "park", null];
const OSM_DIFF = { novice: "green", easy: "green", intermediate: "blue", advanced: "black", expert: "double", freeride: "double", extreme: "double" };
const RANK = { open: 3, hold: 2, expected: 2, closed: 1, unknown: 0 };

const S = {
  resorts: {}, cur: null, geo: {}, live: {},
  sel: null, q: "", filter: "open",
};
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const FMT = {};                                  // one formatter per option set (making one is slow)
const fmt = (t, opt) => (FMT[JSON.stringify(opt)] ||= new Intl.DateTimeFormat("en-US", { timeZone: TZ, ...opt })).format(new Date(t));
const SHORT = { "Arapahoe Basin": "A-Basin", "Copper Mountain": "Copper" };
const shortName = (key) => SHORT[S.resorts[key].name] || S.resorts[key].name;

async function getJSON(url) {
  const r = await fetch(url, { cache: "no-cache" });   // ask for a newer copy each time
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return r.json();
}
async function loadLive(key, refresh = false) {
  S.live[key] = await getJSON(`api/live/${key}.json${refresh ? "?refresh=1" : ""}`);
  return S.live[key];
}
async function loadGeo(key) {
  if (!S.geo[key]) S.geo[key] = await getJSON(`api/geo/${key}.json`);
  return S.geo[key];
}
const items = () => S.live[S.cur]?.items || [];
const curView = () => (S.resorts[S.cur]?.has3d ? "3d" : "topo");
let M3 = null;                                   // the 3D map (web/map3d.js), made when first needed

/* ================= topo view ================= */
const TP = { map: null, group: null, hl: null, svg: null, key: null, info: [] };

function initTopo() {                            // made when first needed
  if (TP.map) return;
  TP.map = L.map("topo", { preferCanvas: false, zoomSnap: 0.25, rotate: true, bearing: 0, touchRotate: true,
                           rotateControl: { closeOnZeroBearing: false, position: "topleft" } });
  TP.map.setView([39.7, -106.0], 9);                       // a view must exist before setBearing
  const relief = L.tileLayer("https://basemap.nationalmap.gov/arcgis/rest/services/USGSShadedReliefOnly/MapServer/tile/{z}/{y}/{x}",
    { maxZoom: 19, maxNativeZoom: 16, opacity: 0.7, className: "relief", attribution: "Relief: USGS The National Map" });
  const usgsTopo = L.tileLayer("https://basemap.nationalmap.gov/arcgis/rest/services/USGSTopo/MapServer/tile/{z}/{y}/{x}",
    { maxZoom: 19, maxNativeZoom: 16, attribution: "USGS The National Map" });
  const otm = L.tileLayer("https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png",
    { maxZoom: 19, maxNativeZoom: 17, attribution: "© OpenTopoMap (CC-BY-SA) © OpenStreetMap contributors" });
  const sat = L.tileLayer("https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/{z}/{y}/{x}",
    { maxZoom: 19, maxNativeZoom: 16, attribution: "Imagery: USGS The National Map" });
  relief.addTo(TP.map);
  L.control.layers({ "Relief": relief, "USGS topo": usgsTopo, "OpenTopoMap": otm, "Satellite": sat }, null, { position: "topright" }).addTo(TP.map);
  // custom panes must live inside the plugin's rotating pane, so they turn with the terrain
  // and stay below popups (popups sit in the non-rotating pane)
  const rp = TP.map.getPane("rotatePane") || TP.map.getPanes().mapPane;
  TP.map.createPane("feat", rp).style.zIndex = 410;
  const hp = TP.map.createPane("hl", rp); hp.style.zIndex = 405; hp.style.pointerEvents = "none";
  TP.svg = L.svg({ pane: "hl" });
  TP.canvas = L.svg({ pane: "feat" });
  TP.group = L.layerGroup().addTo(TP.map);
  TP.hl = L.layerGroup().addTo(TP.map);
  TP.map.on("click", () => { if (S.sel) select(null); });
  TP.map.on("dragstart", () => { ME.follow = false; renderMe(); });
  TP.me = L.layerGroup().addTo(TP.map);
}

function featureInfo(key) {
  const geo = S.geo[key], its = S.live[key]?.items || [];
  const info = geo.map((f) => ({ status: "unknown", diff: OSM_DIFF[f.difficulty] || null, items: [] }));
  its.forEach((it, i) => it.osm.forEach((j) => {
    const fi = info[j]; fi.items.push(i);
    if (RANK[it.status] > RANK[fi.status]) fi.status = it.status;
    if (it.difficulty) fi.diff = it.difficulty;
  }));
  return info;
}

function topoStyle(f, fi) {
  const st = fi.status, open = st === "open", soft = st === "hold" || st === "expected";
  if (f.kind === "lift") {
    if (open) return [{ color: "#fff", weight: 6, opacity: 0.95 }, { color: COLORS.lift, weight: 2.8 }];
    if (soft) return [{ color: COLORS.hold, weight: 3, dashArray: "6 5" }];
    return [{ color: "#6b7385", weight: 1.8, dashArray: "2 6", opacity: 0.8 }];
  }
  const c = COLORS[fi.diff] || "#6b7789";
  if (f.area) {
    if (open) return [{ color: c, weight: 1, opacity: 0.7, fillColor: c, fillOpacity: 0.22, fill: true }];
    return [{ color: COLORS.closed, weight: 0.6, opacity: 0.5, fillColor: COLORS.closed, fillOpacity: 0.07, fill: true }];
  }
  if (open) {
    const s = [{ color: "#fff", weight: 6.5, opacity: 0.9 }, { color: c, weight: 3.4 }];
    if (fi.diff === "double") s.push({ color: "#fff", weight: 1.2, dashArray: "1 9" });
    if (fi.diff === "blueblack") s.push({ color: COLORS.black, weight: 1.5, dashArray: "8 8" });
    return s;
  }
  if (soft) return [{ color: COLORS.hold, weight: 3, dashArray: "6 5" }];
  if (st === "closed") return [{ color: COLORS.closed, weight: 1.6, opacity: 0.85 }];
  return [{ color: COLORS.closed, weight: 1, opacity: 0.4, dashArray: "1 4" }];
}

function drawTopo(key) {
  TP.group.clearLayers(); TP.hl.clearLayers();
  const geo = S.geo[key], info = featureInfo(key);
  TP.info = info;
  const layerOf = (j) => {
    const f = geo[j], st = info[j].status;
    if (f.area) return 0;
    if (f.kind === "lift") return st === "open" ? 5 : 4;
    return { unknown: 1, closed: 1, hold: 2, expected: 2, open: 3 }[st];
  };
  for (const j of geo.map((f, j) => j).sort((a, b) => layerOf(a) - layerOf(b))) {
    const f = geo[j], fi = info[j];
    topoStyle(f, fi).forEach((st, k) => {
      const opt = { ...st, renderer: TP.canvas, pane: "feat", interactive: k === 0, lineCap: "round", lineJoin: "round" };
      const lyr = f.area ? L.polygon(f.lines, opt) : L.polyline(f.lines, opt);
      if (k === 0) {
        lyr.bindTooltip(() => topoTip(j), { sticky: true, className: "tt", direction: "top", offset: [0, -6] });
        lyr.on("click", (e) => { L.DomEvent.stopPropagation(e); select({ osm: j }, false, e.latlng); });
      }
      lyr.addTo(TP.group);
    });
  }
  if (TP.key !== key) {
    TP.key = key;
    // leaflet-rotate turns the map content clockwise by "bearing"; we want compass direction b to face up
    TP.map.setBearing((360 - (S.resorts[key].bearing || 0)) % 360);
    const js = geo.map((f, j) => j).filter((j) => info[j].items.length);
    TP.map.fitBounds(geoBounds(js.length ? js : geo.map((f, j) => j), key), { padding: [20, 20] });
  }
}

function topoTip(j) {
  const f = S.geo[S.cur][j], fi = TP.info[j], it = items();
  const names = fi.items.length ? fi.items.map((i) => it[i].name) : [f.name || "(no name)"];
  return `<b>${esc(names.join(" · "))}</b> &nbsp;<span class="pill ${fi.status}">${fi.status === "unknown" ? "no status" : fi.status}</span>`;
}

function geoBounds(js, key = S.cur) {
  const b = L.latLngBounds([]);
  for (const j of js) for (const line of S.geo[key][j].lines) for (const p of line) b.extend(p);
  return b;
}

function topoHighlight(js) {
  TP.hl.clearLayers();
  for (const j of js) {
    const f = S.geo[S.cur][j];
    const opt = { renderer: TP.svg, pane: "hl", color: COLORS.hl, weight: 15, opacity: 0.6, className: "hlpath", interactive: false, lineCap: "round" };
    (f.area ? L.polygon(f.lines, { ...opt, weight: 5, fillColor: COLORS.hl, fillOpacity: 0.35 }) : L.polyline(f.lines, opt)).addTo(TP.hl);
  }
}

/* ================= selection ================= */
// sel: {item: i} from the list, {items: [i, ...]} from the 3D map, {osm: j} from the topo map
const selIdx = (sel) => (!sel ? [] : sel.item != null ? [sel.item] : sel.items ? sel.items : TP.info[sel.osm]?.items || []);
function select(sel, zoom = true) {
  if (S.cur === "weather") return;
  if (sel && small()) { $("#q").blur(); showPanel(false); }
  S.sel = sel;
  const view = curView(), its = items(), idx = selIdx(sel);
  if (view === "topo") TP.hl.clearLayers();
  renderList();
  showInfo(null);
  if (view === "3d") {
    const drawn = M3.selectItems(idx, zoom);
    if (!sel) return;
    showInfo(popHTML(idx, sel) + (drawn ? "" : `<div class="meta"><i>Not drawn on this map.</i></div>`));
  } else {
    if (!sel) return;
    const js = sel.osm != null ? [sel.osm] : [...new Set(idx.flatMap((i) => its[i].osm))];
    let bounds = null;
    if (js.length) { topoHighlight(js); bounds = geoBounds(js); }
    const html = popHTML(idx, sel);
    if (!bounds) { showInfo(html + `<div class="meta"><i>Not drawn on this map.</i></div>`); return; }
    if (zoom) TP.map.flyToBounds(bounds, { padding: [80, 80], maxZoom: 16, duration: 0.6 });
    showInfo(html);
  }
  document.querySelector(".row.sel")?.scrollIntoView({ block: "nearest" });
}

/* Info about the selected run: a small bar at the bottom of the map, so the map around the run stays visible. */
function showInfo(html) {
  const el = $("#info");
  el.hidden = !html;
  if (html) el.innerHTML = `<button class="x" title="Close (Esc)">×</button>` + html;
}

function popHTML(idx, sel) {
  const its = items();
  if (!idx.length) {
    const name = S.geo[S.cur]?.[sel.osm]?.name || "(no name)";
    return `<div class="pop"><h4>${esc(name)}</h4><div class="meta">No status from the resort for this one.</div></div>`;
  }
  return `<div class="pop">` + idx.map((i, k) => {
    const it = its[i];
    const d = it.kind === "lift" ? (it.type ? esc(it.type) : "Lift") : (DIFF_NAME[it.difficulty] || "Run");
    const extra = [it.area && esc(it.area), it.hours && `Hours ${esc(it.hours)}`, it.night && "Stopped for the night", it.groomed && "Groomed",
                   it.moguls && "Moguls", it.glades && "Glades"].filter(Boolean).join(" · ");
    return `<div class="${k ? "multi" : ""}"><h4>${sym(it)} ${esc(it.name)} <span class="pill ${it.status}">${it.status}</span></h4>` +
           `<div class="meta">${d}${extra ? "<br>" + extra : ""}</div></div>`;
  }).join("") + `</div>`;
}

const sym = (it) => `<i class="sym ${it.kind === "lift" ? "lift" : it.difficulty || "none"}"></i>`;

/* ================= right panel ================= */
function renderStats(key) {
  const d = S.live[key], its = d?.items || [], sm = d?.summary || {};
  const lifts = its.filter((i) => i.kind === "lift"), runs = its.filter((i) => i.kind === "run");
  const open = (a) => a.filter((i) => i.status === "open").length;
  $("#stats").innerHTML = `<div class="stats">
    <div><b>${open(lifts)}<small>/${lifts.length}</small></b><span>lifts open</span></div>
    <div><b>${open(runs)}<small>/${runs.length}</small></b><span>runs open</span></div>
    <div><b>${sm.new_24h_in ?? "–"}"</b><span>new 24 h</span></div>
    <div><b>${sm.base_depth_in ?? "–"}"</b><span>base</span></div></div>` +
    (sm.night ? `<div class="muted" style="font-size:12px;margin:4px 0 0">Lifts are stopped for the night. Open = runs today.</div>` : "");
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
/* temperature colour: blue when very cold, through white-ish, to orange when mild */
function tempCol(t) {
  const stops = [[-10, [76, 110, 245]], [10, [34, 139, 230]], [25, [21, 170, 191]], [35, [148, 216, 45]], [50, [252, 196, 25]], [65, [253, 126, 20]]];
  if (t <= stops[0][0]) return `rgb(${stops[0][1]})`;
  for (let i = 1; i < stops.length; i++) if (t <= stops[i][0]) {
    const [t0, a] = stops[i - 1], [t1, b] = stops[i], k = (t - t0) / (t1 - t0);
    return `rgb(${a.map((v, j) => Math.round(v + (b[j] - v) * k))})`;
  }
  return `rgb(${stops[stops.length - 1][1]})`;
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
  if (!w?.hourly?.length) { el.innerHTML = `<div class="muted">${d?.errors?.weather ? "Weather: " + esc(d.errors.weather) : "Weather loading…"}</div>`; return; }
  if (oldWx(w)) { el.innerHTML = `<div class="wxold">${WX_OLD}</div>`; return; }
  const h = w.hourly[0], t = +new Date(h.t), tot = snowTotal(w, t), txt = h.short || skyWord(h.sky);
  el.innerHTML = `<div class="wxline">${wxIcon(txt, daylight(t + HR / 2, w.lat, w.lon), 34)}
    <div><b style="color:${tempCol(h.temp_f)}">${h.temp_f}°</b> <span class="muted">feels ${h.feel_f ?? h.temp_f}°</span> · ${esc(txt)}<br>
    Wind ${h.wind_mph} mph${h.gust_mph ? `, gusts <span class="g ${gustCls(h.gust_mph)}">${h.gust_mph}</span>` : ""} ·
    ${tot >= 0.1 ? `<b class="sn">${tot.toFixed(1)}"</b> snow next 7 days` : "no snow next 7 days"}</div>
    <button class="go" title="Open the Weather tab">7 days ›</button></div>`;
  el.querySelector(".go").onclick = () => show("weather");
}

function renderList() {
  const its = items(), q = S.q.trim().toLowerCase(), view = curView();
  const drawn3d = view === "3d" ? M3?.itemsOnMap(S.cur) : null, sel = new Set(selIdx(S.sel));
  const onMap = (i) => (drawn3d ? drawn3d.has(i) : its[i].osm.length > 0);
  const shown = its.map((it, i) => ({ it, i }))
    .filter(({ it }) => (q || S.filter === "all" ? true : it.status === "open") && matches(it.name, q));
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
              `<span class="nm">${markQ(it.name, q)}</span>` +
              `${onMap(i) ? "" : '<span class="tag" title="Not drawn on this map">not on map</span>'}` +
              `${showPill ? `<span class="pill ${it.status}">${it.status}</span>` : (it.hours && it.kind === "lift" ? `<span class="tag">${esc(it.hours)}</span>` : "")}</div>`;
    }
  }
  $("#list").innerHTML = html || `<p class="muted" style="padding:10px">${its.length ? "No match." : "Loading…"}</p>`;
}
const matches = (name, q) => !q || q.split(/\s+/).every((w) => name.toLowerCase().includes(w));
function markQ(name, q) {
  let s = esc(name);
  for (const w of (q || "").split(/\s+/).filter(Boolean)) {
    s = s.replace(new RegExp(`(${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})`, "ig"), "<mark>$1</mark>");
  }
  return s;
}

function renderKey() {
  $("#key").innerHTML = `<span><i class="ln green"></i>Easier</span><span><i class="ln blue"></i>More difficult</span>` +
    `<span><i class="ln black"></i>Most difficult</span><span><i class="ln lift"></i>Lift</span>` +
    (curView() === "topo" ? `<span><i class="ln hold"></i>Hold</span>` : "") + `<span><i class="ln closed"></i>Closed</span>` +
    `<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap</a>`;
}

/* ================= weather tab: one graph per resort, all on one time line ================= */
// All parameters share one plot: clouds = grey area, snow = bars, wind = band (steady to gust), temperature = line with dots.
const WX = { H: 136, TOP: 18, BOT: 130 };
const WX_PARTS = [["snow", "Snow", "in per 6 h"], ["temp", "Temperature", "°F"], ["wind", "Wind to gusts", "mph"], ["sky", "Clouds", "%"]];
const wxOn = Object.assign({ snow: true, temp: true, wind: true, sky: true }, JSON.parse(localStorage.getItem("skiprep.wx") || "{}"));
const WX_OLD = "The server still runs old code. In its terminal press Ctrl+C, then run: python3 server.py";
const oldWx = (w) => !!w?.hourly && !w.snow;                // data made by server code from before the 7-day forecast

function renderWeatherTab() {
  const left = $(".wxt")?.scrollLeft || 0;                  // a phone scrolls the graphs sideways: stay there
  const el = $("#weather"), keys = Object.keys(S.resorts);
  const all = keys.map((k) => S.live[k]?.weather).filter((w) => w?.hourly?.length), ws = all.filter((w) => !oldWx(w));
  if (!ws.length) { el.innerHTML = `<h2>Weather</h2><div class="${all.length ? "wxold" : "muted"}">${all.length ? WX_OLD : "Loading…"}</div>`; return; }
  const t0 = Math.min(...ws.map((w) => +new Date(w.hourly[0].t)));
  const t1 = Math.max(...ws.map((w) => +new Date(w.hourly.at(-1).t) + HR));
  // one scale for all resorts, so the rows can be compared
  const temps = ws.flatMap((w) => w.hourly.map((h) => h.temp_f));
  const sc = { t0, t1, tlo: Math.min(...temps) - 4, thi: Math.max(...temps) + 2,
    gmax: Math.max(40, ...ws.flatMap((w) => w.hourly.map((h) => h.gust_mph || h.wind_mph || 0))),
    smax: Math.max(1, ...ws.flatMap((w) => blocks(w, t0).map((b) => b.in))) };
  el.innerHTML = `<div class="wxhead"><h2>Weather</h2>
      <div class="sws">${WX_PARTS.map(([p, n, u]) => `<button class="swb ${p}" data-p="${p}" aria-pressed="${wxOn[p]}"><i></i>${n} <small>${u}</small></button>`).join("")}</div>
      <span class="muted">Snow number = total for that whole 6-hour bar</span></div>
    <div class="wxt"><div class="wxr hd"><div></div><div class="plot"></div></div>
    ${keys.map((k) => `<div class="wxr" data-k="${k}"><div class="inf"></div><div class="plot"></div><div class="det" hidden></div></div>`).join("")}</div>`;
  el.querySelector(".sws").onclick = (e) => {
    const b = e.target.closest(".swb"); if (!b) return;
    wxOn[b.dataset.p] = !wxOn[b.dataset.p];
    localStorage.setItem("skiprep.wx", JSON.stringify(wxOn));
    renderWeatherTab();
    el.querySelector(`.swb[data-p="${b.dataset.p}"]`).focus();
  };
  const hd = el.querySelector(".wxr.hd .plot");
  sc.W = hd.clientWidth; sc.x = (t) => (t - t0) / (t1 - t0) * sc.W;
  hd.innerHTML = axisSVG(sc, ws[0].lat, ws[0].lon);
  for (const k of keys) fillWxRow(el.querySelector(`.wxr[data-k="${k}"]`), k, sc);
  el.querySelector(".wxt").scrollLeft = left;
}

function daySegs(sc) {                                    // local days [start, end) inside the range
  const cuts = [sc.t0];
  for (let t = sc.t0 + HR; t < sc.t1; t += HR) if (localHour(t) === 0) cuts.push(t);
  cuts.push(sc.t1);
  return cuts.slice(0, -1).map((a, i) => [a, cuts[i + 1]]);
}

function axisSVG(sc, lat, lon) {                          // day names, hours, night hours shaded
  const { x, W } = sc;
  let g = "";
  for (let t = sc.t0; t < sc.t1; t += HR) if (!daylight(t + HR / 2, lat, lon)) g += `<rect x="${x(t)}" y="18" width="${x(t + HR) - x(t) + 0.5}" height="16" class="night"/>`;
  for (const [a, b] of daySegs(sc)) {
    const w = x(b) - x(a);
    if (a !== sc.t0) g += `<line x1="${x(a)}" x2="${x(a)}" y1="0" y2="34" stroke="#cfd6e0"/>`;
    if (w >= 46) g += `<text x="${(x(a) + x(b)) / 2}" y="14" text-anchor="middle" class="dn">${fmt(a, { weekday: "short" })} <tspan class="muted">${fmt(a, { day: "numeric" })}</tspan></text>`;
    if (w >= 110) for (let t = a; t < b; t += HR) {
      const hr = localHour(t);
      if (hr === 6 || hr === 12 || hr === 18) g += `<text x="${x(t)}" y="28" text-anchor="middle" class="tk">${hr === 12 ? "noon" : hr === 6 ? "6 AM" : "6 PM"}</text>`;
    }
  }
  return `<svg width="${W}" height="34">${g}</svg>`;
}

function fillWxRow(row, k, sc) {
  const d = S.live[k], w = d?.weather, plot = row.querySelector(".plot"), ok = w?.hourly?.length && !oldWx(w);
  const tot = ok ? snowTotal(w, sc.t0) : 0;
  row.querySelector(".inf").innerHTML = `<button class="rn" title="Open the map">${esc(shortName(k))}</button>` +
    (ok ? `<div title="Total new snow in the whole forecast, at ${w.elev_ft?.toLocaleString() ?? "?"} ft"><b class="sn">${tot.toFixed(1)}"</b> <small class="muted">7 days</small></div>` : "");
  row.querySelector(".rn").onclick = () => show(k);
  if (!ok) {
    plot.innerHTML = `<div class="muted" style="padding:20px">${oldWx(w) ? WX_OLD : d?.errors?.weather ? "No forecast: " + esc(d.errors.weather) : "Loading…"}</div>`;
    return;
  }
  const { x, W } = sc, { H, TOP, BOT } = WX, dx = x(sc.t0 + HR) - x(sc.t0), bl = blocks(w, sc.t0);
  const hs = w.hourly.map((h) => ({ ...h, ms: +new Date(h.t) }));
  hs.forEach((h) => { h.cx = x(h.ms) + dx / 2; });
  const scale = (lo, hi, top = TOP) => (v) => BOT - (v - lo) / (hi - lo) * (BOT - top);
  const yT = scale(sc.tlo, sc.thi), yW = scale(0, sc.gmax), yC = scale(0, 100, 0);
  const yS = scale(0, sc.smax, wxOn.temp || wxOn.wind ? BOT - 0.55 * (BOT - TOP) : TOP);   // bars stay low when lines are on
  const path = (f, pts = hs) => pts.map((h, i) => `${i ? "L" : "M"}${h.cx.toFixed(1)},${f(h).toFixed(1)}`).join("");
  let g = "", labels = [];

  if (wxOn.sky) g += `<path d="${path((h) => yC(h.sky ?? 0))}L${hs.at(-1).cx},${BOT}L${hs[0].cx},${BOT}Z" class="sky"/>`;
  for (const [a] of daySegs(sc).slice(1)) g += `<line x1="${x(a)}" x2="${x(a)}" y1="0" y2="${H}" class="mid"/>`;
  g += `<line x1="0" x2="${W}" y1="${BOT}" y2="${BOT}" class="base"/>`;

  if (wxOn.snow) for (const b of bl) {                     // one bar per block; its number = total for the block
    if (b.in < 0.1) continue;
    const xa = Math.max(0, x(b.a)), xz = Math.min(W, x(b.z)), y = Math.min(BOT - 3, yS(b.in));
    g += `<rect x="${xa + 1}" y="${y}" width="${Math.max(2, xz - xa - 2)}" height="${BOT - y}" rx="2" class="snow"/>`;
    labels.push({ x: (xa + xz) / 2, ys: [y - 4, y - 16], t: `${b.in.toFixed(1)}"`, c: "snow" });
  }
  if (wxOn.wind) {                                         // band: lower edge = steady wind, upper edge = gusts
    const gust = (h) => yW(Math.max(h.gust_mph || 0, h.wind_mph));
    g += `<path d="${path(gust)}${path((h) => yW(h.wind_mph), [...hs].reverse()).replace("M", "L")}Z" class="band"/><path d="${path(gust)}" class="gust"/>`;
    // strongest gust of each day from 25 mph; of two close together (one storm around midnight) only the higher one
    const peaks = daySegs(sc).map(([a, b]) => hs.filter((h) => h.ms >= a && h.ms < b)
      .reduce((p, h) => ((h.gust_mph || 0) > (p?.gust_mph || 0) ? h : p), null)).filter((h) => h?.gust_mph >= 25);
    const kept = [];
    for (const m of peaks.sort((p, q) => q.gust_mph - p.gust_mph)) if (!kept.some((q) => Math.abs(q.cx - m.cx) < 50)) kept.push(m);
    for (const m of kept) labels.push({ x: m.cx, ys: [gust(m) - 5, gust(m) + 14], t: `${m.gust_mph}`, c: "wind" });
  }
  if (wxOn.temp) {
    g += `<path d="${path((h) => yT(h.temp_f))}" class="temp"/>` +
      hs.filter((h) => localHour(h.ms) % 3 === 0).map((h) => `<circle cx="${h.cx.toFixed(1)}" cy="${yT(h.temp_f).toFixed(1)}" r="2.4" class="dot"/>`).join("");
    for (const p of w.periods) {                           // day high above the line, night low below it
      const ph = hs.filter((h) => h.ms >= +new Date(p.start) && h.ms < +new Date(p.end));
      if (ph.length < 6) continue;
      const e = ph.reduce((m, h) => ((p.day ? h.temp_f > m.temp_f : h.temp_f < m.temp_f) ? h : m)), y = yT(e.temp_f);
      labels.unshift({ x: e.cx, ys: p.day ? [y - 7, y + 16] : [y + 16, y - 7], t: `${e.temp_f}°`, c: "temp" });
    }
  }
  // labels: temperature first, then snow and wind; each tries two places and is left out if both are taken (hover has every value)
  const put = [];
  for (const l of labels) {
    const hw = l.t.length * 3.6 + 2, lx = Math.max(hw, Math.min(W - hw, l.x));
    const y = l.ys.find((v) => v > 10 && v < BOT - 1 && !put.some((q) => Math.abs(q.x - lx) < q.hw + hw && Math.abs(q.y - v) < 12));
    if (y == null) continue;
    put.push({ x: lx, y, hw });
    g += `<text x="${lx.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="middle" class="l ${l.c}">${l.t}</text>`;
  }
  plot.innerHTML = `<svg width="${W}" height="${H}" class="wxs">${g}<rect class="blk" visibility="hidden" y="0" height="${BOT}" rx="3"/>
    <line class="cur" visibility="hidden" y1="0" y2="${BOT}"/></svg><div class="tip" hidden></div>`;

  // hover: read one hour; click: weather.gov text for that day or night
  const svg = plot.querySelector("svg"), cur = svg.querySelector(".cur"), tip = plot.querySelector(".tip"), blk = svg.querySelector(".blk");
  const at = (e) => {
    const ms = sc.t0 + (e.clientX - svg.getBoundingClientRect().left) / W * (sc.t1 - sc.t0);
    return hs.find((h) => ms >= h.ms && ms < h.ms + HR);
  };
  const hide = () => { cur.setAttribute("visibility", "hidden"); blk.setAttribute("visibility", "hidden"); tip.hidden = true; };
  svg.addEventListener("mousemove", (e) => {
    const h = at(e);
    if (!h) return hide();
    cur.setAttribute("visibility", "visible"); cur.setAttribute("x1", h.cx); cur.setAttribute("x2", h.cx);
    const b = bl.find((q) => h.ms >= q.a && h.ms < q.z);
    if (b && wxOn.snow) {                                  // show the whole snow block this hour is in
      const xa = Math.max(0, x(b.a));
      blk.setAttribute("x", xa); blk.setAttribute("width", Math.min(W, x(b.z)) - xa); blk.setAttribute("visibility", "visible");
    } else blk.setAttribute("visibility", "hidden");
    tip.innerHTML = `<b>${fmt(h.ms, { weekday: "short", hour: "numeric" })}</b> · ${esc(h.short || skyWord(h.sky))}
      <div><i class="temp"></i>${h.temp_f}°F, feels ${h.feel_f ?? h.temp_f}°</div>
      <div><i class="wind"></i>${h.wind_mph} mph ${h.dir}${h.gust_mph ? `, gusts ${h.gust_mph}` : ""}</div>
      <div><i class="sky"></i>${h.sky != null ? `${h.sky}% clouds` : "no cloud data"}</div>
      ${b ? `<div><i class="snow"></i>${b.in.toFixed(1)}" total, ${hm(b.a)}–${hm(b.z)}</div>` : ""}`;
    tip.hidden = false;
    tip.style.left = `${h.cx + 14 + 200 > W ? h.cx - 14 - 200 : h.cx + 14}px`;
  });
  svg.addEventListener("mouseleave", hide);
  svg.addEventListener("click", (e) => {
    const h = at(e), det = row.querySelector(".det"); if (!h) return;
    const p = w.periods.find((q) => h.ms >= +new Date(q.start) && h.ms < +new Date(q.end));
    if (!p || det.dataset.p === p.name) { det.hidden = true; det.dataset.p = ""; return; }
    det.dataset.p = p.name; det.hidden = false;
    det.innerHTML = `<b>${esc(p.name)}:</b> ${esc(p.detail)} <a href="${w.link}" target="_blank" rel="noopener">weather.gov ↗</a> <button class="x" title="Close">×</button>`;
    det.querySelector(".x").onclick = () => { det.hidden = true; det.dataset.p = ""; };
  });
}

/* ================= my location (phones) =================
   The phone gives a position about once a second. Everything is worked out here in the page; the position is not
   sent anywhere. Button: on and centred -> (map dragged: no longer centred) -> centred again -> off. */
const ME = { watch: null, pos: null, face: null, follow: false, first: false, far: false, note: "", at: 0 };
const DECL = 8;                                  // compasses show magnetic north; in Colorado it lies about 8° east of true north
const OLD_FIX = 30e3;                             // a position older than this (ms) is drawn grey

function tapMe() {
  if (ME.watch == null) {
    Object.assign(ME, { follow: true, first: true, far: false, note: "Looking for GPS…", pos: null });
    ME.watch = navigator.geolocation.watchPosition(gotPos, noPos, { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 });
    ME.timer = setInterval(() => { if (ME.pos) updateMe(); }, 10e3);                                // turn grey when no news comes
    const D = window.DeviceOrientationEvent;                                                      // iPhone asks once for the compass
    if (D?.requestPermission) D.requestPermission().then((r) => { if (r === "granted") addEventListener("deviceorientation", turned); }).catch(() => {});
    loadGeo(S.cur).then(updateMe).catch(() => {});
  } else if (!ME.follow && !ME.far) { ME.follow = true; ME.first = true; updateMe(); }
  else {
    navigator.geolocation.clearWatch(ME.watch); clearInterval(ME.timer); removeEventListener("deviceorientation", turned);
    Object.assign(ME, { watch: null, pos: null, face: null, compass: null, follow: false, note: "" }); updateMe();
  }
  renderMe();
}
function gotPos(p) {
  const c = p.coords;
  ME.pos = { lat: c.latitude, lon: c.longitude, acc: c.accuracy }; ME.at = Date.now();
  if (ME.compass == null && c.speed > 1 && c.heading != null && !Number.isNaN(c.heading)) ME.face = c.heading;    // no compass: the way you move
  updateMe();
}
function noPos(e) {
  if (e.code === 1) { tapOff("Location is blocked. On iPhone: Settings › Privacy &amp; Security › Location Services › Safari Websites › While Using."); return; }
  if (!ME.pos) { ME.note = "No GPS yet. It works best outside."; renderMe(); }
}
function tapOff(note) { ME.follow = true; tapMe(); ME.note = note; renderMe(); setTimeout(() => { if (ME.note === note) { ME.note = ""; renderMe(); } }, 12e3); }
function turned(e) {
  if (e.webkitCompassHeading == null || e.webkitCompassAccuracy < 0) return;
  const h = (e.webkitCompassHeading + DECL) % 360;
  ME.compass = h;
  if (ME.pos && (ME.face == null || Math.abs((h - ME.face + 540) % 360 - 180) > 3)) { ME.face = h; drawMe(); }       // small shakes are left out
}

/* nearest named run or lift (with a resort status): { f, fi, d } with d in metres, 0 inside a glade area */
function nearest(lat, lon) {
  const geo = S.geo[S.cur], info = featureInfo(S.cur), kx = 111320 * Math.cos(lat * Math.PI / 180), ky = 110540;
  let best = null;
  geo.forEach((f, j) => {
    if (!info[j].items.length) return;
    for (const line of f.lines) {
      let d = Infinity, inside = false;
      for (let i = 1; i < line.length; i++) {                // me = (0, 0); a, b = ends of this piece
        const ax = (line[i - 1][1] - lon) * kx, ay = (line[i - 1][0] - lat) * ky, bx = (line[i][1] - lon) * kx, by = (line[i][0] - lat) * ky;
        const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)));
        d = Math.min(d, Math.hypot(ax + t * dx, ay + t * dy));
        if ((ay > 0) !== (by > 0) && 0 < (bx - ax) * -ay / (by - ay) + ax) inside = !inside;
      }
      if (f.area && inside) d = Math.min(d, 5);                // a line closer than 5 m wins from the area around it
      if (!best || d < best.d) best = { fi: info[j], f, d };
    }
  });
  return best;
}

function drawMe() {                                        // the dot on the map that is shown; returns the ground height (m) or null
  const p = ME.pos && { ...ME.pos, face: ME.face, old: Date.now() - ME.at > OLD_FIX };
  TP.me?.clearLayers();
  if (curView() === "3d") return M3?.setHere(p) ?? null;
  if (p && TP.map) {
    const col = p.old ? "#868e96" : "#1a73e8", opt = { pane: "feat", renderer: TP.canvas, interactive: false };
    L.circle([p.lat, p.lon], { ...opt, radius: p.acc, weight: 1, color: col, fillOpacity: 0.15 }).addTo(TP.me);
    L.circleMarker([p.lat, p.lon], { ...opt, radius: 8, weight: 3, color: "#fff", fillColor: col, fillOpacity: 1 }).addTo(TP.me);
  }
  return null;
}
function updateMe() {
  if (S.cur === "weather") return;
  const h = drawMe(), p = ME.pos;
  if (p && S.geo[S.cur]) {
    const n = nearest(p.lat, p.lon), it = n && items()[n.fi.items[0]], old = Date.now() - ME.at > OLD_FIX;
    const gps = old ? `position is ${Math.round((Date.now() - ME.at) / 60e3) || "<1"} min old` : `GPS ±${Math.round(p.acc)} m`;
    const on = n && n.d < 2000;                              // farther than 2 km from every run: not at this resort
    if (!on) ME.note = `You are ${n ? Math.round(n.d / 1609) + " miles" : "far"} from ${esc(shortName(S.cur))}`;
    else ME.note = (n.d <= Math.max(40, p.acc) ? `<b>${esc(it.name)}</b> <span class="pill ${n.fi.status}">${n.fi.status}</span>` : `${Math.round(n.d)} m from <b>${esc(it.name)}</b>`) +
      `<br><small>${h ? Math.round(h * 3.28084).toLocaleString() + " ft · " : ""}${gps}</small>`;
    ME.far = !on;
    if (!on) { ME.follow = false; ME.first = false; }
    else if (ME.follow) {
      if (curView() === "3d") M3.goHere(ME.first);
      else TP.map.setView([p.lat, p.lon], ME.first ? Math.max(TP.map.getZoom(), 16) : TP.map.getZoom());
      ME.first = false;
    }
  }
  renderMe();
}
function renderMe() {
  $("#me").className = ME.watch == null ? "" : ME.follow ? "on follow" : "on";
  $("#here").hidden = !ME.note; $("#here").innerHTML = ME.note;
}

/* ================= use without signal (sw.js keeps the files) ================= */
const SAVED = "skiprep.saved";
function initOffline() {
  if (!("serviceWorker" in navigator) || location.port === "8765") return;       // not while working on the code (server.py)
  const sw = navigator.serviceWorker, known = !!sw.controller; let newer = false;
  sw.register("sw.js").then((r) => document.addEventListener("visibilitychange", () => { if (!document.hidden) r.update().catch(() => {}); }))
    .catch((e) => console.warn("no offline copy:", e));
  // a newer page is saved: show it now when this one was just opened, else when the user leaves it for a moment
  const reload = () => { if (newer && ME.watch == null) location.reload(); };
  sw.addEventListener("controllerchange", () => { newer = known; if (performance.now() < 15e3) reload(); });
  document.addEventListener("visibilitychange", () => { if (document.hidden) reload(); });
  const b = $("#save"), label = () => {
    const t = localStorage.getItem(SAVED);
    b.innerHTML = t ? `✓ Maps saved on this phone <small>${fmt(+t, { month: "short", day: "numeric" })} · tap to update</small>`
      : "⤓ Save all maps on this phone <small>about 17 MB · then they work without signal</small>";
  };
  b.hidden = !(navigator.maxTouchPoints > 0); label();
  b.onclick = async () => {
    b.disabled = true;
    try {
      const c = await caches.open("maps"), urls = ["places.json"];
      for (const [k, r] of Object.entries(S.resorts)) {
        urls.push(`api/geo/${k}.json`);
        if (r.has3d) for (const f of ["meta.json", "height.bin", "trees.bin", "lines.json", "base.json", "cover.png"]) urls.push(`gen/${k}_3d/${f}`);
      }
      let n = 0;
      for (const u of urls) { b.textContent = `Saving… ${Math.round(100 * n++ / urls.length)}%`; await c.add(u); }
      const now = ["api/resorts.json", ...Object.keys(S.resorts).map((k) => `api/live/${k}.json`)];      // status and weather of now
      await (await caches.open("live")).addAll(now);
      navigator.storage?.persist?.();
      localStorage.setItem(SAVED, Date.now()); label();
    } catch (e) { b.textContent = "Not saved: no connection? Tap to try again."; console.warn(e); }
    b.disabled = false;
  };
}

/* ================= view switching ================= */
function renderTabs() {
  const all = [["weather", "Weather"], ...Object.keys(S.resorts).map((k) => [k, shortName(k)])];
  $("#tabs").innerHTML = all.map(([k, n]) => `<button data-k="${k}" class="${S.cur === k ? "on" : ""}">${esc(n)}</button>`).join("");
}

function renderUpdated() {
  const keys = S.cur === "weather" ? Object.keys(S.resorts) : [S.cur];
  const ts = keys.map((k) => S.live[k]?.fetched).filter(Boolean).sort();
  const age = ts.length ? (Date.now() - new Date(ts[0])) / HR : 0, clock = { hour: "numeric", minute: "2-digit" };
  $("#updated").textContent = ts.length ? `Updated ${fmt(ts[0], age > 12 ? { weekday: "short", ...clock } : clock)}` : "Loading…";
  const errs = keys.flatMap((k) => Object.entries(S.live[k]?.errors || {}).map(([p, e]) => `${S.resorts[k].name} ${p}: ${e}`));
  if (age > 3) errs.unshift(`These data are ${Math.round(age)} hours old. Lifts and runs may have changed.`);
  $("#errors").innerHTML = errs.map((e) => `<div class="err">⚠ ${esc(e)}</div>`).join("");
}

function showMapView() {
  const v = curView();
  $("#m3d").style.visibility = v === "3d" ? "visible" : "hidden";
  $("#topo").style.visibility = v === "topo" ? "visible" : "hidden";
  if (v === "topo") TP.map.invalidateSize();
  renderKey();
}

/* the right column (numbers, weather, run list) can be hidden so the map gets the full width. On a phone it is a
   sheet under the map: closed at the start, and closed again when a run is chosen, so the run can be seen */
const SMALL = matchMedia("(max-width: 700px), (max-height: 500px)"), small = () => SMALL.matches;
function showPanel(on) {
  $("#panel").hidden = !on;
  $("#side").innerHTML = small() ? (on ? "▾<span>Hide list</span>" : "▴<span>Runs &amp; lifts</span>") : on ? "›" : "‹<span>Runs &amp; lifts</span>";
  $("#side").title = (on ? "Hide" : "Show") + " the list (L)";
  $("#side").setAttribute("aria-expanded", on);
  if (!small()) localStorage.setItem("skiprep.panel", on ? "1" : "0");
  if (!on) $("#panel").classList.remove("tall");
  if (TP.map) TP.map.invalidateSize();                    // the 3D map follows its own size
}

async function show(key, refresh = false) {
  S.cur = key; S.sel = null; S.q = ""; $("#q").value = ""; showInfo(null);
  localStorage.setItem("skiprep.cur", key);
  renderTabs();
  const wx = key === "weather";
  $("#weather").hidden = !wx; $("#resort").hidden = wx;
  if (wx) {
    renderWeatherTab(); renderUpdated();
    await Promise.all(Object.keys(S.resorts).map((k) =>
      (refresh || !S.live[k]?.items ? loadLive(k, refresh) : Promise.resolve())
        .catch((e) => { S.live[k] = { errors: { load: e.message } }; })
        .then(() => { if (S.cur === "weather") { renderWeatherTab(); renderUpdated(); } })));
    return;
  }
  $("#list").innerHTML = '<p class="muted" style="padding:10px">Loading…</p>';
  try {
    await Promise.all([curView() === "topo" ? loadGeo(key) : null, refresh || !S.live[key]?.items ? loadLive(key, refresh) : null]);
  } catch (e) { $("#errors").innerHTML = `<div class="err">⚠ ${esc(e.message)}</div>`; }
  if (S.cur !== key) return;
  renderStats(key); renderWxLine(key); renderUpdated(); renderList();       // the list first: a map can take a while to load
  // 3D map when its data exist, else the topo map
  if (curView() === "3d") {
    M3 ||= (await import("./map3d.js")).createMap($("#m3d"), {
      onSelect: (idx) => select(idx.length ? { items: idx } : null, false), onDrag: () => { ME.follow = false; renderMe(); } });
    const ok = await M3.load(key, items()).catch((e) => { console.error(e); return false; });
    if (S.cur !== key) return;
    if (!ok) { S.resorts[key].has3d = false; await loadGeo(key); }
  }
  if (curView() === "topo") initTopo();
  showMapView();
  if (curView() === "topo") drawTopo(key);
  renderList();
  if (ME.watch != null) { ME.first = ME.follow; await loadGeo(key); updateMe(); }
}

async function refresh() {
  const b = $("#refresh"), t = b.querySelector("span");
  b.classList.add("spin"); t.textContent = "Updating…";
  try { await show(S.cur, true); } finally { b.classList.remove("spin"); t.textContent = "Refresh"; }
}

async function start() {
  S.resorts = await getJSON("api/resorts.json");
  $("#tabs").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) show(b.dataset.k); });
  $("#refresh").addEventListener("click", refresh);
  $("#info").addEventListener("click", (e) => { if (e.target.closest(".x")) select(null); });
  $("#listSeg").addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    S.filter = b.dataset.f;
    $("#listSeg").querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b));
    renderList();
  });
  $("#listSeg").querySelector('[data-f="open"]').classList.add("on");
  $("#q").addEventListener("input", (e) => { S.q = e.target.value; renderList(); });
  $("#q").addEventListener("keydown", (e) => {
    if (e.key === "Enter") { const r = document.querySelector("#list .row"); if (r) select({ item: +r.dataset.i }); }
    if (e.key === "Escape") { e.target.value = ""; S.q = ""; select(null); }
  });
  $("#list").addEventListener("click", (e) => { const r = e.target.closest(".row"); if (r) select({ item: +r.dataset.i }); });
  document.addEventListener("keydown", (e) => {
    if (e.target.tagName === "INPUT") return;
    if (S.cur !== "weather") {
      if (e.key === "/") { e.preventDefault(); showPanel(true); $("#q").focus(); }
      if ((e.key === "l" || e.key === "L") && !e.metaKey && !e.ctrlKey) showPanel($("#panel").hidden);
    }
    if (e.key === "r" || e.key === "R") refresh();
    if (e.key === "Escape") select(null);
  });
  $("#side").onclick = () => showPanel($("#panel").hidden);
  const firstPanel = () => showPanel(!small() && localStorage.getItem("skiprep.panel") !== "0");
  firstPanel(); SMALL.addEventListener("change", firstPanel);
  $("#q").addEventListener("focus", () => { if (small()) $("#panel").classList.add("tall"); });     // room for the keyboard
  $("#me").hidden = !(navigator.geolocation && navigator.maxTouchPoints > 0);
  $("#me").onclick = tapMe;
  initOffline();
  document.addEventListener("visibilitychange", () => {           // back to the page after a while: newer status
    const t = S.live[S.cur === "weather" ? Object.keys(S.resorts)[0] : S.cur]?.fetched;
    if (!document.hidden && t && Date.now() - new Date(t) > 15 * 60e3) refresh();
  });
  const last = localStorage.getItem("skiprep.cur");
  let resizeT = 0;
  window.addEventListener("resize", () => { clearTimeout(resizeT); resizeT = setTimeout(() => { if (S.cur === "weather") renderWeatherTab(); }, 150); });
  show(last && (last === "weather" || S.resorts[last]) ? last : "weather");
}
start();

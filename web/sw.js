/* Keeps the page usable without signal (only on the public page; build_site.py fills in the two versions).
 *   page   the page's own files and the libraries. One cache per version, saved as a whole, so versions never mix.
 *   maps   terrain, runs, trees: saved when a map is opened, or all at once with the "Save all maps" button.
 *   live   last lift status and weather: the network is asked first; after 4 s without an answer the saved copy is
 *          used (the page shows its age). */
const PAGE = "page-__PAGE__", MAP_VERSION = "__MAPS__", WAIT = 4000;
const U = "https://unpkg.com/", LINES = U + "three@0.160.0/examples/jsm/lines/";
const FILES = ["./", "app.js", "map3d.js", "style.css", "manifest.json", "icon-180.png",
  U + "leaflet@1.9.4/dist/leaflet.css", U + "leaflet@1.9.4/dist/leaflet.js", U + "leaflet-rotate@0.2.8/dist/leaflet-rotate-src.js",
  U + "three@0.160.0/build/three.module.js",
  ...["Line2", "LineMaterial", "LineGeometry", "LineSegments2", "LineSegmentsGeometry"].map((f) => `${LINES}${f}.js`)];

self.addEventListener("install", (e) => e.waitUntil((async () => {
  await (await caches.open(PAGE)).addAll(FILES.map((f) => new Request(f, { cache: "no-cache" })));
  await (await caches.open("live")).add("api/resorts.json");        // the first visit asked for it before this script ran
  await self.skipWaiting();
})()));

self.addEventListener("activate", (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith("page-") && k !== PAGE) await caches.delete(k);
  await self.clients.claim();
})()));

/* After a change of the map data: replace the saved maps one by one; an old map stays until its new copy is here. */
let checking = false;
async function updateMaps() {
  if (checking) return;
  checking = true;
  try {
    const c = await caches.open("maps"), mark = new Request("version");
    const old = await (await c.match(mark))?.text();
    if (old === MAP_VERSION) return;
    if (old) for (const r of await c.keys()) if (r.url !== mark.url) {
      const n = await fetch(r.url, { cache: "no-cache" });
      if (n.ok) await c.put(r.url, n); else if (n.status === 404) await c.delete(r);
    }
    await c.put(mark, new Response(MAP_VERSION));
  } catch { /* no signal: the next visit tries again */ } finally { checking = false; }
}

async function savedFirst(name, req) {
  const c = await caches.open(name), hit = await c.match(req, { ignoreSearch: true, ignoreVary: true });
  if (hit) return hit;
  const r = await fetch(req);
  if (r.ok) await c.put(req.url, r.clone());
  return r;
}

async function newestFirst(req) {
  const c = await caches.open("live"), url = req.url.split("?")[0], old = await c.match(url);
  const net = fetch(req).then(async (r) => { if (r.ok) await c.put(url, r.clone()); return r; });
  if (!old) return net;
  const late = new Promise((r) => setTimeout(r, WAIT));
  return (await Promise.race([net.catch(() => null), late])) || old;
}

self.addEventListener("fetch", (e) => {
  const req = e.request, home = self.registration.scope;
  if (req.method !== "GET") return;
  if (req.mode === "navigate") e.waitUntil(updateMaps());
  if (!req.url.startsWith(home)) {                         // other sites: only the libraries are saved
    if (req.url.startsWith(U)) e.respondWith(savedFirst(PAGE, req));
    return;
  }
  const path = req.url.slice(home.length).split("?")[0];
  if (path.startsWith("api/live/") || path === "api/resorts.json") e.respondWith(newestFirst(req));
  else if (/^(gen\/|api\/geo\/|places\.json)/.test(path)) e.respondWith(savedFirst("maps", req));
  else e.respondWith(savedFirst(PAGE, req));
});

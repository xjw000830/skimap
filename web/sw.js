/* Keeps the page usable without signal (only on the public page; build_site.py fills in versions and the file list).
 *   page-<version>   the page's own files
 *   lib-<version>    the library of the 3D map (three.js)
 *   maps-<version>   the maps of all resorts
 *   live             last lift status and weather: the network is asked first; after 1.5 s without an answer the
 *                    saved copy is used (the page shows its age, and asks for newer data by itself)
 * Page and maps are each saved as a whole, when this script is installed, so versions never mix. */
const PAGE = "page-__PAGE__", MAPS = "maps-__MAPS__", LIB = "lib-0.160.0", RESORTS = ["__RESORTS__"], WAIT = 1500;
const U = "lib/three-0.160.0/";
const FILES = {
  [PAGE]: ["./", "count.js", "app.js", "direct.js", "map3d.js", "style.css", "manifest.json", "icon-180.png"],
  [LIB]: [U + "three.module.min.js", ...["Line2", "LineMaterial", "LineGeometry", "LineSegments2", "LineSegmentsGeometry"].map((f) => `${U}lines/${f}.js`)],
  [MAPS]: ["places.json", ...RESORTS.map((k) => `gen/${k}.bin`)],
};

self.addEventListener("install", (e) => e.waitUntil((async () => {
  for (const [name, files] of Object.entries(FILES)) {
    if (await caches.has(name)) continue;                              // this version is here already
    try { await (await caches.open(name)).addAll(files.map((f) => new Request(f, { cache: "no-cache" }))); }
    catch (err) { await caches.delete(name); throw err; }              // the next visit tries again
  }
  const live = await caches.open("live");                              // the first visit asked for these before this script ran
  await live.addAll(["api/resorts.json", ...RESORTS.map((k) => `api/live/${k}.json`)]);
  await self.skipWaiting();
})()));

self.addEventListener("activate", (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (!FILES[k] && k !== "live") await caches.delete(k);
  await self.clients.claim();
})()));

async function saved(req) {
  for (const name of [PAGE, LIB, MAPS]) {
    const hit = await (await caches.open(name)).match(req, { ignoreSearch: true, ignoreVary: true });
    if (hit) return hit;
  }
  return fetch(req);
}

async function newestFirst(e, wait) {
  const req = e.request;
  const c = await caches.open("live"), url = req.url.split("?")[0], old = await c.match(url);
  const net = fetch(req).then(async (r) => { if (r.ok) await c.put(url, r.clone()); return r; });
  if (!old) return net;
  e.waitUntil(net.catch(() => null));                                  // a late answer is still saved
  const late = new Promise((r) => setTimeout(r, wait));
  return (await Promise.race([net.catch(() => null), late])) || old;
}

self.addEventListener("fetch", (e) => {
  const { method, url } = e.request, home = self.registration.scope;
  if (method !== "GET" || !url.startsWith(home) || /^(now|relay)\//.test(url.slice(home.length))) return;
  // the list of resorts hardly changes: the saved one at once, the new one for the next visit
  e.respondWith(url.startsWith(home + "api/") ? newestFirst(e, url.startsWith(home + "api/resorts.json") ? 0 : WAIT) : saved(e.request));
});

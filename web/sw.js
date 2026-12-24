/* Keeps the page usable without signal (only on the public page; build_site.py fills in versions and the file list).
 *   page-<version>   the page's own files
 *   lib-<version>    the library of the 3D map (three.js)
 *   maps-<version>   the maps of all resorts
 *   live             last lift status and weather: the network is asked first; after 1.5 s without an answer the
 *                    saved copy is used (the page shows its age, and asks for newer data by itself)
 * Page and maps are each saved as a whole, when this script is installed, so versions never mix. For some minutes after a
 * publish, Cloudflare may still send old files: so each file must have the fingerprint that build_site.py wrote here. */
const PAGE = "page-__PAGE__", MAPS = "maps-__MAPS__", LIB = "lib-0.160.0", RESORTS = ["__RESORTS__"], WAIT = 1500;
const SUMS = "__SUMS__", NUMBER = "__NUMBER__";                        // file -> start of its SHA-256; version number in index.html
const U = "lib/three-0.160.0/";
const FILES = {
  [PAGE]: ["./", "report.js", "count.js", "app.js", "direct.js", "track.js", "friends.js", "map3d.js", "style.css", "manifest.json", "icon-180.png",
    "about.js", "slope.js", "about/people.webp", "about/people.json"],
  [LIB]: [U + "three.module.min.js", ...["Line2", "LineMaterial", "LineGeometry", "LineSegments2", "LineSegmentsGeometry"].map((f) => `${U}lines/${f}.js`)],
  [MAPS]: ["places.json", ...RESORTS.map((k) => `gen/${k}.bin`)],
};

async function right(file, r) {                                        // is this the file of this version?
  if (file === "./") return (await r.text()).includes(`content="${NUMBER}"`);        // Cloudflare may add its counting script to the page: no fingerprint
  const sum = new Uint8Array(await crypto.subtle.digest("SHA-256", await r.arrayBuffer()));
  return [...sum.slice(0, 6)].map((b) => b.toString(16).padStart(2, "0")).join("") === SUMS[file];
}
async function save(name, files) {
  const c = await caches.open(name);
  await Promise.all(files.map(async (f) => {
    const r = await fetch(new Request(f, { cache: "no-cache" }));
    if (!r.ok || !(await right(f, r.clone()))) throw new Error(`${f}: not the file of this version (yet)`);
    await c.put(f, r);
  }));
}

/* Cloudflare can send the old sw.js once more after the new one: a saved newer version must stay */
const parts = (v) => v.split(".").map((n) => parseInt(n) || 0);
async function newerIsSaved() {
  for (const k of await caches.keys()) {
    const v = k.startsWith("page-") && (await (await (await caches.open(k)).match("./"))?.text())?.match(/name="version" content="([^"]*)"/)?.[1];
    if (!v) continue;
    const [a, b] = parts(v), [c, d] = parts(NUMBER);
    if (a > c || (a === c && b > d)) return true;
  }
  return false;
}

self.addEventListener("install", (e) => e.waitUntil((async () => {
  if (await newerIsSaved()) throw new Error(`${NUMBER} is older than the saved version`);
  for (const [name, files] of Object.entries(FILES)) {
    if (await caches.has(name)) continue;                              // this version is here already
    try { await save(name, files); }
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

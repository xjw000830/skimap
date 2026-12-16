/* Old address: takes the place of the sw.js that kept the page on the phone. It deletes the saved copy, removes itself and
 * loads the open pages again, so that they get index.html, which goes to the new address. */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) await caches.delete(k);
  await self.clients.claim();
  const pages = await self.clients.matchAll({ type: "window" });
  await self.registration.unregister();
  for (const p of pages) p.navigate(p.url).catch(() => {});
})()));

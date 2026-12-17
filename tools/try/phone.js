/* Makes the page in a frame of the test page (index.html here) a phone of its own: its own memory, a position from the fake skier, no
 * signal, a locked screen, and the "share" button that sends a chat message to the other phone. Never part of the public page. */
(() => {
  const ME = new URLSearchParams(location.search).get("phone");
  // its own memory: both phones have the same address, so each name gets the letter of the phone
  for (const f of ["getItem", "setItem", "removeItem"]) { const old = Storage.prototype[f]; Storage.prototype[f] = function (k, ...v) { return old.call(this, `try${ME}.${k}`, ...v); }; }
  Object.defineProperty(navigator, "maxTouchPoints", { get: () => 5 });
  const mm = window.matchMedia.bind(window); window.matchMedia = (q) => (q === "(pointer: coarse)" ? { matches: true } : mm(q));
  const put = history.replaceState.bind(history); history.replaceState = (s, t, u) => { const x = new URL(u, location.href); x.searchParams.set("phone", ME); put(s, t, x); };      // a reload stays this phone
  navigator.share = async ({ url }) => { const x = new URL(url); x.searchParams.delete("phone"); parent.postMessage({ from: ME, url: x.href }, location.origin); };

  let now = { blocked: false, offline: false, locked: false, pos: null }, n = 0; const watchers = new Map();
  const real = window.fetch.bind(window);
  window.fetch = (u, o) => (now.offline && String(u) === "group" ? Promise.reject(new TypeError("no signal")) : real(u, o));
  Object.defineProperty(document, "hidden", { get: () => now.locked });
  const tell = ([ok, bad]) => (now.blocked ? bad?.({ code: 1 }) : now.pos && !now.locked && ok({ timestamp: Date.now(), coords: { latitude: now.pos.lat, longitude: now.pos.lon, accuracy: now.pos.acc, speed: now.pos.v, heading: now.pos.h } }));
  Object.defineProperty(navigator, "geolocation", { value: {
    watchPosition(ok, bad) { watchers.set(++n, [ok, bad]); const id = n; setTimeout(() => watchers.has(id) && tell([ok, bad]), 300); return id; },
    clearWatch(id) { watchers.delete(id); },
  } });
  async function look() {
    const was = now;
    try { now = await (await real("try", { method: "POST", body: JSON.stringify({ do: "where", phone: ME }) })).json(); } catch { return; }
    if (was.locked !== now.locked) document.dispatchEvent(new Event("visibilitychange"));
    for (const w of [...watchers.values()]) tell(w);
  }
  look(); setInterval(look, 2000);
  addEventListener("message", async (e) => { if (e.origin === location.origin && e.data === "look") { await look(); dispatchEvent(new Event("online")); } });       // something changed: do not wait 20 s
})();

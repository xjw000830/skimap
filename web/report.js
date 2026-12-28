/* Problems on the phones of visitors, told to our own server (worker.js, "report"; README.md, "Reports of problems"). Two kinds:
 *   errors   sent by itself when something breaks: the message, the place in our code, the version, the kind of phone, the open part of the page
 *   a note   one sentence that somebody writes under "⋮ › Report a problem" (app.js)
 * Never a name, a position, a group code or a number of the device. clean() takes out what could be private; the server does it once more. */
globalThis.Report = (() => {
  const clean = (t) => String(t ?? "").replace(/\S+@\S+/g, "…").replace(/\b[a-z][\w.+-]*:\/\/\S+/gi, (u) => /([\w-]+\.js)\b/.exec(u)?.[1] || "(address)")
    .replace(/"[^]*"|"[^]*$/, "“…”").replace(/'([^']*)'/g, (all, x, i, t) => (/^[\w.#$ -]{0,30}$/.test(x) || /\(evaluating $/.test(t.slice(0, i)) && /^[\w.#$ ()[\]?!=&|+-]{0,60}$/.test(x) ? all : "‘…’"))      // text in quotes can be saved data: all from the first " to the last goes
    .replace(/-?\d+\.\d{3,}/g, "#").replace(/\d[\d\s-]{3,}\d/g, "#").replace(/\b[0-9a-f]{12,}\b/gi, "#").replace(/[\u0000-\u001f\s]+/g, " ").trim().slice(0, 200);
  if (typeof document === "undefined") return { clean };                // the server uses only this

  const KEY = "skiprep.oops", MOST = 5, on = !/^(localhost|127\.|\[)/.test(location.hostname) && !navigator.webdriver;
  const UA = navigator.userAgent, num = (re) => re.exec(UA)?.[1] || "", phone = /iPhone|iPad|Android/.exec(UA)?.[0] || (/Macintosh/.test(UA) ? (navigator.maxTouchPoints > 1 ? "iPad" : "Mac") : /Windows|Linux/.exec(UA)?.[0] || "Other");
  const home = navigator.standalone === true || matchMedia("(display-mode: standalone)").matches;
  const browser = home ? ["Home Screen app", num(/OS (\d+)_/) || num(/Chrome\/(\d+)/)] : [["SamsungBrowser", "Samsung"], ["EdgA?", "Edge"], ["EdgiOS", "Edge"], ["CriOS", "Chrome"], ["FxiOS", "Firefox"], ["Firefox", "Firefox"], ["Chrome", "Chrome"], ["Version", "Safari"]].map(([k, n]) => [n, num(new RegExp(`${k}/(\\d+)`))]).find(([, v]) => v) || ["Other", ""];
  const device = `${phone}, ${browser.join(" ").trim()}`, version = document.querySelector("meta[name=version]")?.content || "";
  const part = () => { try { return S.cur || "start"; } catch { return "start"; } };      // S: app.js
  const post = (body) => fetch("report", { method: "POST", body: JSON.stringify(body), keepalive: true, signal: AbortSignal.timeout?.(10e3) });

  /* The same error once a day from each device, at most 5 a day. No signal: it waits on the device until the page is opened or looked at again */
  const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Denver" }), read = () => { const o = JSON.parse(localStorage.getItem(KEY) || "null"); return { day: today(), seen: o?.day === today() ? o.seen : [], wait: o?.wait || [] }; }, save = (o) => localStorage.setItem(KEY, JSON.stringify(o));
  let busy = false;
  async function send() {
    if (busy || !on) return; busy = true;
    try {
      const o = read(); if (o.wait.length && (await post({ errors: o.wait })).ok) { const now = read(); now.wait = now.wait.slice(o.wait.length); save(now); }
    } catch { /* later; a report must never disturb the page */ }
    busy = false;
  }
  const SKIP = /^(AbortError|NotAllowedError|TimeoutError)|Failed to fetch|Load failed|NetworkError|network connection|timed? ?out|cancell?ed|ResizeObserver|^Script error|connection was lost|Internet connection|importing a module script|dynamically imported module|creating WebGL context|\bruntime\.sendMessage|contentScript/i;      // no signal, a browser without 3D (the page says it), or an add-on of the browser
  function error(e, place = "") {                                       // e: an error, or words
    try {
      const text = e?.name && e.name !== "Error" ? `${e.name}: ${e.message}` : e?.message ?? String(e), what = clean(text);
      if (!what || SKIP.test(what) || !navigator.onLine && /: 5\d\d$/.test(what)) return;
      const from = String(e?.stack || ""); if (/-extension:\/\/|webkit-masked-url/.test(from) || /\w:\/\//.test(from) && !from.includes(location.hostname)) return;               // an add-on of the browser: no line of it is ours
      const at = place || /([\w-]+\.js)[^\s:)]*:(\d+)/.exec(e?.stack || "")?.slice(1).join(":") || "", id = `${what} ${at}`, o = read();
      if (o.seen.includes(id) || o.seen.length >= MOST) return;
      o.seen.push(id); o.wait = [...o.wait, { what, place: at, part: part(), version, device }].slice(-10); save(o); send();
    } catch { /* same */ }
  }
  addEventListener("error", (e) => { if (e.message) error(e.error || e.message, e.filename ? `${e.filename.split(/[?#]/)[0].split("/").pop() || "index.html"}:${e.lineno}` : ""); });
  addEventListener("unhandledrejection", (e) => error(e.reason));
  /* A phone with too little memory closes the page without an error. "alive" is there only while the page is on the screen; still there at the start: it was closed that way (tested in the
   * simulator: a killed page is told, somebody who closes Safari is not). The mark is new every 5 s, at each change of the resort and when a map is there ("no map yet": it stopped before). It says what was going on, in few steps, so that equal ones stay one line. Only phones: a computer copies the mark into a second tab */
  const long = () => { const m = (Date.now() - performance.timeOrigin) / 60e3; return m < 1 ? "in the first minute" : m < 10 ? "after some minutes" : m < 60 ? "after 10 minutes or more" : "after an hour or more"; };
  const doing = () => { try { return `“${part()}” was open${S.drawn || part() === "weather" ? "" : ", no map yet"}${ME.watch != null ? ", position on" : ""}${Friends.sharing() ? ", in a group" : ""}, ${long()}`; } catch { return `“${part()}” was open`; } };       // ME: app.js
  const ALIVE = "skiprep.alive", alive = () => { try { if (document.hidden) sessionStorage.removeItem(ALIVE); else sessionStorage.setItem(ALIVE, doing()); } catch { /* no storage */ } };
  try { const was = sessionStorage.getItem(ALIVE); if (was && /iPhone|iPad|Android/.test(phone)) error(`The page stopped by itself while ${was}`, "memory?"); } catch { /* same */ }
  alive(); setInterval(alive, 5e3); addEventListener("pagehide", () => { try { sessionStorage.removeItem(ALIVE); } catch { /* same */ } }); addEventListener("pageshow", alive);
  document.addEventListener("visibilitychange", () => { alive(); send(); }); addEventListener("online", send); send();

  const note = async (text) => { const r = await post({ note: text, part: part(), version, device }); if (!r.ok) throw new Error(r.status); return (await r.json()).saved; };      // false: the test page keeps nothing
  return { clean, error, note, alive, about: () => ({ version, device, part: part() }) };
})();

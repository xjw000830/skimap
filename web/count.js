/* Counts visits and which parts of the page are used, without names: nothing of this is shown on the page (README.md, "Visitor numbers").
 * The device itself remembers when it was counted last, and sends only yes/no marks, such as "first time today".
 * The server (worker.js) adds 1 for each yes. No name, no id of the device, no position. */
globalThis.Used = () => {};                                            // Used("stake"): this part was used now
(() => {
  if (location.hostname !== "whereweskiing.com" || navigator.webdriver) return;
  const KEY = "skiprep.count", PAUSE = 30 * 60e3;                      // back after less than 30 minutes = the same visit
  const sw = navigator.serviceWorker, app = navigator.standalone === true || matchMedia("(display-mode: standalone)").matches;
  const read = () => JSON.parse(localStorage.getItem(KEY) || "null"), save = (o) => localStorage.setItem(KEY, JSON.stringify(o));
  try {                                                                // before app.js: was this device here before? (an icon on the home screen: yes, in the browser)
    if (!read()) save({ fresh: !app && !sw?.controller && !Object.keys(localStorage).some((k) => k.startsWith("skiprep.") && k !== "skiprep.news") });      // news.js ran just before this and leaves its mark on new devices too
  } catch { return; }                                                  // the browser saves nothing: it would be "new" each time
  const send = (marks) => fetch("/count", { method: "POST", body: JSON.stringify(marks), keepalive: true }).then((r) => r.ok, () => false);   // no signal: the next visit counts

  let busy = false;
  async function visit() {
    if (document.hidden || busy) return;
    busy = true;
    try {
      const old = read() || {}, now = Date.now();
      if (Math.abs(now - (old.time || 0)) >= PAUSE) {
        const day = new Date(now).toLocaleDateString("en-CA", { timeZone: "America/Denver" }), mon = new Date(day + "T12:00Z");
        mon.setUTCDate(mon.getUTCDate() - (mon.getUTCDay() + 6) % 7);
        const week = mon.toISOString().slice(0, 10);                    // its Monday
        if (await send({ visit: true, day: old.day !== day, week: old.week !== week, ever: !old.day, fresh: !old.day && !!old.fresh,
          back: !!old.day && old.day !== day && !old.back, app_day: app && old.app !== day, app_week: app && old.appWeek !== week, app_ever: app && !old.app }))
          save({ ...old, time: now, day, week, back: old.back || (!!old.day && old.day !== day), ...(app && { app: day, appWeek: week }) });
      }
      if (read()?.day && !read().saved && sw && await Promise.race([sw.ready, new Promise((r) => setTimeout(r, 60e3))])   // sw.js starts only when every file is saved
        && await send({ saved: true })) save({ ...read(), saved: true });
    } catch { /* counting must never disturb the page */ }
    busy = false;
  }
  /* What is used: at most once a day for each part (1 = first time today, 2 = also this week, 3 = also ever). Sent in one go when the page goes away */
  const USED = "skiprep.used", today = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Denver" }), seen = new Set();
  const monday = (day) => { const d = new Date(day + "T12:00Z"); d.setUTCDate(d.getUTCDate() - (d.getUTCDay() + 6) % 7); return d.toISOString().slice(0, 10); };
  const uses = () => { const u = JSON.parse(localStorage.getItem(USED) || "null") || {}, day = today(); return u.day === day ? u : { day, now: {}, last: u.last || {} }; }, keep = (u) => localStorage.setItem(USED, JSON.stringify(u));
  globalThis.Used = (what) => {
    try {
      const day = today(); if (seen.has(day + what)) return; seen.add(day + what);
      const u = uses(), last = u.last[what]; if (last === day) return;
      u.now[what] = !last ? 3 : monday(last) !== monday(day) ? 2 : 1; keep(u);
    } catch { /* counting must never disturb the page */ }
  };
  async function tell() {
    try {
      const u = uses(), now = u.now, before = { ...u.last }; if (!document.hidden || !Object.keys(now).length) return;
      for (const what in now) u.last[what] = u.day; u.now = {}; keep(u);      // first noted, then sent: the phone may stop the page before the answer
      if (await send({ used: now })) return;
      const v = uses(); if (v.day !== u.day) return;                      // no signal: again when the page goes away the next time today
      for (const what in now) { if (before[what]) v.last[what] = before[what]; else delete v.last[what]; } v.now = { ...now, ...v.now }; keep(v);
    } catch { /* same */ }
  }
  document.addEventListener("visibilitychange", tell);
  visit(); document.addEventListener("visibilitychange", visit);
})();

/* Counts visits, without names: nothing of this is shown on the page (README.md, "Visitor numbers").
 * The device itself remembers when it was counted last, and sends only yes/no marks, such as "first time today".
 * The server (worker.js) adds 1 for each yes. No name, no id of the device, no position. */
(() => {
  if (location.hostname !== "whereweskiing.com" || navigator.webdriver) return;
  const KEY = "skiprep.count", PAUSE = 30 * 60e3;                      // back after less than 30 minutes = the same visit
  const sw = navigator.serviceWorker, app = navigator.standalone === true || matchMedia("(display-mode: standalone)").matches;
  const read = () => JSON.parse(localStorage.getItem(KEY) || "null"), save = (o) => localStorage.setItem(KEY, JSON.stringify(o));
  try {                                                                // before app.js: was this device here before? (an icon on the home screen: yes, in the browser)
    if (!read()) save({ fresh: !app && !sw?.controller && !Object.keys(localStorage).some((k) => k.startsWith("skiprep.")) });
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
  visit(); document.addEventListener("visibilitychange", visit);
})();

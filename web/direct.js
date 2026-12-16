/* Live data straight from the source, so that the page does not depend on when api/live/*.json was made.
 *   weather: weather.gov, all resorts          lifts and runs: mtnpowder.com (Winter Park, A-Basin, Steamboat)
 *   (&t = number of this 5 minutes: the feed's network keeps copies, and a copy first asked for by a program has no
 *   permission for web pages; with an own address the copy is made for us)
 * Eldora's and Copper's servers do not answer other web pages. Where the small server worker.js runs (Cloudflare), it
 * passes their data on at relay/<resort>; elsewhere their status comes only from api/live.
 * The same rules as in sources.py: a change there must be made here too (tools/check_direct.mjs compares the two).
 * newest(d) returns a copy of the answer d (api/live/<resort>.json) with newer parts. A part that fails stays as it was. */
"use strict";
const Direct = (() => {
  async function json(url) {
    const r = await fetch(url, { signal: AbortSignal.timeout(12e3), cache: "no-cache" });
    if (!r.ok) throw new Error(`${url}: ${r.status}`);
    return r.json();
  }
  const num = (x) => (x == null || x === "" || isNaN(x) ? null : +x);

  /* ---------- lifts and runs ---------- */
  function word(s) {
    s = (s || "").toLowerCase();
    return s.includes("open") ? "open" : /hold|delay/.test(s) ? "hold" : /expect|anticip|schedul/.test(s) ? "expected" : "closed";
  }
  // Each feed -> { now: new status of each lift and run, by kind, area and name; summary }
  const key = (kind, area, name) => [kind, (area || "").trim(), name.trim()].join("|");
  function mtnpowder(feed) {
    const now = new Map(), day = new Intl.DateTimeFormat("en-US", { timeZone: "America/Denver", weekday: "long" }).format(new Date());
    for (const a of feed.MountainAreas || []) {
      for (const l of a.Lifts || []) {
        const st = word(l.StatusEnglish || l.Status), h = l.Hours?.[day];
        const night = (st === "closed" || st === "expected") && l.StatusId === 0;      // green dot: only stopped for the night
        now.set(key("lift", a.Name, l.Name), { status: night ? "open" : st, night: night || undefined, hours: h?.Open ? `${h.Open} – ${h.Close}` : null });
      }
      for (const t of a.Trails || []) now.set(key("run", a.Name, t.Name), { status: word(t.StatusEnglish || t.Status), groomed: t.Grooming === "Yes", moguls: t.Moguls === "Yes" });
    }
    const snow = (f) => ["SummitArea", "MidMountainArea", "BaseArea"].map((a) => num(feed.SnowReport?.[a]?.[f])).find((v) => v != null) ?? null;
    return { now, summary: { new_24h_in: snow("Last24HoursIn"), base_depth_in: snow("BaseIn") } };
  }
  function powdr({ lifts, trails, snow }) {
    const now = new Map(), winter = (x) => x.season == null || x.season === "winter" || x.season === "all";
    for (const l of lifts) if (winter(l)) now.set(key("lift", l.sector?.name, l.name), { status: word(l.status), hours: l.hours || null });
    for (const t of trails) if (winter(t) && t.include !== false && [undefined, null, "alpine_trail", "terrain_park", "terrain_park_trail"].includes(t.type))
      now.set(key("run", t.sector?.name, t.name), { status: word(t.status), groomed: !["not_groomed", "", null, undefined].includes(t.groom_status) });
    const last = snow.reduce((a, b) => (!a || (b.date || "") >= (a.date || "") ? b : a), null);
    return { now, summary: last ? { new_24h_in: num(last.computed?.["24_hour"]), base_depth_in: num(last.base_depth) } : null };
  }
  function applyStatus(d, { now, summary }) {          // new status for the lifts and runs that we know
    let known = 0;
    const items = d.items.map((it) => { const n = now.get(key(it.kind, it.area, it.name)); known += !!n; return n ? { ...it, ...n } : it; });
    if (known < items.length * 0.9) throw new Error("the list of lifts and runs has changed");     // wait for the next build
    return { items, summary: { ...(summary || d.summary), night: items.some((x) => x.night) } };
  }
  let relay = true;                                    // false: there is no small server here
  const status = (d) => (d.feed
    ? json(`https://mtnpowder.com/feed?resortId=${d.feed}&t=${Math.floor(Date.now() / 3e5)}`).then(mtnpowder)
    : json(`relay/${d.key}`).then(powdr, (e) => { if (/: 404$/.test(e.message)) relay = false; throw e; }));

  /* ---------- weather ---------- */
  const HOUR = 36e5, hourOf = (iso) => Math.floor(Date.parse(iso) / HOUR) * HOUR;
  const hoursIn = (dur) => { const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?)?/.exec(dur); return m ? (+m[1] || 0) * 24 + (+m[2] || 0) : 1; };
  function series(values = []) {                       // (start/duration, value) -> value of each hour
    const out = new Map();
    for (const v of values) {
      if (v.value == null) continue;
      const [start, dur] = v.validTime.split("/"), t0 = hourOf(start);
      for (let k = 0; k < Math.max(1, hoursIn(dur)); k++) out.set(t0 + k * HOUR, v.value);
    }
    return out;
  }
  async function weather(w) {
    const [daily, hourly, grid] = (await Promise.all(["/forecast", "/forecast/hourly", ""].map((p) => json(w.grid + p)))).map((x) => x.properties);
    const g = (k) => series(grid[k]?.values), f = (c) => Math.round(c * 9 / 5 + 32), mph = (k) => Math.round(k * 0.621371), now = hourOf(new Date().toISOString());
    const temp = g("temperature"), feel = g("apparentTemperature"), wind = g("windSpeed"), gust = g("windGust"), sky = g("skyCover"), dir = g("windDirection");
    const short = new Map(hourly.periods.map((p) => [hourOf(p.startTime), p.shortForecast]));
    return { ...w, elev_ft: daily.elevation?.value ? Math.round(daily.elevation.value * 3.28084) : null,
      periods: daily.periods.map((p) => ({ name: p.name, start: p.startTime, end: p.endTime, day: p.isDaytime, detail: p.detailedForecast })),
      hourly: [...temp.keys()].sort((a, b) => a - b).filter((t) => t >= now).map((t) => ({ t: new Date(t).toISOString(), temp_f: f(temp.get(t)),
        feel_f: feel.has(t) ? f(feel.get(t)) : null, wind_mph: mph(wind.get(t) ?? 0), gust_mph: gust.has(t) ? mph(gust.get(t)) : null,
        dir: dir.has(t) ? ["N", "NE", "E", "SE", "S", "SW", "W", "NW"][Math.round(dir.get(t) / 45) % 8] : "",
        sky: sky.has(t) ? Math.round(sky.get(t)) : null, short: short.get(t) ?? null })),
      snow: (grid.snowfallAmount?.values || []).map((v) => { const [t, dur] = v.validTime.split("/"); return { t, h: Math.max(1, hoursIn(dur)), in: Math.round((v.value || 0) / 2.54) / 10 }; })
        .filter((x) => hourOf(x.t) + HOUR * x.h > now) };
  }

  async function newest(d) {
    const out = { ...d, errors: { ...d.errors } }, stamp = new Date().toISOString();
    await Promise.all([
      (d.feed || relay) && d.items && status(d).then((x) => {
        Object.assign(out, applyStatus(d, x), { fetched: stamp }); for (const k of ["status", "items_stale_from", "summary_stale_from"]) delete out.errors[k]; }),
      d.weather?.grid && weather(d.weather).then((w) => { out.weather = w; out.wx_fetched = stamp; for (const k of ["weather", "weather_stale_from"]) delete out.errors[k]; }),
    ].map((p) => p && p.catch((e) => console.warn("no direct data:", e.message))));
    return out;
  }
  return { newest };
})();

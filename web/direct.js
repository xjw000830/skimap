/* Newer data than api/live/*.json, which is as old as the last publish. Two ways:
 *   1. our small server (worker.js) at now/<resort>: it asks the sources with this same program and keeps the answer for 2 minutes
 *      The page asks for the resort on the screen first (small, so fast with a weak signal), then once for all others together
 *      (now/<resort>,<resort>,...), then alone for those that were not ready.
 *   2. when that fails: the browser asks the sources itself, as follows.
 *   weather: weather.gov, all resorts          lifts and runs: mtnpowder.com (Winter Park, A-Basin, Steamboat, Deer Valley, Solitude) and the
 *   public project "Ski Run Scraper" (Vail, Beaver Creek, Breckenridge, Keystone, Crested Butte, Park City, Telluride)
 *   (&t = number of this 5 minutes: the feed's network keeps copies, and a copy first asked for by a program has no
 *   permission for web pages; with an own address the copy is made for us; worker.js has another one, "s...")
 * The servers of Eldora, Copper, Aspen Snowmass, Loveland, Snowbird, Alta, Brighton, Snowbasin, Powder Mountain and Sundance do not answer other web pages. Where the small server worker.js runs (Cloudflare), it
 * passes their data on at relay/<resort>; elsewhere their status comes only from api/live.
 * The same rules as in sources.py: a change there must be made here too (tools/check_direct.mjs compares the two).
 * newest(d) gives a copy of the answer d (api/live/<resort>.json) with newer parts. A part that fails stays as it was. */
"use strict";
const Direct = (() => {
  async function json(url) {
    const r = await fetch(url, { signal: AbortSignal.timeout(12e3), cache: "no-cache" });
    if (!r.ok) throw new Error(`${url}: ${r.status}`);
    return url.endsWith(".ndjson") ? r.text() : r.json();
  }
  const num = (x) => (x == null || x === "" || isNaN(x) ? null : +x);

  const MONTHS = "JanFebMarAprMayJunJulAugSepOctNovDec";
  /* when the resort made its snow report (snow_at): Colorado time -> ISO; null when it does not say. (month: "Dec", "December" or 12) */
  function at(y, month, d, h, min, sec = 0, half = "") {
    const mo = isNaN(month) ? MONTHS.indexOf(String(month).slice(0, 3)) / 3 : month - 1, hour = half ? h % 12 + (half === "P" ? 12 : 0) : +h;
    const t = new Date(Date.UTC(+y, mo, +d, hour + 7, +min, +sec)); if (isNaN(t)) return null;
    if (+new Intl.DateTimeFormat("en-US", { timeZone: "America/Denver", hour: "numeric", hourCycle: "h23" }).format(t) % 24 !== hour) t.setTime(+t - 36e5);       // summer time
    return t.toISOString();
  }

  /* ---------- lifts and runs ---------- */
  function word(s) {
    s = (s || "").toLowerCase();
    return s.includes("open") ? "open" : /hold|delay/.test(s) ? "hold" : /expect|anticip|schedul/.test(s) ? "expected" : "closed";
  }
  const SIGN = { amp: "&", quot: '"', apos: "'", nbsp: " ", lt: "<", gt: ">", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", ndash: "–", mdash: "—", hellip: "…", deg: "°" };
  const letters = (s) => s.replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (m, d, x, w) => (w ? SIGN[w] ?? m : String.fromCodePoint(d ? +d : parseInt(x, 16))));
  function noteOf(words) {                             // the resort's own words, when they say more than the status; see note_of in sources.py
    const s = letters((words || "").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
    return /^(open|closed|scheduled|expected|anticipated|(on )?hold|delayed)?\W*$/i.test(s) ? undefined : s;
  }
  /* opening hours in the resort's words ("9 am - 3:45 pm ", "9A-4P", "09:00 – 16:00"): is it now outside them? See _span and _off in sources.py */
  function off(hours) {
    const t = [...(hours || "").toLowerCase().matchAll(/(\d{1,2})(?::(\d\d))?\s*([ap])?/g)].map(([, h, m, half]) => `${String(half ? h % 12 + (half === "p" ? 12 : 0) : +h).padStart(2, "0")}:${m || "00"}`);
    const [t0, t1] = t.length > 1 && t[0] < t[1] ? t : ["08:30", "16:00"], clock = new Intl.DateTimeFormat("en-GB", { timeZone: "America/Denver", hour: "2-digit", minute: "2-digit" }).format(new Date());
    return !(t0 <= clock && clock < t1);
  }
  const lift = (st, hours, night, note) => ({ status: night ? "open" : st, night: night || undefined, hours: hours || null, note: noteOf(note) });
  const between = (a, b) => (a && b ? `${a} – ${b}` : null);
  // Each feed -> { now: new status of each lift and run, by kind, area and name; summary }
  const key = (kind, area, name) => [kind, (area || "").trim(), name.trim()].join("|");
  const zoned = (s) => { const t = new Date(String(s || "").replace(/([+-]\d\d)(\d\d)$/, "$1:$2")); return isNaN(t) ? null : t.toISOString(); };       // "2026-12-23T06:17:42-0700": Safari wants "-07:00"
  function mtnpowder(feed) {
    const now = new Map(), day = new Intl.DateTimeFormat("en-US", { timeZone: "America/Denver", weekday: "long" }).format(new Date());
    for (const a of feed.MountainAreas || []) {
      for (const l of a.Lifts || []) {
        const st = word(l.StatusEnglish || l.Status), h = l.Hours?.[day];
        const night = (st === "closed" || st === "expected") && l.StatusId === 0;      // green dot: only stopped for the night
        now.set(key("lift", a.Name, l.Name), { status: night ? "open" : st, night: night || undefined, hours: h?.Open ? `${h.Open} – ${h.Close}` : null, note: noteOf(l.Status) });
      }
      for (const t of a.Trails || []) now.set(key("run", a.Name, t.Name), { status: word(t.StatusEnglish || t.Status), groomed: t.Grooming === "Yes", moguls: t.Moguls === "Yes", note: noteOf(t.Status) });
    }
    const snow = (f) => ["SummitArea", "MidMountainArea", "BaseArea"].map((a) => num(feed.SnowReport?.[a]?.[f])).find((v) => v != null) ?? null;
    return { now, summary: { new_24h_in: snow("Last24HoursIn"), base_depth_in: snow("BaseIn"), snow_at: zoned(feed.SnowReport?.LastUpdate) } };
  }
  function powdr({ lifts, trails, snow }) {
    const now = new Map(), winter = (x) => x.season == null || x.season === "winter" || x.season === "all";
    for (const l of lifts) if (winter(l)) now.set(key("lift", l.sector?.name, l.name), lift(word(l.status), (l.hours || "").trim(), word(l.status) === "expected" && off(l.hours), l.notes));
    for (const t of trails) if (winter(t) && t.include !== false && [undefined, null, "alpine_trail", "terrain_park", "terrain_park_trail"].includes(t.type))
      now.set(key("run", t.sector?.name, t.name), { status: word(t.status), groomed: !["not_groomed", "", null, undefined].includes(t.groom_status), note: noteOf(t.notes) });
    const last = snow.reduce((a, b) => (!a || (b.date || "") >= (a.date || "") ? b : a), null);
    return { now, summary: last ? { new_24h_in: num(last.computed?.["24_hour"]), base_depth_in: num(last.base_depth), snow_at: at(...(/^(\d+)-(\d+)-(\d+) (\d+):(\d+):(\d+)/.exec(last.date || "") || []).slice(1)) } : null };
  }
  function epicSnow(r) {                               // "Updated December 15, 2026 at 5:33 AM MST": one report a day
    const m = /(\w{3})\w* (\d+), (\d{4}) at (\d+):(\d+) ([AP])M/.exec(r.lastUpdated);
    return { new_24h_in: num(r.snowfall["24hour_inches"]), base_depth_in: num(r.baseDepth?.inches), snow_at: m ? at(m[3], m[1], m[2], m[4], m[5], 0, m[6]) : zoned(r.lastUpdated) };      // Telluride: an ISO time
  }
  /* Telluride writes "Closed" for each lift when it stops in the afternoon. From 3 PM to 9:30 AM: the lifts that ran on that ski day; see telluride_ran in
     sources.py. The list of all looks of a day is long, so only its lines just before 1 PM are read */
  async function ranThatDay(get) {
    const part = (t, o) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Denver", ...o }).format(t), clock = part(new Date(), { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
    if (clock >= "09:30" && clock < "15:00") return new Set();
    const day = part(Date.now() - 10 * 36e5, { year: "numeric", month: "2-digit", day: "2-digit" }), s = await get(`https://raw.githubusercontent.com/jacobschulman/ski-run-scraper/main/data/telluride/lifts/${day}.ndjson`);
    const end = s.search(new RegExp(`"localTime":"${day} (1[3-9]|2)`)), last = new Map();
    for (const x of s.slice(0, end < 0 ? s.length : s.lastIndexOf("\n", end) + 1).trimEnd().split("\n").slice(-60)) { const l = JSON.parse(x); last.set(l.name.trim(), word(l.status)); }
    return new Set([...last.keys()].filter((k) => last.get(k) === "open"));
  }
  function epic(feed, snow, ran) {
    const now = new Map(), clock = new Intl.DateTimeFormat("en-GB", { timeZone: "America/Denver", hour: "2-digit", minute: "2-digit" }).format(new Date());
    for (const a of feed.GroomingAreas) {
      for (const l of a.Lifts) {
        const st = word(l.Status), night = st === "expected" && !((l.OpenTime || "08:30") <= clock && clock < (l.CloseTime || "16:00")) || st === "closed" && ran.has(l.Name.trim());   // runs on the next ski day, or ran on this one
        now.set(key("lift", a.Name, l.Name), { status: night ? "open" : st, night: night || undefined, hours: l.OpenTime && l.CloseTime ? `${l.OpenTime} – ${l.CloseTime}` : null });
      }
      for (const t of a.Trails) now.set(key("run", a.Name, t.Name), { status: t.IsOpen ? "open" : "closed", groomed: !!t.IsGroomed });
    }
    return { now, summary: { ...snow, as_of: feed.Date.replace(/\.\d+/, "") } };
  }
  function loveland({ page, when }) {                        // for each lift a heading "Lift 2 - OPEN", then a table of its runs
    const now = new Map(), s = page.replace(/\s+/g, " ");
    const text = (h) => letters(h.replace(/<[^>]+>/g, "")).trim();
    const parts = (h, tag) => [...h.matchAll(new RegExp(`<${tag}[^>]*>(.*?)</${tag}>`, "g"))].map((m) => m[1]);
    for (const [, head, body] of s.matchAll(/<h2 id="tablepress-\d+-name"[^>]*>(.*?)<\/h2>.*?<tbody[^>]*>(.*?)<\/tbody>/g)) {
      const m = /^(.*?)\s*[-–—]\s*(\w[\w ]*)$/.exec(text(head)); let area = "";
      if (!m) continue;
      for (const c of parts(body, "tr").map((r) => parts(r, "td"))) {
        const name = c.length > 4 ? text(c[2]) : ""; if (!name) continue;
        area ||= text(c[4]);
        const id = key("run", text(c[4]), name), n = { status: c[1].includes("icon_open") ? "open" : "closed", groomed: c[3].includes("grooming") };
        if (!now.has(id) || (n.status === "open" && now.get(id).status !== "open")) now.set(id, n);
      }
      const name = /[a-z]/.test(m[1]) ? m[1] : m[1].toLowerCase().replace(/(^|[^a-z])[a-z]/g, (x) => x.toUpperCase());
      now.set(key("lift", area, name), { status: word(m[2]), hours: null });
    }
    const w = /(\d+):(\d\d) ([AP])M REPORT\W+(?:#8211;\s*)?(\w+) (\d+),? (\d{4})/.exec(when || "");
    const snow = /<table id="tablepress-1".*?<tbody[^>]*>.*?<td[^>]*>.*?<\/td>\s*<td[^>]*>(.*?)<\/td>/.exec(s);
    return { now, summary: { new_24h_in: snow ? num(text(snow[1]).replace(/["”″]+$/, "")) : null, base_depth_in: null, snow_at: w ? at(w[6], w[4], w[5], w[1], w[2], 0, w[3]) : null } };
  }
  function aspen({ mountains }) {                      // Aspen Snowmass: [{ label, lifts, runs, snow }], one for each mountain
    const now = new Map(), clock = new Intl.DateTimeFormat("en-GB", { timeZone: "America/Denver", hour: "2-digit", minute: "2-digit" }).format(new Date()), all = [];
    for (const { label, lifts, runs, snow } of mountains) {
      const full = (a) => (label ? `${label}: ${a}` : a), busy = new Set();       // busy: areas with open runs
      for (const a of runs.areas) if (a.name !== "Uphill Routes") for (const t of a.trails) {
        const id = key("run", full(a.name), t.name.trim().replace(/^(.*?)\s*\((Lower|Middle|Upper|West|East)\)$/, "$2 $1")), old = now.get(id);
        if (!old) now.set(id, { status: "closed", groomed: false });
        if (t.isOpen) { busy.add(a.name); now.set(id, { status: "open", groomed: !!(old?.groomed || t.isGroomed) }); }
      }
      const mine = lifts.liftStatuses.map((l) => {
        const h = /^(\d+):(\d\d) ([AP])M - (\d+):(\d\d) ([AP])M$/.exec(l.hoursOfOperation || ""), at = (i) => `${String(h[i] % 12 + (h[i + 2] === "P" ? 12 : 0)).padStart(2, "0")}:${h[i + 1]}`;
        const [t0, t1] = h ? [at(1), at(4)] : ["09:00", "16:00"];
        return { id: key("lift", full(l.area), l.liftName), area: l.area, status: word(l.status), hours: h ? `${t0} – ${t1}` : null, off: !(t0 <= clock && clock < t1) };
      });
      if (mine.every((l) => l.status === "closed" && l.off)) {                    // Highlands at night, see sources.py
        const ran = mine.filter((l) => busy.has(l.area));
        if (ran.length === snow.lifts.openCount) for (const l of ran) l.status = "open";
      }
      for (const l of mine) now.set(l.id, { status: l.status, night: (l.off && l.status === "open") || undefined, hours: l.hours });
      all.push(snow);
    }
    const most = (f) => all.map((s) => num(s[f]?.inches)).reduce((a, b) => (a == null || b > a ? b : a), null);
    const top = most("snow24Hours"), when = all.filter((s) => num(s.snow24Hours?.inches) === top)       // the time of the mountain with that number
      .map((s) => { const m = /(\d+):(\d\d) ([AP])M (\w+) (\d+), (\d{4})/.exec(s.lastUpdated || ""); return m && at(m[6], m[4], m[5], m[1], m[2], 0, m[3]); }).filter(Boolean).sort().at(-1) || null;
    return { now, summary: { new_24h_in: top, base_depth_in: most("snowBase"), snow_at: when } };
  }
  function alta({ lifts, snow: c }) {                  // for each lift its runs; a run below two lifts belongs to the first one
    const now = new Map(), first = new Map();
    for (const l of lifts) {
      const hours = between(l.opening_at, l.closing_at), night = !l.open && off(hours) && l.runs.some((r) => r.groomed);       // see sources.py
      now.set(key("lift", l.name, l.name), lift(l.open ? "open" : "closed", hours, night, l.notes));
      for (const r of l.runs) {
        const n = r.name.trim(), id = first.get(n) || key("run", l.name, n);
        if (!first.has(n)) { first.set(n, id); now.set(id, { status: "closed", groomed: !!r.groomed, note: noteOf(r.notes) }); }
        if (r.open || (night && r.groomed)) now.get(id).status = "open";
      }
    }
    return { now, summary: { new_24h_in: num(c?.last24), base_depth_in: num(c?.base_depth), snow_at: at(...(/^(\d+)-(\d+)-(\d+) (\d+):(\d+):(\d+)/.exec(c?.dated_at || "") || []).slice(1)) } };
  }
  function brighton(d) {
    const now = new Map();
    for (const a of d.facilities.areas.area) {
      for (const l of a.lifts?.lift || []) { const st = word(l.status), hours = between(l.openTime, l.closeTime); now.set(key("lift", a.name, l.name), lift(st, hours, st === "expected" && off(hours), l.comment)); }
      for (const t of [...(a.trails?.trail || []), ...(a.freestyleTerrain?.parks?.park || [])]) now.set(key("run", a.name, t.name), { status: word(t.status), groomed: !!t.groomed, note: noteOf(t.comment) });
    }
    const w = d.currentConditions.resortLocations.location[0];
    return { now, summary: { new_24h_in: num(w.snow24Hours?.inches), base_depth_in: num(w.base?.inches), snow_at: zoned(d.commentsUpdated) } };
  }
  function snowbasin({ page }) {                       // one table of lifts, then a table of runs for each area
    const now = new Map(), s = page.replace(/\s+/g, " "), text = (h) => letters(h.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
    for (const part of s.split('<h3 class="accordion__heading">').slice(1)) {
      const area = text(/^<a[^>]*>(.*?)<span/.exec(part)?.[1] || "");
      for (const [, row] of part.matchAll(/<tr[^>]*>(.*?)<\/tr>/g)) {
        const c = [...row.matchAll(/<td[^>]*>(.*?)<\/td>/g)].map((m) => m[1]); if (c.length !== 4) continue;
        if (area === "Lifts") { const st = word(text(c[2])), hours = text(c[3]); now.set(key("lift", area, text(c[0])), lift(st, hours, st === "open" && off(hours))); }
        else if (area !== "Access Gates") now.set(key("run", area, text(c[0])), { status: word(text(c[1])), groomed: (c[2] + c[3]).includes("mc__icon-groomed") });
      }
    }
    const number = (w) => num(new RegExp(`mc__num-sm">([\\d.]+)(?:(?!mc__num-sm).)*?mc__h4">${w}`).exec(s)?.[1]);
    const m = /Last Updated: (\w{3})\w* (\d+) (\d+):(\d\d) ([AP])M/.exec(s), y = new Date().getFullYear();       // without the year: the newest one that is not in the future
    const when = m && [y, y - 1].map((z) => at(z, m[1], m[2], m[3], m[4], 0, m[5])).find((t) => t && t.slice(0, 10) <= new Date().toISOString().slice(0, 10));
    return { now, summary: { new_24h_in: number("24 hours"), base_depth_in: number("Base"), snow_at: when || null } };
  }
  function powdermountain({ sectors, snow: w }) {      // "FORECAST" = open on this or the next ski day
    const now = new Map(), say = { FORECAST: "expected", OPEN: "open", DELAYED: "hold" };
    for (const a of sectors) for (const x of [...(a.lifts || []), ...(a.trails || [])]) {
      if (x.trailType === "GATE") continue;
      const t = x.openingTimesTh?.[0], hours = between(t?.beginTime, t?.endTime), st = say[x.openingStatus] || word(x.openingStatus), night = st === "expected" && off(hours), g = x.groomingStatus || "";
      now.set(x.type === "SKI_LIFT" ? key("lift", a.name, x.name) : key("run", a.name, x.name),
        x.type === "SKI_LIFT" ? lift(st, hours, night) : { status: night ? "open" : st, groomed: g.includes("GROOMED") && !g.includes("NOT") });
    }
    return { now, summary: { new_24h_in: num(w.freshSnowFallDepth24H?.countryValue), base_depth_in: num(w.snowTotalDepth?.countryValue), snow_at: zoned(w.lastModified) } };
  }
  function sundance({ page }) {                        // tables of lifts, trails (with a row for each area) and terrain parks; see sources.py
    const now = new Map(), s = page.replace(/\s+/g, " "), text = (h) => letters(h.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim(); let area = "";
    const day = new Intl.DateTimeFormat("en-US", { timeZone: "America/Denver", weekday: "short" }).format(new Date());
    for (const [, row] of s.matchAll(/<tr[^>]*>(.*?)<\/tr>/g)) {
      if (row.includes("rowgroup")) area = text(row);
      const kind = /data-status="(lift-status|grooming|terrain-parks)\./.exec(row)?.[1], c = [...row.matchAll(/<td[^>]*>(.*?)<\/td>/g)].map((m) => text(m[1])); if (!kind || / Gate \d$/.test(c[0])) continue;
      const st = word(c[1]);
      if (kind === "lift-status") {                    // "Daily: 9:00am - 4:30pm, Mon/Wed/Fri/Sat: 4:30pm - 9:00pm" -> the hours of today
        const all = [...c[2].matchAll(/([^,:]+): (\d+:\d\d[ap]m) [-–] (\d+:\d\d[ap]m)/g)], today = all.filter((p) => p[1].includes("Daily") || p[1].includes(day)), own = today.length ? today : all.slice(0, 1);
        const hours = between(own[0]?.[2], own.at(-1)?.[3]); now.set(key("lift", "Lifts", c[0]), lift(st, hours, st === "open" && off(hours)));
      } else now.set(kind === "grooming" ? key("run", area, c[0]) : key("run", "Terrain Parks", `${c[0]} Park`), { status: st, groomed: false });
    }
    const number = (k) => num(new RegExp(`data-lookup="snow-weather\\.${k}_snow">([\\d.]+)<`).exec(s)?.[1]);
    return { now, summary: { new_24h_in: number("24hr"), base_depth_in: number("base"), snow_at: null } };
  }
  function monarch({ page }) {                        // a table of lifts, then a table of trails for each area; see sources.py
    const now = new Map(), s = page.replace(/\s+/g, " "), text = (h) => letters(h.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim(); let area = "";
    for (const [, head, row] of s.matchAll(/<h\d[^>]*>(.*?)<\/h\d>|<tr[^>]*>(.*?)<\/tr>/g)) {
      if (head) area = text(head) || area; if (!row) continue;
      const c = Object.fromEntries([...row.matchAll(/<td[^>]*data-label="([^"]+)"[^>]*>(.*?)<\/td>/g)].map((m) => [m[1], m[2]]));
      if (c["Lift Name"]) now.set(key("lift", "Lifts", text(c["Lift Name"])), { status: word(text(c.Status)), hours: null });
      else if (c.Trail) { const [name, more] = text(c.Trail).split(" ("); now.set(key("run", area.replace(/ Terrain$/, ""), name), { status: word(text(c.Status)), groomed: c.Groomed.includes("<svg"), note: noteOf((more || "").replace(/[ )]+$/, "")) }); }
    }
    const t = s.slice(s.lastIndexOf("<thead", s.indexOf("Overnight")), s.indexOf("Season total")), cells = (k) => [...t.matchAll(new RegExp(`<${k}[^>]*>(.*?)</${k}>`, "g"))].map((m) => text(m[1]));
    const names = cells("td"), snow = cells("th"), number = (k) => num(snow[names.indexOf(k)]?.replace(/["”″]+$/, "")), w = /Last Updated: (\w+) (\d+), (\d{4}) - (\d+):(\d\d) ([AP])M/.exec(s);
    return { now, summary: { new_24h_in: number("24 hours"), base_depth_in: number("Base"), snow_at: w ? at(w[3], w[1], w[2], w[4], w[5], 0, w[6]) : null } };
  }
  const READ = { loveland, snowmass: aspen, aspen, alta, brighton, snowbasin, powdermountain, sundance, monarch };   // the others at relay/: powdr
  function applyStatus(d, { now, summary }) {          // new status for the lifts and runs that we know
    let known = 0;
    const items = d.items.map((it) => { const n = now.get(key(it.kind, it.area, it.name)); known += !!n; return n ? { ...it, ...n } : it; });
    if (known < items.length * 0.9) throw new Error("the list of lifts and runs has changed");     // wait for the next build
    return { items, summary: { ...(summary || d.summary), night: items.some((x) => x.night) } };
  }
  let relay = true;                                    // false: there is no small server here
  const status = (d, get, ask) => (typeof d.feed === "number"
    ? get(`https://mtnpowder.com/feed?resortId=${d.feed}&t=${ask ? "" : "s"}${Math.floor(Date.now() / 3e5)}`).then(mtnpowder)
    : d.feed ? Promise.all([...["terrain", "snow"].map((x) => get(`https://raw.githubusercontent.com/jacobschulman/ski-run-scraper/main/data/${d.feed}/${x}/latest.json`)
        .then(x === "snow" ? epicSnow : null).catch((e) => { if (x === "snow") return d.summary; throw e; })),      // no snow report: the one we have
        d.feed === "telluride" ? ranThatDay(get).catch(() => new Set()) : new Set()]).then(([t, snow, ran]) => epic(t, snow, ran))
    : get(`relay/${d.key}`).then(READ[d.key] || powdr, (e) => { if (/: 404$/.test(e.message)) relay = false; throw e; }));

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
  async function weather(w, get) {
    const [daily, hourly, grid] = (await Promise.all(["/forecast", "/forecast/hourly", ""].map((p) => get(w.grid + p)))).map((x) => x.properties);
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

  /* ---------- both together ---------- */
  const FIELDS = ["status", "night", "hours", "groomed", "moguls", "note"], pick = (x) => Object.fromEntries(FIELDS.map((k) => [k, x[k]]));
  let server = true;                                   // false: our small server is not there
  let many = null;                                     // the last answer for several resorts; good for one minute
  function together(key, all, get) {                   // -> the part of this resort, or undefined
    if (all.length < 2) return undefined;
    if (!many || Date.now() - many.t > 60e3 || !all.every((k) => many.all.includes(k))) {
      many = { t: Date.now(), all, p: get(`now/${all}`).catch(() => ({})) };         // failed: each one alone
    }
    return many.p.then((x) => x[key]);
  }
  async function newest(d, { get = json, ask = true, all = [] } = {}) {      // ask: use now/<resort> first (worker.js itself does not); all: the resorts to ask for together, with this one
    const out = { ...d, errors: { ...d.errors } };
    const gotStatus = (x, t) => { Object.assign(out, applyStatus(d, x), { fetched: t }); delete out.errors.status; };
    const gotWeather = (w, t) => { Object.assign(out, { weather: w, wx_fetched: t }); delete out.errors.weather; };
    const warn = (e) => console.warn("no direct data:", e.message), fresh = (t) => Date.now() - new Date(t) < 10 * 60e3;
    let n = null;
    if (ask && server) try {
      n = await together(d.key, all, get) || await get(`now/${d.key}`);
      if (n.items && d.items) gotStatus({ now: new Map(n.items.map((x) => [key(x.kind, x.area, x.name), pick(x)])), summary: n.summary }, n.fetched);
      if (n.weather && d.weather) gotWeather(n.weather, n.wx_fetched);
    } catch (e) { if (/: 404$/.test(e.message)) server = false; warn(e); }
    const stamp = new Date().toISOString();
    await Promise.all([
      (d.feed || relay) && d.items && !(n && fresh(out.fetched)) && status(d, get, ask).then((x) => gotStatus(x, stamp)),
      d.weather?.grid && !(n && fresh(out.wx_fetched)) && weather(d.weather, get).then((w) => gotWeather(w, stamp)),
    ].map((p) => p && p.catch(warn)));
    return out;
  }
  /* what now/<resort> sends: only the parts that are newer than in d, and of the lifts and runs only what changes */
  async function news(d, get) {
    const n = await newest(d, { get, ask: false }), out = {};
    if (n.fetched !== d.fetched) Object.assign(out, { fetched: n.fetched, summary: n.summary, items: n.items.map((x) => ({ kind: x.kind, area: x.area, name: x.name, ...pick(x) })) });
    if (n.wx_fetched !== d.wx_fetched) Object.assign(out, { wx_fetched: n.wx_fetched, weather: n.weather });
    return out;
  }
  return { newest, news };
})();
globalThis.Direct = Direct;                            // for worker.js

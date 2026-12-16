/* Compare web/direct.js (with worker.js for Eldora, Copper and Loveland) with sources.py: both read the sources now and must give the same answer.
 *   python3 build_site.py /tmp/site && node tools/check_direct.mjs /tmp/site */
import fs from "fs"; import vm from "vm";
const dir = process.argv[2], here = new URL("..", import.meta.url).pathname;
const relay = (await import(here + "worker.js")).default, web = globalThis.fetch;
globalThis.fetch = (u, o) => (String(u).startsWith("relay/") ? relay.fetch(new Request("https://x.test/" + u)) : web(u, o));
const Direct = vm.runInThisContext(fs.readFileSync(here + "web/direct.js", "utf8") + "; Direct");
const near = (a, b, d) => a === b || (a != null && b != null && Math.abs(a - b) <= d);
for (const f of fs.readdirSync(dir + "/api/live")) {
  const d = JSON.parse(fs.readFileSync(`${dir}/api/live/${f}`)), blank = { ...d, items: d.items.map((x) => ({ ...x, status: "?", ...(x.kind === "lift" ? { hours: "?" } : {}) })), summary: {}, weather: { ...d.weather, hourly: [], periods: [], snow: [], elev_ft: 0 } };
  const n = await Direct.newest(blank), bad = [];
  d.items.forEach((x, i) => { for (const k of ["status", "night", "hours", "groomed", "moguls"]) if ((x[k] ?? null) !== (n.items[i][k] ?? null)) bad.push(`${x.name} ${k}: ${x[k]} / ${n.items[i][k]}`); });
  for (const k in d.summary) if (d.summary[k] !== n.summary[k]) bad.push(`${k}: ${d.summary[k]} / ${n.summary[k]}`);
  const H = new Map(n.weather.hourly.map((h) => [Date.parse(h.t), h]));
  for (const h of d.weather.hourly) { const m = H.get(Date.parse(h.t)); if (!m) { bad.push("no hour " + h.t); continue; }
    for (const k of ["temp_f", "feel_f", "wind_mph", "gust_mph", "sky"]) if (!near(h[k], m[k], 1)) bad.push(`${h.t} ${k}: ${h[k]} / ${m[k]}`);
    for (const k of ["dir", "short"]) if (h[k] !== m[k]) bad.push(`${h.t} ${k}: ${h[k]} / ${m[k]}`); }
  d.weather.periods.forEach((p, i) => { const m = n.weather.periods[i]; for (const k in p) if (p[k] !== m?.[k]) bad.push(`${p.name} ${k}: ${p[k]} / ${m?.[k]}`); });
  d.weather.snow.forEach((s, i) => { const m = n.weather.snow[i]; if (!m || s.t !== m.t || s.h !== m.h || !near(s.in, m.in, 0.11)) bad.push(`snow ${s.t}: ${s.in} / ${m?.in}`); });
  console.log(f.padEnd(17), `${d.items.length} lifts and runs, ${d.weather.hourly.length} hours, ${d.weather.snow.length} snow blocks:`, bad.length ? bad.length + " DIFFERENT " + bad.slice(0, 6).join("; ") : "same");
}

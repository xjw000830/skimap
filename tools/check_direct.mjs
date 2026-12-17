/* Compare web/direct.js (with worker.js for Eldora, Copper and Loveland) with sources.py: both read the sources now and must give the same answer.
 *   python3 build_site.py /tmp/site && node tools/check_direct.mjs /tmp/site [now]
 * now: go through now/<resort> of worker.js; without it the sources are read as by a browser */
import fs from "fs";
const dir = process.argv[2], through = process.argv[3] === "now", here = new URL("..", import.meta.url).pathname;
const server = (await import(here + "worker.js")).default, web = globalThis.fetch;
const env = { ASSETS: { fetch: async (u) => new Response(fs.readFileSync(dir + u.pathname)) } };
globalThis.fetch = (u, o) => (/^(relay|now)\//.test(u) ? server.fetch(new Request("https://x.test/" + u), env) : web(u, o));
const near = (a, b, d) => a === b || (a != null && b != null && Math.abs(a - b) <= d);
for (const f of fs.readdirSync(dir + "/api/live")) {
  const d = JSON.parse(fs.readFileSync(`${dir}/api/live/${f}`)), blank = { ...d, items: d.items.map((x) => ({ ...x, status: "?", ...(x.kind === "lift" ? { hours: "?" } : {}) })), summary: {}, weather: { ...d.weather, hourly: [], periods: [], snow: [], elev_ft: 0 } };
  const n = await Direct.newest(blank, { ask: through }), bad = [];
  d.items.forEach((x, i) => { for (const k of ["status", "night", "hours", "groomed", "moguls", "note"]) if ((x[k] ?? null) !== (n.items[i][k] ?? null)) bad.push(`${x.name} ${k}: ${x[k]} / ${n.items[i][k]}`); });
  for (const k in d.summary) if (d.summary[k] !== n.summary[k]) bad.push(`${k}: ${d.summary[k]} / ${n.summary[k]}`);
  const H = new Map(n.weather.hourly.map((h) => [Date.parse(h.t), h]));
  for (const h of d.weather.hourly) { const m = H.get(Date.parse(h.t)); if (!m) { bad.push("no hour " + h.t); continue; }
    for (const k of ["temp_f", "feel_f", "wind_mph", "gust_mph", "sky"]) if (!near(h[k], m[k], 1)) bad.push(`${h.t} ${k}: ${h[k]} / ${m[k]}`);
    for (const k of ["dir", "short"]) if (h[k] !== m[k]) bad.push(`${h.t} ${k}: ${h[k]} / ${m[k]}`); }
  d.weather.periods.forEach((p, i) => { const m = n.weather.periods[i]; for (const k in p) if (p[k] !== m?.[k]) bad.push(`${p.name} ${k}: ${p[k]} / ${m?.[k]}`); });
  d.weather.snow.forEach((s, i) => { const m = n.weather.snow[i]; if (!m || s.t !== m.t || s.h !== m.h || !near(s.in, m.in, 0.11)) bad.push(`snow ${s.t}: ${s.in} / ${m?.in}`); });
  console.log(f.padEnd(17), `${d.items.length} lifts and runs, ${d.weather.hourly.length} hours, ${d.weather.snow.length} snow blocks:`, bad.length ? bad.length + " DIFFERENT " + bad.slice(0, 6).join("; ") : "same");
}

/* Small server at Cloudflare (settings: wrangler.jsonc). Cloudflare serves the files of the page by itself; this program
 * answers only two kinds of address:
 *   now/<resort>     the newest status and weather of one resort in one small answer, so that a phone does not have to ask
 *                    4 sources itself. It is read with the page's own program web/direct.js, from the same sources.
 *   relay/<resort>   Eldora, Copper, Aspen Snowmass and Loveland do not answer web pages of others: their lifts, runs and
 *                    snow reports (Loveland: its public report page), passed on unchanged.
 * An answer is kept for 2 minutes, so many visitors still mean few questions to the sources. When this server or a
 * source fails, the page asks the sources itself, and else shows its last data with their age. */
import "./web/direct.js";                                              // -> globalThis.Direct

const BASE = { eldora: "https://api.eldora.com/api/v1/dor/drupal", copper: "https://api.coppercolorado.com/api/v1/dor/drupal" };
const LOVELAND = "https://skiloveland.com/trail-lift-report/";
const ASPEN = { snowmass: { Snowmass: null }, aspen: { AspenMountain: "Aspen Mountain", AspenHighlands: "Highlands", Buttermilk: "Buttermilk" } };   // as in resorts.py
const KEEP = 120, WAIT = 7e3;                                          // seconds; milliseconds

async function read(url, good = /^\s*\[/) {
  const r = await fetch(url, { headers: { "User-Agent": "SkiPrepPage/0.1 (personal use)", Accept: "application/json, text/html" },
    signal: AbortSignal.timeout(WAIT), cf: { cacheEverything: true, cacheTtlByStatus: { "200-299": KEEP, "300-599": 0 } } });
  const text = await r.text();
  if (!r.ok || !good.test(text)) throw new Error(`${new URL(url).host}: answer ${r.status}`);
  return text;
}
async function relay(key) {                                            // -> JSON text, or null when this resort needs no relay
  if (key === "loveland") return JSON.stringify({ page: await read(LOVELAND, /id="tablepress-\d+-name"/) });
  if (ASPEN[key]) {
    const feed = (kind, m, more = "") => read(`https://www.aspensnowmass.com/AspenSnowmass/${kind}/Feed?mountain=${m}${more}`, /^\s*{/);
    const all = await Promise.all(Object.entries(ASPEN[key]).map(async ([m, label]) => {
      const [lifts, runs, snow] = await Promise.all([feed("LiftStatus", m, "&areas=&isSummer=False"), feed("GroomingReport", m), feed("SnowReport", m)]);
      return `{"label":${JSON.stringify(label)},"lifts":${lifts},"runs":${runs},"snow":${snow}}`;
    }));
    return `{"mountains":[${all}]}`;
  }
  const base = BASE[key]; if (!base) return null;
  const [lifts, trails, snow] = await Promise.all([read(`${base}/lifts`), read(`${base}/trails`), read(`${base}/snow-reports`).catch(() => "[]")]);
  return `{"lifts":${lifts},"trails":${trails},"snow":${snow}}`;
}
const get = async (url) => JSON.parse(await (url.startsWith("relay/") ? relay(url.slice(6)) : read(url, /^\s*[[{]/)));

async function now(key, { url }, env, ctx) {                           // -> JSON text, or null for an unknown resort
  const cache = globalThis.caches?.default, id = new URL(`/now/${key}`, url).href;
  const hit = await cache?.match(id); if (hit) return hit.text();
  const file = await env.ASSETS.fetch(new URL(`/api/live/${key}.json`, url)); if (!file.ok) return null;
  const n = await Direct.news(await file.json(), get), text = JSON.stringify(n);
  if (n.items && n.weather && cache) ctx.waitUntil(cache.put(id, new Response(text, { headers: { "Cache-Control": `max-age=${KEEP}` } })));
  return text;
}

export default {
  async fetch(request, env, ctx) {
    const [, kind, key] = new URL(request.url).pathname.match(/^\/(relay|now)\/([a-z]+)$/) || [];
    try {
      const text = request.method !== "GET" ? null : kind === "now" ? await now(key, request, env, ctx) : kind ? await relay(key) : null;
      if (text == null) return new Response("Not found", { status: 404 });
      return new Response(text, { headers: { "Content-Type": "application/json", "Cache-Control": "no-cache" } });
    } catch (e) {
      console.error(kind, key, e.message);
      return new Response("The source did not answer", { status: 502 });
    }
  },
};

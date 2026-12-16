/* Small server at Cloudflare (settings: wrangler.jsonc). Cloudflare serves the files of the page by itself; this program
 * answers only relay/eldora and relay/copper. The two resorts do not answer web pages of others, so it reads their
 * lifts, runs and snow reports and passes them on unchanged; web/direct.js makes sense of them.
 * An answer is kept for 2 minutes, so many visitors still mean few questions to the resorts. */
const BASE = { eldora: "https://api.eldora.com/api/v1/dor/drupal", copper: "https://api.coppercolorado.com/api/v1/dor/drupal" };
const KEEP = 120;                                                      // seconds

async function read(url) {
  const r = await fetch(url, { headers: { "User-Agent": "SkiPrepPage/0.1 (personal use)", Accept: "application/json" },
    signal: AbortSignal.timeout(10e3), cf: { cacheEverything: true, cacheTtlByStatus: { "200-299": KEEP, "300-599": 0 } } });
  const text = await r.text();
  if (!r.ok || !/^\s*\[/.test(text)) throw new Error(`answer ${r.status}`);
  return text;
}

export default {
  async fetch(request) {
    const base = BASE[new URL(request.url).pathname.match(/^\/relay\/(\w+)$/)?.[1]];
    if (!base || request.method !== "GET") return new Response("Not found", { status: 404 });
    try {
      const [lifts, trails, snow] = await Promise.all([read(`${base}/lifts`), read(`${base}/trails`), read(`${base}/snow-reports`).catch(() => "[]")]);
      return new Response(`{"lifts":${lifts},"trails":${trails},"snow":${snow}}`, { headers: { "Content-Type": "application/json", "Cache-Control": "no-cache" } });
    } catch (e) {
      console.error(base, e.message);
      return new Response("The resort did not answer", { status: 502 });
    }
  },
};

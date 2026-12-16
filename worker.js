/* Small server at Cloudflare (settings: wrangler.jsonc). Cloudflare serves the files of the page by itself; this program
 * answers only relay/eldora, relay/copper and relay/loveland. These resorts do not answer web pages of others, so it
 * reads their lifts, runs and snow reports (Loveland: its public report page) and passes them on unchanged;
 * web/direct.js makes sense of them.
 * An answer is kept for 2 minutes, so many visitors still mean few questions to the resorts. */
const BASE = { eldora: "https://api.eldora.com/api/v1/dor/drupal", copper: "https://api.coppercolorado.com/api/v1/dor/drupal" };
const LOVELAND = "https://skiloveland.com/trail-lift-report/";
const KEEP = 120;                                                      // seconds

async function read(url, good = /^\s*\[/) {
  const r = await fetch(url, { headers: { "User-Agent": "SkiPrepPage/0.1 (personal use)", Accept: "application/json, text/html" },
    signal: AbortSignal.timeout(10e3), cf: { cacheEverything: true, cacheTtlByStatus: { "200-299": KEEP, "300-599": 0 } } });
  const text = await r.text();
  if (!r.ok || !good.test(text)) throw new Error(`answer ${r.status}`);
  return text;
}

export default {
  async fetch(request) {
    const key = new URL(request.url).pathname.match(/^\/relay\/(\w+)$/)?.[1], base = BASE[key];
    if (!(base || key === "loveland") || request.method !== "GET") return new Response("Not found", { status: 404 });
    const send = (body) => new Response(body, { headers: { "Content-Type": "application/json", "Cache-Control": "no-cache" } });
    try {
      if (!base) return send(JSON.stringify({ page: await read(LOVELAND, /id="tablepress-\d+-name"/) }));
      const [lifts, trails, snow] = await Promise.all([read(`${base}/lifts`), read(`${base}/trails`), read(`${base}/snow-reports`).catch(() => "[]")]);
      return send(`{"lifts":${lifts},"trails":${trails},"snow":${snow}}`);
    } catch (e) {
      console.error(key, e.message);
      return new Response("The resort did not answer", { status: 502 });
    }
  },
};

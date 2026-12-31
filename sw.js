/* Safiverse: opens at once from the saved copy; the new version is fetched in the background and shown at the next opening */
const C = "sv-v37", PAGE = "./index.html";
const assets = html => [...html.matchAll(/(?:href|src)="(app-[0-9a-f]{8}\.(?:css|js))"/g)].map(m => m[1]).filter((x, i, a) => a.indexOf(x) === i);
/* the page is saved only after its own css and js are saved, so a half-loaded version can never open */
async function refresh() {
  const res = await fetch(PAGE, { cache: "no-store" });
  if (!res.ok) return res;
  const c = await caches.open(C), html = await res.clone().text(), need = assets(html);
  for (const a of need) if (!(await c.match(a))) { const r = await fetch(a); if (!r.ok) return res; await c.put(a, r); }
  await c.put(PAGE, res.clone());
  for (const k of await c.keys()) { const n = k.url.split("/").pop(); if (/^app-[0-9a-f]{8}\.(css|js)$/.test(n) && !need.includes(n)) await c.delete(k); }
  return res;
}
self.addEventListener("install", e => { e.waitUntil(refresh().then(() => self.skipWaiting())); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith("sv-") && k !== C).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", e => {
  const r = e.request; if (r.method !== "GET" || !r.url.startsWith(self.location.origin)) return;
  const u = new URL(r.url), home = r.mode === "navigate" && /\/(index\.html)?$/.test(u.pathname);
  if (home) {
    const net = refresh();
    e.waitUntil(net.catch(() => {}));
    return e.respondWith(caches.match(PAGE).then(m => m || net));
  }
  /* sounds and pictures: the saved one, else the network. Never the page instead of a sound */
  const get = () => fetch(r).then(res => { if (res.ok && res.status === 200) { const cp = res.clone(); caches.open(C).then(c => c.put(r, cp)); } return res; });
  /* iPhone asks for sounds in parts: cut the asked part out of the saved file */
  const part = async m => {
    const g = /bytes=(\d+)-(\d*)/.exec(r.headers.get("range") || ""); if (!m || !g) return m;
    const b = await m.arrayBuffer(), from = +g[1], to = Math.min(g[2] ? +g[2] : b.byteLength - 1, b.byteLength - 1);
    if (from >= b.byteLength) return new Response(null, { status: 416, headers: { "Content-Range": "bytes */" + b.byteLength } });
    return new Response(b.slice(from, to + 1), { status: 206, headers: { "Content-Type": m.headers.get("Content-Type") || "audio/mpeg", "Accept-Ranges": "bytes", "Content-Range": `bytes ${from}-${to}/${b.byteLength}`, "Content-Length": String(to - from + 1) } });
  };
  const fixed = /\/(app-[0-9a-f]{8}\.(css|js)|img\/.+)$/.test(u.pathname);
  e.respondWith(fixed ? caches.match(r, { ignoreSearch: /\/img\//.test(u.pathname) }).then(m => m ? part(m) : get().catch(get)) : get().catch(() => caches.match(r).then(m => m || Response.error())));
});

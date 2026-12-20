// MAX GAINS service worker: opens offline, always prefers the newest files when online.
const CACHE = 'max-gains-v39';
const ASSETS = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png', './max-gains-logo.png?v=2'];
const CDN = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.min.js';

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // Fetch the new journal before removing any working offline copy.
    const page = await fetch('./index.html', {cache: 'reload'});
    if (!page.ok) throw Error('Journal unavailable');
    await cache.put('./index.html', page.clone());
    await cache.put('./', page);
    await Promise.all(ASSETS.slice(2).map(url => cache.add(url).catch(() => {})));
    try { await cache.add(new Request(CDN, { mode: 'no-cors' })); } catch (e) {}
    // Let open sessions finish. Activate on the next cold start.
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    // Remove caches from older versions so stale copies cannot be served.
    const names = await caches.keys();
    // Only MAX GAINS caches: MAX FLEX (in /flex/) keeps its own.
    await Promise.all(names.filter(n => n.startsWith('max-gains-') && n !== CACHE).map(n => caches.delete(n)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const sameOrigin = url.origin === self.location.origin;
  if (!sameOrigin && req.url !== CDN) return; // Supabase API calls always go straight to the network
  if (sameOrigin && url.pathname.includes('/flex/')) return; // MAX FLEX is a separate app with its own service worker

  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      // Online: get the newest copy and keep it for the gym with no signal.
      // Pages skip the browser's HTTP cache so a new version shows on the next open.
      const fresh = await fetch(req, req.mode === 'navigate' || url.pathname.endsWith('.html') || url.pathname.endsWith('/') ? { cache: 'no-cache' } : undefined);
      if (fresh && (fresh.ok || fresh.type === 'opaque')) cache.put(req, fresh.clone());
      return fresh;
    } catch (e) {
      // Offline: use the saved copy; any page request falls back to the app itself.
      const hit = await cache.match(req, { ignoreSearch: false }) || await cache.match(req, { ignoreSearch: true });
      if (hit) return hit;
      if (req.mode === 'navigate') return (await cache.match('./index.html')) || (await cache.match('./'));
      return Response.error();
    }
  })());
});

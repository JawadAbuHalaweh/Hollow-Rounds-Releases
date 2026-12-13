// The game used to live at the site root with its own offline worker. It moved to /play/, so this worker
// (which replaces the old one for anyone who installed the root version) clears the old cache, removes itself
// and reloads the page, which is now the download page.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('hollow-rounds-')) await caches.delete(k);
  await self.registration.unregister();
  for (const c of await self.clients.matchAll({ type: 'window' })) c.navigate(c.url);
})()));

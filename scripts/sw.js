const prefix = 'taotao-' + self.registration.scope + '-'
const key = prefix + VERSION
const urls = new Set(FILES.map((f) => new URL(f, self.registration.scope).href))
self.addEventListener('install', (event) =>
  event.waitUntil(
    (async () => {
      const cache = await caches.open(key)
      const all = [...urls]
      for (let i = 0; i < all.length; i += 16)
        await cache.addAll(all.slice(i, i + 16).map((url) => new Request(url, { cache: 'reload' })))
    })(),
  ),
)
self.addEventListener('activate', (event) =>
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys())
        if (name.startsWith(prefix) && name !== key) await caches.delete(name)
      await self.clients.claim()
    })(),
  ),
)
self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  url.hash = ''
  if (url.href === self.registration.scope) url.pathname += 'index.html'
  if (!urls.has(url.href)) return
  event.respondWith(caches.open(key).then(async (c) => (await c.match(url.href)) || fetch(request)))
})

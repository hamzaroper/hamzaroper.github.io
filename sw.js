/* Inventory Flow ERP - service worker.
   The page itself is always fetched from the network first, so a new deploy
   shows up the next time the app is opened. The cache only answers when the
   connection is down or slow. Bump VERSION on every deploy of the shell. */
const VERSION = '2026-12-28.22'
const SHELL_CACHE = `if-shell-${VERSION}`
const SHELL = [
  '/',
  '/index.html',
  '/manifest.json',
  '/icon-192.png',
  '/icon-512.png',
  '/icon-maskable-512.png',
]
const NETWORK_TIMEOUT_MS = 15000

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(SHELL_CACHE)
      await Promise.all(
        SHELL.map((url) => cache.add(new Request(url, { cache: 'reload' })).catch(() => null)),
      )
      await self.skipWaiting()
    })(),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys()
      await Promise.all(
        keys
          .filter((key) => key.startsWith('if-shell-') && key !== SHELL_CACHE)
          .map((key) => caches.delete(key)),
      )
      await self.clients.claim()
    })(),
  )
})

const timeout = (ms) => new Promise((resolve) => setTimeout(() => resolve(null), ms))

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  // Supabase calls and web fonts stay outside the cache.
  if (url.origin !== self.location.origin) return

  if (request.mode === 'navigate') {
    event.respondWith(
      (async () => {
        const cache = await caches.open(SHELL_CACHE)
        const network = fetch(request)
          .then(async (response) => {
            // A static host answers an unknown route with its 404 page. Treat
            // that as "no answer" so the cached shell opens instead.
            if (response && response.ok) {
              await cache.put('/index.html', response.clone())
              return response
            }
            return null
          })
          .catch(() => null)
        const first = await Promise.race([network, timeout(NETWORK_TIMEOUT_MS)])
        if (first) return first
        const cached = (await cache.match('/index.html')) || (await cache.match('/'))
        if (cached) return cached
        return (await network) || Response.error()
      })(),
    )
    return
  }

  event.respondWith(
    (async () => {
      const cache = await caches.open(SHELL_CACHE)
      const cached = await cache.match(request)
      const network = fetch(request)
        .then(async (response) => {
          if (response && response.ok) await cache.put(request, response.clone())
          return response
        })
        .catch(() => null)
      return cached || (await network) || Response.error()
    })(),
  )
})

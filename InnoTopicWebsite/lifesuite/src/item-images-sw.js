// Minimal service worker: serves content-addressed item images (Supabase Storage public bucket
// `item-images`, see src/app/libs/AppFedSharedSupabase/item-images/item-images.ts) cache-first,
// so they keep rendering offline. Every other request is left untouched (no respondWith), so this
// does NOT cache the app shell - that's a separate, deliberate decision (ngsw is disabled in
// app.module.ts).
//
// Cache-first forever is safe because an object's path is the SHA-256 of its bytes: a URL can
// never point at different content. ItemImagesOfflineCacheService pre-populates the same cache
// from the page when the LearnItem list loads.

const CACHE_NAME = 'item-images-v1' // must match ITEM_IMAGES_CACHE_NAME
const PATH_MARKER = '/storage/v1/object/public/item-images/'

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()))

self.addEventListener('fetch', event => {
  const request = event.request
  if (request.method !== 'GET' || !request.url.includes(PATH_MARKER)) {
    return
  }
  event.respondWith(serveCacheFirst(request))
})

async function serveCacheFirst(request) {
  const url = request.url.split('#')[0]
  const cache = await caches.open(CACHE_NAME)
  // ignoreVary: an <img> request (no-cors, no Origin header) must still match an entry the page
  // stored via a CORS fetch().
  const cached = await cache.match(url, {ignoreVary: true})
  if (cached) {
    return cached
  }
  try {
    // CORS (Supabase Storage sends Access-Control-Allow-Origin: *) so the stored response isn't
    // opaque - opaque responses can't be status-checked and are padded heavily in storage quota.
    const response = await fetch(url, {mode: 'cors', credentials: 'omit'})
    if (response.ok) {
      await cache.put(url, response.clone())
    }
    return response
  } catch (error) {
    // Offline and not cached, or a CORS failure: fall back to the browser's own handling of the
    // original request (may still hit the HTTP cache).
    return fetch(request)
  }
}

import {Injectable} from '@angular/core'
import {environment} from '../../../../environments/environment'
import {ConcurrencyLimiter} from '../../AppFedShared/utils/promiseUtils'
import {findItemImageUrls, ITEM_IMAGES_CACHE_NAME, itemImagesPublicUrlPrefix} from './item-images'

/** Keeps content-addressed `item-images` (see item-images.ts) available offline:
 * - registers `/item-images-sw.js`, which serves those URLs cache-first from Cache Storage;
 * - `prefetchFromItems()` scans loaded items' HTML fields for such URLs and downloads any not yet
 *   in the cache, so an image renders offline even if it was never viewed on this device.
 *
 * Without the service worker the prefetched cache would be invisible to `<img>` loads, so both
 * halves are needed. No-ops where Cache Storage / service workers aren't available (e.g. Electron
 * `file://`, iOS `capacitor://`). */
@Injectable({providedIn: 'root'})
export class ItemImagesOfflineCacheService {

  readonly publicUrlPrefix = itemImagesPublicUrlPrefix((environment as any).supabase.url)

  /** URLs already confirmed cached or currently being fetched, so repeat list emissions don't
   * re-check the cache for thousands of items each time. Failed URLs are removed again so the
   * next scan (e.g. after coming back online) retries them. */
  private handledUrls = new Set<string>()
  private fetchLimiter = new ConcurrencyLimiter(4)

  constructor() {
    this.registerServiceWorker()
  }

  private get isSupported(): boolean {
    return typeof window !== 'undefined'
      && 'caches' in window
      && /^https?:$/.test(window.location.protocol)
  }

  private registerServiceWorker() {
    if (!this.isSupported || !('serviceWorker' in navigator)) {
      return
    }
    navigator.serviceWorker.register('/item-images-sw.js', {scope: '/'})
      .catch(error => console.warn('[ItemImagesOfflineCache] service worker registration failed', error))
  }

  /** Scans every string field of each item for item-image URLs and caches the missing ones in
   * the background. Cheap to call repeatedly: fields without the URL prefix are skipped by a
   * plain `includes()`, and already-handled URLs aren't re-checked. */
  prefetchFromItems(items: Iterable<unknown>): void {
    if (!this.isSupported) {
      return
    }
    for (const item of items) {
      if (!item || typeof item !== 'object') {
        continue
      }
      for (const value of Object.values(item)) {
        if (typeof value !== 'string') {
          continue
        }
        for (const url of findItemImageUrls(value, this.publicUrlPrefix)) {
          if (!this.handledUrls.has(url)) {
            this.handledUrls.add(url)
            void this.fetchLimiter.run(() => this.ensureCached(url))
          }
        }
      }
    }
  }

  /** Stores already-available bytes (e.g. just uploaded) without a network round-trip. */
  async putInCache(url: string, blob: Blob): Promise<void> {
    if (!this.isSupported) {
      return
    }
    const cache = await caches.open(ITEM_IMAGES_CACHE_NAME)
    await cache.put(url, new Response(blob, {
      headers: {'Content-Type': blob.type || 'application/octet-stream', 'Content-Length': String(blob.size)},
    }))
    this.handledUrls.add(url)
  }

  private async ensureCached(url: string): Promise<void> {
    try {
      const cache = await caches.open(ITEM_IMAGES_CACHE_NAME)
      if (await cache.match(url, {ignoreVary: true})) {
        return
      }
      const response = await fetch(url, {mode: 'cors', credentials: 'omit'})
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`)
      }
      await cache.put(url, response)
    } catch (error) {
      this.handledUrls.delete(url) // retry on a later scan
      if (navigator.onLine) {
        console.warn('[ItemImagesOfflineCache] failed to cache', url, error)
      }
    }
  }
}

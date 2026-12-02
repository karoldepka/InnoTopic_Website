/** Content-addressed item images in the public `item-images` Supabase Storage bucket.
 *
 * Path: `{ownerUid}/{sha256-of-bytes}.{ext}`. The name *is* the content hash, so an object at a
 * given URL can never change - which is what makes the 1-year `Cache-Control` and cache-first
 * offline serving (see `src/item-images-sw.js`) safe without any invalidation story. Uploading the
 * same image twice (e.g. pasted into two items) dedupes to one object for free.
 *
 * Deliberately separate from `BlobSyncService`'s private `media` bucket (`data-blob-id`
 * references resolved through signed, expiring URLs): these are plain `<img src="https://...">`
 * URLs, so they render in every view that `innerHTML`s item HTML (quiz, lists, editor) with no
 * per-view hydration step. Setup SQL: `docs/supabase-storage-item-images.sql`.
 *
 * Kept free of Angular/environment imports so it's unit-testable in isolation. */

export const ITEM_IMAGES_BUCKET = 'item-images'

/** Bump the suffix only if the cached *format* ever changes - never needed for content changes,
 * since content-addressed URLs are immutable. Must match `src/item-images-sw.js`. */
export const ITEM_IMAGES_CACHE_NAME = 'item-images-v1'

export const ITEM_IMAGES_CACHE_CONTROL_SECONDS = '31536000' // 1 year: URLs are content-addressed

export function itemImagesPublicUrlPrefix(supabaseUrl: string): string {
  return `${supabaseUrl.replace(/\/+$/, '')}/storage/v1/object/public/${ITEM_IMAGES_BUCKET}/`
}

export interface EmbeddedBase64Image {
  /** The exact matched `data:...` text, for replacing in place. */
  dataUri: string
  mime: string
  base64: string
}

// Base64 payload stops at the first non-base64 char (the closing quote/paren of src="..."/url(...)).
// Line breaks are tolerated inside the payload (some pasted HTML wraps long data URIs).
const EMBEDDED_BASE64_IMAGE_REGEX = /data:(image\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/=\r\n]+)/gi

/** Every inline base64 image in an HTML string (in `<img src>`, or a CSS `url(...)`). Non-base64
 * data URIs (e.g. `data:image/svg+xml;charset=utf-8,<svg...`) are intentionally not matched -
 * their payload boundary inside HTML is ambiguous, and they're rare and small. */
export function findEmbeddedBase64Images(html: string | null | undefined): EmbeddedBase64Image[] {
  if (!html || !html.includes('data:image/')) {
    return []
  }
  const found: EmbeddedBase64Image[] = []
  for (const match of html.matchAll(EMBEDDED_BASE64_IMAGE_REGEX)) {
    const base64 = match[2].replace(/[\r\n]/g, '')
    if (base64.length > 0) {
      found.push({dataUri: match[0], mime: match[1].toLowerCase(), base64})
    }
  }
  return found
}

/** Every `item-images` URL referenced in an HTML string, deduped, in order of appearance. */
export function findItemImageUrls(html: string | null | undefined, publicUrlPrefix: string): string[] {
  if (!html || !html.includes(publicUrlPrefix)) {
    return []
  }
  const urls = new Set<string>()
  let from = 0
  for (;;) {
    const start = html.indexOf(publicUrlPrefix, from)
    if (start < 0) {
      break
    }
    let end = start + publicUrlPrefix.length
    while (end < html.length && !`"'\`<>() \t\r\n`.includes(html[end])) {
      end++
    }
    if (end > start + publicUrlPrefix.length) {
      urls.add(html.slice(start, end))
    }
    from = end
  }
  return [...urls]
}

const EXTENSION_BY_MIME: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/svg+xml': 'svg',
  'image/avif': 'avif',
  'image/bmp': 'bmp',
}

export function extensionForImageMime(mime: string): string {
  return EXTENSION_BY_MIME[mime.toLowerCase()] ?? 'bin'
}

export function base64ToBytes(base64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i)
  }
  return bytes
}

export async function sha256Hex(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('')
}

/** `{owner}/{sha256}.{ext}` - the owner folder is what the bucket's INSERT RLS policy checks. */
export function contentAddressedImagePath(owner: string, sha256: string, mime: string): string {
  return `${owner}/${sha256}.${extensionForImageMime(mime)}`
}

/** Approximate stored size of an item: its JSON length (chars ≈ bytes here, since the bulk of a
 * large item is ASCII base64). */
export function approxJsonBytes(value: unknown): number {
  try {
    return JSON.stringify(value)?.length ?? 0
  } catch {
    return 0
  }
}

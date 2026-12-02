import {Injectable} from '@angular/core'
import {LearnItemItemsService} from './learn-item-items.service'
import {LearnItem$} from '../models/LearnItem$'
import {AuthService} from '../../../auth/auth.service'
import {SupabaseOdmClientService} from '../../../libs/AppFedSharedSupabase/odm-supabase/supabase-odm-client.service'
import {ItemImagesOfflineCacheService} from '../../../libs/AppFedSharedSupabase/item-images/item-images-offline-cache.service'
import {
  approxJsonBytes,
  base64ToBytes,
  contentAddressedImagePath,
  findEmbeddedBase64Images,
  ITEM_IMAGES_BUCKET,
  ITEM_IMAGES_CACHE_CONTROL_SECONDS,
  sha256Hex,
} from '../../../libs/AppFedSharedSupabase/item-images/item-images'
import {stripHtml} from '../../../libs/AppFedShared/utils/html-utils'

export interface LearnItemSizeRow {
  item$: LearnItem$
  id: string
  approxBytes: number
  embeddedImagesCount: number
  embeddedImagesBytes: number
  preview: string
}

export interface MoveImagesResult {
  imagesMoved: number
  bytesRemoved: number
}

/** Moves inline `data:image/...;base64` images out of LearnItem HTML fields into the public,
 * content-addressed `item-images` Storage bucket (see item-images.ts), rewriting each `src` to
 * the object's public URL.
 *
 * Runs client-side through the normal ODM patch path on purpose: it uses the signed-in user's
 * own (Firebase-bridged) Supabase auth, and the rewritten HTML then reaches every fan-out replica,
 * the local cache and item history exactly like a user edit - no backend-only write that the
 * other copies would miss. */
@Injectable({providedIn: 'root'})
export class LearnItemImagesToStorageService {

  constructor(
    private learnItemItemsService: LearnItemItemsService,
    private authService: AuthService,
    private supabaseOdmClientService: SupabaseOdmClientService,
    private offlineCache: ItemImagesOfflineCacheService,
  ) {
  }

  /** All loaded LearnItems, largest first. */
  sizeReport(): LearnItemSizeRow[] {
    const item$s = this.learnItemItemsService.localItems$.lastVal ?? []
    return item$s
      .filter(item$ => item$.currentVal && !item$.currentVal.whenDeleted)
      .map(item$ => this.sizeRow(item$))
      .sort((a, b) => b.approxBytes - a.approxBytes)
  }

  sizeRow(item$: LearnItem$): LearnItemSizeRow {
    const val = (item$.currentVal ?? {}) as unknown as Record<string, unknown>
    let embeddedImagesCount = 0
    let embeddedImagesBytes = 0
    for (const value of Object.values(val)) {
      if (typeof value === 'string') {
        for (const image of findEmbeddedBase64Images(value)) {
          embeddedImagesCount++
          embeddedImagesBytes += image.dataUri.length
        }
      }
    }
    return {
      item$,
      id: item$.id as string,
      approxBytes: approxJsonBytes(val),
      embeddedImagesCount,
      embeddedImagesBytes,
      preview: this.previewText(item$),
    }
  }

  private previewText(item$: LearnItem$): string {
    const val = item$.currentVal
    const side = val?.getFirstNonEmptySide?.()
    const html = (side && val?.getSideVal(side)) || ''
    const text = (stripHtml(html) ?? '').replace(/\s+/g, ' ').trim()
    return text.length > 120 ? text.slice(0, 120) + '…' : text
  }

  /** Uploads each embedded image (deduped by content hash), verifies its public URL actually
   * serves the bytes, and only then patches the item - so a failed upload can never leave the
   * item pointing at a missing image. Throws on any failure, leaving that item unchanged. */
  async moveEmbeddedImages(item$: LearnItem$): Promise<MoveImagesResult> {
    await this.authService.waitUntilAuthReady()
    const owner = this.authService.userId
    if (!owner) {
      throw new Error('Not signed in')
    }
    const val = item$.currentVal as unknown as Record<string, unknown> | undefined
    if (!val) {
      throw new Error(`Item ${item$.id} not loaded`)
    }

    const urlByDataUri = new Map<string, string>()
    const patch: Record<string, string> = {}
    let bytesRemoved = 0

    for (const [field, value] of Object.entries(val)) {
      if (typeof value !== 'string') {
        continue
      }
      const images = findEmbeddedBase64Images(value)
      if (!images.length) {
        continue
      }
      let newValue = value
      for (const image of images) {
        let url = urlByDataUri.get(image.dataUri)
        if (!url) {
          url = await this.uploadImage(owner, image.mime, image.base64)
          urlByDataUri.set(image.dataUri, url)
        }
        newValue = newValue.split(image.dataUri).join(url)
      }
      bytesRemoved += value.length - newValue.length
      patch[field] = newValue
    }

    if (Object.keys(patch).length) {
      item$.patchThrottled(patch as any)
    }
    return {imagesMoved: urlByDataUri.size, bytesRemoved}
  }

  private async uploadImage(owner: string, mime: string, base64: string): Promise<string> {
    const bytes = base64ToBytes(base64)
    const path = contentAddressedImagePath(owner, await sha256Hex(bytes), mime)
    const blob = new Blob([bytes], {type: mime})
    const storage = this.supabaseOdmClientService.getClient().storage.from(ITEM_IMAGES_BUCKET)

    const {error} = await storage.upload(path, blob, {
      contentType: mime,
      cacheControl: ITEM_IMAGES_CACHE_CONTROL_SECONDS,
      upsert: false, // content-addressed: an existing object already has these exact bytes
    })
    if (error && !this.isAlreadyExistsError(error)) {
      throw new Error(`Upload of ${path} failed: ${error.message}`)
    }

    const url = storage.getPublicUrl(path).data.publicUrl
    const response = await fetch(url, {mode: 'cors', credentials: 'omit', cache: 'no-store'})
    if (!response.ok) {
      throw new Error(`Uploaded image not publicly readable (HTTP ${response.status}): ${url}`)
    }
    const served = await response.blob()
    if (served.size !== blob.size) {
      throw new Error(`Uploaded image size mismatch (${served.size} != ${blob.size}): ${url}`)
    }
    await this.offlineCache.putInCache(url, blob).catch(cacheError => console.warn('putInCache failed', cacheError))
    return url
  }

  private isAlreadyExistsError(error: any): boolean {
    return String(error?.statusCode) === '409'
      || /already exists|duplicate/i.test(String(error?.message ?? ''))
  }
}

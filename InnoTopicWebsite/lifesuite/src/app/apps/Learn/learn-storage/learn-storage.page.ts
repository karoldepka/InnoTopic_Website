import {ChangeDetectionStrategy, ChangeDetectorRef, Component, OnDestroy} from '@angular/core'
import {DecimalPipe} from '@angular/common'
import {RouterLink} from '@angular/router'
import {IonicModule} from '@ionic/angular'
import {Subscription} from 'rxjs'
import {debounceTime} from 'rxjs/operators'
import {LearnItemImagesToStorageService, LearnItemSizeRow} from '../core/learn-item-images-to-storage.service'
import {LearnItemItemsService} from '../core/learn-item-items.service'

/** Shows the largest LearnItems and moves their inline base64 images into Supabase Storage. */
@Component({
  selector: 'app-learn-storage',
  templateUrl: './learn-storage.page.html',
  styleUrls: ['./learn-storage.page.sass'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonicModule, RouterLink, DecimalPipe],
})
export class LearnStoragePage implements OnDestroy {

  readonly shownCount = 50

  rows: LearnItemSizeRow[] = []
  totalItems = 0
  totalBytes = 0
  itemsWithImages: LearnItemSizeRow[] = []
  embeddedImagesBytes = 0

  running = false
  status = ''
  errors: string[] = []
  private movingIds = new Set<string>()

  private subscription: Subscription

  constructor(
    private learnItemItemsService: LearnItemItemsService,
    private imagesToStorage: LearnItemImagesToStorageService,
    private changeDetectorRef: ChangeDetectorRef,
  ) {
    this.subscription = this.learnItemItemsService.localItems$
      .pipe(debounceTime(500))
      .subscribe(() => this.refresh())
  }

  ngOnDestroy() {
    this.subscription.unsubscribe()
  }

  refresh() {
    const all = this.imagesToStorage.sizeReport()
    this.totalItems = all.length
    this.totalBytes = all.reduce((sum, row) => sum + row.approxBytes, 0)
    this.itemsWithImages = all.filter(row => row.embeddedImagesCount > 0)
    this.embeddedImagesBytes = this.itemsWithImages.reduce((sum, row) => sum + row.embeddedImagesBytes, 0)
    this.rows = all.slice(0, this.shownCount)
    this.changeDetectorRef.markForCheck()
  }

  isMoving(row: LearnItemSizeRow) {
    return this.movingIds.has(row.id)
  }

  async moveOne(row: LearnItemSizeRow) {
    await this.move([row])
  }

  async moveAll() {
    await this.move([...this.itemsWithImages])
  }

  private async move(rows: LearnItemSizeRow[]) {
    this.running = true
    this.errors = []
    let imagesMoved = 0
    let bytesRemoved = 0
    for (const [index, row] of rows.entries()) {
      this.status = `Moving images: item ${index + 1} of ${rows.length}…`
      this.movingIds.add(row.id)
      this.changeDetectorRef.markForCheck()
      try {
        const result = await this.imagesToStorage.moveEmbeddedImages(row.item$)
        imagesMoved += result.imagesMoved
        bytesRemoved += result.bytesRemoved
      } catch (error: any) {
        this.errors.push(`${row.id}: ${error?.message ?? error}`)
      } finally {
        this.movingIds.delete(row.id)
      }
    }
    this.running = false
    this.status = `Moved ${imagesMoved} image(s), removed ${(bytesRemoved / 1024 / 1024).toFixed(1)} MB of inline data`
      + (this.errors.length ? `, ${this.errors.length} item(s) failed` : '')
    this.refresh()
  }
}

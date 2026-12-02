import {Injectable, Injector} from '@angular/core';
import {OdmService2} from '../../../libs/AppFedShared/odm/OdmService2'
import {LearnItem, LearnItemId} from '../models/LearnItem'
import {OdmItem$2, OdmItem$2CtorOpts} from '../../../libs/AppFedShared/odm/OdmItem$2'
import {OdmItemId} from '../../../libs/AppFedShared/odm/OdmItemId'
import {LearnItem$} from '../models/LearnItem$'
import {debounceTime} from 'rxjs/operators'
import {ItemImagesOfflineCacheService} from '../../../libs/AppFedSharedSupabase/item-images/item-images-offline-cache.service'

@Injectable({
  providedIn: 'root'
})
export class LearnItemItemsService extends OdmService2<
    LearnItemItemsService,
    LearnItem,
    LearnItem,
    LearnItem$
  > {

  constructor(
    injector: Injector,
  ) {
    super(
      injector,
      'LearnItem'
    )

    // Pull every Storage-hosted image referenced by any loaded item into the offline cache, so it
    // renders offline even if never opened on this device. Debounced: localItems$ re-emits on
    // every local patch, and the scan only needs to catch up once things settle.
    const itemImagesOfflineCache = injector.get(ItemImagesOfflineCacheService)
    this.localItems$.pipe(debounceTime(2000)).subscribe(item$s => {
      itemImagesOfflineCache.prefetchFromItems(item$s.map(item$ => item$.currentVal))
    })


    // console.log(`this.odmCollectionBackend`, this.odmCollectionBackend)
    // this.localItems$.subscribe(items => {
    //   console.log(`LearnDoService items.length`, items.length)
    // })
  }

  override convertFromDbFormat(dbItem: LearnItem): LearnItem {
    return Object.assign(new LearnItem(), dbItem)
  }

  protected createOdmItem$ForExisting(itemId: LearnItemId, inMemVal?: LearnItem): LearnItem$ {
    return new LearnItem$(this, itemId, inMemVal)
  }

  add(val?: LearnItem) {
    const learnItem$ = new LearnItem$(this, undefined, val ?? new LearnItem())
    learnItem$.saveNowToDb()
    return learnItem$
  }

  override createOdmItem$(id?: LearnItemId, inMemData?: LearnItem, parents?: LearnItem$[], opts?: OdmItem$2CtorOpts) {
    return new LearnItem$(this, id, inMemData, parents, opts)
  }

}

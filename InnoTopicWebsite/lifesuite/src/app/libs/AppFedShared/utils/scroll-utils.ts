/** Vertical extent, in viewport coordinates (as in `getBoundingClientRect()`). */
export interface VerticalRange {
  top: number
  bottom: number
}

/** How far to scroll (positive = down) for `item` to be fully inside `view`, moving as little as
 * possible. An item taller than the view is scrolled until it fills the view, and not at all if it
 * already does, so that whichever part of it is being looked at doesn't jump away. */
export function getScrollDeltaToReveal(item: VerticalRange, view: VerticalRange): number {
  const topDelta = item.top - view.top
  const bottomDelta = item.bottom - view.bottom
  if (topDelta < 0 && bottomDelta < 0) {
    return Math.max(topDelta, bottomDelta)
  }
  if (topDelta > 0 && bottomDelta > 0) {
    return Math.min(topDelta, bottomDelta)
  }
  return 0
}

/** Also looks inside shadow roots on the way up - `ion-content`'s actual scroller lives in its own. */
export function getClosestVerticalScroller(element: Element): Element | undefined {
  let current: Element | null = element
  while (current) {
    const root: Node = current.getRootNode()
    current = current.assignedSlot
      ?? current.parentElement
      ?? (root instanceof ShadowRoot ? root.host : null)
    if (current && ['auto', 'scroll'].includes(getComputedStyle(current).overflowY)) {
      return current
    }
  }
  return undefined
}

/** Like `scrollIntoView({block: 'nearest'})`, but only ever scrolls the closest scroller, and keeps
 * `margin` px free around the element, plus `coveredTop` px for e.g. a sticky toolbar. */
export function scrollWholeElementIntoView(
  element: Element,
  {margin = 0, coveredTop = 0}: {margin?: number, coveredTop?: number} = {},
) {
  const scroller = getClosestVerticalScroller(element)
  if (!scroller) {
    return
  }
  const item = element.getBoundingClientRect()
  const view = scroller.getBoundingClientRect()
  const delta = getScrollDeltaToReveal(
    {top: item.top - margin, bottom: item.bottom + margin},
    {top: view.top + coveredTop, bottom: view.bottom},
  )
  if (delta) {
    scroller.scrollBy({top: delta, behavior: 'instant'})
  }
}

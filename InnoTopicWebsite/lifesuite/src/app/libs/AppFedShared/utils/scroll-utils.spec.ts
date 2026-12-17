import {afterEach, describe, expect, it} from 'vitest'
import {getScrollDeltaToReveal, scrollWholeElementIntoView} from './scroll-utils'

describe('getScrollDeltaToReveal', () => {
  const view = {top: 100, bottom: 500}

  it.each([
    ['fully visible', {top: 100, bottom: 500}, 0],
    ['cut off at the top', {top: 80, bottom: 120}, -20],
    ['cut off at the bottom', {top: 480, bottom: 530}, 30],
    ['taller than the view, starting inside it', {top: 300, bottom: 900}, 200],
    ['taller than the view, ending inside it', {top: -300, bottom: 300}, -200],
    ['already filling the view', {top: 0, bottom: 900}, 0],
  ])('%s', (_, item, expected) => {
    expect(getScrollDeltaToReveal(item, view)).toBe(expected)
  })
})

describe('scrollWholeElementIntoView', () => {
  let host: HTMLElement

  afterEach(() => host.remove())

  /** Same structure as ion-content: the scroller is in a shadow root, the content is slotted. */
  function createRows() {
    host = document.createElement('div')
    host.attachShadow({mode: 'open'}).innerHTML = '<div style="height: 200px; overflow-y: auto"><slot></slot></div>'
    host.innerHTML = '<div class="row" style="height: 50px"></div>'.repeat(20)
    document.body.append(host)
    const scroller = host.shadowRoot!.firstElementChild!
    return {scroller, rows: [...host.querySelectorAll('.row')]}
  }

  it('reveals a row below the view, with the margin', () => {
    const {scroller, rows} = createRows()
    scrollWholeElementIntoView(rows[5], {margin: 10})
    expect(scroller.scrollTop).toBe(300 + 10 - 200)
  })

  it('reveals a row above the view, clear of what covers the top', () => {
    const {scroller, rows} = createRows()
    scroller.scrollTop = 400
    scrollWholeElementIntoView(rows[5], {margin: 10, coveredTop: 30})
    expect(scroller.scrollTop).toBe(250 - 10 - 30)
  })

  it('does not move when the row is already in view', () => {
    const {scroller, rows} = createRows()
    scroller.scrollTop = 200
    scrollWholeElementIntoView(rows[5], {margin: 10})
    expect(scroller.scrollTop).toBe(200)
  })
})

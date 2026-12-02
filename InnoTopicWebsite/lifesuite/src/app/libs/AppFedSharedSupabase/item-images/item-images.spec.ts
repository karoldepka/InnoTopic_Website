import {describe, expect, it} from 'vitest'
import {
  base64ToBytes,
  contentAddressedImagePath,
  findEmbeddedBase64Images,
  findItemImageUrls,
  itemImagesPublicUrlPrefix,
  sha256Hex,
} from './item-images'

const PREFIX = itemImagesPublicUrlPrefix('https://proj.supabase.co/')

describe('item-images', () => {
  it('builds the public URL prefix without a double slash', () => {
    expect(PREFIX).toBe('https://proj.supabase.co/storage/v1/object/public/item-images/')
  })

  it('finds inline base64 images in img src and CSS url(), ignoring non-base64 data URIs', () => {
    const html = '<p>x<img style="a" src="data:image/png;base64,iVBORw0KGgo=">'
      + '<span style="background:url(data:image/webp;base64,UklGRg==)"></span>'
      + '<img src="data:image/svg+xml;charset=utf-8,%3Csvg%3E"></p>'
    const images = findEmbeddedBase64Images(html)
    expect(images.map(i => [i.mime, i.base64])).toEqual([
      ['image/png', 'iVBORw0KGgo='],
      ['image/webp', 'UklGRg=='],
    ])
    expect(html.includes(images[0].dataUri)).toBe(true)
    expect(images[0].dataUri).toBe('data:image/png;base64,iVBORw0KGgo=')
  })

  it('tolerates line breaks inside the base64 payload', () => {
    const [image] = findEmbeddedBase64Images('<img src="data:image/png;base64,iVBO\r\nRw0K">')
    expect(image.base64).toBe('iVBORw0K')
    expect(image.dataUri).toBe('data:image/png;base64,iVBO\r\nRw0K')
  })

  it('finds item-image URLs, deduped, and stops at the attribute boundary', () => {
    const a = `${PREFIX}uid/aaa.png`
    const b = `${PREFIX}uid/bbb.webp`
    const html = `<img src="${a}"><img src='${b}'><div style="background:url(${a})"></div>`
      + '<img src="https://elsewhere.example/x.png">'
    expect(findItemImageUrls(html, PREFIX)).toEqual([a, b])
    expect(findItemImageUrls(null, PREFIX)).toEqual([])
  })

  it('content-addresses by SHA-256 of the decoded bytes', async () => {
    const bytes = base64ToBytes(btoa('abc'))
    const hash = await sha256Hex(bytes)
    expect(hash).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
    expect(contentAddressedImagePath('uid1', hash, 'image/jpeg')).toBe(`uid1/${hash}.jpg`)
    expect(contentAddressedImagePath('uid1', hash, 'image/svg+xml')).toBe(`uid1/${hash}.svg`)
  })
})

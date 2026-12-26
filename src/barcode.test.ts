import { readFileSync } from 'node:fs'
import { beforeAll, describe, expect, it } from 'vitest'
import { prepareZXingModule, readBarcodes, writeBarcode } from 'zxing-wasm/full'
import { makeConfirmer, READ_OPTIONS, readBarcodeNumber, visiblePart } from './barcode'

describe('a typed number', () => {
  it('is written the way Open Food Facts does', () => {
    expect(readBarcodeNumber('5901234123457')).toBe('5901234123457')
    expect(readBarcodeNumber('0 36000 29145 2')).toBe('0036000291452')
    expect(readBarcodeNumber('96385074')).toBe('96385074')
  })
  it('expands short codes', () => {
    expect(readBarcodeNumber('04252614')).toBe('0042100005264')
    expect(readBarcodeNumber('01234565')).toBe('0012345000065')
  })
  it.each(['', '5901234123458', '036000291453', '96385075', '12345', 'abc', '0000000000000', '59012341234570'])(
    'refuses %j', (text) => expect(readBarcodeNumber(text)).toBeNull(),
  )
})

describe('the scanner', () => {
  beforeAll(() => {
    const wasmBinary = new Uint8Array(readFileSync('node_modules/zxing-wasm/dist/full/zxing_full.wasm')).buffer
    prepareZXingModule({ overrides: { wasmBinary } })
  })
  it.each([
    ['EAN13', '5901234123457'], ['EAN8', '96385074'], ['UPCA', '036000291452'],
    ['UPCE', '04252614'], ['UPCE', '01234565'], ['UPCE', '01234531'], ['UPCE', '01234543'],
  ] as const)('reads %s %s the same as typing it', async (format, text) => {
    const { image, error } = await writeBarcode(text, { format, scale: 4 })
    expect(error).toBe('')
    const [found] = await readBarcodes(image!, READ_OPTIONS)
    expect(found!.text).toBe(readBarcodeNumber(text))
  })
  it('ignores other kinds of code', async () => {
    const { image } = await writeBarcode('https://example.com', { format: 'QRCode', scale: 4 })
    expect(await readBarcodes(image!, READ_OPTIONS)).toEqual([])
  })
})

it('reads only the part of the picture on screen', () => {
  expect(visiblePart(1080, 1920, 4 / 3)).toEqual({ x: 0, y: 555, width: 1080, height: 810 })
  expect(visiblePart(1920, 1080, 4 / 3)).toEqual({ x: 240, y: 0, width: 1440, height: 1080 })
})

describe('confirming', () => {
  const run = (reads: (string | null)[]) => {
    const confirm = makeConfirmer()
    return reads.map(confirm)
  }
  it('needs three matching reads, and ignores moments with none', () => {
    expect(run(['1', null, '1', '1'])).toEqual([null, null, null, '1'])
  })
  it('starts over when a different number shows up', () => {
    expect(run(['1', '1', '2', '1', '1', '1', '1', '1'])).toEqual([null, null, null, null, null, null, null, '1'])
  })
})

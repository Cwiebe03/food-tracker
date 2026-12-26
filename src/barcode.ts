import type { ReaderOptions } from 'zxing-wasm/reader'

/** The kinds of barcode printed on groceries. */
export const READ_OPTIONS: ReaderOptions = {
  formats: ['EAN13', 'EAN8', 'UPCA', 'UPCE'],
  maxNumberOfSymbols: 1,
  tryInvert: false,
  // Stricter than the default 2. Blurry pictures can give a wrong number that still passes the check digit.
  minLineCount: 8,
}

/** The last digit of a barcode is worked out from the others, which catches most misreads. */
function hasGoodCheckDigit(digits: string): boolean {
  const sum = [...digits].reverse().reduce((total, d, i) => total + Number(d) * (i % 2 === 0 ? 1 : 3), 0)
  return sum % 10 === 0
}

/** Short 8-digit codes on small packages are a squeezed version of a 12-digit one. */
function expandShortCode(digits: string): string {
  const [system, a, b, c, d, e, last, check] = [...digits] as [string, string, string, string, string, string, string, string]
  const middle =
    last <= '2'
      ? `${a}${b}${last}0000${c}${d}${e}`
      : last === '3'
        ? `${a}${b}${c}00000${d}${e}`
        : last === '4'
          ? `${a}${b}${c}${d}00000${e}`
          : `${a}${b}${c}${d}${e}0000${last}`
  return `${system}${middle}${check}`
}

/** Reads a typed barcode number the way Open Food Facts writes it. null = not a real barcode. */
export function readBarcodeNumber(text: string): string | null {
  const digits = text.replace(/[\s-]/g, '')
  if (!/^\d+$/.test(digits) || /^0+$/.test(digits)) return null
  if (digits.length === 8) {
    if (/^[01]/.test(digits)) {
      const full = expandShortCode(digits)
      if (hasGoodCheckDigit(full)) return `0${full}`
    }
    return hasGoodCheckDigit(digits) ? digits : null
  }
  if (digits.length !== 12 && digits.length !== 13) return null
  return hasGoodCheckDigit(digits) ? digits.padStart(13, '0') : null
}

/** The part of the camera picture that shows in a box, when the picture is cropped to fill it. */
export function visiblePart(width: number, height: number, boxShape: number) {
  const w = Math.min(width, height * boxShape)
  const h = Math.min(height, width / boxShape)
  return { x: Math.round((width - w) / 2), y: Math.round((height - h) / 2), width: Math.round(w), height: Math.round(h) }
}

const MATCHES_NEEDED = 3
const READS_COMPARED = 5

/**
 * Accepts a code after three matching reads, with no different code among the last five.
 * A blurry barcode tends to give changing numbers, and logging the wrong food is worse than waiting.
 */
export function makeConfirmer() {
  const reads: string[] = []
  return (code: string | null): string | null => {
    if (code === null) return null
    reads.push(code)
    if (reads.length > READS_COMPARED) reads.shift()
    return reads.length >= MATCHES_NEEDED && reads.every((read) => read === code) ? code : null
  }
}

import { createWorker, type Page, PSM, type Worker } from 'tesseract.js'
import { addsUp, isRightWayRound, labelWords, type LabelReading, type Look, lookAtText, settle } from './label'

const FOLDER = `${import.meta.env.BASE_URL}reader`
/** Big enough to read small print, small enough to be quick on a phone. */
const LONG_SIDE = 2000
const LIMIT_MS = 60_000
/** After this long, use what's been read instead of looking again. */
const ENOUGH_MS = 15_000

let starting: Promise<Worker> | undefined

/** Starts the reader. The first time needs a connection; after that it's saved on the phone. */
export function startReader(): Promise<Worker> {
  starting ??= (async () => {
    // Fetching everything first saves it for offline use, and shows a lost connection straight away.
    await Promise.all(
      ['worker.js', 'core.js', 'eng.traineddata.gz'].map(async (file) => {
        const response = await fetch(`${FOLDER}/${file}`)
        if (!response.ok) throw new Error(`${file}: ${response.status}`)
        await response.arrayBuffer()
      }),
    )
    const worker = await createWorker('eng', 1, {
      workerPath: `${FOLDER}/worker.js`,
      corePath: new URL(`${FOLDER}/core.js`, location.href).href,
      langPath: new URL(FOLDER, location.href).href,
      workerBlobURL: false,
      cacheMethod: 'none', // the app's own offline copy is enough
    })
    return worker
  })().catch((error: unknown) => {
    starting = undefined // let the next try start again
    throw error
  })
  return starting
}

/** Frees the memory it uses, which is a lot for a phone. */
export function stopReader() {
  void starting?.then((worker) => worker.terminate()).catch(() => {})
  starting = undefined
}

type Turn = 0 | 90 | 270
/** Part of a picture, as fractions of its width and height. */
interface Box {
  left: number
  top: number
  right: number
  bottom: number
}
const WHOLE: Box = { left: 0, top: 0, right: 1, bottom: 1 }

async function load(photo: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(photo)
  try {
    const image = new Image()
    image.src = url
    await image.decode() // turned the right way up by the browser
    return image
  } finally {
    URL.revokeObjectURL(url)
  }
}

/** Draws the picture, or part of it, turned clockwise and as big as the reader can use. */
function draw(canvas: HTMLCanvasElement, image: HTMLImageElement, turn: Turn, box: Box) {
  const { naturalWidth: w, naturalHeight: h } = image
  const [fullWidth, fullHeight] = turn === 0 ? [w, h] : [h, w]
  const width = fullWidth * (box.right - box.left)
  const height = fullHeight * (box.bottom - box.top)
  const scale = Math.min(LONG_SIDE / Math.max(width, height), 2)
  canvas.width = Math.round(width * scale)
  canvas.height = Math.round(height * scale)
  const context = canvas.getContext('2d', { willReadFrequently: true })!
  context.imageSmoothingQuality = 'high'
  context.scale(scale, scale)
  context.translate(-box.left * fullWidth, -box.top * fullHeight)
  if (turn === 90) context.transform(0, 1, -1, 0, h, 0)
  if (turn === 270) context.transform(0, -1, 1, 0, 0, w)
  context.drawImage(image, 0, 0)
}

/** Turns the picture grey and evens out shadows, by comparing each spot with its surroundings. */
export function evenOut({ data, width, height }: ImageData) {
  const grey = new Float32Array(width * height)
  for (let i = 0; i < grey.length; i++) {
    grey[i] = data[i * 4]! * 0.299 + data[i * 4 + 1]! * 0.587 + data[i * 4 + 2]! * 0.114
  }
  // Running totals, so the average of any box takes four look-ups.
  const sums = new Float64Array((width + 1) * (height + 1))
  for (let y = 0; y < height; y++) {
    let row = 0
    for (let x = 0; x < width; x++) {
      row += grey[y * width + x]!
      sums[(y + 1) * (width + 1) + x + 1] = sums[y * (width + 1) + x + 1]! + row
    }
  }
  const reach = Math.round(Math.max(width, height) / 40)
  for (let y = 0; y < height; y++) {
    const top = Math.max(0, y - reach)
    const bottom = Math.min(height, y + reach + 1)
    for (let x = 0; x < width; x++) {
      const left = Math.max(0, x - reach)
      const right = Math.min(width, x + reach + 1)
      const total =
        sums[bottom * (width + 1) + right]! -
        sums[top * (width + 1) + right]! -
        sums[bottom * (width + 1) + left]! +
        sums[top * (width + 1) + left]!
      const average = total / ((bottom - top) * (right - left))
      const value = Math.max(0, Math.min(255, 200 + (grey[y * width + x]! - average) * 1.6))
      const i = (y * width + x) * 4
      data[i] = data[i + 1] = data[i + 2] = value
    }
  }
}

/** Reads a label photo on the phone. If one look isn't enough, more looks fill gaps and catch mistakes. */
export async function readLabelPhoto(photo: Blob): Promise<LabelReading> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const tooSlow = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('too slow')), LIMIT_MS)
  })
  try {
    return await Promise.race([lookUntilClear(photo), tooSlow])
  } catch (error) {
    stopReader() // it may be stuck, so the next try gets a fresh one
    throw error
  } finally {
    clearTimeout(timer)
  }
}

/** Where the label is, from the label words found, with room for lines that weren't recognized. */
function findLabel(page: Page, canvas: HTMLCanvasElement): Box {
  const lines = (page.blocks ?? []).flatMap((block) => block.paragraphs.flatMap((paragraph) => paragraph.lines))
  const found = lines.filter((line) => labelWords(line.text).size > 0)
  const words = found.flatMap((line) => line.words.filter((word) => labelWords(word.text).size > 0))
  if (words.length < 5) return WHOLE
  const left = Math.min(...words.map((word) => word.bbox.x0))
  const right = Math.max(...found.map((line) => line.bbox.x1)) // the numbers are to the right of the words
  const top = Math.min(...words.map((word) => word.bbox.y0))
  const bottom = Math.max(...words.map((word) => word.bbox.y1))
  const aside = (right - left) * 0.1
  return {
    left: Math.max(0, (left - aside) / canvas.width),
    right: Math.min(1, (right + aside) / canvas.width),
    top: Math.max(0, (top - (bottom - top) * 0.25) / canvas.height), // the serving size is above
    bottom: Math.min(1, (bottom + (bottom - top) * 0.1) / canvas.height),
  }
}

/** Each way of looking misreads different things. Together they read more than any one alone. */
const MORE_LOOKS = [
  { zoom: false, even: false, mode: PSM.SINGLE_COLUMN },
  { zoom: true, even: true, mode: PSM.SINGLE_COLUMN },
  { zoom: false, even: true, mode: PSM.SINGLE_BLOCK },
]

async function lookUntilClear(photo: Blob): Promise<LabelReading> {
  const [worker, image] = await Promise.all([startReader(), load(photo)])
  const canvas = document.createElement('canvas')
  const look = async (mode: PSM) => {
    await worker.setParameters({ tessedit_pageseg_mode: mode })
    return (await worker.recognize(canvas, { rotateAuto: true }, { text: true, blocks: true })).data
  }
  const isClear = (reading: LabelReading) => addsUp(reading.per, reading.light) && reading.serving !== null

  // Jars often have the label sideways. If names are missing, turn the photo and keep whichever way shows the most.
  let best: { turn: Turn; words: number; look: Look; box: Box } | undefined
  for (const turn of [0, 90, 270] as const) {
    draw(canvas, image, turn, WHOLE)
    const page = await look(PSM.SINGLE_BLOCK)
    const words = labelWords(page.text)
    if (!best || words.size > best.words) {
      best = { turn, words: words.size, look: lookAtText(page.text), box: findLabel(page, canvas) }
    }
    if (isRightWayRound(words) || (turn === 90 && best.words >= 6)) break
  }
  const { turn, box, look: first } = best!
  const looks = [first]
  let reading = settle(looks)

  const began = Date.now()
  for (const { zoom, even, mode } of MORE_LOOKS) {
    if (isClear(reading) || Date.now() - began > ENOUGH_MS) break
    draw(canvas, image, turn, zoom ? box : WHOLE)
    if (even) {
      const context = canvas.getContext('2d')!
      const pixels = context.getImageData(0, 0, canvas.width, canvas.height)
      evenOut(pixels)
      context.putImageData(pixels, 0, 0)
    }
    looks.push(lookAtText((await look(mode)).text))
    reading = settle(looks)
  }
  return reading
}

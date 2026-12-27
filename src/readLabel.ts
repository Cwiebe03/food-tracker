import { createWorker, PSM, type Worker } from 'tesseract.js'
import { addsUp, type LabelReading, type Look, lookAtText, settle } from './label'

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

async function draw(photo: Blob): Promise<HTMLCanvasElement> {
  const url = URL.createObjectURL(photo)
  try {
    const image = new Image()
    image.src = url
    await image.decode() // turned the right way up by the browser
    const scale = LONG_SIDE / Math.max(image.naturalWidth, image.naturalHeight)
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(image.naturalWidth * Math.min(scale, 2))
    canvas.height = Math.round(image.naturalHeight * Math.min(scale, 2))
    const context = canvas.getContext('2d', { willReadFrequently: true })!
    context.imageSmoothingQuality = 'high'
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    return canvas
  } finally {
    URL.revokeObjectURL(url)
  }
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

/** Each way of looking misreads different things. Together they read more than any one alone. */
const WAYS = [
  { even: false, mode: PSM.SINGLE_BLOCK },
  { even: false, mode: PSM.SINGLE_COLUMN },
  { even: true, mode: PSM.SINGLE_COLUMN },
  { even: true, mode: PSM.SINGLE_BLOCK },
]

async function lookUntilClear(photo: Blob): Promise<LabelReading> {
  const [worker, canvas] = await Promise.all([startReader(), draw(photo)])
  const looks: Look[] = []
  const began = Date.now()
  let evened = false
  for (const { even, mode } of WAYS) {
    if (even && !evened) {
      const context = canvas.getContext('2d')!
      const pixels = context.getImageData(0, 0, canvas.width, canvas.height)
      evenOut(pixels)
      context.putImageData(pixels, 0, 0)
      evened = true
    }
    await worker.setParameters({ tessedit_pageseg_mode: mode })
    looks.push(lookAtText((await worker.recognize(canvas, { rotateAuto: true })).data.text))
    const reading = settle(looks)
    if (addsUp(reading.per, reading.light) && reading.serving) return reading
    if (Date.now() - began > ENOUGH_MS) break
  }
  return settle(looks)
}

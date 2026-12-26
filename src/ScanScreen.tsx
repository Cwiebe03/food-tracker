import { useEffect, useRef, useState } from 'react'
import { prepareZXingModule, readBarcodes } from 'zxing-wasm/reader'
import wasmUrl from 'zxing-wasm/reader/zxing_reader.wasm?url'
import { makeConfirmer, READ_OPTIONS, readBarcodeNumber, visiblePart } from './barcode'

// Kept with the app, so scanning works offline and nothing is fetched from another site.
prepareZXingModule({ overrides: { locateFile: () => wasmUrl } })

/** Matches the shape of the camera box in the styles. */
const BOX_SHAPE = 4 / 3
const PAUSE_MS = 80
/** After this long, suggest what usually helps. */
const HELP_MS = 8_000

function cameraProblem(error: unknown): string {
  const name = error instanceof DOMException ? error.name : ''
  if (name === 'NotAllowedError') {
    return 'The camera isn’t allowed. Tap Try again and choose Allow. If it doesn’t ask, open the iPhone’s Settings, find Safari, and allow Camera.'
  }
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'No camera was found.'
  if (name === 'NotReadableError') return 'Another app is using the camera. Close it, then try again.'
  return 'The camera didn’t start. Try again, or type the number below.'
}

interface Props {
  onCode: (code: string) => void
  onBack: () => void
}

export default function ScanScreen({ onCode, onBack }: Props) {
  const video = useRef<HTMLVideoElement>(null)
  const [attempt, setAttempt] = useState(0)
  const [ready, setReady] = useState(false)
  const [slow, setSlow] = useState(false)
  const [problem, setProblem] = useState<string>()
  const [text, setText] = useState('')
  const [tried, setTried] = useState(false)
  const found = useRef(onCode)
  found.current = onCode

  useEffect(() => {
    let stopped = false
    let stream: MediaStream | undefined
    const stop = () => {
      stopped = true
      stream?.getTracks().forEach((track) => track.stop())
    }

    async function start() {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('no camera support')
      stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
      })
      const picture = video.current
      if (stopped || !picture) return stop() // left the screen while the phone was asking
      picture.srcObject = stream
      await picture.play()
      if (stopped) return
      setReady(true)

      const canvas = document.createElement('canvas')
      const context = canvas.getContext('2d', { willReadFrequently: true })!
      const confirm = makeConfirmer()
      let lastFrame = -1
      while (!stopped) {
        // The same frame twice would agree with itself, which proves nothing.
        if (picture.videoWidth > 0 && picture.currentTime !== lastFrame) {
          lastFrame = picture.currentTime
          const part = visiblePart(picture.videoWidth, picture.videoHeight, BOX_SHAPE)
          canvas.width = part.width
          canvas.height = part.height
          context.drawImage(picture, part.x, part.y, part.width, part.height, 0, 0, part.width, part.height)
          const [result] = await readBarcodes(context.getImageData(0, 0, part.width, part.height), READ_OPTIONS)
          const code = confirm(result?.isValid ? readBarcodeNumber(result.text) : null)
          if (code && !stopped) {
            stop()
            found.current(code)
            return
          }
        }
        await new Promise((resolve) => setTimeout(resolve, PAUSE_MS))
      }
    }

    setProblem(undefined)
    setReady(false)
    setSlow(false)
    start().catch((error: unknown) => {
      if (stopped) return
      stop()
      setReady(false)
      setProblem(cameraProblem(error))
    })
    const help = setTimeout(() => setSlow(true), HELP_MS)

    // The phone freezes the camera when the app is hidden, so turn it off and start fresh after.
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') stop()
      else setAttempt((n) => n + 1)
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      stop()
      clearTimeout(help)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [attempt])

  const typed = readBarcodeNumber(text)
  return (
    <main>
      <header>
        <h1>Scan a barcode</h1>
        <button className="plain" onClick={onBack}>
          Cancel
        </button>
      </header>
      {problem ? (
        <section className="card">
          <p role="alert">{problem}</p>
          <button className="wide secondary" onClick={() => setAttempt((n) => n + 1)}>
            Try again
          </button>
        </section>
      ) : (
        <>
          <div className="camera">
            <video ref={video} playsInline muted autoPlay aria-label="Camera" />
            {ready && <div className="aim" aria-hidden="true" />}
          </div>
          <p role="status">
            {!ready
              ? 'Starting the camera…'
              : slow
                ? 'Still looking. Hold the phone about 20 cm away, keep it steady, and add light if you can.'
                : 'Point the camera at the barcode.'}
          </p>
        </>
      )}
      <form
        className="card"
        noValidate
        onSubmit={(event) => {
          event.preventDefault()
          setTried(true)
          if (typed) onCode(typed)
        }}
      >
        <div className="field">
          <label htmlFor="barcode">Or type the number</label>
          <input
            id="barcode"
            inputMode="numeric"
            autoComplete="off"
            value={text}
            onChange={(event) => {
              setText(event.target.value)
              setTried(false)
            }}
            aria-invalid={tried && !typed ? true : undefined}
          />
          {tried && !typed && (
            <p className="error">That number doesn’t look right. Include the small digits at each end.</p>
          )}
        </div>
        <button className="wide secondary">Look it up</button>
      </form>
    </main>
  )
}

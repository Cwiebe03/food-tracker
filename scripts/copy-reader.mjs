// Copies the label reader (Tesseract, Apache-2.0) into the app, so photos are read on the phone
// and nothing is fetched from another site. Runs by itself before "dev" and "build".
import { cpSync, mkdirSync, rmSync } from 'node:fs'

const to = 'public/reader'
rmSync(to, { recursive: true, force: true })
mkdirSync(to, { recursive: true })
for (const [from, name] of [
  ['tesseract.js/dist/worker.min.js', 'worker.js'],
  ['tesseract.js-core/tesseract-core-simd-lstm.wasm.js', 'core.js'],
  ['@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz', 'eng.traineddata.gz'],
  ['tesseract.js-core/LICENSE', 'LICENSE.txt'],
]) {
  cpSync(`node_modules/${from}`, `${to}/${name}`)
}

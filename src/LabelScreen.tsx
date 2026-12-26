import { useEffect, useRef, useState } from 'react'
import { formatShortDay } from './day'
import type { LastAmount } from './foods'
import { addsUp, type LabelReading, type LabelServing, SERVING_PORTION } from './label'
import { NumberField } from './NumberField'
import { entryNutrients, type Nutrient, NUTRIENTS, type Nutrients, parseNumber } from './nutrition'
import { readLabelPhoto, startReader, stopReader } from './readLabel'
import { useSaving } from './useSaving'

export interface LabelDetails {
  name: string
  serving: LabelServing | null
  per: Nutrients
  chosen: LastAmount
}

/** Same order as the label. */
const FIELDS: [Nutrient, string][] = [['calories', 'Calories'], ['fat', 'Fat'], ['carbs', 'Carbs'], ['protein', 'Protein']]

type Stage =
  | { name: 'start'; problem?: string }
  | { name: 'reading'; photo: string }
  | { name: 'check'; photo: string; reading: LabelReading }

interface Props {
  /** The earlier day it goes on, or nothing for today. */
  pastDay?: string
  onSave: (details: LabelDetails) => Promise<void>
  onType: () => void
  onBack: () => void
}

export default function LabelScreen({ pastDay, onSave, onType, onBack }: Props) {
  const [stage, setStage] = useState<Stage>({ name: 'start' })
  const attempt = useRef(0)
  const photo = stage.name === 'start' ? undefined : stage.photo

  useEffect(() => {
    startReader().catch(() => {}) // a head start; problems are shown once there's a photo
    return () => {
      attempt.current++
      stopReader()
    }
  }, [])
  useEffect(() => () => {
    if (photo) URL.revokeObjectURL(photo)
  }, [photo])
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [stage])

  async function read(file: File) {
    const ticket = ++attempt.current
    const url = URL.createObjectURL(file)
    setStage({ name: 'reading', photo: url })
    let next: Stage
    try {
      const reading = await readLabelPhoto(file)
      const found = NUTRIENTS.some((n) => reading.per[n] !== null)
      next = found
        ? { name: 'check', photo: url, reading }
        : {
            name: 'start',
            problem: 'No nutrition values could be read. Get closer so the label fills the picture, hold steady, and tilt it away from glare.',
          }
    } catch {
      next = {
        name: 'start',
        problem: navigator.onLine
          ? 'That didn’t work. Please try again.'
          : 'The label reader isn’t on your phone yet. Connect once to download it, and it will work offline after that.',
      }
    }
    if (ticket === attempt.current) setStage(next)
  }

  const picker = (text: string, camera: boolean, main = false) => (
    <label className={main ? 'file main' : 'file'}>
      <input
        type="file"
        accept="image/*"
        {...(camera && { capture: 'environment' as const })}
        onChange={(event) => {
          const file = event.target.files?.[0]
          event.target.value = '' // so the same picture can be picked again
          if (file) void read(file)
        }}
      />
      <span>{text}</span>
    </label>
  )

  return (
    <main>
      <header>
        <h1>{stage.name === 'check' ? 'Check the label' : 'Nutrition label'}</h1>
        <button className="plain" onClick={onBack}>
          Cancel
        </button>
      </header>
      {photo && <img className="label-photo" src={photo} alt="Your photo of the label" />}
      {stage.name === 'reading' && <p role="status">Reading the label… This can take up to 30 seconds.</p>}
      {stage.name === 'start' && (
        <>
          {stage.problem && (
            <p className="card warning" role="alert">
              {stage.problem}
            </p>
          )}
          <p>
            Fill the picture with the Nutrition Facts box, from the serving size down to the protein. You’ll
            check the numbers before anything is saved.
          </p>
          <div className="stack">
            {picker('Take a photo', true, true)}
            {picker('Choose a photo', false)}
            <button className="wide secondary" onClick={onType}>
              Type it in instead
            </button>
          </div>
          <p className="note after">The photo is read on your phone. It’s never sent anywhere or saved.</p>
        </>
      )}
      {stage.name === 'check' && (
        <>
          <CheckForm key={stage.photo} reading={stage.reading} pastDay={pastDay} onSave={onSave} />
          {picker('Take another photo', true)}
        </>
      )}
    </main>
  )
}

function CheckForm({ reading, pastDay, onSave }: Pick<Props, 'pastDay' | 'onSave'> & { reading: LabelReading }) {
  const [name, setName] = useState('')
  const [size, setSize] = useState(String(reading.serving?.size ?? ''))
  const [unit, setUnit] = useState(reading.serving?.unit ?? 'g')
  const [text, setText] = useState(
    () => Object.fromEntries(NUTRIENTS.map((n) => [n, String(reading.per[n] ?? '')])) as Record<Nutrient, string>,
  )
  const [amount, setAmount] = useState('1')
  const [byWeight, setByWeight] = useState(false)
  const [tried, setTried] = useState(false)
  const { busy, failed, run } = useSaving()

  const per = Object.fromEntries(NUTRIENTS.map((n) => [n, parseNumber(text[n])])) as Nutrients
  const sizeValue = parseNumber(size)
  const sizeWrong = (size.trim() !== '' && !sizeValue) || (byWeight && !sizeValue)
  const amountValue = parseNumber(amount)
  const servings = amountValue && (byWeight ? (sizeValue ? amountValue / sizeValue : null) : amountValue)
  const eaten = servings ? entryNutrients({ basis: 'serving', amount: servings, per }) : null
  const unread = FIELDS.filter(([n]) => reading.per[n] === null).map(([, label]) => label.toLowerCase())
  const unitName = unit === 'g' ? 'grams' : 'millilitres'

  const errorFor = (n: Nutrient) => {
    if (text[n].trim() && per[n] === null) return 'Enter a number'
    if (n === 'calories' && tried && per.calories === null) return 'Enter the calories'
    return text[n].trim() === '' && reading.per[n] === null ? 'Not read clearly' : undefined
  }

  function save(event: React.FormEvent) {
    event.preventDefault()
    setTried(true)
    const badText = NUTRIENTS.some((n) => text[n].trim() && per[n] === null)
    if (!name.trim() || per.calories === null || badText || sizeWrong || !amountValue) return
    void run(() =>
      onSave({
        name: name.trim(),
        serving: sizeValue ? { size: sizeValue, unit } : null,
        per,
        chosen: { amount: amountValue, portion: byWeight || !sizeValue ? null : SERVING_PORTION },
      }),
    )
  }

  return (
    <form className="card" onSubmit={save} noValidate>
      <p className="note">
        {unread.length === 0
          ? 'Compare every number with the package. A photo can be misread.'
          : `Couldn’t read the ${unread.join(', ').replace(/, ([^,]*)$/, ' and $1')}. Fill in what’s missing, and compare the other numbers with the package.`}
      </p>
      <div className="field">
        <label htmlFor="food-name">Food</label>
        <input
          id="food-name"
          autoComplete="off"
          enterKeyHint="done"
          placeholder="Name it, so you can find it again"
          value={name}
          onChange={(event) => setName(event.target.value)}
          aria-invalid={tried && !name.trim() ? true : undefined}
        />
        {tried && !name.trim() && <p className="error">Enter a name</p>}
      </div>
      <div className="grid">
        <NumberField
          label="One serving is"
          value={size}
          onChange={setSize}
          error={sizeWrong ? 'Enter the serving size' : undefined}
        />
        <div className="field">
          <label htmlFor="serving-unit">Unit</label>
          <select id="serving-unit" value={unit} onChange={(event) => setUnit(event.target.value as LabelServing['unit'])}>
            <option value="g">grams</option>
            <option value="ml">millilitres</option>
          </select>
        </div>
        {FIELDS.map(([n, label]) => (
          <NumberField
            key={n}
            label={label}
            unit={n === 'calories' ? undefined : 'g'}
            value={text[n]}
            onChange={(value) => setText({ ...text, [n]: value })}
            error={errorFor(n)}
          />
        ))}
      </div>
      {addsUp(per, reading.light) === false && (
        <p className="card warning">
          <strong>Check these again.</strong> The calories don’t match the fat, carbs and protein. A decimal
          point may have been missed.
        </p>
      )}
      <fieldset>
        <legend>How much did you eat?</legend>
        <div className="choice">
          {[false, true].map((weight) => (
            <label key={String(weight)}>
              <input
                type="radio"
                name="measure"
                checked={byWeight === weight}
                onChange={() => {
                  setByWeight(weight)
                  setAmount(weight ? '' : '1') // 1 serving isn't 1 g
                }}
              />
              <span>{weight ? unitName[0]!.toUpperCase() + unitName.slice(1) : 'Servings'}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <NumberField
        label={byWeight ? `How many ${unitName}` : 'How many servings'}
        value={amount}
        onChange={setAmount}
        error={tried && !amountValue ? 'Enter a number above 0' : undefined}
      />
      {failed && <p className="error" role="alert">That didn’t save. Please try again.</p>}
      <button className="wide" disabled={busy}>
        Add to {pastDay ? formatShortDay(pastDay) : 'today'}
        {eaten && eaten.calories !== null && ` · ${Math.round(eaten.calories).toLocaleString('en-CA')} cal`}
      </button>
    </form>
  )
}

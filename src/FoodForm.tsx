import { useState } from 'react'
import { diaryDay } from './day'
import { NumberField } from './NumberField'
import { type Basis, type Entry, entryNutrients, type Nutrient, NUTRIENTS, parseNumber } from './nutrition'

const FIELDS: Record<Nutrient, { label: string; unit?: string }> = {
  calories: { label: 'Calories' },
  protein: { label: 'Protein', unit: 'g' },
  fat: { label: 'Fat', unit: 'g' },
  carbs: { label: 'Carbs', unit: 'g' },
}

interface Props {
  /** The entry to change, or nothing to add a new one. */
  entry?: Entry
  onSave: (entry: Entry) => Promise<void>
  onDelete: (id: string) => Promise<void>
  onBack: () => void
}

export function FoodForm({ entry, onSave, onDelete, onBack }: Props) {
  const [name, setName] = useState(entry?.name ?? '')
  const [basis, setBasis] = useState<Basis>(entry?.basis ?? 'serving')
  const [amount, setAmount] = useState(entry ? String(entry.amount) : '1')
  const [text, setText] = useState<Record<Nutrient, string>>(() => ({
    calories: String(entry?.per.calories ?? ''),
    protein: String(entry?.per.protein ?? ''),
    fat: String(entry?.per.fat ?? ''),
    carbs: String(entry?.per.carbs ?? ''),
  }))
  const [tried, setTried] = useState(false)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  const amountValue = parseNumber(amount)
  const per = {
    calories: parseNumber(text.calories),
    protein: parseNumber(text.protein),
    fat: parseNumber(text.fat),
    carbs: parseNumber(text.carbs),
  }
  const errors: Partial<Record<Nutrient, string>> = {}
  for (const n of NUTRIENTS) {
    if (text[n].trim() && per[n] === null) errors[n] = 'Enter a number, or leave blank'
  }
  if (per.calories === null) errors.calories = 'Enter the calories'
  const eaten = amountValue ? entryNutrients({ basis, amount: amountValue, per }).calories : null

  function changeBasis(next: Basis) {
    if (next === basis) return
    setBasis(next)
    setAmount(next === 'serving' ? '1' : '') // 1 serving and 1 g are very different
  }

  async function run(action: () => Promise<void>) {
    setBusy(true)
    setFailed(false)
    try {
      await action()
    } catch {
      setFailed(true)
      setBusy(false)
    }
  }

  function save(event: React.FormEvent) {
    event.preventDefault()
    setTried(true)
    if (!name.trim() || !amountValue || Object.keys(errors).length > 0) return
    void run(() =>
      onSave({
        id: entry?.id ?? crypto.randomUUID(),
        day: entry?.day ?? diaryDay(),
        loggedAt: entry?.loggedAt ?? Date.now(),
        name: name.trim(),
        basis,
        amount: amountValue,
        per,
        source: 'manual',
      }),
    )
  }

  return (
    <main>
      <header>
        <h1>{entry ? 'Edit food' : 'Add food'}</h1>
        <button className="plain" onClick={onBack}>
          Cancel
        </button>
      </header>
      <form className="card" onSubmit={save} noValidate>
        <div className="field">
          <label htmlFor="food-name">Food</label>
          <input
            id="food-name"
            autoComplete="off"
            enterKeyHint="done"
            value={name}
            onChange={(event) => setName(event.target.value)}
            aria-invalid={tried && !name.trim() ? true : undefined}
          />
          {tried && !name.trim() && <p className="error">Enter a name</p>}
        </div>

        <fieldset>
          <legend>Nutrition values are for</legend>
          <div className="choice">
            {(['serving', '100g'] as const).map((option) => (
              <label key={option}>
                <input
                  type="radio"
                  name="basis"
                  checked={basis === option}
                  onChange={() => changeBasis(option)}
                />
                <span>{option === 'serving' ? '1 serving' : '100 g'}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <div className="grid">
          {NUTRIENTS.map((n) => (
            <NumberField
              key={n}
              {...FIELDS[n]}
              value={text[n]}
              onChange={(value) => setText((old) => ({ ...old, [n]: value }))}
              error={tried ? errors[n] : undefined}
            />
          ))}
        </div>
        <p className="note">Leave protein, fat or carbs blank if you don’t know them.</p>

        <NumberField
          label={basis === 'serving' ? 'Servings you ate' : 'Grams you ate'}
          value={amount}
          onChange={setAmount}
          error={tried && !amountValue ? 'Enter a number above 0' : undefined}
        />

        {failed && <p className="error" role="alert">That didn’t save. Please try again.</p>}
        <button className="wide" disabled={busy}>
          {entry ? 'Save changes' : 'Add to today'}
          {eaten !== null && ` · ${Math.round(eaten).toLocaleString('en-CA')} cal`}
        </button>
      </form>
      {entry && (
        <button
          className="plain danger"
          disabled={busy}
          onClick={() => {
            if (confirm(`Delete “${entry.name}” from your diary?`)) void run(() => onDelete(entry.id))
          }}
        >
          Delete this food
        </button>
      )}
    </main>
  )
}

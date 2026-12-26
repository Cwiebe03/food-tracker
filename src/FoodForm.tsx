import { useState } from 'react'
import { FoodFields, readFoodText, toFoodText } from './FoodFields'
import { formatShortDay } from './day'
import { samePer } from './foods'
import { NumberField } from './NumberField'
import { type Entry, entryNutrients, parseNumber, SOURCE_LABEL } from './nutrition'
import { useSaving } from './useSaving'

export type FoodDetails = Pick<Entry, 'name' | 'basis' | 'per' | 'amount'>

interface Props {
  /** The diary entry to change, or nothing to type in a new food. */
  entry?: Entry
  /** The earlier day a new food goes on, or nothing for today. */
  pastDay?: string
  onSave: (details: FoodDetails) => Promise<void>
  onDelete?: () => Promise<void>
  onBack: () => void
}

export function FoodForm({ entry, pastDay, onSave, onDelete, onBack }: Props) {
  const [text, setText] = useState(() => toFoodText(entry))
  const [amount, setAmount] = useState(entry ? String(Number(entry.amount.toFixed(3))) : '1')
  const [tried, setTried] = useState(false)
  const { busy, failed, run } = useSaving()

  const food = readFoodText(text)
  const amountValue = parseNumber(amount)
  const eaten = amountValue ? entryNutrients({ ...food, amount: amountValue }).calories : null

  function save(event: React.FormEvent) {
    event.preventDefault()
    setTried(true)
    if (!food.ok || !amountValue) return
    void run(() => onSave({ name: food.name, basis: food.basis, per: food.per, amount: amountValue }))
  }

  return (
    <main>
      <header>
        <h1>{entry ? 'Edit food' : 'Enter a food'}</h1>
        <button className="plain" onClick={onBack}>
          {entry ? 'Cancel' : 'Back'}
        </button>
      </header>
      {entry && <p>Source: {SOURCE_LABEL[entry.source]}. Changes here only affect this diary entry.</p>}
      <form className="card" onSubmit={save} noValidate>
        {entry && (
          <AmountField basis={text.basis} amount={amount} onChange={setAmount} error={tried && !amountValue} />
        )}
        <FoodFields
          text={text}
          fixedBasis={entry !== undefined && (entry.source !== 'manual' || entry.basis === '100ml' || entry.portion !== undefined)}
          showErrors={tried}
          onChange={(next) => {
            if (next.basis !== text.basis) setAmount(next.basis === 'serving' ? '1' : '') // 1 serving isn't 1 g
            setText(next)
          }}
        />
        {!entry && (
          <AmountField basis={text.basis} amount={amount} onChange={setAmount} error={tried && !amountValue} />
        )}
        {failed && <p className="error" role="alert">That didn’t save. Please try again.</p>}
        <button className="wide" disabled={busy}>
          {entry ? 'Save changes' : `Add to ${pastDay ? formatShortDay(pastDay) : 'today'}`}
          {eaten !== null && ` · ${Math.round(eaten).toLocaleString('en-CA')} cal`}
        </button>
      </form>
      {entry && onDelete && (
        <button
          className="plain danger"
          disabled={busy}
          onClick={() => {
            if (confirm(`Delete “${entry.name}” from your diary?`)) void run(onDelete)
          }}
        >
          Delete from diary
        </button>
      )}
    </main>
  )
}

function AmountField(props: { basis: Entry['basis']; amount: string; onChange: (v: string) => void; error: boolean }) {
  return (
    <NumberField
      label={{ serving: 'Servings you ate', '100g': 'Grams you ate', '100ml': 'Millilitres you had' }[props.basis]}
      value={props.amount}
      onChange={props.onChange}
      error={props.error ? 'Enter a number above 0' : undefined}
    />
  )
}

/** Applies an edit to a diary entry, keeping its source honest. */
export function applyEdit(entry: Entry, details: FoodDetails): Entry {
  const changed = details.name !== entry.name || !samePer(details.per, entry.per)
  const { portion, estimated, ...rest } = entry
  const sameAmount = Math.abs(details.amount - entry.amount) < 0.001
  return {
    ...rest,
    ...details,
    amount: sameAmount ? entry.amount : details.amount,
    source: changed && (entry.source === 'cnf' || entry.source === 'off') ? `${entry.source}-corrected` : entry.source,
    ...(estimated && !changed && { estimated }),
    ...(portion && sameAmount && details.basis === entry.basis && { portion }),
  }
}

import { useState } from 'react'
import { FoodFields, readFoodText, toFoodText } from './FoodFields'
import { type Food, foodName, foodPer, samePer } from './foods'
import { SOURCE_LABEL } from './nutrition'
import { useSaving } from './useSaving'

interface Props {
  food: Food
  onSave: (food: Food) => Promise<void>
  /** Only for foods typed in. */
  onDelete: () => Promise<void>
  onBack: () => void
}

export function CorrectScreen({ food, onSave, onDelete, onBack }: Props) {
  const official = food.source !== 'manual'
  const owner = SOURCE_LABEL[food.source]
  const [text, setText] = useState(() =>
    toFoodText({ name: foodName(food), basis: food.basis, per: foodPer(food) }),
  )
  const [tried, setTried] = useState(false)
  const { busy, failed, run } = useSaving()

  function save(event: React.FormEvent) {
    event.preventDefault()
    setTried(true)
    const { ok, name, basis, per } = readFoodText(text)
    if (!ok) return
    const { correction: _old, ...original } = food
    if (!official) {
      // "2" servings and "2" grams are different, so forget the last amount if that changed.
      const { lastAmount, ...rest } = original
      void run(() => onSave({ ...rest, name, basis, per, ...(basis === food.basis && lastAmount && { lastAmount }) }))
    } else {
      const same = name === food.name && samePer(per, food.per)
      void run(() => onSave(same ? original : { ...original, correction: { name, per } }))
    }
  }

  return (
    <main>
      <header>
        <h1>Correct this food</h1>
        <button className="plain" onClick={onBack}>
          Cancel
        </button>
      </header>
      <p>
        {official
          ? `This saves your own version. The ${owner} values are kept, so you can go back to them.`
          : 'This changes the food for next time.'}{' '}
        Saved meals use the new values too. Food already in your diary stays the same.
      </p>
      <form className="card" onSubmit={save} noValidate>
        <FoodFields text={text} onChange={setText} showErrors={tried} fixedBasis={official || food.portions.length > 0} />
        {failed && <p className="error" role="alert">That didn’t save. Please try again.</p>}
        <button className="wide" disabled={busy}>
          Save correction
        </button>
      </form>
      {food.correction && (
        <button
          className="plain start"
          disabled={busy}
          onClick={() => {
            const { correction: _old, ...original } = food
            void run(() => onSave(original))
          }}
        >
          Go back to the {owner} values
        </button>
      )}
      {!official && (
        <button
          className="plain danger"
          disabled={busy}
          onClick={() => {
            if (confirm(`Delete “${food.name}” from your foods? Your diary stays the same.`)) void run(onDelete)
          }}
        >
          Delete from my foods
        </button>
      )}
    </main>
  )
}

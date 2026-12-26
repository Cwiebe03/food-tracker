import { formatShortDay } from './day'
import { useState } from 'react'
import { type Food, foodName, foodPer, foodSource, type LastAmount, makeEntry } from './foods'
import { NumberField } from './NumberField'
import { looksWrong } from './off'
import { BASIS_LABEL, entryNutrients, type Nutrient, NUTRIENTS, parseNumber, SOURCE_LABEL } from './nutrition'
import { useSaving } from './useSaving'

const ROWS: Record<Nutrient, [string, string]> = {
  calories: ['Calories', ''],
  protein: ['Protein', ' g'],
  fat: ['Fat', ' g'],
  carbs: ['Carbs', ' g'],
}
const show = (value: number | null, unit: string) =>
  value === null ? 'Not known' : `${value.toLocaleString('en-CA', { maximumFractionDigits: 1 })}${unit}`

interface Props {
  food: Food
  /** The earlier day it goes on, or nothing for today. */
  pastDay?: string
  onLog: (chosen: LastAmount) => Promise<void>
  onFavourite: () => Promise<void>
  onCorrect: () => void
  onBack: () => void
}

export function LogScreen({ food, pastDay, onLog, onFavourite, onCorrect, onBack }: Props) {
  const lastPortion = food.portions.find((p) => p.name === food.lastAmount?.portion)?.name ?? null
  const usable = food.lastAmount && (food.lastAmount.portion === null || lastPortion !== null)
  // Packaged foods are usually eaten by the serving, so start there.
  const firstPortion = food.source === 'off' ? (food.portions[0]?.name ?? null) : null
  const [portion, setPortion] = useState(usable ? lastPortion : firstPortion)
  const [amount, setAmount] = useState(() =>
    usable ? String(food.lastAmount!.amount) : food.basis === 'serving' || firstPortion ? '1' : '',
  )
  const [tried, setTried] = useState(false)
  const { busy, failed, run } = useSaving()

  const value = parseNumber(amount)
  const chosen = value ? makeEntry(food, { amount: value, portion }, { id: '', day: '', loggedAt: 0 }) : null
  const eaten = chosen && entryNutrients(chosen)
  const unit = food.basis === '100ml' ? 'ml' : 'g'
  const unitName = unit === 'ml' ? 'Millilitres' : 'Grams'
  const label = food.basis === 'serving' ? 'Servings' : portion === null ? unitName : 'How many'
  const estimated = food.correction ? [] : (food.estimated ?? [])
  const missing = NUTRIENTS.filter((n) => foodPer(food)[n] === null)
  const packaged = food.source === 'off'

  function log(event: React.FormEvent) {
    event.preventDefault()
    setTried(true)
    if (value) void run(() => onLog({ amount: value, portion }))
  }

  return (
    <main>
      <header>
        <button className="plain back" onClick={onBack}>
          Back
        </button>
        <button className="plain" aria-pressed={food.favourite} disabled={busy} onClick={() => void run(onFavourite)}>
          {food.favourite ? '★ Favourite' : '☆ Add to favourites'}
        </button>
      </header>
      <h1 className="food-title">{foodName(food)}</h1>
      <p>
        Source: {SOURCE_LABEL[foodSource(food)]}
        {packaged && (
          <>
            {' · '}
            <a href={`https://world.openfoodfacts.org/product/${food.id.slice(4)}`} target="_blank" rel="noreferrer">
              See the product page
            </a>
          </>
        )}
      </p>
      {packaged && looksWrong({ basis: food.basis, per: foodPer(food) }) && (
        <p className="card warning">
          <strong>These numbers may be wrong.</strong> The calories don’t match the protein, fat and
          carbs. Check the label, then tap “Correct this food” if you need to.
        </p>
      )}
      {packaged && missing.length > 0 && (
        <p className="card warning">
          <strong>Missing: {missing.map((n) => ROWS[n][0].toLowerCase()).join(', ')}.</strong> If you have the
          label, tap “Correct this food” to fill it in.
        </p>
      )}

      <form className="card" onSubmit={log} noValidate>
        {food.portions.length > 0 && (
          <div className="field">
            <label htmlFor="portion">Measure in</label>
            <select
              id="portion"
              value={portion ?? ''}
              onChange={(event) => {
                const next = event.target.value || null
                // A number of grams makes no sense as a number of portions, and the other way round.
                if ((next === null) !== (portion === null)) setAmount(next === null ? '' : '1')
                setPortion(next)
              }}
            >
              <option value="">{unitName}</option>
              {food.portions.map((p) => (
                <option key={p.name} value={p.name}>
                  {p.name.includes(`${Math.round(p.grams)} ${unit}`) ? p.name : `${p.name} (${Math.round(p.grams)} ${unit})`}
                </option>
              ))}
            </select>
          </div>
        )}
        <NumberField
          label={label}
          value={amount}
          onChange={setAmount}
          error={tried && !value ? 'Enter a number above 0' : undefined}
        />
        <table>
          <thead>
            <tr>
              <th scope="col">
                <span className="hidden">Nutrient</span>
              </th>
              <th scope="col">{BASIS_LABEL[food.basis]}</th>
              <th scope="col">You ate</th>
            </tr>
          </thead>
          <tbody>
            {NUTRIENTS.map((n) => (
              <tr key={n}>
                <th scope="row">
                  {ROWS[n][0]}
                  {estimated.includes(n) && <span className="unit"> (estimate)</span>}
                </th>
                <td>{show(foodPer(food)[n], ROWS[n][1])}</td>
                <td>{eaten ? show(eaten[n], ROWS[n][1]) : '–'}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {failed && <p className="error" role="alert">That didn’t save. Please try again.</p>}
        <button className="wide" disabled={busy}>
          Add to {pastDay ? formatShortDay(pastDay) : 'today'}
          {eaten && eaten.calories !== null && ` · ${Math.round(eaten.calories).toLocaleString('en-CA')} cal`}
        </button>
      </form>
      <button className="plain start" onClick={onCorrect}>
        Correct this food
      </button>
    </main>
  )
}

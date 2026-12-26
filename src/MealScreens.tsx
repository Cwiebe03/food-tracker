import { useState } from 'react'
import { itemCount, type Meal, type MealItem, sortMeals, toItem, withCount } from './meals'
import { type Entry, parseNumber, sumEntries } from './nutrition'
import { useSaving } from './useSaving'

const round = (n: number) => Math.round(n).toLocaleString('en-CA')

export function mealSummary(items: MealItem[]): string {
  const { calories, protein } = sumEntries(items)
  const part = (total: { eaten: number; missing: number }, unit: string) =>
    `${round(total.eaten)}${unit}${total.missing > 0 ? ' or more' : ''}`
  return `${part(calories, ' cal')} · Protein ${part(protein, ' g')}`
}

/** One row per meal. Tapping it logs the whole meal. */
export function MealButtons(props: { meals: Meal[]; busy: boolean; onLog: (meal: Meal) => void }) {
  return (
    <ul className="card entries">
      {props.meals.map((meal) => (
        <li key={meal.id}>
          <button className="meal" disabled={props.busy} onClick={() => props.onLog(meal)}>
            <span>
              <strong>{meal.name}</strong>
              <span className="detail block">{mealSummary(meal.items)}</span>
            </span>
            <span className="add">+ Add</span>
          </button>
        </li>
      ))}
    </ul>
  )
}

interface MealsProps {
  isPast: boolean
  meals: Meal[]
  onEdit: (meal: Meal) => void
  onNew: () => void
  onBack: () => void
}

export function MealsScreen({ isPast, meals, onEdit, onNew, onBack }: MealsProps) {
  return (
    <main>
      <header>
        <h1>Edit meals</h1>
        <button className="plain" onClick={onBack}>
          Back
        </button>
      </header>
      <ul className="card entries">
        {sortMeals(meals).map((meal) => (
          <li key={meal.id}>
            <button onClick={() => onEdit(meal)}>
              <strong>{meal.name}</strong>
              <span className="detail block">{meal.items.map((item) => item.name).join(', ')}</span>
            </button>
          </li>
        ))}
      </ul>
      <button className="wide secondary" onClick={onNew}>
        New meal from {isPast ? 'this day’s' : 'today’s'} food
      </button>
    </main>
  )
}

interface FormProps {
  /** The meal to change, or nothing for a new one. */
  meal?: Meal
  today: Entry[]
  onSave: (meal: Meal) => Promise<void>
  onDelete: () => Promise<void>
  onBack: () => void
}

interface Row {
  key: string
  item: MealItem
  included: boolean
  count: string
}

const countText = (item: MealItem) => String(Number(itemCount(item).toFixed(2)))
const unitText = (item: MealItem) =>
  item.portion ? `× ${item.portion.name}` : { serving: 'servings', '100g': 'g', '100ml': 'ml' }[item.basis]

export function MealForm({ meal, today, onSave, onDelete, onBack }: FormProps) {
  const [name, setName] = useState(meal?.name ?? '')
  const [rows, setRows] = useState<Row[]>(() => {
    const inMeal = meal?.items ?? []
    const isInMeal = (entry: Entry) => inMeal.some((i) => i.name === entry.name && i.foodId === entry.foodId)
    return [
      ...inMeal.map((item, i) => ({ key: `meal-${i}`, item, included: true, count: countText(item) })),
      ...today
        .filter((entry) => !isInMeal(entry))
        .map((entry) => ({ key: entry.id, item: toItem(entry), included: false, count: countText(toItem(entry)) })),
    ]
  })
  const [tried, setTried] = useState(false)
  const { busy, failed, run } = useSaving()

  const included = rows.filter((row) => row.included)
  // An untouched amount keeps its exact value, not the rounded one on screen.
  const items = included.map((row) => {
    if (row.count === countText(row.item)) return row.item
    const count = parseNumber(row.count)
    return count ? withCount(row.item, count) : null
  })
  const ready = items.filter((item) => item !== null)

  function change(key: string, part: Partial<Row>) {
    setRows((old) => old.map((row) => (row.key === key ? { ...row, ...part } : row)))
  }

  function save(event: React.FormEvent) {
    event.preventDefault()
    setTried(true)
    if (!name.trim() || items.length === 0 || ready.length !== items.length) return
    void run(() =>
      onSave({ id: meal?.id ?? crypto.randomUUID(), name: name.trim(), items: ready, lastUsed: meal?.lastUsed ?? null }),
    )
  }

  return (
    <main>
      <header>
        <h1>{meal ? 'Edit meal' : 'New meal'}</h1>
        <button className="plain" onClick={onBack}>
          Cancel
        </button>
      </header>
      <form className="card" onSubmit={save} noValidate>
        <div className="field">
          <label htmlFor="meal-name">Meal name</label>
          <input
            id="meal-name"
            autoComplete="off"
            enterKeyHint="done"
            placeholder="Usual breakfast"
            value={name}
            onChange={(event) => setName(event.target.value)}
            aria-invalid={tried && !name.trim() ? true : undefined}
          />
          {tried && !name.trim() && <p className="error">Enter a name</p>}
        </div>
        <fieldset>
          <legend>Tick the foods in this meal</legend>
          {rows.length === 0 && <p className="note">Log the foods once, then come back to save them as a meal.</p>}
          {rows.map((row) => (
            <div className="pick" key={row.key}>
              <label>
                <input
                  type="checkbox"
                  checked={row.included}
                  onChange={(event) => change(row.key, { included: event.target.checked })}
                />
                <span>{row.item.name}</span>
              </label>
              {row.included && (
                <div className="amount">
                  <input
                    inputMode="decimal"
                    autoComplete="off"
                    aria-label={`Amount of ${row.item.name}`}
                    value={row.count}
                    onChange={(event) => change(row.key, { count: event.target.value })}
                    aria-invalid={tried && !parseNumber(row.count) ? true : undefined}
                  />
                  <span>{unitText(row.item)}</span>
                </div>
              )}
              {row.included && tried && !parseNumber(row.count) && <p className="error">Enter a number above 0</p>}
            </div>
          ))}
          {tried && rows.length > 0 && items.length === 0 && <p className="error">Tick at least one food</p>}
        </fieldset>
        {ready.length > 0 && <p className="note">Total: {mealSummary(ready)}</p>}
        {failed && <p className="error" role="alert">That didn’t save. Please try again.</p>}
        <button className="wide" disabled={busy}>
          Save meal
        </button>
      </form>
      {meal && (
        <button
          className="plain danger"
          disabled={busy}
          onClick={() => {
            if (confirm(`Delete the meal “${meal.name}”? Your diary stays the same.`)) void run(onDelete)
          }}
        >
          Delete this meal
        </button>
      )}
    </main>
  )
}

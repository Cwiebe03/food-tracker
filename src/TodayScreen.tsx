import { useState } from 'react'
import { formatShortDay } from './day'
import { DayPicker } from './DayPicker'
import { MealButtons } from './MealScreens'
import type { Meal } from './meals'
import {
  type Entry,
  entryNutrients,
  type Nutrient,
  NUTRIENTS,
  remaining,
  SOURCE_LABEL,
  sumEntries,
  type Targets,
} from './nutrition'

const LABELS: Record<Nutrient, { name: string; unit: string }> = {
  calories: { name: 'Calories', unit: '' },
  protein: { name: 'Protein', unit: ' g' },
  fat: { name: 'Fat', unit: ' g' },
  carbs: { name: 'Carbs', unit: ' g' },
}
const format = (n: number) => Math.round(n).toLocaleString('en-CA')

function describeAmount({ basis, amount, portion }: Entry): string {
  if (portion) return portion.count === 1 ? portion.name : `${portion.count} × ${portion.name}`
  if (basis !== 'serving') return `${Number(amount.toFixed(1))} ${basis === '100g' ? 'g' : 'ml'}`
  return `${amount} ${amount === 1 ? 'serving' : 'servings'}`
}

/** A short message above the buttons. */
export interface Notice {
  text: string
  undo?: () => Promise<void>
}

interface Props {
  /** The day on screen. */
  day: string
  isPast: boolean
  today: string
  onPickDay: (day: string) => void
  targets: Targets
  entries: Entry[]
  /** Last used first. */
  meals: Meal[]
  busy: boolean
  notice?: Notice
  onUndo: (action: () => Promise<void>) => void
  water: React.ReactNode
  onMeal: (meal: Meal) => void
  onEditMeals: () => void
  onNewMeal: () => void
  /** The weekly check-in, when there's a new one. */
  checkIn: React.ReactNode
  backupDue: boolean
  onBackup: () => void
  onBackupLater: () => void
  onAdd: () => void
  onEdit: (entry: Entry) => void
  onWeight: () => void
  onSettings: () => void
}

const FIRST_MEALS = 3

export function TodayScreen(props: Props) {
  const { meals, busy, notice, onUndo, onMeal, onEditMeals, onNewMeal } = props
  const [allMeals, setAllMeals] = useState(false)
  const { isPast, today, onPickDay } = props
  const { day, targets, entries, backupDue, onBackup, onBackupLater, onAdd, onEdit, onWeight, onSettings } = props
  const totals = sumEntries(entries)

  const stat = (nutrient: Nutrient, size: 'big' | 'small') => {
    const { name, unit } = LABELS[nutrient]
    const { eaten, missing } = totals[nutrient]
    const { amount, over } = remaining(targets[nutrient], eaten)
    return (
      <section className={`stat ${size}`}>
        <h2>{name}</h2>
        <p className="value">
          {format(isPast ? eaten : amount)}
          {unit} <span>{isPast ? 'eaten' : over ? 'over' : 'left'}</span>
        </p>
        <p className="detail">
          {isPast
            ? entries.length === 0
              ? `Target ${format(targets[nutrient])}${unit}`
              : `${format(amount)}${unit} ${over ? 'over' : 'under'} ${format(targets[nutrient])}${unit}`
            : `${format(eaten)} of ${format(targets[nutrient])}${unit}`}
          {missing > 0 && `, plus ${missing} not known`}
        </p>
      </section>
    )
  }

  return (
    <main className="today">
      <DayPicker day={day} isPast={isPast} today={today} onPick={onPickDay} onSettings={onSettings} />

      {props.checkIn}

      {backupDue && (
        <section className="card reminder">
          <p>
            <strong>Time for your weekly backup.</strong> Your diary is only on this phone.
          </p>
          <div>
            <button onClick={onBackup}>Back up</button>
            <button className="secondary" onClick={onBackupLater}>
              Later
            </button>
          </div>
        </section>
      )}

      <div className="card stats">
        {stat('calories', 'big')}
        {stat('protein', 'big')}
        {stat('fat', 'small')}
        {stat('carbs', 'small')}
      </div>

      {isPast && <p className="note">Compared with your targets now, which may have changed since.</p>}
      {NUTRIENTS.some((n) => totals[n].missing > 0) && (
        <p className="note">
          “Not known” means a food has no value for that nutrient, so your real total may be higher.
        </p>
      )}

      {meals.length > 0 && (
        <>
          <div className="heading">
            <h2>Saved meals</h2>
            <button className="plain" onClick={onEditMeals}>
              Edit meals
            </button>
          </div>
          <MealButtons meals={allMeals ? meals : meals.slice(0, FIRST_MEALS)} busy={busy} onLog={onMeal} />
          {!allMeals && meals.length > FIRST_MEALS && (
            <button className="plain start" onClick={() => setAllMeals(true)}>
              Show all {meals.length} meals
            </button>
          )}
        </>
      )}

      {props.water}
      <h2 className="eaten">{isPast ? 'Eaten that day' : 'Eaten today'}</h2>

      {entries.length === 0 ? (
        <p>{isPast ? 'Nothing logged on this day.' : 'Nothing logged yet today.'}</p>
      ) : (
        <ul className="card entries">
          {entries.map((entry) => {
            const n = entryNutrients(entry)
            const show = (value: number | null, unit: string) =>
              value === null ? 'not known' : `${format(value)}${unit}`
            return (
              <li key={entry.id}>
                <button onClick={() => onEdit(entry)}>
                  <span className="food">
                    <strong>{entry.name}</strong>
                    <span>{show(n.calories, ' cal')}</span>
                  </span>
                  <span className="detail">
                    {describeAmount(entry)}
                    {' · '}Protein {show(n.protein, ' g')}
                    {' · '}
                    {SOURCE_LABEL[entry.source]}
                    {entry.estimated && ' (partly estimated)'}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}

      {entries.length > 0 && (
        <button className="plain start" onClick={onNewMeal}>
          Save as a meal
        </button>
      )}

      <div className="bottom">
        <div role="status">
          {notice && (
            <p className="notice">
              <span>{notice.text}</span>
              {notice.undo && (
                <button className="plain" onClick={() => onUndo(notice.undo!)}>
                  Undo
                </button>
              )}
            </p>
          )}
        </div>
        <div className="actions">
          <button onClick={onAdd}>{isPast ? `Add food to ${formatShortDay(day)}` : 'Add food'}</button>
          <button className="secondary" onClick={onWeight}>
            Weight
          </button>
        </div>
      </div>
    </main>
  )
}

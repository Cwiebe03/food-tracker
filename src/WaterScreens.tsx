import { useState } from 'react'
import { NumberField } from './NumberField'
import { useSaving } from './useSaving'
import { formatLitres, QUICK_ML, readAmount, readGoal } from './water'

interface CardProps {
  ml: number
  goal: number | null
  onAdd: (ml: number) => void
  onEdit: () => void
}

export function WaterCard({ ml, goal, onAdd, onEdit }: CardProps) {
  return (
    <section className="card water">
      <div className="heading">
        <h2>Water</h2>
        <button className="plain" onClick={onEdit}>
          {goal === null ? 'Set water goal' : 'Edit water'}
        </button>
      </div>
      <p>
        <strong>{formatLitres(ml)}</strong>
        {goal !== null && ` of ${formatLitres(goal)} · ${ml >= goal ? 'goal reached' : `${formatLitres(goal - ml)} left`}`}
      </p>
      {goal !== null && (
        <div className="bar" aria-hidden="true">
          <div style={{ width: `${Math.min(100, (ml / goal) * 100)}%` }} />
        </div>
      )}
      <div className="quick">
        {QUICK_ML.map((amount) => (
          <button key={amount} className="secondary" onClick={() => onAdd(amount)}>
            + {amount} ml
          </button>
        ))}
      </div>
    </section>
  )
}

interface FormProps {
  isPast: boolean
  ml: number
  goal: number | null
  onSave: (ml: number, goal: number | null) => Promise<void>
  onBack: () => void
}

export function WaterForm({ isPast, ml, goal, onSave, onBack }: FormProps) {
  const [amountText, setAmountText] = useState(ml === 0 ? '' : String(ml))
  const [goalText, setGoalText] = useState(goal === null ? '' : String(goal / 1000))
  const [tried, setTried] = useState(false)
  const { busy, failed, run } = useSaving()
  const amount = readAmount(amountText)
  const newGoal = readGoal(goalText)
  return (
    <main>
      <header>
        <h1>Water</h1>
        <button className="plain" onClick={onBack}>
          Cancel
        </button>
      </header>
      <form
        className="card"
        noValidate
        onSubmit={(event) => {
          event.preventDefault()
          setTried(true)
          if (amount !== undefined && newGoal !== undefined) void run(() => onSave(amount, newGoal))
        }}
      >
        <NumberField
          label="Daily goal"
          unit="litres"
          value={goalText}
          onChange={setGoalText}
          error={tried && newGoal === undefined ? 'Enter 0.5 to 10 litres, or leave it blank for no goal' : undefined}
        />
        <NumberField
          label={isPast ? 'Water that day' : 'Water so far today'}
          unit="ml"
          value={amountText}
          onChange={setAmountText}
          error={tried && amount === undefined ? 'Enter 0 to 20,000 ml' : undefined}
        />
        {failed && (
          <p className="error" role="alert">
            That didn’t save. Please try again.
          </p>
        )}
        <button className="wide" disabled={busy}>
          Save water
        </button>
      </form>
    </main>
  )
}

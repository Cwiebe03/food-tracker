import { addDays, formatDayTitle } from './day'

interface Props {
  day: string
  isPast: boolean
  today: string
  onPick: (day: string) => void
  onSettings: () => void
}

/** The date at the top. Arrows move a day at a time, and tapping the date opens the phone's own picker. */
export function DayPicker({ day, isPast, today, onPick, onSettings }: Props) {
  return (
    <header className="days">
      <button className="plain" aria-label="Earlier day" onClick={() => onPick(addDays(day, -1))}>
        ‹
      </button>
      <h1>
        {formatDayTitle(day, today)}
        <span aria-hidden="true"> ▾</span>
        <input
          type="date"
          aria-label="Pick a day"
          max={today}
          value={day}
          onChange={(event) => onPick(event.target.value || today)}
          onClick={(event) => {
            try {
              event.currentTarget.showPicker()
            } catch {
              // It opens by itself on the iPhone.
            }
          }}
        />
      </h1>
      {isPast && (
        <button className="plain" aria-label="Later day" onClick={() => onPick(addDays(day, 1))}>
          ›
        </button>
      )}
      <button className="plain" onClick={isPast ? () => onPick(today) : onSettings}>
        {isPast ? 'Today' : 'Settings'}
      </button>
    </header>
  )
}

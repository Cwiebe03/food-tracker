import { useCallback, useEffect, useState } from 'react'
import { CheckInCard } from './CheckInCard'
import { type CheckInRecord, checkIn, NO_RECORD } from './checkIn'
import { addDays, diaryDay, formatDay, formatShortDay } from './day'
import { answerCheckIn, deleteWeighIn, getCheckInRecord, getGoalWeight, getTargets, getWeighIns, saveGoalWeight, saveWeighIn } from './db'
import { NumberField } from './NumberField'
import { parseNumber, type Targets } from './nutrition'
import { useSaving } from './useSaving'
import { averageOn, chartPoints, isSurprising, isWeight, MAX_POUNDS, MIN_POUNDS, type WeighIn } from './weight'
import { formatPounds, WeightChart } from './WeightChart'

const RECENT_DAYS = 90
const FIRST_ROWS = 7
const RANGE_ERROR = `Enter a weight from ${MIN_POUNDS} to ${MAX_POUNDS} lb`

/** Reads a typed weight, to one decimal like most scales. */
function readPounds(text: string): number | null {
  const typed = parseNumber(text)
  const pounds = typed === null ? null : Math.round(typed * 10) / 10
  return isWeight(pounds) ? pounds : null
}

export function WeightScreen(props: { targets: Targets; onBack: () => void }) {
  const { onBack } = props
  const [targets, setTargets] = useState(props.targets)
  const [record, setRecord] = useState<CheckInRecord>(NO_RECORD)
  const [list, setList] = useState<WeighIn[]>()
  const [goal, setGoal] = useState<number | null>(null)
  const [today, setToday] = useState(() => diaryDay())
  const [day, setDay] = useState(today)
  const [text, setText] = useState('')
  const [tried, setTried] = useState(false)
  const [message, setMessage] = useState('')
  const [editingGoal, setEditingGoal] = useState(false)
  const [allTime, setAllTime] = useState(false)
  const [allRows, setAllRows] = useState(false)
  const [unreadable, setUnreadable] = useState(false)
  const { busy, failed, run } = useSaving()

  const load = useCallback(async () => {
    const [weighIns, savedGoal, savedRecord, savedTargets] = await Promise.all([
      getWeighIns(),
      getGoalWeight(),
      getCheckInRecord(),
      getTargets(),
    ])
    setRecord(savedRecord)
    if (savedTargets) setTargets(savedTargets)
    setList(weighIns)
    setGoal(savedGoal)
  }, [])

  useEffect(() => {
    load().catch(() => setUnreadable(true))
  }, [load])

  // The app can stay open overnight, so move to the new day when it's back on screen.
  useEffect(() => {
    const onVisible = () => {
      const now = diaryDay()
      if (document.visibilityState !== 'visible' || now === today) return
      setToday(now)
      setDay((chosen) => (chosen === today ? now : chosen))
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [today])

  const header = (
    <header>
      <h1>Weight</h1>
      <button className="plain" onClick={onBack}>
        Back
      </button>
    </header>
  )
  if (unreadable) {
    return (
      <main>
        {header}
        <p role="alert">Your weight log couldn’t be read. Nothing was deleted. Close the app fully and try again.</p>
      </main>
    )
  }
  if (!list) return <main aria-busy="true">{header}</main>

  const pounds = readPounds(text)
  const dayError = !day ? 'Pick a day' : day > today ? 'Pick today or an earlier day' : undefined
  const existing = list.find((w) => w.day === day)
  const average = averageOn(list, today)
  const points = chartPoints(list)
  const recent = points.filter((p) => p.day > addDays(today, -RECENT_DAYS))
  const canWiden = recent.length > 0 && recent.length < points.length
  const newest = [...list].reverse()

  function save(event: React.FormEvent) {
    event.preventDefault()
    setTried(true)
    setMessage('')
    if (pounds === null || dayError || !list) return
    const next = { day, pounds }
    if (isSurprising(list, next) && !confirm(`${formatPounds(pounds)} lb is a big change from your nearest weigh-in. Save it?`)) return
    void run(async () => {
      await saveWeighIn(next)
      await load()
      setMessage(`Saved ${formatPounds(pounds)} lb for ${formatShortDay(day)}.`)
      setText('')
      setDay(today)
      setTried(false)
    })
  }

  function remove() {
    if (!existing || !confirm(`Delete the weigh-in for ${formatShortDay(day)}?`)) return
    void run(async () => {
      await deleteWeighIn(day)
      await load()
      setMessage(`Deleted the weigh-in for ${formatShortDay(day)}.`)
      setText('')
      setDay(today)
      setTried(false)
    })
  }

  return (
    <main>
      {header}

      {list.length > 0 && (
        <section className="card stat big">
          <h2>7-day average</h2>
          {average ? (
            <>
              <p className="value">
                {formatPounds(average.pounds)} <span>lb</span>
              </p>
              <p className="detail">
                From {average.count} {average.count === 1 ? 'weigh-in' : 'weigh-ins'}
                {goal !== null &&
                  (average.pounds > goal
                    ? ` · ${formatPounds(average.pounds - goal)} lb to your goal`
                    : ' · At or below your goal')}
              </p>
            </>
          ) : (
            <p className="detail">No weigh-ins in the last 7 days.</p>
          )}
        </section>
      )}

      <form className="card" onSubmit={save} noValidate>
        <NumberField
          label="Weight"
          unit="lb"
          value={text}
          onChange={setText}
          error={tried && pounds === null ? RANGE_ERROR : undefined}
        />
        <div className="field">
          <label htmlFor="weigh-day">Day</label>
          <input
            id="weigh-day"
            type="date"
            max={today}
            value={day}
            onChange={(event) => setDay(event.target.value)}
            aria-invalid={tried && dayError ? true : undefined}
          />
          {tried && dayError && <p className="error">{dayError}</p>}
        </div>
        {existing && (
          <p className="note">
            {formatPounds(existing.pounds)} lb is saved for {day === today ? 'today' : formatShortDay(day)}. Saving
            replaces it.
          </p>
        )}
        {failed && (
          <p className="error" role="alert">
            That didn’t save. Please try again.
          </p>
        )}
        <button className="wide" disabled={busy}>
          Save weight
        </button>
        {existing && (
          <button type="button" className="plain danger" disabled={busy} onClick={remove}>
            Delete this weigh-in
          </button>
        )}
        <p role="status">{message}</p>
      </form>

      {editingGoal ? (
        <GoalForm
          goal={goal}
          onSave={async (next) => {
            await saveGoalWeight(next)
            await load()
            setEditingGoal(false)
          }}
          onCancel={() => setEditingGoal(false)}
        />
      ) : (
        <button className="wide secondary" onClick={() => setEditingGoal(true)}>
          {goal === null ? 'Set a goal weight' : `Goal: ${Number(goal.toFixed(1))} lb. Change`}
        </button>
      )}

      {points.length === 0 ? (
        <p>Your chart appears after your first weigh-in. Weigh in at the same time of day, such as each morning.</p>
      ) : (
        <>
          <section className="card">
            <WeightChart points={canWiden && !allTime ? recent : points} goal={goal} />
            {canWiden && (
              <button className="plain start" onClick={() => setAllTime(!allTime)}>
                {allTime ? 'Show the last 90 days' : 'Show all time'}
              </button>
            )}
          </section>
          <CheckInCard
            result={checkIn({ weighIns: list, targets, goal, record, today })}
            record={record}
            targets={targets}
            onAnswer={async (week, accepted) => {
              await answerCheckIn(week, diaryDay(), accepted)
              await load()
            }}
          />
          <h2>Weigh-ins</h2>
          <ul className="card entries">
            {(allRows ? newest : newest.slice(0, FIRST_ROWS)).map((w) => (
              <li key={w.day}>
                <button
                  onClick={() => {
                    setDay(w.day)
                    setText(String(w.pounds))
                    setMessage('')
                    window.scrollTo(0, 0)
                  }}
                >
                  <span className="food">
                    <span>{formatDay(w.day)}</span>
                    <strong>{formatPounds(w.pounds)} lb</strong>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {!allRows && newest.length > FIRST_ROWS && (
            <button className="plain start" onClick={() => setAllRows(true)}>
              Show all {newest.length} weigh-ins
            </button>
          )}
        </>
      )}
    </main>
  )
}

interface GoalProps {
  goal: number | null
  onSave: (goal: number) => Promise<void>
  onCancel: () => void
}

function GoalForm({ goal, onSave, onCancel }: GoalProps) {
  const [text, setText] = useState(goal === null ? '' : String(goal))
  const [tried, setTried] = useState(false)
  const { busy, failed, run } = useSaving()
  const pounds = readPounds(text)
  return (
    <form
      className="card"
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        setTried(true)
        if (pounds !== null) void run(() => onSave(pounds))
      }}
    >
      <NumberField
        label="Goal weight"
        unit="lb"
        value={text}
        onChange={setText}
        error={tried && pounds === null ? RANGE_ERROR : undefined}
      />
      {failed && (
        <p className="error" role="alert">
          That didn’t save. Please try again.
        </p>
      )}
      <button className="wide" disabled={busy}>
        Save goal
      </button>
      <button type="button" className="plain start" onClick={onCancel}>
        Cancel
      </button>
    </form>
  )
}

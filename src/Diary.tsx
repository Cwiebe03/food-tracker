import { useCallback, useEffect, useRef, useState } from 'react'
import { AddFlow } from './AddFlow'
import { isBackupDue } from './backup'
import { BackupScreen } from './BackupScreen'
import { CheckInCard } from './CheckInCard'
import { type CheckInRecord, checkIn, isCheckInDue, NO_RECORD } from './checkIn'
import { diaryDay, formatShortDay } from './day'
import {
  addWater,
  answerCheckIn,
  deleteEntries,
  deleteEntry,
  deleteMeal,
  getBackupStatus,
  getCheckInRecord,
  getEntries,
  getGoalWeight,
  getMeals,
  getTargets,
  getWater,
  getWaterGoal,
  getWeighIns,
  logMeal,
  saveEntry,
  saveMeal,
  saveTargets,
  saveWater,
  snoozeBackup,
} from './db'
import { applyEdit, FoodForm } from './FoodForm'
import { MealForm, MealsScreen } from './MealScreens'
import { type Meal, mealEntries, sortMeals } from './meals'
import type { Entry, Targets } from './nutrition'
import { requestPersistentStorage } from './platform'
import { SettingsScreen } from './SettingsScreen'
import { type Notice, TodayScreen } from './TodayScreen'
import { WaterCard, WaterForm } from './WaterScreens'
import type { WeighIn } from './weight'
import { WeightScreen } from './WeightScreen'

/** How long "Undo" stays on screen. */
const UNDO_MS = 10_000
/** A second tap this soon is a slip, not a second helping. */
const DOUBLE_TAP_MS = 1_000
/** After this long away, go back to today, so food isn't logged on an old day by mistake. */
const AWAY_MS = 10 * 60_000

type View = { name: 'water'; day: string } | { name: 'weight' } | { name: 'meals' } | { name: 'meal'; meal?: Meal } | { name: 'today' } | { name: 'settings' } | { name: 'backup' } | { name: 'add' } | { name: 'edit'; entry: Entry }

export function Diary() {
  const [view, setView] = useState<View>({ name: 'today' })
  // The day on screen. It changes together with its food and water, so they always match.
  const [{ day, isPast }, setShown] = useState(() => ({ day: diaryDay(), isPast: false }))
  /** The earlier day that was picked, or null to follow today. */
  const picked = useRef<string | null>(null)
  const latestLoad = useRef(0)
  const viewName = useRef(view.name)
  viewName.current = view.name
  // undefined = still loading, null = not entered yet
  const [targets, setTargets] = useState<Targets | null>()
  const [entries, setEntries] = useState<Entry[]>([])
  const [meals, setMeals] = useState<Meal[]>([])
  const [notice, setNotice] = useState<Notice>()
  const [logging, setLogging] = useState(false)
  const undoing = useRef(false)
  const lastMealTap = useRef(-Infinity)
  const [weight, setWeight] = useState<{ weighIns: WeighIn[]; goal: number | null; record: CheckInRecord }>({
    weighIns: [],
    goal: null,
    record: NO_RECORD,
  })
  const [water, setWater] = useState<{ ml: number; goal: number | null }>({ ml: 0, goal: null })
  const [backupDue, setBackupDue] = useState(false)
  const [failed, setFailed] = useState(false)

  const load = useCallback(async () => {
    const ticket = ++latestLoad.current
    try {
      const today = diaryDay()
      const shown = picked.current ?? today
      const [savedTargets, savedEntries, backupStatus, savedMeals, weighIns, goal, record, ml, waterGoal] = await Promise.all([
        getTargets(),
        getEntries(shown),
        getBackupStatus(),
        getMeals(),
        getWeighIns(),
        getGoalWeight(),
        getCheckInRecord(),
        getWater(shown),
        getWaterGoal(),
      ])
      if (ticket !== latestLoad.current) return // a newer one is on its way
      setShown({ day: shown, isPast: shown < today })
      setTargets(savedTargets ?? null)
      setEntries(savedEntries)
      setMeals(sortMeals(savedMeals))
      setWeight({ weighIns, goal, record })
      setWater({ ml, goal: waterGoal })
      setBackupDue(isBackupDue(backupStatus, today))
      setFailed(false)
    } catch {
      setFailed(true)
    }
  }, [])

  // The app can stay open for days, so check the date again whenever it's back on screen.
  useEffect(() => {
    void requestPersistentStorage()
    void load()
    const refresh = () => {
      if (document.visibilityState === 'visible') void load()
    }
    let hiddenAt = Infinity
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') hiddenAt = Date.now()
      else if (Date.now() - hiddenAt > AWAY_MS && viewName.current === 'today') picked.current = null
      refresh()
    }
    document.addEventListener('visibilitychange', onVisibility)
    const timer = setInterval(refresh, 60_000)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      clearInterval(timer)
    }
  }, [load])

  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(undefined), UNDO_MS)
    return () => clearTimeout(timer)
  }, [notice])

  function pickDay(next: string) {
    picked.current = next < diaryDay() ? next : null
    void load()
  }

  /** Where new food and water go: the earlier day on screen, or today. */
  const targetDay = () => (isPast ? day : diaryDay())
  const onThatDay = isPast ? ` to ${formatShortDay(day)}` : ''

  async function addMeal(meal: Meal) {
    // Checked with a ref, because the screen may not have redrawn between two quick taps.
    const tap = performance.now()
    if (logging || tap - lastMealTap.current < DOUBLE_TAP_MS) return
    lastMealTap.current = tap
    setLogging(true)
    try {
      const now = Date.now()
      const added = mealEntries(meal, targetDay(), now, () => crypto.randomUUID())
      await logMeal(added, { ...meal, lastUsed: now })
      setNotice({ text: `${meal.name} added${onThatDay}.`, undo: () => deleteEntries(added.map((entry) => entry.id)) })
      await load()
    } catch {
      setNotice({ text: `${meal.name} wasn’t added. Please try again.` })
    }
    setLogging(false)
  }

  async function drink(ml: number) {
    const day = targetDay()
    try {
      await addWater(day, ml)
      setNotice({ text: `${ml} ml of water added${onThatDay}.`, undo: () => addWater(day, -ml) })
      await load()
    } catch {
      setNotice({ text: 'The water wasn’t added. Please try again.' })
    }
  }

  async function undo(action: () => Promise<void>) {
    if (undoing.current) return // a double tap must not undo twice
    undoing.current = true
    try {
      await action()
      setNotice(undefined)
      await load()
    } catch {
      setNotice({ text: 'Undo didn’t work. Please try again.', undo: action })
    }
    undoing.current = false
  }

  // Braces matter: newer browsers return a promise from scrollTo, which React would try to run.
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [view])

  async function finish(change: Promise<void>) {
    await change // if this fails, the form stays open and says so
    await load()
    setView({ name: 'today' })
  }

  const back = () => setView({ name: 'today' })

  if (failed) {
    return (
      <main>
        <h1>Your diary couldn’t be opened</h1>
        <p>Nothing has been deleted. Close the app fully and open it again, or try now.</p>
        <button onClick={() => void load()}>Try again</button>
      </main>
    )
  }
  if (targets === undefined) return <main aria-busy="true" />
  if (view.name === 'backup') {
    const leave = () => {
      void load()
      back()
    }
    return <BackupScreen onBack={leave} onRestored={leave} />
  }
  if (targets === null || view.name === 'settings') {
    return (
      <SettingsScreen
        targets={targets}
        onSave={(next) => finish(saveTargets(next, diaryDay()))}
        onBack={targets ? back : undefined}
        onBackup={() => setView({ name: 'backup' })}
      />
    )
  }
  if (view.name === 'water') {
    // The day it was opened on, even if a new day has started since.
    const { day: waterDay } = view
    return (
      <WaterForm
        {...water}
        isPast={isPast}
        onSave={(ml, goal) => finish(saveWater({ day: waterDay, ml }, goal))}
        onBack={back}
      />
    )
  }
  if (view.name === 'weight') {
    return (
      <WeightScreen
        targets={targets}
        onBack={() => {
          void load()
          back()
        }}
      />
    )
  }
  if (view.name === 'meals') {
    return (
      <MealsScreen
        isPast={isPast}
        meals={meals}
        onEdit={(meal) => setView({ name: 'meal', meal })}
        onNew={() => setView({ name: 'meal' })}
        onBack={back}
      />
    )
  }
  if (view.name === 'meal') {
    const { meal } = view
    return (
      <MealForm
        meal={meal}
        today={entries}
        onSave={(next) => finish(saveMeal(next))}
        onDelete={() => finish(meal ? deleteMeal(meal.id) : Promise.resolve())}
        onBack={back}
      />
    )
  }
  if (view.name === 'add') {
    return <AddFlow pastDay={isPast ? day : undefined} onLogged={() => finish(Promise.resolve())} onBack={back} />
  }
  if (view.name === 'edit') {
    const { entry } = view
    return (
      <FoodForm
        entry={entry}
        onSave={(details) => finish(saveEntry(applyEdit(entry, details)))}
        onDelete={() => finish(deleteEntry(entry.id))}
        onBack={back}
      />
    )
  }
  const result = checkIn({ ...weight, targets, today: day })
  return (
    <TodayScreen
      checkIn={
        !isPast &&
        isCheckInDue(result, weight.record) && (
          <CheckInCard
            result={result}
            record={weight.record}
            targets={targets}
            dismissable
            onAnswer={async (week, accepted) => {
              await answerCheckIn(week, diaryDay(), accepted)
              if (accepted) setNotice({ text: 'Your targets have changed.' })
              await load()
            }}
          />
        )
      }
      day={day}
      targets={targets}
      entries={entries}
      meals={meals}
      busy={logging}
      notice={notice}
      onUndo={(action) => void undo(action)}
      water={<WaterCard {...water} onAdd={(ml) => void drink(ml)} onEdit={() => setView({ name: 'water', day: targetDay() })} />}
      onMeal={(meal) => void addMeal(meal)}
      onEditMeals={() => setView({ name: 'meals' })}
      onNewMeal={() => setView({ name: 'meal' })}
      isPast={isPast}
      today={diaryDay()}
      onPickDay={pickDay}
      backupDue={backupDue && !isPast}
      onBackup={() => setView({ name: 'backup' })}
      onBackupLater={() => {
        setBackupDue(false)
        void snoozeBackup(diaryDay()).catch(() => {}) // at worst, it asks again
      }}
      onAdd={() => setView({ name: 'add' })}
      onEdit={(entry) => setView({ name: 'edit', entry })}
      onWeight={() => setView({ name: 'weight' })}
      onSettings={() => setView({ name: 'settings' })}
    />
  )
}

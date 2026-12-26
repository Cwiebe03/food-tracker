import { useCallback, useEffect, useState } from 'react'
import { AddFlow } from './AddFlow'
import { isBackupDue } from './backup'
import { BackupScreen } from './BackupScreen'
import { diaryDay } from './day'
import {
  deleteEntry,
  getBackupStatus,
  getEntries,
  getTargets,
  saveEntry,
  saveTargets,
  snoozeBackup,
} from './db'
import { applyEdit, FoodForm } from './FoodForm'
import type { Entry, Targets } from './nutrition'
import { requestPersistentStorage } from './platform'
import { SettingsScreen } from './SettingsScreen'
import { TodayScreen } from './TodayScreen'

type View = { name: 'today' } | { name: 'settings' } | { name: 'backup' } | { name: 'add' } | { name: 'edit'; entry: Entry }

export function Diary() {
  const [view, setView] = useState<View>({ name: 'today' })
  const [day, setDay] = useState(() => diaryDay())
  // undefined = still loading, null = not entered yet
  const [targets, setTargets] = useState<Targets | null>()
  const [entries, setEntries] = useState<Entry[]>([])
  const [backupDue, setBackupDue] = useState(false)
  const [failed, setFailed] = useState(false)

  const load = useCallback(async () => {
    try {
      const today = diaryDay()
      const [savedTargets, savedEntries, backupStatus] = await Promise.all([
        getTargets(),
        getEntries(today),
        getBackupStatus(),
      ])
      setDay(today)
      setTargets(savedTargets ?? null)
      setEntries(savedEntries)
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
    const onVisible = () => {
      if (document.visibilityState === 'visible') void load()
    }
    document.addEventListener('visibilitychange', onVisible)
    const timer = setInterval(onVisible, 60_000)
    return () => {
      document.removeEventListener('visibilitychange', onVisible)
      clearInterval(timer)
    }
  }, [load])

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
        onSave={(next) => finish(saveTargets(next))}
        onBack={targets ? back : undefined}
        onBackup={() => setView({ name: 'backup' })}
      />
    )
  }
  if (view.name === 'add') {
    return <AddFlow onLogged={() => finish(Promise.resolve())} onBack={back} />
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
  return (
    <TodayScreen
      day={day}
      targets={targets}
      entries={entries}
      backupDue={backupDue}
      onBackup={() => setView({ name: 'backup' })}
      onBackupLater={() => {
        setBackupDue(false)
        void snoozeBackup(day).catch(() => {}) // at worst, it asks again
      }}
      onAdd={() => setView({ name: 'add' })}
      onEdit={(entry) => setView({ name: 'edit', entry })}
      onSettings={() => setView({ name: 'settings' })}
    />
  )
}

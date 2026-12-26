import { useEffect, useState } from 'react'
import { type Backup, BackupError, backupFileName, type BackupStatus, createBackup, readBackup } from './backup'
import { diaryDay, formatDay } from './day'
import { getAllData, getBackupStatus, markBackedUp, restoreBackup } from './db'

interface Props {
  onBack: () => void
  onRestored: () => void
}

const diary = (n: number) => `${n.toLocaleString('en-CA')} diary ${n === 1 ? 'entry' : 'entries'}`

export function BackupScreen({ onBack, onRestored }: Props) {
  // Made ahead of time, because Safari only opens the share sheet straight after a tap.
  const [file, setFile] = useState<File>()
  const [count, setCount] = useState(0)
  const [hasData, setHasData] = useState(false)
  const [status, setStatus] = useState<BackupStatus>()
  const [chosen, setChosen] = useState<Backup>()
  const [message, setMessage] = useState<{ text: string; error?: boolean }>()
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    void (async () => {
      try {
        const [data, saved] = await Promise.all([getAllData(), getBackupStatus()])
        const day = diaryDay()
        setCount(data.entries.length)
        setHasData(data.targets !== null || data.entries.length > 0 || data.foods.length > 0 || data.meals.length > 0 || data.weighIns.length > 0 || data.water.length > 0)
        setStatus(saved)
        setFile(new File([createBackup(data, day)], backupFileName(day), { type: 'application/json' }))
      } catch {
        setMessage({ text: 'Your diary couldn’t be read. Close the app fully and try again.', error: true })
      }
    })()
  }, [])

  async function save() {
    if (!file) return
    setBusy(true)
    setMessage(undefined)
    try {
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file] })
      } else {
        const link = document.createElement('a')
        link.href = URL.createObjectURL(file)
        link.download = file.name
        link.click()
        setTimeout(() => URL.revokeObjectURL(link.href), 60_000)
      }
      const day = diaryDay()
      await markBackedUp(day)
      setStatus((old) => ({ ...old, lastBackupDay: day }))
      setMessage({ text: 'Done. Check that the file is where you saved it.' })
    } catch (error) {
      const cancelled = error instanceof DOMException && error.name === 'AbortError'
      setMessage(
        cancelled
          ? { text: 'Backup cancelled. Nothing was saved.' }
          : { text: 'The backup didn’t work. Please try again.', error: true },
      )
    }
    setBusy(false)
  }

  async function choose(event: React.ChangeEvent<HTMLInputElement>) {
    const picked = event.target.files?.[0]
    event.target.value = '' // so the same file can be picked again
    if (!picked) return
    setMessage(undefined)
    setChosen(undefined)
    try {
      setChosen(readBackup(await picked.text()))
    } catch (error) {
      const reason = error instanceof BackupError ? error.message : 'That file couldn’t be opened.'
      setMessage({ text: `${reason} Nothing was changed.`, error: true })
    }
  }

  async function restore() {
    if (!chosen) return
    setBusy(true)
    try {
      await restoreBackup(chosen)
      onRestored()
    } catch {
      setMessage({ text: 'The restore didn’t work. Nothing was changed.', error: true })
      setBusy(false)
    }
  }

  return (
    <main>
      <header>
        <h1>Backup</h1>
        <button className="plain" onClick={onBack}>
          Back
        </button>
      </header>
      {message && (
        <p className={message.error ? 'card error' : 'card'} role="status">
          {message.text}
        </p>
      )}

      {chosen ? (
        <section className="card">
          <h2>Restore this backup?</h2>
          <p>
            It’s from {formatDay(chosen.day)}, {chosen.day.slice(0, 4)}, with {diary(chosen.entries.length)}
            {chosen.targets ? ' and your targets' : ' and no targets'}.
          </p>
          {hasData && (
            <p>
              <strong>
                It replaces everything in the app now ({diary(count)}). Anything newer than the backup
                will be gone.
              </strong>
            </p>
          )}
          <div className="stack">
            <button className={hasData ? 'wide replace' : 'wide'} disabled={busy} onClick={() => void restore()}>
              {hasData ? 'Replace with this backup' : 'Restore this backup'}
            </button>
            <button className="wide secondary" disabled={busy} onClick={() => setChosen(undefined)}>
              Keep what I have
            </button>
          </div>
        </section>
      ) : (
        <>
          {hasData && (
            <section className="card">
              <h2>Save a backup</h2>
              <p>
                Puts your targets, {diary(count)}, saved foods, saved meals, weight and water in one file. When the share menu opens, tap{' '}
                <strong>Save to Files</strong>.
              </p>
              <p className="note">
                Last backup: {status?.lastBackupDay ? formatDay(status.lastBackupDay) : 'none yet'}
              </p>
              <button className="wide" disabled={busy || !file} onClick={() => void save()}>
                Save backup
              </button>
            </section>
          )}
          <section className="card">
            <h2>Restore from a backup</h2>
            <p>Pick a backup file. You’ll see what’s in it before anything changes.</p>
            <label className="file">
              <input type="file" accept=".json,application/json" onChange={(event) => void choose(event)} />
              <span>Choose a file</span>
            </label>
          </section>
        </>
      )}
    </main>
  )
}

import { useEffect, useState } from 'react'
import { NumberField } from './NumberField'
import { caloriesFromMacros, type Nutrient, NUTRIENTS, parseNumber, type Targets } from './nutrition'
import { requestPersistentStorage, type StorageStatus } from './platform'

/** When this version was built, filled in by vite.config.ts. */
declare const __BUILT__: string

const FIELDS: Record<Nutrient, { label: string; unit?: string }> = {
  calories: { label: 'Calories' },
  protein: { label: 'Protein', unit: 'g' },
  fat: { label: 'Fat', unit: 'g' },
  carbs: { label: 'Carbs', unit: 'g' },
}
const STORAGE_TEXT: Record<StorageStatus, string> = {
  protected: 'Protected',
  'not-protected': 'Not protected by the phone',
  unsupported: 'Protection not available on this iOS',
}

interface Props {
  targets: Targets | null
  onSave: (targets: Targets) => Promise<void>
  onBack?: () => void
  onBackup: () => void
}

export function SettingsScreen({ targets, onSave, onBack, onBackup }: Props) {
  const [text, setText] = useState<Record<Nutrient, string>>(() => ({
    calories: String(targets?.calories ?? ''),
    protein: String(targets?.protein ?? ''),
    fat: String(targets?.fat ?? ''),
    carbs: String(targets?.carbs ?? ''),
  }))
  const [tried, setTried] = useState(false)
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState(false)
  const [storage, setStorage] = useState<StorageStatus>()
  const [offline, setOffline] = useState(false)

  useEffect(() => {
    void requestPersistentStorage().then(setStorage)
    void navigator.serviceWorker?.ready.then(() => setOffline(true))
  }, [])

  const { calories, protein, fat, carbs } = {
    calories: parseNumber(text.calories),
    protein: parseNumber(text.protein),
    fat: parseNumber(text.fat),
    carbs: parseNumber(text.carbs),
  }
  const macroCalories =
    protein !== null && fat !== null && carbs !== null
      ? caloriesFromMacros({ protein, fat, carbs })
      : null

  async function save(event: React.FormEvent) {
    event.preventDefault()
    setTried(true)
    if (!calories || !protein || !fat || !carbs) return
    setSaving(true)
    setFailed(false)
    try {
      await onSave({ calories, protein, fat, carbs })
    } catch {
      setFailed(true)
      setSaving(false)
    }
  }

  return (
    <main>
      <header>
        <h1>{targets ? 'Settings' : 'Set your daily targets'}</h1>
        {onBack && (
          <button className="plain" onClick={onBack}>
            Cancel
          </button>
        )}
      </header>
      <p>
        {targets
          ? 'Your targets already include exercise, so the app never adds calories back.'
          : 'Enter your targets once. They stay on this phone, and you can change them in Settings.'}
      </p>
      <form className="card" onSubmit={save} noValidate>
        <div className="grid">
          {NUTRIENTS.map((n) => (
            <NumberField
              key={n}
              {...FIELDS[n]}
              value={text[n]}
              onChange={(value) => setText((old) => ({ ...old, [n]: value }))}
              error={tried && !parseNumber(text[n]) ? 'Enter a number above 0' : undefined}
            />
          ))}
        </div>
        {macroCalories !== null && (
          <p className="note">
            Your protein, fat and carbs add up to about {macroCalories.toLocaleString('en-CA')}{' '}
            calories.
          </p>
        )}
        {failed && <p className="error" role="alert">That didn’t save. Please try again.</p>}
        <button className="wide" disabled={saving}>
          Save targets
        </button>
      </form>
      <button className="wide secondary" onClick={onBackup}>
        {targets ? 'Backup and restore' : 'Restore from a backup instead'}
      </button>
      {targets && (
        <dl className="card checks">
          <dt>Saved data</dt>
          <dd>{storage ? STORAGE_TEXT[storage] : 'Checking…'}</dd>
          <dt>Offline use</dt>
          <dd>{offline ? 'Ready' : 'Getting ready…'}</dd>
        </dl>
      )}
      <p className="note after">
        Version from {new Date(__BUILT__).toLocaleString('en-CA', { dateStyle: 'medium', timeStyle: 'short' })}
      </p>
    </main>
  )
}

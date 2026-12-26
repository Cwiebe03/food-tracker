import { useEffect, useState } from 'react'
import { getMeta, setMeta } from './db'
import { type LaunchMode, requestPersistentStorage, type StorageStatus } from './platform'

const storageText: Record<StorageStatus, string> = {
  protected: 'Yes',
  'not-protected': 'Not granted. Backups matter more.',
  unsupported: 'Not available on this version of iOS',
}

/** Step 1 only: proves the basics work on a real phone. The Today screen replaces it. */
export function PhoneCheck({ mode }: { mode: LaunchMode }) {
  const [storage, setStorage] = useState<StorageStatus>()
  const [offlineReady, setOfflineReady] = useState(false)
  const [testNumber, setTestNumber] = useState('')
  const [saved, setSaved] = useState<string>()
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    void requestPersistentStorage().then(setStorage)
    void navigator.serviceWorker?.ready.then(() => setOfflineReady(true))
    getMeta<string>('testNumber').then(setSaved, () => setFailed(true))
  }, [])

  async function save(event: React.FormEvent) {
    event.preventDefault()
    try {
      await setMeta('testNumber', testNumber)
      setSaved(testNumber)
      setTestNumber('')
      setFailed(false)
    } catch {
      setFailed(true)
    }
  }

  return (
    <main>
      <h1>Food Tracker</h1>
      <p>Step 1 is working. This screen checks the basics on your phone.</p>

      <dl className="card checks">
        <dt>Opened from home screen</dt>
        <dd>{mode === 'installed' ? 'Yes' : 'No, this is a browser'}</dd>
        <dt>Works offline</dt>
        <dd>{offlineReady ? 'Ready' : 'Getting ready…'}</dd>
        <dt>Protected storage</dt>
        <dd>{storage ? storageText[storage] : 'Checking…'}</dd>
      </dl>

      <form className="card" onSubmit={save}>
        <label htmlFor="test-number">Save a test number</label>
        <div className="row">
          <input
            id="test-number"
            inputMode="decimal"
            autoComplete="off"
            value={testNumber}
            onChange={(event) => setTestNumber(event.target.value)}
          />
          <button disabled={!testNumber.trim()}>Save</button>
        </div>
        <p role="status">
          {failed
            ? 'That could not be saved or read on this device.'
            : saved
              ? `Saved on this device: ${saved}`
              : 'Nothing saved yet.'}
        </p>
      </form>
    </main>
  )
}

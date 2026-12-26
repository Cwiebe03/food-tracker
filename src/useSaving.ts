import { useState } from 'react'

/** Blocks double taps while saving, and remembers if it failed. */
export function useSaving() {
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  async function run(action: () => Promise<void>) {
    setBusy(true)
    setFailed(false)
    try {
      await action()
    } catch {
      setFailed(true)
    }
    setBusy(false)
  }
  return { busy, failed, run }
}

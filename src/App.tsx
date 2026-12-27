import { useEffect, useState } from 'react'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { Diary } from './Diary'
import { InstallScreen } from './InstallScreen'
import { detectLaunchMode } from './platform'

export function App() {
  const [mode] = useState(detectLaunchMode)
  const {
    needRefresh: [updateReady],
    updateServiceWorker,
  } = useRegisterSW()

  // The iPhone keeps the app open in the background for days, so look for a new version on every return.
  useEffect(() => {
    const check = () => {
      if (document.visibilityState !== 'visible') return
      void navigator.serviceWorker?.getRegistration().then((found) => found?.update()).catch(() => {})
    }
    document.addEventListener('visibilitychange', check)
    return () => document.removeEventListener('visibilitychange', check)
  }, [])

  return (
    <>
      {updateReady && (
        <button className="update" onClick={() => void updateServiceWorker(true)}>
          New version ready. Tap to update.
        </button>
      )}
      {mode === 'iphone-browser' ? <InstallScreen /> : <Diary />}
    </>
  )
}

import { useState } from 'react'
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

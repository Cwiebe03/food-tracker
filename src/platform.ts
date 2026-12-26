export type LaunchMode = 'installed' | 'iphone-browser' | 'other-browser'

/**
 * On an iPhone, the home screen app and Safari keep separate data, so logging
 * is only allowed in the installed app. Other browsers are for testing.
 */
export function getLaunchMode(env: { userAgent: string; standalone: boolean }): LaunchMode {
  if (env.standalone) return 'installed'
  return /iPhone|iPod/.test(env.userAgent) ? 'iphone-browser' : 'other-browser'
}

export function detectLaunchMode(): LaunchMode {
  const nav = navigator as Navigator & { standalone?: boolean }
  return getLaunchMode({
    userAgent: nav.userAgent,
    standalone: nav.standalone === true || matchMedia('(display-mode: standalone)').matches,
  })
}

export type StorageStatus = 'protected' | 'not-protected' | 'unsupported'

/** Asks the phone not to clear our data. The phone decides; it may say no. */
export async function requestPersistentStorage(
  storage: Pick<StorageManager, 'persist' | 'persisted'> | undefined = navigator.storage,
): Promise<StorageStatus> {
  if (!storage?.persist) return 'unsupported'
  try {
    if (await storage.persisted()) return 'protected'
    return (await storage.persist()) ? 'protected' : 'not-protected'
  } catch {
    return 'not-protected'
  }
}

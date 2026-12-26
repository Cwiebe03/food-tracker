import { describe, expect, it } from 'vitest'
import { getLaunchMode, requestPersistentStorage } from './platform'

const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1'

describe('getLaunchMode', () => {
  it('blocks logging in iPhone Safari', () => {
    expect(getLaunchMode({ userAgent: iphone, standalone: false })).toBe('iphone-browser')
  })
  it('recognizes the home screen app', () => {
    expect(getLaunchMode({ userAgent: iphone, standalone: true })).toBe('installed')
  })
  it('allows desktop browsers for testing', () => {
    expect(getLaunchMode({ userAgent: 'Windows NT 10.0 Chrome', standalone: false })).toBe('other-browser')
  })
})

describe('requestPersistentStorage', () => {
  const fake = (persisted: boolean, granted: boolean) => ({
    persisted: async () => persisted,
    persist: async () => granted,
  })
  it('reports what the phone decided', async () => {
    expect(await requestPersistentStorage(fake(true, false))).toBe('protected')
    expect(await requestPersistentStorage(fake(false, true))).toBe('protected')
    expect(await requestPersistentStorage(fake(false, false))).toBe('not-protected')
  })
  it('does not crash if the phone refuses with an error', async () => {
    const broken = { persisted: async () => false, persist: () => Promise.reject(new Error('no')) }
    expect(await requestPersistentStorage(broken)).toBe('not-protected')
  })
})

import 'fake-indexeddb/auto'
import { expect, it } from 'vitest'
import { getMeta, setMeta } from './db'

it('saves and reads a value on the device', async () => {
  expect(await getMeta('example')).toBeUndefined()
  await setMeta('example', '42')
  expect(await getMeta('example')).toBe('42')
})

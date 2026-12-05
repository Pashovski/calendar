import { describe, it, expect } from 'vitest'
import { loadState, saveState, parseState, STATE_KEY, LEGACY_KEY, type StorageLike } from './storage'
import { apartmentForWeek, initialState, setApartmentForWeek } from './rotation'

/** An in-memory stand-in for localStorage that can be told to fail. */
class FakeStorage implements StorageLike {
  items = new Map<string, string>()
  failReads = false
  failWrites = false

  getItem(key: string): string | null {
    if (this.failReads) throw new Error('SecurityError')
    return this.items.has(key) ? this.items.get(key)! : null
  }

  setItem(key: string, value: string): void {
    if (this.failWrites) throw new Error('QuotaExceededError')
    this.items.set(key, value)
  }
}

const legacyBoard = JSON.stringify({
  rotation: [1, 2, 3, 4, 5, 7, 8],
  schedule: { '2026-04-11': 7, '2026-04-18': 8, '2026-04-25': 1, '2026-05-02': 5, '2026-05-09': 3 },
  currentWeekStart: '2026-05-02',
})

describe('loadState', () => {
  it('gives the built-in rotation on a device with nothing saved, and writes nothing', () => {
    const storage = new FakeStorage()
    expect(loadState(storage)).toEqual(initialState())
    expect(storage.items.size).toBe(0)
  })

  it('returns what was saved', () => {
    const storage = new FakeStorage()
    const saved = setApartmentForWeek(initialState(), '2026-12-26', 3)
    saveState(storage, saved)
    expect(loadState(storage)).toEqual(saved)
  })

  it('carries over a board saved by the previous version', () => {
    const storage = new FakeStorage()
    storage.items.set(LEGACY_KEY, legacyBoard)

    const state = loadState(storage)
    // 2026-05-02 was swapped to apartment 5 (the rotation says 2); the rest is the rotation.
    expect(state.overrides).toEqual({ '2026-05-02': 5 })
    expect(apartmentForWeek(state, '2026-05-02')).toBe(5)
    expect(apartmentForWeek(state, '2026-05-09')).toBe(3)
  })

  it('saves the carried-over board under the new key and leaves the old one exactly as it was', () => {
    const storage = new FakeStorage()
    storage.items.set(LEGACY_KEY, legacyBoard)

    const state = loadState(storage)
    expect(storage.items.get(LEGACY_KEY)).toBe(legacyBoard)
    expect(JSON.parse(storage.items.get(STATE_KEY)!)).toEqual(state)
  })

  it('prefers the new key once it exists, so later changes to the old one are ignored', () => {
    const storage = new FakeStorage()
    storage.items.set(LEGACY_KEY, legacyBoard)
    const first = loadState(storage)

    storage.items.set(LEGACY_KEY, JSON.stringify({ rotation: [1, 2, 3], schedule: { '2026-04-11': 2 }, currentWeekStart: '2026-04-11' }))
    expect(loadState(storage)).toEqual(first)
  })

  it('goes back to the previous version\'s board if the new state is unreadable', () => {
    const storage = new FakeStorage()
    storage.items.set(LEGACY_KEY, legacyBoard)
    storage.items.set(STATE_KEY, '{"version":2,"rotation":[1,2,')

    expect(loadState(storage).overrides).toEqual({ '2026-05-02': 5 })
  })

  it('gives the built-in rotation when nothing stored is usable', () => {
    const storage = new FakeStorage()
    storage.items.set(LEGACY_KEY, 'not json')
    storage.items.set(STATE_KEY, '"also not a state"')

    expect(loadState(storage)).toEqual(initialState())
  })

  it('does not throw when the browser refuses access to storage', () => {
    const storage = new FakeStorage()
    storage.failReads = true
    storage.failWrites = true
    expect(loadState(storage)).toEqual(initialState())
  })

  it('still carries a board over when it cannot be saved under the new key', () => {
    const storage = new FakeStorage()
    storage.items.set(LEGACY_KEY, legacyBoard)
    storage.failWrites = true
    expect(loadState(storage).overrides).toEqual({ '2026-05-02': 5 })
  })

  it('works with no storage at all', () => {
    expect(loadState(null)).toEqual(initialState())
    expect(loadState(undefined)).toEqual(initialState())
  })
})

describe('saveState', () => {
  it('reports whether the state was written', () => {
    const storage = new FakeStorage()
    expect(saveState(storage, initialState())).toBe(true)
    storage.failWrites = true
    expect(saveState(storage, initialState())).toBe(false)
    expect(saveState(null, initialState())).toBe(false)
  })
})

describe('parseState', () => {
  const good = () => JSON.parse(JSON.stringify(setApartmentForWeek(initialState(), '2026-12-26', 3)))

  it('accepts a saved state unchanged', () => {
    expect(parseState(good())).toEqual(good())
  })

  it.each([
    ['a missing version', (s: any) => delete s.version],
    ['another version', (s: any) => (s.version = 3)],
    ['an empty rotation', (s: any) => (s.rotation = [])],
    ['a rotation with a repeat', (s: any) => (s.rotation = [1, 1, 2])],
    ['a missing anchor', (s: any) => delete s.anchor],
    ['an anchor date that is not a date', (s: any) => (s.anchor.weekStart = 'soon')],
    ['an anchor apartment outside the rotation', (s: any) => (s.anchor.apartment = 6)],
  ])('rejects %s', (_, damage) => {
    const state = good()
    damage(state)
    expect(parseState(state)).toBeNull()
  })

  it.each([[null], [undefined], ['text'], [7], [[]]])('rejects %j', (value) => {
    expect(parseState(value)).toBeNull()
  })

  it('drops swaps that make no sense but keeps the rest', () => {
    const state = good()
    Object.assign(state.overrides, {
      nonsense: 3,
      '2027-02-30': 3,
      '2027-01-09': 6, // not in the rotation
      '2027-01-16': '5',
      '2027-01-23': 5, // exactly what the rotation gives: not a swap
      '2027-01-30': 1,
    })

    expect(parseState(state)!.overrides).toEqual({ '2026-12-26': 3, '2027-01-30': 1 })
  })

  it('files a swap under its week\'s Saturday', () => {
    const state = good()
    state.overrides = { '2026-12-29': 3 } // the Tuesday of that week
    expect(parseState(state)!.overrides).toEqual({ '2026-12-26': 3 })
  })

  it('treats a missing list of swaps as none', () => {
    const state = good()
    delete state.overrides
    expect(parseState(state)!.overrides).toEqual({})
  })
})

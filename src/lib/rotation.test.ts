import { describe, it, expect } from 'vitest'
import {
  apartmentForWeek,
  baseApartment,
  setApartmentForWeek,
  initialState,
  validRotation,
  DEFAULT_ROTATION,
  type RotationState,
} from './rotation'
import { parseLocalDate, toISODate } from './dates'

/** The Saturday `n` weeks after the seed week (2026-04-11). */
function week(n: number): string {
  const d = parseLocalDate('2026-04-11')
  d.setDate(d.getDate() + n * 7)
  return toISODate(d)
}

function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(deepFreeze)
    Object.freeze(value)
  }
  return value
}

describe('the rotation', () => {
  it('has apartment 7 on duty in the seed week (2026-04-11)', () => {
    expect(apartmentForWeek(initialState(), '2026-04-11')).toBe(7)
  })

  it('moves to 8 the next week (2026-04-18)', () => {
    expect(apartmentForWeek(initialState(), '2026-04-18')).toBe(8)
  })

  it('wraps from 8 back to 1 (2026-04-25)', () => {
    expect(apartmentForWeek(initialState(), '2026-04-25')).toBe(1)
  })

  it('carries on to 2 the week after the wrap (2026-05-02)', () => {
    expect(apartmentForWeek(initialState(), '2026-05-02')).toBe(2)
  })

  it('comes back to the same apartment after a full cycle of 7 weeks', () => {
    expect(apartmentForWeek(initialState(), '2026-05-30')).toBe(7)
  })

  it('goes 1, 2, 3, 4, 5, 7, 8 and round again', () => {
    const state = initialState()
    const fourteenWeeks = Array.from({ length: 14 }, (_, i) => apartmentForWeek(state, week(2 + i)))
    expect(fourteenWeeks).toEqual([1, 2, 3, 4, 5, 7, 8, 1, 2, 3, 4, 5, 7, 8])
  })

  it('never gives apartment 6 a week, ten years either side of the seed', () => {
    const state = initialState()
    for (let n = -520; n <= 520; n++) {
      expect(DEFAULT_ROTATION).toContain(apartmentForWeek(state, week(n)))
    }
  })

  it('works for weeks before the seed', () => {
    expect(apartmentForWeek(initialState(), '2026-04-04')).toBe(5)
  })

  it('is not thrown off by the clocks going back (1 Nov 2026) or forward (14 Mar 2027)', () => {
    const state = initialState()
    expect(apartmentForWeek(state, '2026-10-31')).toBe(8)
    expect(apartmentForWeek(state, '2026-11-07')).toBe(1)
    expect(apartmentForWeek(state, '2026-11-28')).toBe(4)
    expect(apartmentForWeek(state, '2026-12-05')).toBe(5)
    expect(apartmentForWeek(state, '2027-03-13')).toBe(5)
    expect(apartmentForWeek(state, '2027-03-20')).toBe(7)
  })

  it('gives the same answer whatever was asked before', () => {
    const forwards = initialState()
    const backwards = initialState()
    const weeks = Array.from({ length: 60 }, (_, i) => week(i - 10))
    const a = weeks.map((w) => apartmentForWeek(forwards, w))
    const b = [...weeks].reverse().map((w) => apartmentForWeek(backwards, w)).reverse()
    expect(a).toEqual(b)
    expect(apartmentForWeek(initialState(), week(49))).toBe(a[59])
  })

  it('only reads: looking a week up never changes the state', () => {
    const state = deepFreeze(initialState())
    expect(() => apartmentForWeek(state, week(30))).not.toThrow()
    expect(state).toEqual(initialState())
  })

  it('is counted from the anchor, so a different anchor moves every week', () => {
    const state: RotationState = { ...initialState(), anchor: { weekStart: '2026-04-11', apartment: 3 } }
    expect(apartmentForWeek(state, '2026-04-11')).toBe(3)
    expect(apartmentForWeek(state, '2026-04-18')).toBe(4)
    expect(apartmentForWeek(state, '2026-04-04')).toBe(2)
  })
})

describe('a one-week swap', () => {
  const twoYears = Array.from({ length: 104 }, (_, i) => week(i))

  // week(4) is 2026-05-09, apartment 3's week by the rotation.
  it('gives that week to the chosen apartment', () => {
    expect(apartmentForWeek(initialState(), week(4))).toBe(3)
    const state = setApartmentForWeek(initialState(), week(4), 5)
    expect(apartmentForWeek(state, week(4))).toBe(5)
  })

  it('changes no other week', () => {
    const before = initialState()
    const after = setApartmentForWeek(before, week(37), 4)
    expect(apartmentForWeek(after, week(37))).toBe(4)
    for (const w of twoYears) {
      if (w === week(37)) continue
      expect(apartmentForWeek(after, w)).toBe(apartmentForWeek(before, w))
    }
  })

  it('has the same effect whether or not later weeks were looked at first', () => {
    // The week of 26 Dec 2026 is the last row of the December calendar.
    const january = ['2027-01-02', '2027-01-09', '2027-01-16', '2027-01-23', '2027-01-30']

    const notLookedAt = setApartmentForWeek(initialState(), '2026-12-26', 3)

    const lookedAt = initialState()
    january.forEach((w) => apartmentForWeek(lookedAt, w))
    const thenSwapped = setApartmentForWeek(lookedAt, '2026-12-26', 3)

    expect(apartmentForWeek(notLookedAt, '2026-12-26')).toBe(3)
    expect(january.map((w) => apartmentForWeek(notLookedAt, w))).toEqual([2, 3, 4, 5, 7])
    expect(january.map((w) => apartmentForWeek(thenSwapped, w))).toEqual([2, 3, 4, 5, 7])
    expect(notLookedAt).toEqual(thenSwapped)
  })

  it('leaves the rotation underneath untouched', () => {
    const state = setApartmentForWeek(initialState(), week(4), 5)
    expect(baseApartment(state, week(4))).toBe(3)
  })

  it('returns a new state and does not alter the one it was given', () => {
    const before = deepFreeze(initialState())
    const after = setApartmentForWeek(before, week(4), 5)
    expect(after).not.toBe(before)
    expect(before.overrides).toEqual({})
    expect(after.overrides).toEqual({ [week(4)]: 5 })
  })

  it('is replaced by a later swap of the same week', () => {
    let state = setApartmentForWeek(initialState(), week(4), 5)
    state = setApartmentForWeek(state, week(4), 8)
    expect(apartmentForWeek(state, week(4))).toBe(8)
    expect(Object.keys(state.overrides)).toHaveLength(1)
  })

  it('is removed by picking the apartment the rotation gives anyway', () => {
    let state = setApartmentForWeek(initialState(), week(4), 5)
    state = setApartmentForWeek(state, week(4), 3)
    expect(state.overrides).toEqual({})
    expect(state).toEqual(initialState())
  })

  it('stores nothing when the pick is what the rotation already says', () => {
    expect(setApartmentForWeek(initialState(), week(4), 3).overrides).toEqual({})
  })
})

describe('initialState', () => {
  it('is the rotation 1,2,3,4,5,7,8 counted from apartment 7 on 2026-04-11, with no swaps', () => {
    expect(initialState()).toEqual({
      version: 2,
      rotation: [1, 2, 3, 4, 5, 7, 8],
      anchor: { weekStart: '2026-04-11', apartment: 7 },
      overrides: {},
    })
  })

  it('hands out independent copies', () => {
    const a = initialState()
    a.rotation.push(6)
    a.overrides['2026-04-11'] = 1
    expect(initialState().rotation).toEqual([1, 2, 3, 4, 5, 7, 8])
    expect(initialState().overrides).toEqual({})
  })
})

describe('validRotation', () => {
  it('accepts a list of distinct whole numbers and copies it', () => {
    const input = [1, 2, 3]
    const out = validRotation(input)
    expect(out).toEqual([1, 2, 3])
    expect(out).not.toBe(input)
  })

  it.each([[[]], [undefined], [null], ['1,2,3'], [[1, 1, 2]], [[1, 2.5]], [[1, '2']], [{ 0: 1 }]])(
    'rejects %j',
    (value) => {
      expect(validRotation(value)).toBeNull()
    },
  )
})

describe('checked against an independent calculation', () => {
  // Plain day-counting in UTC, sharing no code with the app.
  const DAY = 86_400_000
  const utcDay = (y: number, m: number, d: number) => Math.floor(Date.UTC(y, m, d) / DAY)
  const SEED_DAY = utcDay(2026, 3, 11)
  const pad = (n: number) => String(n).padStart(2, '0')

  function expected(y: number, m: number, d: number) {
    const day = utcDay(y, m, d)
    const dayOfWeek = new Date(Date.UTC(y, m, d)).getUTCDay() // 6 = Saturday
    const saturday = day - ((dayOfWeek + 1) % 7)
    const index = ((((5 + (saturday - SEED_DAY) / 7) % 7) + 7) % 7)
    const s = new Date(saturday * DAY)
    return {
      week: `${s.getUTCFullYear()}-${pad(s.getUTCMonth() + 1)}-${pad(s.getUTCDate())}`,
      apartment: [...DEFAULT_ROTATION][index],
    }
  }

  it('agrees for every day from 2026 to 2036, at five times of day', async () => {
    const { currentWeekStart } = await import('./dates')
    const state = initialState()
    const mismatches: string[] = []
    for (let i = 0; i < 365 * 11 + 3; i++) {
      const date = new Date(2026, 0, 1 + i)
      const [y, m, d] = [date.getFullYear(), date.getMonth(), date.getDate()]
      const want = expected(y, m, d)
      for (const [hours, minutes] of [[0, 0], [1, 30], [2, 30], [12, 0], [23, 59]]) {
        const week = toISODate(currentWeekStart(new Date(y, m, d, hours, minutes)))
        const apartment = apartmentForWeek(state, week)
        if (week !== want.week || apartment !== want.apartment) {
          mismatches.push(`${toISODate(date)} ${hours}:${minutes} got ${week}/#${apartment}, want ${want.week}/#${want.apartment}`)
        }
      }
    }
    expect(mismatches).toEqual([])
  })
})

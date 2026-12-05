import { describe, it, expect } from 'vitest'
import { migrateLegacyState } from './migrate'
import { apartmentForWeek, initialState } from './rotation'
import { parseState } from './storage'
import { parseLocalDate, toISODate, weeksBetween } from './dates'

const ROTATION = [1, 2, 3, 4, 5, 7, 8]

/** The Saturday `n` weeks after the seed week (2026-04-11). */
function week(n: number): string {
  const d = parseLocalDate('2026-04-11')
  d.setDate(d.getDate() + n * 7)
  return toISODate(d)
}

interface LegacyState {
  rotation: number[]
  schedule: Record<string, number>
  currentWeekStart: string
}

/** State as v1.1 wrote it on first run. */
function legacySeed(): LegacyState {
  return { rotation: [...ROTATION], schedule: { '2026-04-11': 7 }, currentWeekStart: '2026-04-18' }
}

/**
 * v1.1's lookup, copied as it shipped, to build realistic old states: an
 * unknown week is worked out from the nearest stored week and then stored.
 */
function legacyApartmentForWeek(state: LegacyState, weekStartISO: string): number {
  const existing = state.schedule[weekStartISO]
  if (existing !== undefined) return existing
  const keys = Object.keys(state.schedule)
  const target = parseLocalDate(weekStartISO)
  let nearestISO = keys[0]
  let nearestAbs = Math.abs(weeksBetween(parseLocalDate(nearestISO), target))
  for (const k of keys) {
    const abs = Math.abs(weeksBetween(parseLocalDate(k), target))
    if (abs < nearestAbs) {
      nearestISO = k
      nearestAbs = abs
    }
  }
  const offset = weeksBetween(parseLocalDate(nearestISO), target)
  const len = state.rotation.length
  const idx = (((state.rotation.indexOf(state.schedule[nearestISO]) + offset) % len) + len) % len
  state.schedule[weekStartISO] = state.rotation[idx]
  return state.rotation[idx]
}

/** Looks at weeks `from`..`to` in order, as paging through the calendar did. */
function view(state: LegacyState, from: number, to: number): void {
  for (let n = from; n <= to; n++) legacyApartmentForWeek(state, week(n))
}

/** Asserts every week the old state had stored still shows the same apartment. */
function expectStoredWeeksUnchanged(legacy: LegacyState): void {
  const migrated = migrateLegacyState(JSON.parse(JSON.stringify(legacy)))
  expect(migrated).not.toBeNull()
  for (const [w, apt] of Object.entries(legacy.schedule)) {
    expect(apartmentForWeek(migrated!, w), `week ${w}`).toBe(apt)
  }
}

describe('carrying over a v1.1 board', () => {
  it('turns a board nobody ever changed into the plain rotation', () => {
    const legacy = legacySeed()
    view(legacy, 0, 40)
    expect(migrateLegacyState(legacy)).toEqual(initialState())
  })

  it('does the same for a board that never saved anything but the seed', () => {
    expect(migrateLegacyState(legacySeed())).toEqual(initialState())
  })

  it('ignores where the "Mark week complete" pointer had got to', () => {
    const behind = { ...legacySeed(), currentWeekStart: '2026-04-11' }
    const ahead = { ...legacySeed(), currentWeekStart: '2027-06-05' }
    expect(migrateLegacyState(behind)).toEqual(initialState())
    expect(migrateLegacyState(ahead)).toEqual(initialState())
  })

  it('keeps a one-week swap as a swap and changes nothing else', () => {
    const legacy = legacySeed()
    view(legacy, 0, 40)
    legacy.schedule[week(10)] = 1 // the rotation gives week 10 to apartment 2

    const migrated = migrateLegacyState(legacy)!
    expect(migrated.anchor).toEqual(initialState().anchor)
    expect(migrated.overrides).toEqual({ [week(10)]: 1 })
    expectStoredWeeksUnchanged(legacy)
  })

  it('keeps two apartments trading neighbouring weeks as two swaps', () => {
    const legacy = legacySeed()
    view(legacy, 0, 40)
    // weeks 38 and 39 are apartments 2 and 3 by the rotation
    legacy.schedule[week(38)] = 3
    legacy.schedule[week(39)] = 2

    const migrated = migrateLegacyState(legacy)!
    expect(migrated.overrides).toEqual({ [week(38)]: 3, [week(39)]: 2 })
    expect(apartmentForWeek(migrated, week(41))).toBe(5)
  })

  it('keeps a swap on the last stored week as a one-off, not the start of a shift', () => {
    const legacy = legacySeed()
    view(legacy, 0, 37)
    legacy.schedule[week(37)] = 3 // rotation says 1

    const migrated = migrateLegacyState(legacy)!
    expect(migrated.overrides).toEqual({ [week(37)]: 3 })
    // The following weeks carry on with the rotation: 2, 3, 4 ...
    expect([38, 39, 40].map((n) => apartmentForWeek(migrated, week(n)))).toEqual([2, 3, 4])
    // ... where the old app would have carried on from the swap: 4, 5, 7.
    expect([38, 39, 40].map((n) => legacyApartmentForWeek(legacy, week(n)))).toEqual([4, 5, 7])
  })

  it('carries on a shift the board was already showing', () => {
    const legacy = legacySeed()
    view(legacy, 0, 37)
    legacy.schedule[week(37)] = 3 // a swap on the last row of the month ...
    view(legacy, 38, 41) // ... which the old app then ran on from: 4, 5, 7, 8
    expect([38, 39, 40, 41].map((n) => legacy.schedule[week(n)])).toEqual([4, 5, 7, 8])

    const migrated = migrateLegacyState(legacy)!
    expectStoredWeeksUnchanged(legacy)
    // Weeks the board had not shown yet continue the same run: 1, 2, 3.
    expect([42, 43, 44].map((n) => apartmentForWeek(migrated, week(n)))).toEqual([1, 2, 3])
    // The weeks from before the shift are remembered individually.
    expect(Object.keys(migrated.overrides)).toHaveLength(37)
  })

  it('shows every stored week unchanged, for 300 made-up histories', () => {
    // Small deterministic generator so a failure can be reproduced.
    let seed = 20261205
    const random = (n: number) => {
      seed = (seed * 1664525 + 1013904223) >>> 0
      return seed % n
    }

    for (let run = 0; run < 300; run++) {
      const legacy = legacySeed()
      const steps = 1 + random(12)
      for (let step = 0; step < steps; step++) {
        if (random(3) === 0) {
          legacy.schedule[week(random(90) - 10)] = ROTATION[random(ROTATION.length)]
        } else {
          const from = random(90) - 10
          view(legacy, from, from + 4 + random(2))
        }
      }
      legacy.currentWeekStart = week(random(90) - 10)

      expectStoredWeeksUnchanged(legacy)
      const migrated = migrateLegacyState(JSON.parse(JSON.stringify(legacy)))!
      // What comes out is a state the app accepts back from storage as-is.
      expect(parseState(JSON.parse(JSON.stringify(migrated)))).toEqual(migrated)
    }
  })

  it('reads a week stored under a day that is not its Saturday', () => {
    const legacy = legacySeed()
    legacy.schedule['2026-05-12'] = 8 // a Tuesday in the week of 2026-05-09

    const migrated = migrateLegacyState(legacy)!
    expect(apartmentForWeek(migrated, '2026-05-09')).toBe(8)
  })

  it('drops entries that are not a date or not an apartment in the rotation', () => {
    const legacy = legacySeed()
    view(legacy, 0, 10)
    Object.assign(legacy.schedule, {
      garbage: 3,
      '2026-02-31': 3,
      '2026-06-06': 6, // apartment 6 is not in the rotation
      '2026-06-13': '7',
      '2026-06-20': null,
    })

    expect(migrateLegacyState(legacy)).toEqual(initialState())
  })

  it('keeps a rotation the board had stored, and falls back to the default if it is unusable', () => {
    const custom = { ...legacySeed(), rotation: [1, 2, 3, 4, 5, 6, 7, 8], schedule: { '2026-04-11': 6 } }
    const migrated = migrateLegacyState(custom)!
    expect(migrated.rotation).toEqual([1, 2, 3, 4, 5, 6, 7, 8])
    expect(apartmentForWeek(migrated, '2026-04-11')).toBe(6)
    expect(apartmentForWeek(migrated, '2026-04-18')).toBe(7)

    const broken = { ...legacySeed(), rotation: 'oops' }
    expect(migrateLegacyState(broken)).toEqual(initialState())
  })
})

describe('carrying over a v1.0 board', () => {
  it('keeps the rotation where its anchor had it', () => {
    const migrated = migrateLegacyState({
      rotation: [...ROTATION],
      anchorWeekStart: '2026-06-06',
      anchorApartment: 3, // the default rotation gives this week to apartment 8
    })!

    expect(migrated.overrides).toEqual({})
    expect(apartmentForWeek(migrated, '2026-06-06')).toBe(3)
    expect(apartmentForWeek(migrated, '2026-06-13')).toBe(4)
    expect(apartmentForWeek(migrated, '2026-05-30')).toBe(2)
  })

  it('gives the plain rotation for the v1.0 seed', () => {
    expect(
      migrateLegacyState({ rotation: [...ROTATION], anchorWeekStart: '2026-04-11', anchorApartment: 7 }),
    ).toEqual(initialState())
  })

  it('accepts an anchor date that is not a Saturday', () => {
    const migrated = migrateLegacyState({
      rotation: [...ROTATION],
      anchorWeekStart: '2026-06-09', // Tuesday of the week of 2026-06-06
      anchorApartment: 3,
    })!
    expect(apartmentForWeek(migrated, '2026-06-06')).toBe(3)
  })
})

describe('input that cannot be carried over', () => {
  it.each([
    [null],
    [undefined],
    [42],
    ['{"rotation":[1,2,3]}'],
    [[]],
    [{}],
    [{ rotation: ROTATION }],
    [{ rotation: ROTATION, schedule: {} }],
    [{ rotation: ROTATION, schedule: { nonsense: 1, '2026-04-11': 6 } }],
    [{ rotation: ROTATION, anchorWeekStart: '2026-04-11', anchorApartment: 6 }],
  ])('gives null for %j', (value) => {
    expect(migrateLegacyState(value)).toBeNull()
  })
})

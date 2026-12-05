import { describe, it, expect } from 'vitest'
import {
  currentWeekStart,
  weeksBetween,
  formatRange,
  parseLocalDate,
  toISODate,
  isISODate,
  startOfLocalDay,
  weekStartISO,
} from './dates'

describe('parseLocalDate', () => {
  it('parses an ISO string to a local-midnight Date', () => {
    const d = parseLocalDate('2026-04-11')
    expect(d.getFullYear()).toBe(2026)
    expect(d.getMonth()).toBe(3) // April = 3
    expect(d.getDate()).toBe(11)
  })
})

describe('currentWeekStart', () => {
  it('returns the same Saturday when given a Saturday', () => {
    const sat = parseLocalDate('2026-04-11') // Saturday
    expect(currentWeekStart(sat)).toEqual(sat)
  })

  it('returns the preceding Saturday when given a Tuesday', () => {
    const tue = parseLocalDate('2026-04-14') // Tuesday
    const expected = parseLocalDate('2026-04-11') // Saturday
    expect(currentWeekStart(tue)).toEqual(expected)
  })

  it('returns the preceding Saturday when given a Friday', () => {
    const fri = parseLocalDate('2026-04-17') // Friday
    const expected = parseLocalDate('2026-04-11')
    expect(currentWeekStart(fri)).toEqual(expected)
  })

  it('returns the preceding Saturday when given a Sunday', () => {
    const sun = parseLocalDate('2026-04-12') // Sunday
    const expected = parseLocalDate('2026-04-11')
    expect(currentWeekStart(sun)).toEqual(expected)
  })
})

describe('weeksBetween', () => {
  it('returns 0 for the same date', () => {
    const d = parseLocalDate('2026-04-11')
    expect(weeksBetween(d, d)).toBe(0)
  })

  it('returns 1 for dates 7 days apart', () => {
    const a = parseLocalDate('2026-04-11')
    const b = parseLocalDate('2026-04-18')
    expect(weeksBetween(a, b)).toBe(1)
  })

  it('returns negative for reverse order', () => {
    const a = parseLocalDate('2026-04-18')
    const b = parseLocalDate('2026-04-11')
    expect(weeksBetween(a, b)).toBe(-1)
  })

  it('returns 4 for dates 28 days apart', () => {
    const a = parseLocalDate('2026-04-11')
    const b = parseLocalDate('2026-05-09')
    expect(weeksBetween(a, b)).toBe(4)
  })
})

describe('formatRange', () => {
  it('formats a week range from Saturday to Friday', () => {
    const sat = parseLocalDate('2026-04-11')
    expect(formatRange(sat)).toBe('Sat Apr 11 – Fri Apr 17')
  })
})

describe('toISODate', () => {
  it('writes the local date as YYYY-MM-DD, padded', () => {
    expect(toISODate(new Date(2026, 3, 4))).toBe('2026-04-04')
    expect(toISODate(new Date(2026, 11, 31, 23, 59))).toBe('2026-12-31')
  })

  it('undoes parseLocalDate', () => {
    expect(toISODate(parseLocalDate('2027-01-02'))).toBe('2027-01-02')
  })
})

describe('isISODate', () => {
  it('accepts a real date written YYYY-MM-DD', () => {
    expect(isISODate('2026-04-11')).toBe(true)
    expect(isISODate('2028-02-29')).toBe(true)
  })

  it.each([['2026-02-31'], ['2027-02-29'], ['2026-4-11'], ['11/04/2026'], ['2026-04-11T00:00'], [''], [20260411], [null], [undefined]])(
    'rejects %j',
    (value) => {
      expect(isISODate(value)).toBe(false)
    },
  )
})

describe('startOfLocalDay', () => {
  it('drops the time of day', () => {
    expect(startOfLocalDay(new Date(2026, 11, 5, 17, 42, 9))).toEqual(new Date(2026, 11, 5))
  })

  it('gives the same instant for any two moments of one day', () => {
    const morning = startOfLocalDay(new Date(2026, 10, 1, 0, 30)) // the day the clocks go back
    const evening = startOfLocalDay(new Date(2026, 10, 1, 23, 30))
    expect(morning.getTime()).toBe(evening.getTime())
  })
})

describe('weekStartISO', () => {
  it('returns the Saturday on or before the date', () => {
    expect(weekStartISO('2026-04-11')).toBe('2026-04-11') // a Saturday
    expect(weekStartISO('2026-04-14')).toBe('2026-04-11') // Tuesday
    expect(weekStartISO('2026-04-17')).toBe('2026-04-11') // Friday
    expect(weekStartISO('2026-04-18')).toBe('2026-04-18') // next Saturday
  })

  it('crosses a year boundary', () => {
    expect(weekStartISO('2027-01-01')).toBe('2026-12-26')
  })
})

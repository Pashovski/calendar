// @vitest-environment happy-dom
//
// Mounts the real screen and checks what it shows as the clock moves.
// Only numbers, dates and labels are read; residents' names never are.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createApp, nextTick, type App as VueApp } from 'vue'
import { STATE_KEY, LEGACY_KEY } from '@/lib/storage'

let app: VueApp | null = null

const at = (y: number, m: number, d: number, h = 9, min = 0) => new Date(y, m - 1, d, h, min, 0)
const settle = async (ms = 80) => {
  await nextTick()
  await new Promise((resolve) => setTimeout(resolve, ms))
}

/** Starts the app as a freshly opened page would, with the given saved data. */
async function open(stored: Record<string, string> = {}) {
  app?.unmount()
  vi.resetModules()
  localStorage.clear()
  for (const [key, value] of Object.entries(stored)) localStorage.setItem(key, value)
  document.body.innerHTML = '<div id="app"></div>'
  const { default: App } = await import('@/App.vue')
  app = createApp(App)
  app.mount('#app')
  await settle()
}

/** Moves the clock and lets the app's 30-second check run, as on an untouched tablet. */
async function clockReaches(date: Date) {
  vi.setSystemTime(date)
  vi.advanceTimersByTime(30_000)
  await settle(150)
}

const text = (selector: string) =>
  document.querySelector(selector)?.textContent?.trim().replace(/\s+/g, ' ') ?? null
const card = () => `${text('.apartment-number')} · ${text('.range')}`
const month = () => text('.month-label')
const todayDot = () =>
  document.querySelector('.today-dot')?.parentElement?.querySelector('.date-num')?.textContent?.trim() ?? null
const highlighted = () =>
  [...document.querySelectorAll('.cell.current-week .date-num')].map((el) => el.textContent!.trim()).join(',')

/** "date:#apartment" for each Tuesday and Friday on show; other months' days in brackets. */
function duty(): string {
  return [...document.querySelectorAll('.cell')]
    .filter((cell) => cell.querySelector('.duty-num'))
    .map((cell) => {
      const label = `${cell.querySelector('.date-num')!.textContent!.trim()}:#${cell.querySelector('.duty-num')!.textContent!.trim()}`
      return cell.classList.contains('out-of-month') ? `(${label})` : label
    })
    .join(' ')
}

async function tap(element: Element | null | undefined) {
  expect(element, 'element to tap').toBeTruthy()
  ;(element as HTMLElement).click()
  await settle()
}
const nextMonth = () => tap(document.querySelector('.nav-btn[aria-label="Next month"]'))
const prevMonth = () => tap(document.querySelector('.nav-btn[aria-label="Previous month"]'))
const pick = (apt: number) =>
  tap([...document.querySelectorAll('.picker-row')].find((row) => row.querySelector('.picker-num')?.textContent?.trim() === `#${apt}`))
const tapCalendarRow = (index: number) => tap(document.querySelectorAll('.week-row')[index])
const saved = () => JSON.parse(localStorage.getItem(STATE_KEY) ?? 'null')

beforeEach(() => {
  // Fake the date and the app's interval; leave setTimeout real for `settle`.
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] })
})

afterEach(() => {
  app?.unmount()
  app = null
  vi.useRealTimers()
})

describe('the card follows the calendar', () => {
  it('shows the apartment for the week it actually is, on a device with nothing saved', async () => {
    vi.setSystemTime(at(2026, 12, 5, 17))
    await open()

    expect(card()).toBe('#5 · Sat Dec 5 – Fri Dec 11')
    expect(month()).toBe('DECEMBER 2026')
    expect(todayDot()).toBe('5')
    expect(highlighted()).toBe('5,6,7,8,9,10,11')
    expect(duty()).toBe('1:#4 4:#4 8:#5 11:#5 15:#7 18:#7 22:#8 25:#8 29:#1 (1:#1)')
  })

  it('agrees with the calendar underneath it', async () => {
    vi.setSystemTime(at(2027, 3, 16)) // a Tuesday, two days after the clocks go forward
    await open()

    expect(card()).toBe('#5 · Sat Mar 13 – Fri Mar 19')
    expect(duty()).toContain('16:#5 19:#5')
  })

  it('still shows the outgoing apartment late on Friday', async () => {
    vi.setSystemTime(at(2026, 12, 11, 23, 30))
    await open()
    expect(card()).toBe('#5 · Sat Dec 5 – Fri Dec 11')
  })

  it('changes to the next apartment at midnight on Saturday with nobody touching it', async () => {
    vi.setSystemTime(at(2026, 12, 11, 22))
    await open()
    expect(card()).toBe('#5 · Sat Dec 5 – Fri Dec 11')

    await clockReaches(at(2026, 12, 12, 0, 1))

    expect(card()).toBe('#7 · Sat Dec 12 – Fri Dec 18')
    expect(todayDot()).toBe('12')
    expect(highlighted()).toBe('12,13,14,15,16,17,18')
  })

  it('keeps going week after week on a page that is never reloaded', async () => {
    vi.setSystemTime(at(2026, 12, 5, 12))
    await open()

    const seen = [card()]
    for (const day of [12, 19, 26]) {
      await clockReaches(at(2026, 12, day, 0, 1))
      seen.push(card())
    }
    await clockReaches(at(2027, 1, 2, 0, 1))
    seen.push(card())

    expect(seen).toEqual([
      '#5 · Sat Dec 5 – Fri Dec 11',
      '#7 · Sat Dec 12 – Fri Dec 18',
      '#8 · Sat Dec 19 – Fri Dec 25',
      '#1 · Sat Dec 26 – Fri Jan 1',
      '#2 · Sat Jan 2 – Fri Jan 8',
    ])
  })

  it('notices the date as soon as the tablet wakes, without waiting for the next check', async () => {
    vi.setSystemTime(at(2026, 12, 5, 22))
    await open()

    vi.setSystemTime(at(2026, 12, 14, 7))
    document.dispatchEvent(new Event('visibilitychange'))
    await settle(150)

    expect(card()).toBe('#7 · Sat Dec 12 – Fri Dec 18')
    expect(todayDot()).toBe('14')
  })
})

describe('the calendar follows the clock', () => {
  it('moves the today marker each day and leaves the card alone mid-week', async () => {
    vi.setSystemTime(at(2026, 12, 5, 17))
    await open()

    await clockReaches(at(2026, 12, 9, 0, 1))

    expect(todayDot()).toBe('9')
    expect(card()).toBe('#5 · Sat Dec 5 – Fri Dec 11')
  })

  it('turns to the new month when the month changes', async () => {
    vi.setSystemTime(at(2026, 12, 31, 20))
    await open()
    expect(month()).toBe('DECEMBER 2026')

    await clockReaches(at(2027, 1, 1, 0, 1))

    expect(month()).toBe('JANUARY 2027')
    expect(todayDot()).toBe('1')
  })

  it('comes back to the current month by the next morning if left on another one', async () => {
    vi.setSystemTime(at(2026, 12, 5, 17))
    await open()
    await nextMonth()
    await nextMonth()
    expect(month()).toBe('FEBRUARY 2027')

    await clockReaches(at(2026, 12, 6, 0, 1))

    expect(month()).toBe('DECEMBER 2026')
  })

  it('stays on the month someone is looking at during the day', async () => {
    vi.setSystemTime(at(2026, 12, 5, 9))
    await open()
    await nextMonth()

    await clockReaches(at(2026, 12, 5, 21))

    expect(month()).toBe('JANUARY 2027')
  })
})

describe('swapping a week', () => {
  const januaryByTheRotation = '(29:#3) 1:#3 5:#2 8:#2 12:#3 15:#3 19:#4 22:#4 26:#5 29:#5 (2:#7) (5:#7)'

  it('changes that week only, when January has not been opened yet', async () => {
    vi.setSystemTime(at(2026, 12, 5, 17))
    await open()

    await tapCalendarRow(4) // the last row of December: the week of Sat Dec 26
    expect(text('.picker-title')).toBe('Set week of Sat Dec 26 – Fri Jan 1 to…')
    await pick(3)
    await nextMonth()

    expect(duty()).toBe(januaryByTheRotation)
  })

  it('changes that week only, when January was opened first', async () => {
    vi.setSystemTime(at(2026, 12, 5, 17))
    await open()
    await nextMonth()
    await prevMonth()

    await tapCalendarRow(4)
    await pick(3)
    await nextMonth()

    expect(duty()).toBe(januaryByTheRotation)
  })

  it('from the card changes the current week, and is saved as a single swap', async () => {
    vi.setSystemTime(at(2026, 12, 5, 17))
    await open()

    await tap(document.querySelector('.main-card'))
    await pick(1)
    await settle(150)

    expect(card()).toBe('#1 · Sat Dec 5 – Fri Dec 11')
    expect(duty()).toContain('8:#1 11:#1 15:#7')
    expect(saved().overrides).toEqual({ '2026-12-05': 1 })
  })

  it('is undone by picking the apartment the rotation gives', async () => {
    vi.setSystemTime(at(2026, 12, 5, 17))
    await open()
    await tap(document.querySelector('.main-card'))
    await pick(1)

    await tap(document.querySelector('.main-card'))
    await pick(5)
    await settle(150)

    expect(card()).toBe('#5 · Sat Dec 5 – Fri Dec 11')
    expect(saved().overrides).toEqual({})
  })

  it('is still there after the page is reopened, and lasts only its own week', async () => {
    vi.setSystemTime(at(2026, 12, 5, 17))
    await open()
    await tap(document.querySelector('.main-card'))
    await pick(1)
    const stored = localStorage.getItem(STATE_KEY)!

    await open({ [STATE_KEY]: stored })
    expect(card()).toBe('#1 · Sat Dec 5 – Fri Dec 11')

    await clockReaches(at(2026, 12, 12, 0, 1))
    expect(card()).toBe('#7 · Sat Dec 12 – Fri Dec 18')
  })
})

describe('a tablet updating from the previous version', () => {
  // As v1.1 saved it: the pointer two weeks behind, the weeks it had shown,
  // and one deliberate swap (the week of Dec 12 given to apartment 3).
  const legacy = JSON.stringify({
    rotation: [1, 2, 3, 4, 5, 7, 8],
    schedule: {
      '2026-04-11': 7,
      '2026-11-21': 3,
      '2026-11-28': 4,
      '2026-12-05': 5,
      '2026-12-12': 3,
      '2026-12-19': 8,
      '2026-12-26': 1,
    },
    currentWeekStart: '2026-11-21',
  })

  it('shows this week, not the week the old pointer was left on', async () => {
    vi.setSystemTime(at(2026, 12, 5, 17))
    await open({ [LEGACY_KEY]: legacy })

    expect(card()).toBe('#5 · Sat Dec 5 – Fri Dec 11')
  })

  it('keeps every week the old version was showing, including the swap', async () => {
    vi.setSystemTime(at(2026, 12, 5, 17))
    await open({ [LEGACY_KEY]: legacy })

    expect(duty()).toBe('1:#4 4:#4 8:#5 11:#5 15:#3 18:#3 22:#8 25:#8 29:#1 (1:#1)')
    expect(saved().overrides).toEqual({ '2026-12-12': 3 })
  })

  it('leaves the old version\'s saved data untouched', async () => {
    vi.setSystemTime(at(2026, 12, 5, 17))
    await open({ [LEGACY_KEY]: legacy })

    expect(localStorage.getItem(LEGACY_KEY)).toBe(legacy)
  })
})

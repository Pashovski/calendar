import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { effectScope, type EffectScope, type Ref } from 'vue'

let scope: EffectScope

/** A fresh copy of the clock, used inside a scope the way a component would. */
async function startClock(): Promise<Readonly<Ref<Date>>> {
  vi.resetModules()
  const { useToday } = await import('./useClock')
  scope = effectScope()
  return scope.run(() => useToday())!
}

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  scope?.stop()
  vi.useRealTimers()
})

describe('useToday', () => {
  it('is local midnight of the current day', async () => {
    vi.setSystemTime(new Date(2026, 11, 5, 17, 30))
    const today = await startClock()
    expect(today.value).toEqual(new Date(2026, 11, 5))
  })

  it('does not change, or trigger anything, while the date stays the same', async () => {
    vi.setSystemTime(new Date(2026, 11, 5, 8, 0))
    const today = await startClock()
    const first = today.value

    vi.advanceTimersByTime(15 * 60 * 60 * 1000) // to 23:00
    expect(today.value).toBe(first)
  })

  it('rolls over shortly after midnight with nobody touching anything', async () => {
    vi.setSystemTime(new Date(2026, 11, 11, 23, 59, 50))
    const today = await startClock()
    expect(today.value).toEqual(new Date(2026, 11, 11))

    vi.advanceTimersByTime(60_000)
    expect(today.value).toEqual(new Date(2026, 11, 12))
  })

  it('keeps up over many days', async () => {
    vi.setSystemTime(new Date(2026, 11, 29, 12, 0))
    const today = await startClock()

    vi.advanceTimersByTime(5 * 24 * 60 * 60 * 1000)
    expect(today.value).toEqual(new Date(2027, 0, 3))
  })

  it('catches up at once after the device has been asleep', async () => {
    vi.setSystemTime(new Date(2026, 11, 5, 22, 0))
    const today = await startClock()

    // Timers did not run while asleep; the clock simply reads later on waking.
    vi.setSystemTime(new Date(2026, 11, 9, 7, 0))
    vi.advanceTimersByTime(30_000)
    expect(today.value).toEqual(new Date(2026, 11, 9))
  })

  it('handles the 25-hour and 23-hour days when the clocks change', async () => {
    vi.setSystemTime(new Date(2026, 9, 31, 23, 59, 30)) // night before the clocks go back
    const today = await startClock()
    vi.advanceTimersByTime(60_000)
    expect(today.value).toEqual(new Date(2026, 10, 1))
    vi.advanceTimersByTime(24 * 60 * 60 * 1000) // 24 h into a 25 h day: still 1 Nov
    expect(today.value).toEqual(new Date(2026, 10, 1))
    vi.advanceTimersByTime(60 * 60 * 1000)
    expect(today.value).toEqual(new Date(2026, 10, 2))
  })

  it('stops checking once nothing is using it', async () => {
    vi.setSystemTime(new Date(2026, 11, 5, 12, 0))
    await startClock()
    expect(vi.getTimerCount()).toBe(1)

    scope.stop()
    expect(vi.getTimerCount()).toBe(0)
  })
})

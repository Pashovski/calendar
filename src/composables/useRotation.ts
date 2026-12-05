import { computed, shallowRef } from 'vue'
import { currentWeekStart, formatRange, toISODate } from '@/lib/dates'
import { apartmentForWeek, setApartmentForWeek, type RotationState } from '@/lib/rotation'
import { loadState, saveState, type StorageLike } from '@/lib/storage'
import { useToday } from './useClock'

/** `localStorage`, or null where the browser blocks or lacks it. */
function browserStorage(): StorageLike | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

/**
 * The building's swaps exist only in this browser's storage, so ask the
 * browser not to clear it when space runs short. Only when running as the
 * installed app: there it is granted quietly, whereas a plain browser tab may
 * show a permission prompt. Purely best-effort; any failure is ignored.
 */
function requestDurableStorage(): void {
  try {
    const installed = ['fullscreen', 'standalone'].some(
      (mode) => matchMedia(`(display-mode: ${mode})`).matches,
    )
    if (installed) void navigator.storage?.persist?.().catch(() => undefined)
  } catch {
    // Not supported here: nothing to do.
  }
}

const storage = browserStorage()
const state = shallowRef<RotationState>(loadState(storage))
requestDurableStorage()

export function useRotation() {
  const today = useToday()

  /** The Saturday that starts the week we are in right now. */
  const weekStart = computed(() => currentWeekStart(today.value))

  const apartment = computed(() => apartmentForWeek(state.value, toISODate(weekStart.value)))

  const weekRange = computed(() => formatRange(weekStart.value))

  function apartmentFor(week: Date): number {
    return apartmentForWeek(state.value, toISODate(week))
  }

  function setApartmentFor(week: Date, apt: number): void {
    state.value = setApartmentForWeek(state.value, toISODate(week), apt)
    saveState(storage, state.value)
  }

  return {
    state,
    today,
    weekStart,
    apartment,
    weekRange,
    apartmentFor,
    setApartmentFor,
  }
}

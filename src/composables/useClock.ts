import { getCurrentScope, onScopeDispose, shallowRef, type Ref } from 'vue'
import { startOfLocalDay } from '@/lib/dates'

/**
 * How often to look at the system clock. The board sits on a wall for weeks
 * without being touched or reloaded, so it has to notice midnight by itself.
 * A short interval is deliberate: a tablet that dozes can hold back a timer
 * set for a precise moment hours away, but it will run this the next time it
 * is awake.
 */
const CHECK_EVERY_MS = 30_000

/** Local midnight of the current day. Changes only when the date does. */
const today = shallowRef(startOfLocalDay(new Date()))

let timer: ReturnType<typeof setInterval> | undefined
let users = 0

/** Re-reads the system clock. */
export function refreshToday(): void {
  const now = startOfLocalDay(new Date())
  if (now.getTime() !== today.value.getTime()) today.value = now
}

function start(): void {
  if (timer !== undefined) return
  timer = setInterval(refreshToday, CHECK_EVERY_MS)
  // Waking the tablet or coming back to the app re-checks straight away.
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', refreshToday)
  }
  if (typeof window !== 'undefined') {
    window.addEventListener('focus', refreshToday)
    window.addEventListener('pageshow', refreshToday)
  }
}

function stop(): void {
  if (timer === undefined) return
  clearInterval(timer)
  timer = undefined
  if (typeof document !== 'undefined') {
    document.removeEventListener('visibilitychange', refreshToday)
  }
  if (typeof window !== 'undefined') {
    window.removeEventListener('focus', refreshToday)
    window.removeEventListener('pageshow', refreshToday)
  }
}

/**
 * Today's date, kept current for as long as the calling component is alive.
 * Everything that depends on "what day is it" should read this rather than
 * calling `new Date()`, so it re-renders when the day changes.
 */
export function useToday(): Readonly<Ref<Date>> {
  users++
  start()
  refreshToday()
  if (getCurrentScope()) {
    onScopeDispose(() => {
      if (--users === 0) stop()
    })
  }
  return today
}

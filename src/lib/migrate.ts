import { isISODate, parseLocalDate, weekStartISO, weeksBetween } from './dates'
import {
  DEFAULT_ROTATION,
  SEED_ANCHOR,
  baseApartment,
  mod,
  validRotation,
  type RotationState,
} from './rotation'

/**
 * Converts state saved by earlier versions of the app (under the key
 * `garbage-app-state`) into the current shape.
 *
 *   v1.0  { rotation, anchorWeekStart, anchorApartment }
 *   v1.1  { rotation, schedule: { [weekStart]: apartment }, currentWeekStart }
 *
 * v1.1's `schedule` held three things it could not tell apart: the seed, weeks
 * the app had worked out and then remembered, and weeks somebody changed by
 * hand. `currentWeekStart` was a pointer moved by "Mark week complete".
 *
 * The promise this conversion keeps: every week the old app had stored shows
 * the same apartment afterwards. The pointer is dropped, because the week on
 * show now comes from the clock.
 */
export function migrateLegacyState(raw: unknown): RotationState | null {
  if (!raw || typeof raw !== 'object') return null
  const legacy = raw as Record<string, unknown>
  const rotation = validRotation(legacy.rotation) ?? [...DEFAULT_ROTATION]
  const anchorFor = (phase: number) => ({
    weekStart: SEED_ANCHOR.weekStart,
    apartment: rotation[phase],
  })

  // v1.0: one anchor, nothing else.
  const { anchorWeekStart, anchorApartment } = legacy
  if (
    isISODate(anchorWeekStart) &&
    typeof anchorApartment === 'number' &&
    rotation.includes(anchorApartment)
  ) {
    const phase = phaseOf(rotation, weekStartISO(anchorWeekStart), anchorApartment)
    return { version: 2, rotation, anchor: anchorFor(phase), overrides: {} }
  }

  // v1.1: a map of week -> apartment.
  if (legacy.schedule && typeof legacy.schedule === 'object') {
    const weeks = storedWeeks(legacy.schedule, rotation)
    if (weeks.length === 0) return null

    const phases = weeks.map(([week, apt]) => phaseOf(rotation, week, apt))
    const phase = establishedPhase(phases, rotation.indexOf(SEED_ANCHOR.apartment))
    const state: RotationState = { version: 2, rotation, anchor: anchorFor(phase), overrides: {} }
    for (const [week, apt] of weeks) {
      if (apt !== baseApartment(state, week)) state.overrides[week] = apt
    }
    return state
  }

  return null
}

/**
 * Where in the rotation the seed week would sit if `apartment` being on duty
 * in `week` is simply the rotation running. Two stored weeks with the same
 * phase belong to the same run of the rotation.
 */
function phaseOf(rotation: number[], week: string, apartment: number): number {
  const weeks = weeksBetween(parseLocalDate(SEED_ANCHOR.weekStart), parseLocalDate(week))
  return mod(rotation.indexOf(apartment) - weeks, rotation.length)
}

/** The usable entries of an old schedule, one per week, oldest first. */
function storedWeeks(schedule: object, rotation: number[]): [string, number][] {
  const byWeek = new Map<string, number>()
  for (const [key, value] of Object.entries(schedule)) {
    if (!isISODate(key) || typeof value !== 'number' || !rotation.includes(value)) continue
    byWeek.set(weekStartISO(key), value)
  }
  return [...byWeek.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
}

/**
 * The rotation the board was most recently following, given the phase of each
 * stored week, oldest first.
 *
 * Reading from the latest week backwards, the first two neighbours that agree
 * decide it. So a rotation that had already shifted (the old app let one swap
 * shift every later week) carries on as the board was showing it, while a
 * single odd week at the very end is kept as a one-off swap and does not
 * start a new shift.
 */
function establishedPhase(phases: number[], original: number): number {
  for (let i = phases.length - 1; i > 0; i--) {
    if (phases[i] === phases[i - 1]) return phases[i]
  }
  // No two neighbouring weeks agree: take the most common phase, preferring
  // the original rotation on a tie, then the most recent week.
  const counts = new Map<number, number>()
  for (const p of phases) counts.set(p, (counts.get(p) ?? 0) + 1)
  const best = Math.max(...counts.values())
  const tied = phases.filter((p) => counts.get(p) === best)
  return tied.includes(original) ? original : tied[tied.length - 1]
}

import { parseLocalDate, weeksBetween } from './dates'

export const DEFAULT_ROTATION = [1, 2, 3, 4, 5, 7, 8] as const

/**
 * The week the rotation is counted from: Saturday 2026-04-11 was apartment 7's.
 */
export const SEED_ANCHOR = { weekStart: '2026-04-11', apartment: 7 } as const

/**
 * Whose week it is, for every week, is a function of two things only:
 *
 *  - the rotation, counted from `anchor` — who is on duty when nobody has
 *    changed anything; and
 *  - `overrides` — the weeks somebody deliberately gave to another apartment.
 *
 * There is no "current week" in here. The week on show comes from the clock,
 * so the board cannot run ahead of the calendar or fall behind it.
 */
export interface RotationState {
  version: 2
  /** Apartments in duty order. */
  rotation: number[]
  /** "In the week starting this Saturday, this apartment was on duty." */
  anchor: { weekStart: string; apartment: number }
  /** One-week swaps, keyed by the week's Saturday (YYYY-MM-DD). */
  overrides: Record<string, number>
}

export function initialState(): RotationState {
  return {
    version: 2,
    rotation: [...DEFAULT_ROTATION],
    anchor: { ...SEED_ANCHOR },
    overrides: {},
  }
}

/** A usable rotation: a non-empty list of distinct whole numbers. */
export function validRotation(value: unknown): number[] | null {
  if (!Array.isArray(value) || value.length === 0) return null
  if (!value.every((n) => Number.isInteger(n))) return null
  if (new Set(value).size !== value.length) return null
  return [...value]
}

/** Modulo that stays non-negative for negative `n`. */
export function mod(n: number, m: number): number {
  return ((n % m) + m) % m
}

/**
 * The apartment the rotation alone gives the week starting `weekStartISO`,
 * ignoring swaps.
 */
export function baseApartment(state: RotationState, weekStartISO: string): number {
  const { rotation, anchor } = state
  const weeks = weeksBetween(parseLocalDate(anchor.weekStart), parseLocalDate(weekStartISO))
  const anchorIndex = Math.max(0, rotation.indexOf(anchor.apartment))
  return rotation[mod(anchorIndex + weeks, rotation.length)]
}

/**
 * The apartment on duty for the week starting `weekStartISO`: the swap if one
 * was set for that week, otherwise the rotation. Reads only; never writes.
 */
export function apartmentForWeek(state: RotationState, weekStartISO: string): number {
  const swapped = state.overrides[weekStartISO]
  return swapped !== undefined ? swapped : baseApartment(state, weekStartISO)
}

/**
 * Returns a new state in which one week belongs to `apt`. No other week
 * changes, whichever weeks have or have not been looked at before. Picking
 * the apartment the rotation would have given anyway removes the swap.
 */
export function setApartmentForWeek(
  state: RotationState,
  weekStartISO: string,
  apt: number,
): RotationState {
  const overrides = { ...state.overrides }
  if (apt === baseApartment(state, weekStartISO)) {
    delete overrides[weekStartISO]
  } else {
    overrides[weekStartISO] = apt
  }
  return { ...state, overrides }
}

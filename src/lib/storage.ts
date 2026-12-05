import { isISODate, weekStartISO } from './dates'
import { migrateLegacyState } from './migrate'
import { baseApartment, initialState, validRotation, type RotationState } from './rotation'

/** Where the current state lives. */
export const STATE_KEY = 'garbage-app-state-v2'

/**
 * Where versions up to v1.1 kept theirs. It is read once to carry a device
 * over and is never written or removed, so going back to an older build
 * finds its own state exactly as it left it.
 */
export const LEGACY_KEY = 'garbage-app-state'

/** The part of `localStorage` this module needs. */
export interface StorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

/**
 * Loads the saved state, carrying over state from an older version if that
 * is all there is. Never throws: unreadable or missing storage gives the
 * built-in rotation, which is still right for every week nobody has swapped.
 *
 * A device with nothing saved is not written to. It simply follows the
 * rotation in the code until somebody makes a swap.
 */
export function loadState(storage: StorageLike | null | undefined): RotationState {
  if (storage) {
    const current = parseState(readJSON(storage, STATE_KEY))
    if (current) return current

    const migrated = migrateLegacyState(readJSON(storage, LEGACY_KEY))
    if (migrated) {
      saveState(storage, migrated)
      return migrated
    }
  }
  return initialState()
}

/** Saves the state. Returns false if the browser refused (full, blocked). */
export function saveState(storage: StorageLike | null | undefined, state: RotationState): boolean {
  if (!storage) return false
  try {
    storage.setItem(STATE_KEY, JSON.stringify(state))
    return true
  } catch {
    return false
  }
}

/**
 * Checks a parsed value is a state this version can use. Individual swaps
 * that make no sense are dropped rather than throwing the whole state away.
 */
export function parseState(raw: unknown): RotationState | null {
  if (!raw || typeof raw !== 'object') return null
  const saved = raw as Record<string, unknown>
  if (saved.version !== 2) return null

  const rotation = validRotation(saved.rotation)
  if (!rotation) return null

  const anchor = saved.anchor as Record<string, unknown> | null | undefined
  if (
    !anchor ||
    typeof anchor !== 'object' ||
    !isISODate(anchor.weekStart) ||
    typeof anchor.apartment !== 'number' ||
    !rotation.includes(anchor.apartment)
  ) {
    return null
  }

  const state: RotationState = {
    version: 2,
    rotation,
    anchor: { weekStart: weekStartISO(anchor.weekStart), apartment: anchor.apartment },
    overrides: {},
  }

  if (saved.overrides && typeof saved.overrides === 'object') {
    for (const [key, value] of Object.entries(saved.overrides)) {
      if (!isISODate(key) || typeof value !== 'number' || !rotation.includes(value)) continue
      const week = weekStartISO(key)
      if (value !== baseApartment(state, week)) state.overrides[week] = value
    }
  }
  return state
}

function readJSON(storage: StorageLike, key: string): unknown {
  try {
    const raw = storage.getItem(key)
    return raw === null ? undefined : JSON.parse(raw)
  } catch {
    return undefined
  }
}

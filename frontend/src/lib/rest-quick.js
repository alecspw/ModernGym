import { REST_MAX } from './duration.js'

// Quick rest times: the chips on the rest timer's "Time left" sheet (components/RestTimer.jsx),
// one tap to set the current rest. Settings → Workout edits the list (S.restQuick). They change
// only the rest that is running: an exercise's own rest, and the default rest, still decide how
// long each new rest starts at.
export const QUICK_DEFAULT = [60, 90, 120, 180, 300]
export const QUICK_MAX = 6
export const QUICK_MIN_SEC = 5

/** The list as stored, cleaned: whole seconds in [5 s, REST_MAX], no repeats, shortest first, at most 6. */
export function quickRestsOf(list) {
  if (!Array.isArray(list)) return QUICK_DEFAULT.slice()
  const seen = new Set()
  for (const v of list) {
    const n = Math.round(Number(v))
    if (Number.isFinite(n) && n >= QUICK_MIN_SEC && n <= REST_MAX) seen.add(n)
  }
  return [...seen].sort((a, b) => a - b).slice(0, QUICK_MAX)
}

/** Adds a time (ignored when it is already there, out of range, or the list is full). */
export function addQuickRest(list, sec) {
  const cur = quickRestsOf(list)
  if (cur.length >= QUICK_MAX) return cur
  return quickRestsOf([...cur, sec])
}

export function removeQuickRest(list, sec) {
  return quickRestsOf(list).filter(v => v !== sec)
}

/** A chip's short label: 45s, 2m, 2m30s. */
export function quickLabel(sec) {
  const m = Math.floor(sec / 60), s = sec % 60
  if (!m) return s + 's'
  return s ? m + 'm' + String(s).padStart(2, '0') + 's' : m + 'm'
}

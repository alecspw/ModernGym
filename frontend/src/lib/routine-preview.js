// The numbers on the routine preview (StartSheets.jsx): when these routines were last done, how
// many work sets the session holds, and about how long it takes. Pure, so each is tested.
import { isWarmupRow } from './workout-model.ts'
import { setsFromRows } from './history.ts'
import { estimateMinutes } from './session-builder.js'

const idsOf = w => [].concat(Array.isArray(w?.routineIds) ? w.routineIds : w?.routineId ?? []).filter(Boolean)

/** The newest day (ISO) a saved workout used any of `routineIds`; null if none ever did. */
export function lastDoneOf(S, routineIds) {
  const want = new Set([].concat(routineIds || []))
  let best = null
  for (const w of S?.workouts || []) {
    if (w?.d && idsOf(w).some(id => want.has(id)) && (!best || w.d > best)) best = w.d
  }
  return best
}

/** Work sets of one built entry: warm-ups left out, a per-side hold's left and right rows as one set. */
export function workSetsOf(entry) {
  const rows = (entry?.sets || []).filter(s => !isWarmupRow(s))
  const perSide = rows.some(s => s.side === 'L' || s.side === 'R')
  return perSide ? setsFromRows({ ...entry.target, id: entry.id }, rows.length) : rows.length
}

export const totalWorkSets = entries => (entries || []).reduce((n, e) => n + workSetsOf(e), 0)

/** About how many minutes the built entries take (lib/session-builder.js estimateMinutes). */
export const previewMinutes = entries => (entries || []).length
  ? estimateMinutes(entries.map(e => ({ ...(e.target || {}), sets: workSetsOf(e) || e.target?.sets || 1 })))
  : 0

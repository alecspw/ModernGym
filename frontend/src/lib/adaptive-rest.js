// Adaptive rest (Settings > Workout, S.adaptiveRest, off by default): the rest after a set leans on
// how hard it was. Heavy (5 reps or fewer, or RIR 1 or less) rests a quarter longer, at most 60 s
// more; light (12 reps or more with RIR 3+ or none logged) a fifth shorter, never under 30 s. It
// only reshapes the exercise's or profile's rest: a set's own rest, a pyramid's, a warm-up's, a
// transition into the next exercise and "No timer" (0) are left alone.
import { isWarmupRow } from './workout-model.ts'
import { ownSetRest } from './supersetFlow.js'
import { pyramidRestFor } from './pyramid.js'
import { modeOf } from './history.ts'

const to5 = sec => Math.round(sec / 5) * 5

/** The rest in seconds after `set` (a row with `r` reps), `baseSec` when nothing applies. */
export function adaptRest(baseSec, set, { mode = 'reps', rir } = {}) {
  const base = Number(baseSec)
  if (mode !== 'reps' || !(base > 0) || !set || isWarmupRow(set) || ownSetRest(set) != null) return baseSec
  const reps = Number(set.r)
  if (!(reps > 0)) return baseSec
  const eff = rir == null || rir === '' || !Number.isFinite(Number(rir)) ? null : Number(rir)
  if (reps <= 5 || (eff != null && eff <= 1)) return to5(Math.min(base * 1.25, base + 60))
  if (reps >= 12 && (eff == null || eff >= 3)) return to5(Math.min(base, Math.max(base * 0.8, 30)))
  return baseSec
}

/**
 * The same for set `i` of a live entry, as every surface (workout screen, watch snapshot, Live
 * Activity) reads it, so they show one number. Off, in a superset (its rests are the round's) and
 * under a pyramid's own rest it is `base`.
 */
export function adaptedRestFor(S, entry, i, base) {
  if (!S?.adaptiveRest || !entry || entry.sg || !Array.isArray(entry.sets)) return base
  const row = entry.sets[i]
  if (!row || pyramidRestFor(entry.target, entry.sets, i) > 0) return base
  return adaptRest(base, row, { mode: modeOf({ ...entry.target, id: entry.id }), rir: row.rir })
}

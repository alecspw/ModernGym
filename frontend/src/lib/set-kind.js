// The kinds of set the Set type sheet picks between (Workout screen, tap the set number). They
// are not a new model: each one is the row fields the app already reads, so history, volume,
// records, sync and export need no change.
//   warmup    phase 'warmup'                   (the view moves the row with setPhaseAt)
//   failure   failure: true                    (independent of the shape below)
//   dropset   type 'dropset' + drops
//   restpause type 'restpause' + clusters      (bursts; reps `r` stay the total)
//   cluster   restpause + cluster: true        (equal mini-sets)
import { isWarmupRow, isFailureSet, isDropSet, isRestPauseSet, isClusterSet, addDrop, addCluster, nextDropWeight, splitBurstReps, splitClusterReps } from './workout-model.ts'

export const SET_KINDS = ['normal', 'warmup', 'failure', 'dropset', 'restpause', 'cluster']

/** What a row reads as at a glance; the shape wins over the failure mark. */
export function setKindOf(row) {
  if (isWarmupRow(row)) return 'warmup'
  if (isClusterSet(row)) return 'cluster'
  if (isRestPauseSet(row)) return 'restpause'
  if (isDropSet(row)) return 'dropset'
  if (isFailureSet(row)) return 'failure'
  return 'normal'
}

// The row with its shape and failure mark taken away, the phase kept.
function plain(row) {
  const { type, drops, clusters, cluster, failure, ...rest } = row || {}
  return type === 'dropset' || type === 'restpause' ? { ...rest, type: 'straight' } : { ...rest, ...(type ? { type } : {}) }
}

/**
 * The row as `kind` makes it. Warm-up here is the row's phase only: moving it to the edge of the
 * warm-ups, and keeping one work set, stays with the caller's setPhaseAt. A warm-up never takes
 * another kind. 'failure' adds the mark and keeps the shape; the others replace the shape.
 * `opts.drop` is the drop to add ({ w, r }), `opts.restSec` the bursts' rest.
 */
export function applySetKind(row, kind, opts = {}) {
  const r = row || {}
  if (kind === 'warmup') return { ...plain(r), phase: 'warmup' }
  if (isWarmupRow(r)) return kind === 'normal' ? { ...r, phase: 'work' } : r
  if (kind === 'normal') return plain(r)
  if (kind === 'failure') return { ...r, failure: true }
  const base = plain(r)
  const keep = r.failure === true ? { failure: true } : {}
  if (kind === 'dropset') return { ...addDrop({ ...base, ...keep }, opts.drop || { w: nextDropWeight(r.w), r: r.r }) }
  if (kind === 'restpause' || kind === 'cluster') {
    const total = Math.max(0, Math.round(Number(r.r) || 0)) || 9
    const parts = kind === 'cluster' ? splitClusterReps(total, 3) : splitBurstReps(total)
    const restSec = opts.restSec || 15
    const out = parts.reduce((acc, p) => addCluster(acc, { r: p, restSec }), { ...base, ...keep, r: total })
    return kind === 'cluster' ? { ...out, cluster: true } : out
  }
  return r
}

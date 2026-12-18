// The rest you actually take between sets, read back from when each set was ticked (`at`), next
// to the rest you planned (the timer's own rule, lib/supersetFlow.js restSecFor). A gap counts
// only between two work sets of the same exercise ticked one after the other with nothing else
// ticked in between, so a superset's or a circuit's switching is left out. A timed set's own
// length comes off the gap; a gap under 10 s (sets ticked together after the fact) or over the
// forgotten-session limit (a break, a phone call) is not a rest.
import { FORGOTTEN_GAP_MS } from './finish-workout.ts'
import { hasCompletedWork, isSideSet, isWarmupRow } from './workout-model.ts'
import { restSecFor } from './supersetFlow.js'

export const MIN_REST_MS = 10000
const MAX_REST_MS = Math.min(FORGOTTEN_GAP_MS, 15 * 60000)

function rowLengthMs(set) {
  const n = v => (Number(v) > 0 ? Number(v) : 0)
  if (isSideSet(set)) return (n(set.sides.L?.sec) + n(set.sides.R?.sec)) * 1000
  return n(set.min) * 60000 + n(set.sec) * 1000
}

/** The rests of one workout: [{ idx, id, sec }] in the order they were taken. */
export function restGaps(w) {
  if (!Array.isArray(w?.entries)) return []
  const ticks = []
  w.entries.forEach((e, idx) => (e?.sets || []).forEach(s => {
    if (hasCompletedWork(s) && !isWarmupRow(s) && Number.isFinite(s.at)) ticks.push({ idx, id: e.id, at: s.at, len: rowLengthMs(s) })
  }))
  ticks.sort((a, b) => a.at - b.at)
  const out = []
  for (let i = 1; i < ticks.length; i++) {
    const a = ticks[i - 1], b = ticks[i]
    if (a.idx !== b.idx) continue
    const gap = b.at - a.at - b.len
    if (gap >= MIN_REST_MS && gap <= MAX_REST_MS) out.push({ idx: b.idx, id: b.id, sec: Math.round(gap / 1000) })
  }
  return out
}

const median = xs => {
  const s = [...xs].sort((a, b) => a - b), m = s.length >> 1
  return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2)
}

/**
 * Rest taken against rest planned, by exercise, over the workouts since `from` (ms): rows of
 * { id, taken, planned, n } (median seconds, rests counted), the most rested first, for exercises
 * with at least `min` rests; and `ratio`, the median of every rest over its plan (1.25 = a
 * quarter longer), null when nothing had a planned rest.
 */
export function restReport(S, from = 0, min = 3) {
  const by = new Map(), ratios = []
  for (const w of S?.workouts || []) {
    if (!(Number(w?.start) >= from)) continue
    for (const g of restGaps(w)) {
      const planned = restSecFor(w.entries, [g.idx], Number(S?.restSec) || 0, null, Number(S?.restCompoundSec) || 0)
      const row = by.get(g.id) || { id: g.id, rests: [], planned: [] }
      row.rests.push(g.sec)
      if (planned > 0) { row.planned.push(planned); ratios.push(g.sec / planned) }
      by.set(g.id, row)
    }
  }
  const rows = [...by.values()].filter(r => r.rests.length >= min)
    .map(r => ({ id: r.id, taken: median(r.rests), planned: r.planned.length ? median(r.planned) : 0, n: r.rests.length }))
    .sort((a, b) => b.n - a.n || b.taken - a.taken)
  const ratio = ratios.length >= min ? Math.round(median(ratios.map(x => x * 100))) / 100 : null
  return { rows, ratio }
}

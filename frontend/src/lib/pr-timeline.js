// The PR timeline: every personal record ever set, newest first, one item per set that set one.
// Read from the same record rules as the trophies on a set (lib/set-records.js): each saved
// workout is held against the workouts before it, so an old record keeps its place after it was
// beaten. Warm-ups, holds, cardio and an exercise's first session set no records.
import { recordBaseline, recordKindsOf, repsRecordAt, fold, beforeView, sidesOf, RECORD_KINDS } from './set-records.js'
import { isWarmupRow } from './workout-model.ts'
import { estimate1RM, oneRmRepsOf } from './onerm.ts'
import { workoutAt } from './history.ts'
import { entryDbLoad } from './dumbbells.ts'
import { DEFAULT_FORMULA } from './onerm.ts'
const num = v => Number(v) || 0
import { fmtWeight, fmtVol } from './format.ts'
import { t, tn } from './i18n.js'

/**
 * What each record of `entry` beat, by row index, for the PR timeline and the new-record banner:
 * per row an array of `{ kind, w, r, prev, est }`, one per kind (the first side that set it on a
 * per-side row). `prev` is the best the kind held before this set: the heaviest load (on an
 * assistance machine the least help), the most reps at this weight, the best estimated 1RM or the
 * biggest set; `est` the set's own estimated 1RM (e1rm only). Same rules as entryRecords.
 */
export function entryRecordDetails(entry, base, formula = DEFAULT_FORMULA) {
  const rows = entry?.sets || []
  const out = rows.map(() => [])
  if (!base?.any) return out
  let running = base
  rows.forEach((row, i) => {
    if (!row || isWarmupRow(row)) return
    const got = new Map()
    for (const side of sidesOf(row)) {
      if (side?.done !== true || !(num(side.r) > 0)) continue
      if (row.sec != null && row.r == null) continue
      const w = num(side.w), r = Math.round(num(side.r))
      for (const k of recordKindsOf(side, running, formula)) {
        if (got.has(k)) continue
        const d = { kind: k, w, r, prev: 0, est: null }
        if (k === 'weight') d.prev = running.weight
        else if (k === 'reps') d.prev = repsRecordAt(running, w) ?? 0
        else if (k === 'e1rm') { d.prev = running.e1rm; d.est = estimate1RM(w, oneRmRepsOf(side, r), formula, side.rir ?? null) }
        else if (k === 'volume') d.prev = running.volume
        got.set(k, d)
      }
      running = fold(running, side, formula)
    }
    out[i] = RECORD_KINDS.filter(k => got.has(k)).map(k => got.get(k))
  })
  return out
}

/** entryRecordDetails for a saved workout `w`, held against the workouts before it. */
export function savedEntryRecordDetails(S, w, entry, { as = 'as', formula = DEFAULT_FORMULA } = {}) {
  const at = workoutAt(w)
  const before = (S?.workouts || []).filter(x => x && x !== w && (w?.id == null || x.id !== w.id) && workoutAt(x) < at)
  return entryRecordDetails(entry, recordBaseline(beforeView(S, before), entry.id, { as, formula }), formula)
}

const cache = new WeakMap()

/**
 * `[{ key, at, d, wid, exId, n, w, r, kinds: [{ kind, w, r, prev, est }] }]`, newest first; within
 * a workout, its order. `n` is the entry's own name (for a custom exercise).
 */
export function prTimeline(S, { formula = DEFAULT_FORMULA } = {}) {
  const ws = Array.isArray(S?.workouts) ? S.workouts : []
  let byFormula = cache.get(ws)
  if (!byFormula) { byFormula = new Map(); cache.set(ws, byFormula) }
  if (byFormula.has(formula)) return byFormula.get(formula)
  const items = []
  ws.forEach((w, wi) => {
    if (!w) return
    const at = workoutAt(w)
    ;(w.entries || []).forEach((e, ei) => {
      if (!e || e.id == null || !Array.isArray(e.sets)) return
      const rows = savedEntryRecordDetails(S, w, e, { as: entryDbLoad(e), formula })
      rows.forEach((kinds, si) => {
        if (!kinds.length) return
        items.push({ key: (w.id ?? 'w' + wi) + ':' + ei + ':' + si, at, d: w.d, wid: w.id ?? null, exId: e.id, n: e.n || null, w: kinds[0].w, r: kinds[0].r, kinds, ord: ei * 1000 + si })
      })
    })
  })
  items.sort((a, b) => (b.at - a.at) || (a.ord - b.ord))
  byFormula.set(formula, items)
  return items
}

/** How many records each exercise holds in the timeline: `{ [exId]: n }` (a set counts once). */
export function prCountsByLift(items) {
  const out = {}
  for (const it of items || []) out[it.exId] = (out[it.exId] || 0) + 1
  return out
}

const r1 = v => Math.round(v * 10) / 10

/**
 * How much one record beat the old best, in words: "+2.5 kg", "+1 rep", "e1RM +3 kg",
 * "Set volume +40 kg". On an assistance machine a load record is less help. Empty when there
 * was nothing to beat.
 */
export function recordDeltaText(d, { unit = 'kg', assisted = false } = {}) {
  if (!d) return ''
  if (d.kind === 'weight') {
    const diff = r1(assisted ? d.prev - d.w : d.w - d.prev)
    if (!(diff > 0)) return ''
    return assisted ? t('{0} less help', fmtWeight(diff, unit)) : t('+{0}', fmtWeight(diff, unit))
  }
  if (d.kind === 'reps') {
    const diff = d.r - d.prev
    return diff > 0 && d.prev > 0 ? tn('+{0} rep', '+{0} reps', diff) : ''
  }
  if (d.kind === 'e1rm') {
    const diff = r1((d.est || 0) - d.prev)
    return diff > 0 ? t('e1RM +{0}', fmtWeight(diff, unit)) : ''
  }
  if (d.kind === 'volume') {
    const diff = Math.round(d.w * d.r - d.prev)
    return diff > 0 ? t('Set volume +{0}', fmtVol(diff, unit)) : ''
  }
  return ''
}

// The words for one record kind, the same as components/SetRecord.jsx recordKindLabel. Kept here
// so the lazy sheets and the banner do not pull SetRecord.jsx out of the startup chunk it sits in.
export function kindLabel(kind, assisted = false) {
  if (kind === 'weight') return assisted ? t('Least help yet') : t('Heaviest yet')
  if (kind === 'reps') return assisted ? t('Most reps with this help') : t('Most reps at this weight')
  if (kind === 'e1rm') return t('Best e1RM')
  if (kind === 'volume') return t('Biggest set')
  return ''
}

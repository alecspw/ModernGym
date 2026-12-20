// Plateau detector: lifts trained >= 4 sessions in the last 8 weeks whose best has not improved for 3 weeks.
// Pure. Score per session: best e1RM (lib/onerm.ts), hold seconds (timed), less help (assisted), else max reps.
import { bestSetOf } from './onerm.ts'
import { holdBest } from './hold-records.ts'
import { metricRowsForEntry } from './history.ts'
import { isAssisted, allExercises, EXIDX } from './exercises.ts'
import { sameMuscleFirst } from './similar-exercises.js'
import { exAvailable } from './equipment.js'
import { overAndTired } from './fatigue-warning.js'
import { deloadWhy } from './deload-cycle.js'
import { weekKey, weekStartOf, todayISO } from './format.ts'

const DAY = 864e5
const MIN_SESSIONS = 4
const TOL = 0.01
const at = d => Date.parse(d + 'T12:00:00Z')

/** One number per session, higher is better (assisted: less help), plus the top set's reps for the rep-range hint. */
function scoreOf(S, exId, entry) {
  if (metricRowsForEntry(entry, 'time').length) {
    const h = holdBest({ workouts: [{ entries: [entry] }] }, exId)
    return h ? { y: h.sec, m: 'time' } : null
  }
  const rows = metricRowsForEntry(entry, 'reps').filter(s => s?.done === true)
  if (isAssisted(exId)) {
    const ws = rows.map(s => Number(s.w) || 0)
    return ws.length ? { y: -Math.min(...ws), m: 'assisted' } : null
  }
  const b = bestSetOf(entry, S.oneRmFormula)
  if (b) return { y: b.est, r: b.r, m: 'e1rm' }
  const reps = rows.map(s => Number(s.r) || 0).filter(n => n > 0)
  return reps.length ? { y: Math.max(...reps), r: Math.max(...reps), m: 'reps' } : null
}

/** [{ exId, weeks, best, score (signed, higher is better), metric ('e1rm'|'time'|'assisted'|'reps'),
 *     since (ISO date of the best), after (sessions since it without a new best),
 *     series ([{ d, y }] the last sessions, oldest first, y signed like score), bestAt (index of the best in series),
 *     suggestion: { kind: 'range'|'deload'|'variation', ... } }], longest stall first */
export function plateaus(S, opts = {}) {
  // S is replaced, never edited in place, so the answer holds for it (Stats asks twice per render).
  const cacheable = !opts.now && S && typeof S === 'object'
  const today = opts.today || todayISO()
  const hit = cacheable ? seen.get(S) : null
  if (hit && hit.today === today) return hit.out
  const out = plateausOf(S, { today, now: opts.now || Date.now() })
  if (cacheable) seen.set(S, { today, out })
  return out
}
const seen = new WeakMap()

function plateausOf(S, { today, now }) {
  const memo = {}
  const ws = weekStartOf(S)
  if (deloadWhy(S, weekKey(today, ws))) return [] // a planned deload week is meant to look flat
  const t0 = at(today)
  const per = new Map() // exId -> [{ t, y, r }]
  for (const w of S?.workouts || []) {
    const t = w?.d ? at(w.d) : NaN
    if (!(t <= t0 + DAY) || t0 - t > 56 * DAY + DAY) continue
    for (const en of w.entries || []) {
      if (!en?.id) continue
      const sc = scoreOf(S, en.id, en)
      if (sc) { if (!per.has(en.id)) per.set(en.id, []); per.get(en.id).push({ t, d: w.d, ...sc }) }
    }
  }
  const out = []
  for (const [exId, pts] of per) {
    if (pts.length < MIN_SESSIONS) continue
    pts.sort((a, b) => a.t - b.t)
    const cut = t0 - 21 * DAY
    const before = pts.filter(p => p.t < cut), recent = pts.filter(p => p.t >= cut)
    if (!before.length || !recent.length) continue
    const bb = Math.max(...before.map(p => p.y)), rb = Math.max(...recent.map(p => p.y))
    if (rb > bb + Math.abs(bb) * TOL) continue // improved
    const bestT = Math.max(...before.filter(p => p.y >= bb - Math.abs(bb) * TOL).map(p => p.t))
    const weeks = Math.max(3, Math.floor((t0 - bestT) / (7 * DAY)))
    const bi = pts.map(p => p.t).lastIndexOf(bestT)
    const from = Math.max(0, Math.min(bi, pts.length - 8))
    const series = pts.slice(from).map(p => ({ d: p.d, y: p.y }))
    const reps = pts.slice(-4).map(p => p.r).filter(Boolean)
    const same = reps.length >= 3 && Math.max(...reps) - Math.min(...reps) <= 1
    let suggestion
    if (overAndTired(S, [exId], { now, today, memo }).length) suggestion = { kind: 'deload' }
    else if (same) suggestion = { kind: 'range', from: Math.round(reps[reps.length - 1]), to: reps[reps.length - 1] <= 6 ? '8-10' : '4-6' }
    else {
      const ex = EXIDX[exId] || allExercises(S).find(e => e.id === exId)
      const alts = ex ? sameMuscleFirst(allExercises(S), ex).filter(e => exAvailable(S, e)).slice(0, 2).map(e => e.id) : []
      suggestion = { kind: 'variation', alts }
    }
    out.push({ exId, weeks, best: Math.abs(bb), score: bb, metric: pts[bi].m, since: pts[bi].d, after: pts.length - 1 - bi, series, bestAt: bi - from, suggestion })
  }
  return out.sort((a, b) => b.weeks - a.weeks || b.after - a.after)
}

// Snooze per lift: S.plateauSnooze = { [exId]: score when hidden }. A snoozed lift stays hidden
// while it is stuck at or below that score, and shows again only once it has improved and then
// stalled anew. Syncs with the profile like any other top-level field.
const improvedPast = (p, at) => p.score > at + Math.abs(at) * TOL

/** The plateaus to show: plateaus(S) minus the lifts the user snoozed and that have not improved since. */
export function activePlateaus(S, opts = {}) {
  const all = plateaus(S, opts)
  const snz = S?.plateauSnooze
  if (!snz || typeof snz !== 'object') return all
  return all.filter(p => !(Number.isFinite(snz[p.exId]) && !improvedPast(p, snz[p.exId])))
}

/** The active plateau for one lift, or null. */
export const plateauFor = (S, exId, opts) => activePlateaus(S, opts).find(p => p.exId === exId) || null

/** Hide this plateau until the lift improves (mutates the draft state s). */
export function snoozePlateau(s, p) {
  s.plateauSnooze = { ...(s.plateauSnooze || {}), [p.exId]: p.score }
}


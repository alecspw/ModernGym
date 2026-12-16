// Run records: per-km splits, the fastest 1 / 5 / 10 km, the longest run and the best pace, read
// from a run's rows (km/h segments held for `min` minutes, ordered by `at`). Runs only: an entry
// counts when cardio-kind.js says its exercise is a run. Pure; distances are kilometres throughout.
import { kindOfEntry, goalValue } from './cardio-goals.js'
import { metricRowsForEntry, workoutDay } from './history.ts'
import { KMH_PER_MPH } from './speed.js'

type Any = any // eslint-disable-line @typescript-eslint/no-explicit-any
export interface RunRow { min?: number; speed?: number; km?: number; at?: number }
export interface Rec { v: number; d: string | null; wid: string | null }
export interface RunRecords { k1: Rec | null; k5: Rec | null; k10: Rec | null; longest: Rec | null; pace: Rec | null }
export const RUN_KINDS = ['k1', 'k5', 'k10', 'longest', 'pace'] as const
export type RunKind = typeof RUN_KINDS[number]
export interface RunPr { kind: RunKind; v: number; prev: number }

const last = (pts: [number, number][]): [number, number] => pts[pts.length - 1]!
const num = (v: unknown): number => Number(v) || 0
const EPS = 1e-9
/** The distance of the "1" record: a kilometre, or a mile for a miles profile (lib/distance.js distUnitOf). */
export const kOneKm = (unit: string | undefined): number => (unit === 'mi' ? KMH_PER_MPH : 1)

// Breakpoints [cumulative km, cumulative seconds] of the run: each row is a stretch of its own
// distance (km, else speed x time) over its own time. A row without a time or a distance is skipped.
function track(rows: RunRow[]): [number, number][] {
  const ordered = (Array.isArray(rows) ? rows : [])
    .map((r, i) => ({ r, i }))
    .sort((a, b) => (num(a.r?.at) - num(b.r?.at)) || a.i - b.i)
    .map(x => x.r)
  const pts: [number, number][] = [[0, 0]]
  for (const r of ordered) {
    const min = num(r?.min), km = num(r?.km) > 0 ? num(r?.km) : num(r?.speed) * min / 60
    if (!(min > 0) || !(km > 0)) continue
    const [d, t] = last(pts)
    pts.push([d + km, t + min * 60])
  }
  return pts
}

// Seconds at cumulative distance d (linear inside a stretch).
function timeAt(pts: [number, number][], d: number): number {
  for (let i = 1; i < pts.length; i++) {
    if (d <= pts[i]![0] + EPS) {
      const [d0, t0] = pts[i - 1]!, [d1, t1] = pts[i]!
      return t0 + (t1 - t0) * (d - d0) / (d1 - d0)
    }
  }
  return last(pts)[1]
}

/** Seconds per whole kilometre (`unit` = km per split, 1.609344 for miles), the part-split left out. */
export function splitsOf(rows: RunRow[], unit = 1): number[] {
  const pts = track(rows), total = last(pts)[0], out: number[] = []
  for (let k = 1; k * unit <= total + EPS; k++) out.push(Math.round((timeAt(pts, k * unit) - timeAt(pts, (k - 1) * unit)) * 100) / 100)
  return out
}

/** The fastest `km` in a row of the run, in seconds, or null when the run is shorter. */
export function bestEffort(rows: RunRow[], km: number): number | null {
  const pts = track(rows), total = last(pts)[0]
  if (!(km > 0) || total + EPS < km) return null
  let best = Infinity
  // The time over a window is piecewise linear in its start, so its minimum sits where the start
  // or the end of the window is a breakpoint.
  for (const [d] of pts) for (const s of [d, d - km]) {
    if (s < -EPS || s + km > total + EPS) continue
    best = Math.min(best, timeAt(pts, Math.min(total, s + km)) - timeAt(pts, Math.max(0, s)))
  }
  return Number.isFinite(best) ? Math.round(best * 100) / 100 : null
}

// One workout's runs: every done run entry's rows, one run per entry.
export function runsOf(S: Any, w: Any): RunRow[][] {
  const out: RunRow[][] = []
  for (const e of Array.isArray(w?.entries) ? w.entries : []) {
    if (kindOfEntry(e, S) !== 'run') continue
    const rows = metricRowsForEntry(e, 'cardio') as RunRow[]
    if (rows.length) out.push(rows)
  }
  return out
}

function fold(rec: RunRecords, rows: RunRow[], w: Any, unit?: string): void {
  const pts = track(rows), km = last(pts)[0], sec = last(pts)[1]
  if (!(km > 0)) return
  const d = workoutDay(w), wid = w?.id ?? null
  const put = (kind: RunKind, v: number | null, lower: boolean) => {
    if (v == null || !(v > 0)) return
    const cur = rec[kind]
    if (!cur || (lower ? v < cur.v : v > cur.v)) rec[kind] = { v, d, wid }
  }
  put('k1', bestEffort(rows, kOneKm(unit)), true)
  put('k5', bestEffort(rows, 5), true)
  put('k10', bestEffort(rows, 10), true)
  put('longest', Math.round(km * 1000) / 1000, false)
  // Best pace (s/km) of a run of at least a kilometre: shorter ones are a sprint, not a pace.
  if (km >= 1) put('pace', Math.round(sec / km * 100) / 100, true)
}

const blank = (): RunRecords => ({ k1: null, k5: null, k10: null, longest: null, pace: null })

/** The records over the whole history: times in seconds (the "1" one over a mile when `unit` is 'mi', else a km), longest in km, pace in s/km. */
export function runRecords(S: Any, skipId?: string, unit?: string): RunRecords {
  const rec = blank()
  for (const w of Array.isArray(S?.workouts) ? S.workouts : []) {
    if (!w || (skipId != null && w.id === skipId)) continue
    for (const rows of runsOf(S, w)) fold(rec, rows, w, unit)
  }
  return rec
}

/**
 * The records workout `w` sets against the history `H` (w itself left out of it): kinds it beats,
 * { kind, v, prev }. Nothing before the first run in the history: that is not a record.
 */
export function runPrs(H: Any, w: Any, unit?: string): RunPr[] {
  const before = runRecords(H, w?.id, unit)
  if (!RUN_KINDS.some(k => before[k])) return []
  const now = blank()
  for (const rows of runsOf(H, w)) fold(now, rows, w, unit)
  const out: RunPr[] = []
  for (const k of RUN_KINDS) {
    const a = now[k], b = before[k]
    if (!a) continue
    const better = k === 'longest' ? !b || a.v > b.v + EPS : !!b && a.v < b.v - EPS
    if (better) out.push({ kind: k, v: a.v, prev: b ? b.v : 0 })
  }
  return out
}

/**
 * Consecutive weeks meeting `goal` ({ kind, unit, v }), counted back from the latest finished one.
 * `weeks` is cardioWeekTotals, oldest first. The running week only adds to the streak once met; it
 * never breaks it.
 */
export function goalStreak(weeks: Any[], goal: Any): number {
  if (!Array.isArray(weeks) || !(num(goal?.v) > 0)) return 0
  const met = (wk: Any) => goalValue(wk, goal) >= goal.v - EPS
  let i = weeks.length - 1, n = 0
  if (i >= 0 && met(weeks[i])) n++
  for (i--; i >= 0 && met(weeks[i]); i--) n++
  return n
}

// App glue for the forecast engine (api/coach/core/forecast.js): reads the series the charts already plot
// and returns forecasts. Pure, `today` (YYYY-MM-DD) is passed in, nothing is stored or synced.
// The next-session target is NOT here: it is nextPrescription (lib/progression.ts), the forecast never overrides it.
import {
  PRESETS, DAY, HORIZON_DAYS, fitTrend, gateOf, goalWindow, goalDates, prChanceOf, ewma, isoOfMs, windowOf,
} from '../../../api/coach/core/forecast.js'
import { e1rmSeries, calculate1RMAccuracy } from './onerm.ts'
import { holdBest } from './hold-records.ts'
import { bestEffort, runsOf } from './run-records.ts'
import { weeklyMuscleSets, statusOf, roundSets } from './muscle-targets.js'
import { loadOfRoutine } from './muscles.ts'
import { effectiveRoutineIds, workoutAt } from './history.ts'
import { weekKey, weekStartOf } from './format.ts'

type Any = any // eslint-disable-line @typescript-eslint/no-explicit-any
export type Fit = NonNullable<ReturnType<typeof fitTrend>>
export { HORIZON_DAYS, goalWindow, goalDates }

const t0 = (today: string): number => Date.parse(today + 'T12:00:00Z')
/** Minimum accuracy (calculate1RMAccuracy) of a set for its estimate to count; high-rep sets read too loosely. */
const MIN_ACCURACY = 0.6

export interface Forecast { fit: Fit; n: number; since: string; best: number; today: string }
export interface Hidden { hidden: string }

const forecastOf = (pts: Any[], today: string, preset: Any, best?: number): Forecast | Hidden => {
  const why = gateOf(pts, today, preset)
  if (why) return { hidden: why }
  const fit = fitTrend(pts, { ...preset, today })
  if (!fit) return { hidden: 'few' }
  return { fit, n: fit.n, since: isoOfMs(fit.from), best: best ?? 0, today }
}
export const isForecast = (f: Forecast | Hidden | null | undefined): f is Forecast => !!f && 'fit' in f

/** The e1RM points a forecast reads: the chart's series without loose high-rep sets. */
export function e1rmPoints(S: Any, exId: string): Any[] {
  return e1rmSeries(S, exId).filter(p => calculate1RMAccuracy(p.r) >= MIN_ACCURACY)
}

export function e1rmForecast(S: Any, exId: string, today: string): Forecast | Hidden {
  const all = e1rmSeries(S, exId)
  const pts = all.filter(p => calculate1RMAccuracy(p.r) >= MIN_ACCURACY)
  return forecastOf(pts, today, PRESETS.e1rm, Math.max(0, ...all.map(p => p.y)))
}

/** Goal (S.liftGoals) or else the next multiple of 10 kg / 20 lb above the best e1RM. */
export function goalTarget(S: Any, exId: string, best: number): number {
  const g = Number(S?.liftGoals?.[exId]?.w)
  if (g > 0) return g
  const step = S?.unit === 'lb' ? 20 : 10
  return (Math.floor(best / step) + 1) * step
}

/** { dates, window } for the goal of `exId` (or the next round number), or null when the forecast is hidden. */
export function goalForecast(S: Any, exId: string, today: string) {
  const f = e1rmForecast(S, exId, today)
  if (!isForecast(f)) return null
  const target = goalTarget(S, exId, f.best)
  const window = goalWindow(f.fit, target)
  return { target, window, dates: goalDates(window, today) }
}

/** Chance of a new e1RM record in the next session, `shown` rounded to 10 % and only between 10 and 90 %. */
export function prChance(S: Any, exId: string, today: string, readinessScore: number | null = null) {
  const f = e1rmForecast(S, exId, today)
  return isForecast(f) ? prChanceOf(f.fit, f.best, readinessScore) : null
}

/** Body weight: the smoothed line over the readings and a forecast to 56 days. `unit` stays the profile's. */
export function bodyweightTrend(S: Any, today: string) {
  const pts = (Array.isArray(S?.bodyweight) ? S.bodyweight : [])
    .filter((b: Any) => b?.d && Number(b.w) > 0)
    .map((b: Any) => ({ t: Date.parse(b.d + 'T12:00:00Z'), y: Number(b.w) }))
    .sort((a: Any, b: Any) => a.t - b.t)
  if (!pts.length) return null
  const line = ewma(pts)
  const f = forecastOf(pts, today, PRESETS.bodyweight)
  const target = Number(S?.targetW) > 0 ? Number(S.targetW) : null
  let goal = null
  if (isForecast(f) && target) {
    const window = goalWindow(f.fit, target, { lower: target < line[line.length - 1]!.y })
    goal = { target, window, dates: goalDates(window, today) }
  }
  return { line, forecast: f, goal }
}

/** Working sets per muscle this week if you follow the plan: done plus what the plan days left add. */
export function weekProjection(S: Any, today: string) {
  const ws = weekStartOf(S)
  const wk = weekKey(today, ws)
  const ex = Object.fromEntries((S?.customEx || []).map((e: Any) => [e.id, e]))
  const logged = (S?.workouts || []).filter((w: Any) => w?.d === today)
  const covered = (id: string) => logged.some((w: Any) => (Array.isArray(w.routineIds) ? w.routineIds : [w.routineId]).includes(id))
  const rest: Record<string, number> = {}
  for (let i = 0; i < 7; i++) {
    const iso = isoOfMs(t0(today) + i * DAY)
    if (weekKey(iso, ws) !== wk) break
    for (const id of effectiveRoutineIds({ dayPlan: {}, week: {}, ...S }, iso, today)) {
      if (i === 0 && covered(id)) continue
      const r = (S.routines || []).find((x: Any) => x.id === id)
      for (const [slug, sets] of Object.entries(loadOfRoutine(r, ex))) rest[slug] = (rest[slug] || 0) + (sets as number)
    }
  }
  return weeklyMuscleSets(S, today).map((m: Any) => {
    const projected = roundSets(m.sets + (rest[m.slug] || 0))
    return { ...m, projected, projectedStatus: statusOf(projected, [m.lo, m.hi]) }
  })
}

/** 5 km time per session in seconds: the best 5 km effort, else the Riegel equivalent of the best 1-10 km effort. */
export function runPoints(S: Any): { t: number; y: number; equivalent: boolean }[] {
  const out: { t: number; y: number; equivalent: boolean }[] = []
  for (const w of Array.isArray(S?.workouts) ? S.workouts : []) {
    let best = Infinity, eq = false
    for (const rows of runsOf(S, w)) {
      const direct = bestEffort(rows, 5)
      if (direct != null) { if (direct < best) { best = direct; eq = false } continue }
      for (const d of [1, 2, 3, 4, 10]) {
        const T = bestEffort(rows, d)
        if (T != null && T * Math.pow(5 / d, 1.06) < best) { best = T * Math.pow(5 / d, 1.06); eq = true }
      }
    }
    if (Number.isFinite(best)) out.push({ t: workoutAt(w), y: best, equivalent: eq })
  }
  return out
}

/** 5 km time forecast (seconds, lower is better), likely range in 8 weeks. `_unit` is accepted for callers; 5 km is 5 km. */
export function runForecast(S: Any, today: string, _unit?: string) {
  const pts = runPoints(S)
  const f = forecastOf(pts, today, PRESETS.run)
  if (!isForecast(f)) return f
  const win = windowOf(pts, today, PRESETS.run) as Any[]
  return { ...f, equivalent: win.some(p => p.equivalent), in8w: f.fit.at(56) }
}

/** Hold seconds forecast. A loaded hold counts only while its added weight is unchanged across the window. */
export function holdForecast(S: Any, exId: string, today: string) {
  const all: { t: number; y: number; w: number }[] = []
  for (const w of Array.isArray(S?.workouts) ? S.workouts : []) {
    const h = holdBest({ workouts: [w] }, exId)
    if (h) all.push({ t: workoutAt(w), y: h.sec, w: h.w })
  }
  all.sort((a, b) => a.t - b.t)
  const lastW = all.length ? all[all.length - 1]!.w : 0
  const pts = all.filter(p => Math.abs(p.w - lastW) < 1e-9)
  const f = forecastOf(pts, today, PRESETS.hold, Math.max(0, ...pts.map(p => p.y)))
  return isForecast(f) ? { ...f, in8w: f.fit.at(56) } : f
}

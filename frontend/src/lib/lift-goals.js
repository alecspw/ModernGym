// Estimated-1RM goals (S.liftGoals[exId] = { w, _ts }, w in the profile's unit): when the recent
// trend of an exercise's e1RM reaches the goal. The forecast engine's robust fit (api/coach/core/forecast.js):
// never past 12 weeks, always with a range.
import { fitTrend, goalWindow, goalDates, PRESETS } from '../../../api/coach/core/forecast.js'

/**
 * `series`: e1rmSeries points ({ t: ms, y }), `target` and `today` (YYYY-MM-DD).
 * { reached: true } once any point is at the target; { date, perWeek, earliest, latest } when the trend likely
 * gets there within 12 weeks (latest null: possibly later than that); else null (too little recent data, flat or
 * falling, or likely more than 12 weeks away).
 */
export function projectGoal(series, target, today) {
  const goal = Number(target)
  if (!(goal > 0) || !Number.isFinite(Date.parse(today))) return null
  const pts = (series || []).filter(p => Number.isFinite(p?.t) && Number.isFinite(p?.y))
  if (pts.some(p => p.y >= goal)) return { reached: true }
  const fit = fitTrend(pts, { ...PRESETS.e1rm, today })
  const w = goalWindow(fit, goal)
  if (w?.likely == null) return null
  const d = goalDates(w, today)
  return { date: d.likely, perWeek: fit.b * 7, earliest: d.earliest, latest: d.latest }
}

const DAY = 86400000
/** How far back "now" reaches for the current estimate: the best of the last 60 days, else the latest. */
const RECENT_DAYS = 60

/**
 * Where a goal stands, all numbers in the series' unit. `series`: e1rmSeries points ({ t, y }),
 * `target`, `from` (the estimate when the goal was set; missing on older goals, then read from the
 * series at `setAt`), `by` (optional YYYY-MM-DD), `today` (YYYY-MM-DD).
 * { current, start, gain, pct (0..1), reached, pace: 'on' | 'behind' | null, projected }.
 */
export function goalStatus({ series, target, from, setAt, by, today }) {
  const goal = Number(target)
  const pts = (series || []).filter(p => Number.isFinite(p?.t) && Number.isFinite(p?.y)).sort((a, b) => a.t - b.t)
  if (!(goal > 0)) return null
  const now = Date.parse(today + 'T12:00:00Z')
  if (!pts.length) return { current: null, start: Number(from) > 0 ? Number(from) : null, gain: 0, pct: 0, reached: false, pace: null, projected: null }
  const recent = pts.filter(p => p.t >= now - RECENT_DAYS * DAY)
  const current = recent.length ? Math.max(...recent.map(p => p.y)) : pts[pts.length - 1].y
  let start = Number(from)
  if (!(start > 0)) {
    const before = Number.isFinite(setAt) ? pts.filter(p => p.t <= setAt) : []
    start = before.length ? before[before.length - 1].y : pts[0].y
  }
  const reached = current >= goal
  const span = goal - start
  const pct = reached ? 1 : span > 0 ? Math.min(1, Math.max(0, (current - start) / span)) : 0
  let pace = null, projected = null
  if (!reached && by && Number.isFinite(Date.parse(by))) {
    if (by < today) pace = 'behind'
    else {
      const p = projectGoal(pts, goal, today)
      if (p?.reached) pace = 'on'
      else if (p?.date) { projected = p.date; pace = p.date <= by ? 'on' : 'behind' }
      else if (recent.length >= 2) pace = 'behind'
    }
  }
  return { current, start, gain: current - start, pct, reached, pace, projected }
}

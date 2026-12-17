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

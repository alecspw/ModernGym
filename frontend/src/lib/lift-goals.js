// Estimated-1RM goals (S.liftGoals[exId] = { w, _ts }, w in the profile's unit): when the recent
// trend of an exercise's e1RM reaches the goal. A straight line through the last 12 weeks.
const DAY = 86400000
const WINDOW_DAYS = 84
const CAP_DAYS = 730
const MIN_POINTS = 4

const dayMs = iso => Date.parse(iso + 'T00:00:00Z')

/**
 * `series`: e1rmSeries points ({ t: ms, y }), `target` and `today` (YYYY-MM-DD).
 * { reached: true } once any point is at the target; { date, perWeek } for a rising trend that
 * gets there within two years; else null (too few points, flat or falling, or too far off).
 */
export function projectGoal(series, target, today) {
  const goal = Number(target), now = dayMs(today)
  if (!(goal > 0) || !Number.isFinite(now)) return null
  const pts = (series || []).filter(p => Number.isFinite(p?.t) && Number.isFinite(p?.y))
  if (pts.some(p => p.y >= goal)) return { reached: true }
  const recent = pts.filter(p => p.t >= now - WINDOW_DAYS * DAY && p.t < now + DAY)
  if (recent.length < MIN_POINTS) return null
  const xs = recent.map(p => (p.t - now) / DAY), n = xs.length
  const mx = xs.reduce((a, b) => a + b, 0) / n, my = recent.reduce((a, p) => a + p.y, 0) / n
  let sxy = 0, sxx = 0
  xs.forEach((x, i) => { sxy += (x - mx) * (recent[i].y - my); sxx += (x - mx) ** 2 })
  if (!(sxx > 0)) return null
  const slope = sxy / sxx // per day
  if (!(slope > 0)) return null
  const days = Math.max(0, Math.ceil((goal - (my - slope * mx)) / slope))
  if (days > CAP_DAYS) return null
  return { date: new Date(now + days * DAY).toISOString().slice(0, 10), perWeek: slope * 7 }
}

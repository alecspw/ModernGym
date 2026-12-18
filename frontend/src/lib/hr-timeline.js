// A workout's heart rate over time (upstream openGym #1391), for the chart in the workout detail.
// Only the per-set readings are stored (lib/heart-rate.js): each set's { avg, max } while it was
// done and its rest's after it. Each becomes a point at the time it was measured: a set at its
// tick (`at`), its rest halfway to the next set. Warm-ups count, their heart rate is real.
import { sanitizeHr } from './heart-rate.js'

/**
 * { points: [{ min, avg, max, kind: 'set' | 'rest' }], max, min, dur } with minutes from the
 * workout's start, or null when fewer than three points have a reading and a time.
 */
export function hrTimeline(w) {
  if (!w || !Array.isArray(w.entries)) return null
  const rows = []
  w.entries.forEach(e => (e?.sets || []).forEach(s => {
    if (s && Number.isFinite(s.at)) rows.push(s)
  }))
  rows.sort((a, b) => a.at - b.at)
  // A paused workout's `start` was moved on by its pauses (lib/workout-pause.js resumeWorkout), so
  // the sets before a pause were ticked before it: the chart starts at the earlier of the two
  // (within a few hours, so a stray old tick cannot stretch it), or it would drop that part.
  const first = rows[0]?.at
  const start = Number.isFinite(w.start)
    ? (Number.isFinite(first) && first < w.start && w.start - first < 4 * 3600e3 ? first : w.start)
    : first
  if (!Number.isFinite(start)) return null
  const pts = []
  rows.forEach((s, i) => {
    const hr = sanitizeHr(s.hr)
    if (hr) pts.push({ t: s.at, avg: hr.avg, max: hr.max, kind: 'set' })
    const rest = sanitizeHr(s.restHr)
    const next = rows[i + 1]?.at
    if (rest) pts.push({ t: Number.isFinite(next) ? (s.at + next) / 2 : s.at + 60000, avg: rest.avg, max: rest.max, kind: 'rest' })
  })
  if (pts.length < 3) return null
  const points = pts.filter(p => p.t >= start).sort((a, b) => a.t - b.t)
    .map(p => ({ min: Math.round((p.t - start) / 6000) / 10, avg: p.avg, max: p.max, kind: p.kind }))
  if (points.length < 3) return null
  const end = Number.isFinite(w.end) && w.end > start ? w.end : start + points.at(-1).min * 60000
  return {
    points,
    max: Math.max(...points.map(p => p.max)),
    min: Math.min(...points.map(p => p.avg)),
    dur: Math.max(points.at(-1).min, Math.round((end - start) / 6000) / 10),
  }
}

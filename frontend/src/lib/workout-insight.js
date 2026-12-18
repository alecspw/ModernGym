// The one line on top of the finish summary: how this session compares with the last time you
// did the same routine (volume, in plain words), and which lift of it has stalled (lib/plateau.js),
// so the summary opens with the takeaway before the numbers. Pure: the sheet only words it.
import { sessionVolume } from './history.ts'
import { activePlateaus } from './plateau.js'

const routineOf = w => ([].concat(w?.routineIds ?? [])[0] ?? w?.routineId ?? null)

/**
 * { vol: { pct } | null, first: bool, stalled: exId | null } for the finished workout `w`.
 * `vol.pct` is the change against the previous workout of the same routine, over the
 * exercises done both times, rounded; a change
 * under 3% reads as the same (pct 0). `first` is the first time this routine was done.
 */
export function workoutInsight(S, w) {
  const rid = routineOf(w)
  const out = { vol: null, first: false, stalled: null }
  if (rid) {
    const prev = (S?.workouts || [])
      .filter(x => x && x.id !== w.id && routineOf(x) === rid && Number(x.start) < Number(w.start))
      .sort((a, b) => b.start - a.start)[0]
    if (!prev) out.first = true
    else {
      // Only the exercises done both times: one skipped today is not a drop in strength.
      const done = x => new Set((x.entries || []).filter(e => (e?.sets || []).some(z => z?.done)).map(e => e.id))
      const a = done(prev), both = new Set([...done(w)].filter(id => a.has(id)))
      const only = x => ({ ...x, entries: (x.entries || []).filter(e => both.has(e?.id)) })
      const before = sessionVolume(only(prev), S), now = sessionVolume(only(w), S)
      // Far fewer sets than last time is a session cut short, not a weaker one: no volume line.
      const nSets = x => only(x).entries.reduce((n, e) => n + (e.sets || []).filter(z => z?.done).length, 0)
      if (before > 0 && now > 0 && nSets(w) >= 0.75 * nSets(prev)) {
        const pct = Math.round((now / before - 1) * 100)
        out.vol = { pct: Math.abs(pct) < 3 ? 0 : pct }
      }
    }
  }
  const ids = new Set((w?.entries || []).map(e => e?.id))
  out.stalled = activePlateaus(S).find(p => ids.has(p.exId))?.exId ?? null
  return out
}

// Radar of weekly muscle-group load against the target ranges.
import { MUSCLE_GROUPS } from './muscle-filter.js'
import { TARGET_MUSCLES, targetOf } from './muscle-targets.js'
import { weekKey, isoOf } from './format.ts'
import { workoutAt } from './history/lookups.ts'
import type { Workout } from '../types/model.ts'

const DAY = 86400000

/** Per group: weekly sets over the midpoint of its targets. Muscles without a target are left out. */
export function groupBalance(load: Record<string, number>, weeks: number, S: unknown): { id: string; name: string; v: number }[] {
  return MUSCLE_GROUPS.map(g => {
    let got = 0, want = 0
    for (const m of g.muscles) {
      if (!TARGET_MUSCLES.includes(m)) continue
      const [lo, hi] = targetOf(S, m) as [number, number]
      got += (load?.[m] || 0) / weeks
      want += (lo + hi) / 2
    }
    return { id: g.id, name: g.name, v: want > 0 ? got / want : 0 }
  })
}

/** The window before the current one: the week before `anchorWeek` for 7, the same span earlier for 30/90, null for All (0). */
export function previousWindow(workouts: Workout[], win: number, now: number, anchorWeek: string, ws: number): Workout[] | null {
  if (!win) return null
  if (win === 7) {
    const prev = weekKey(isoOf(new Date(new Date(anchorWeek + 'T12:00:00').getTime() - 7 * DAY)), ws)
    return workouts.filter(w => w?.d && weekKey(w.d, ws) === prev)
  }
  return workouts.filter(w => { const t = workoutAt(w); return t > now - 2 * win * DAY && t <= now - win * DAY })
}

/** SVG polygon points, first axis straight up, clockwise; values clamped to [0, cap]. */
export function radarPoints(values: number[], cap: number, r: number, cx: number, cy: number): string {
  return values.map((v, i) => {
    const a = -Math.PI / 2 + (2 * Math.PI * i) / values.length
    const k = (Math.min(Math.max(v, 0), cap) / cap) * r
    return `${+(cx + k * Math.cos(a)).toFixed(2)},${+(cy + k * Math.sin(a)).toFixed(2)}`
  }).join(' ')
}

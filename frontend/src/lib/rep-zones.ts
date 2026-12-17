// Sets and volume by rep range (strength 1-5, hypertrophy 6-12, endurance 13+), reps-mode work sets only.
import { isWarmupRow, modeForSet, completedVolumeOf, isSideSet } from './workout-model.ts'
import { oneRmRepsOf } from './onerm.ts'
import { volumeFactor } from './dumbbells.ts'
import type { Workout } from '../types/model.ts'

export const ZONES = [
  { id: 'strength', lo: 1, hi: 5 },
  { id: 'hypertrophy', lo: 6, hi: 12 },
  { id: 'endurance', lo: 13, hi: Infinity },
] as const
export type ZoneId = (typeof ZONES)[number]['id']
export type ZoneTotals = Record<ZoneId, number>
export type RepZones = { sets: ZoneTotals; vol: ZoneTotals; total: number; totalVol: number }

const zero = (): ZoneTotals => ({ strength: 0, hypertrophy: 0, endurance: 0 })
const zoneOf = (r: number): ZoneId => ZONES.find(z => r <= z.hi)!.id

export function repZones(workouts: Workout[] | null | undefined): RepZones {
  const out: RepZones = { sets: zero(), vol: zero(), total: 0, totalVol: 0 }
  // One row (or one side of a per-side row) lands whole in the zone of its activation set (rest-pause) or its main r, as the 1RM reads it.
  const add = (row: any, share: number, f: number) => {
    const r = oneRmRepsOf(row)
    if (!row?.done || r <= 0) return
    const z = zoneOf(r), v = completedVolumeOf(row) * f
    out.sets[z] += share; out.vol[z] += v; out.total += share; out.totalVol += v
  }
  for (const w of Array.isArray(workouts) ? workouts : []) for (const e of Array.isArray(w?.entries) ? w.entries : []) {
    const f = volumeFactor(e)
    for (const s of Array.isArray(e?.sets) ? e.sets : []) {
      if (isWarmupRow(s) || modeForSet(s, e.target) !== 'reps') continue
      if (isSideSet(s)) { add(s.sides.L, 0.5, f); add(s.sides.R, 0.5, f) } else add(s, 1, f)
    }
  }
  return out
}

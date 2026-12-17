// Training load: how much you trained each week and whether this week is a jump on your usual.
// Pure (the clock is `today`), derived on read, nothing stored or synced.
//
// What counts, and how (every choice here is deliberate; the tests pin them):
//  - Volume is history/volume.ts sessionVolume, so warm-ups, per-side rows (each limb at its own
//    load), drops and rest-pause bursts, dumbbell factor, bands and the body-weight setting count
//    exactly as everywhere else. An assistance machine with body weight off counts 0, since help
//    is not lifted. Holds and cardio have no tonnage and add 0.
//  - A "work set" is a ticked, non-warm-up row that is not cardio (reps, holds and distance
//    carries count). A per-side row is two sets, one per limb ticked; a drop-set or rest-pause row
//    is one set (the extras ride on it, the way records and e1RM read it).
//  - A "hard set" is a work set rated RIR <= 3 (RPE >= 7, or marked to failure) or not rated at
//    all (unrated counts as hard, so a lifter who never rates still gets a number).
//  - Load proxy for the ratio: tonnage per day when at least half the sessions carry any tonnage,
//    else work sets per day (a calisthenics or holds profile with body weight off would otherwise
//    read 0 every day). `basis` says which one was used.
//  - Ratio: acute = 7-day EWMA, chronic = 28-day EWMA of daily load (alpha = 2 / (n + 1)), each
//    divided by (1 - (1 - alpha)^days) so a series that starts at zero is not pulled low. Needs
//    28 days since the first workout, a session in the last 28 days and 3 training days in them;
//    otherwise `reason` says why it is hidden. The EWMA starts at most 182 days back.
import { weekKey, weekStartOf, todayISO } from './format.ts'
import { sessionVolume, workoutDay } from './history/volume.ts'
import { workoutAt } from './history/lookups.ts'
import { isWarmupRow, isSideSet, modeForSet } from './workout-model.ts'
import { rirOf, HARD_RIR } from './effort.ts'
import { deloadWhy } from './deload-cycle.js'
import type { ISODate, SetRow, State, Workout } from '../types/model.ts'

export const WEEKS = 12
export const ACWR_MIN_DAYS = 28
export const EASING = 0.8
export const STEADY_MAX = 1.3
export const BIG_JUMP = 1.5
const DAY = 86400000
const WINDOW_DAYS = 182

export const dayNum = (iso: string): number => Math.floor(Date.parse(iso + 'T12:00:00Z') / DAY)
export const isoOfDay = (n: number): ISODate => new Date(n * DAY).toISOString().slice(0, 10)
export const median = (xs: number[]): number | null => {
  if (!xs.length) return null
  const s = [...xs].sort((a, b) => a - b), m = s.length >> 1
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2
}

/** Done work sets and how many of them were hard (see the header). */
export function setCounts(w: Partial<Workout> | null | undefined): { work: number; hard: number } {
  let work = 0, hard = 0
  for (const e of Array.isArray(w?.entries) ? w!.entries : []) {
    for (const s of (Array.isArray(e?.sets) ? e.sets : []) as unknown[]) {
      if (!s || isWarmupRow(s) || modeForSet(s, e.target) === 'cardio') continue
      const rows = (isSideSet(s) ? [s.sides.L, s.sides.R].filter(x => x?.done) : (s as SetRow).done ? [s] : []) as SetRow[]
      for (const u of rows) {
        work++
        const r = rirOf(u)
        if (r == null || r <= HARD_RIR) hard++
      }
    }
  }
  return { work, hard }
}

export interface LoadWeek { wk: ISODate; sessions: number; volume: number; hard: number; work: number; deload: 'cycle' | 'extra' | null; current: boolean }
export type AcwrStatus = 'easing' | 'steady' | 'rising' | 'jump'
export interface Acwr { ratio: number | null; status: AcwrStatus | null; basis: 'volume' | 'sets'; acute: number; chronic: number; reason: 'short' | 'stale' | 'sparse' | null }

/** Ratio -> label: under 0.8 easing off, up to 1.3 steady, up to 1.5 rising (a caution), over it a big jump. */
export const statusOfRatio = (r: number): AcwrStatus => (r < EASING ? 'easing' : r <= STEADY_MAX ? 'steady' : r <= BIG_JUMP ? 'rising' : 'jump')

const daysOf = (S: State, upTo: number): { day: number; w: Workout }[] => {
  const out: { day: number; w: Workout }[] = []
  for (const w of Array.isArray(S?.workouts) ? S.workouts : []) {
    const d = workoutDay(w)
    if (d && dayNum(d) <= upTo) out.push({ day: dayNum(d), w })
  }
  return out
}

export function acwrOf(S: State, today: ISODate = todayISO()): Acwr {
  const end = dayNum(today)
  const ws = daysOf(S, end)
  const none = (reason: Acwr['reason']): Acwr => ({ ratio: null, status: null, basis: 'volume', acute: 0, chronic: 0, reason })
  if (!ws.length) return none('short')
  const first = Math.min(...ws.map(x => x.day))
  if (end - first + 1 < ACWR_MIN_DAYS) return none('short')
  const recent = ws.filter(x => x.day > end - ACWR_MIN_DAYS)
  if (!recent.length) return none('stale')
  if (new Set(recent.map(x => x.day)).size < 3) return none('sparse')
  const inWin = ws.filter(x => x.day > end - WINDOW_DAYS)
  const vols = inWin.map(x => sessionVolume(x.w, S))
  const basis = vols.filter(v => v > 0).length * 2 >= inWin.length ? 'volume' : 'sets'
  const load = new Map<number, number>()
  inWin.forEach((x, i) => load.set(x.day, (load.get(x.day) || 0) + (basis === 'volume' ? vols[i]! : setCounts(x.w).work)))
  const start = Math.max(first, end - WINDOW_DAYS + 1)
  const la = 2 / 8, lc = 2 / 29
  let a = 0, c = 0, n = 0
  for (let d = start; d <= end; d++) {
    const x = load.get(d) || 0
    a += la * (x - a); c += lc * (x - c); n++
  }
  const acute = a / (1 - Math.pow(1 - la, n)), chronic = c / (1 - Math.pow(1 - lc, n))
  if (!(chronic > 0)) return none('stale')
  const ratio = Math.round(acute / chronic * 100) / 100
  return { ratio, status: statusOfRatio(ratio), basis, acute, chronic, reason: null }
}

/** The last `weeks` weeks, oldest first, the running week last (partial: `current`). */
export function weeklyLoad(S: State, today: ISODate = todayISO(), weeks: number = WEEKS): LoadWeek[] {
  const ws = weekStartOf(S)
  const cur = weekKey(today, ws)
  const byWk = new Map<string, LoadWeek>()
  const out: LoadWeek[] = []
  for (let i = weeks - 1; i >= 0; i--) {
    const wk = isoOfDay(dayNum(cur) - 7 * i)
    const row: LoadWeek = { wk, sessions: 0, volume: 0, hard: 0, work: 0, deload: (deloadWhy(S, wk) as LoadWeek['deload']) || null, current: i === 0 }
    byWk.set(wk, row); out.push(row)
  }
  for (const w of Array.isArray(S?.workouts) ? S.workouts : []) {
    const d = workoutDay(w)
    const row = d && byWk.get(weekKey(d, ws))
    if (!row || d! > today) continue
    const c = setCounts(w)
    row.sessions++; row.volume += sessionVolume(w, S); row.hard += c.hard; row.work += c.work
  }
  return out
}

export function trainingLoad(S: State, today: ISODate = todayISO()): { weeks: LoadWeek[]; acwr: Acwr } {
  return { weeks: weeklyLoad(S, today), acwr: acwrOf(S, today) }
}

/**
 * Chart-menu metric for WP-F: the tonnage of one exercise per session, [{ t, d, y }] oldest first.
 * Counted by sessionVolume on the session cut down to that exercise, so every rule above applies
 * (assisted with body weight off is 0, per-side, drops, bands); sessions that add 0 are left out.
 */
export function exerciseVolumeSeries(S: State, exId: string): { t: number; d: ISODate; y: number }[] {
  const out: { t: number; d: ISODate; y: number }[] = []
  for (const w of Array.isArray(S?.workouts) ? S.workouts : []) {
    const entries = (Array.isArray(w?.entries) ? w.entries : []).filter(e => e?.id === exId)
    const d = workoutDay(w)
    if (!entries.length || !d) continue
    const y = sessionVolume({ ...w, entries }, S)
    if (y > 0) out.push({ t: workoutAt(w), d, y })
  }
  return out
}

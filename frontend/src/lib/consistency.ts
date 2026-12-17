// Consistency: when and how long you train, over the last 12 weeks. Pure; the clock is `today`.
//
// Choices (the tests pin them):
//  - Calendar: sessions per week for 12 weeks (the running week is flagged partial), the weeks with
//    a session, and the current run of weeks in a row with one (a running week with no session yet
//    does not break the run).
//  - Weekday: sessions on each weekday, listed from the profile's first weekday.
//  - Time of day: from the workout's own start timestamp in local time: morning 05-12, afternoon
//    12-17, evening 17-22, night 22-05. A record with no real start (imported history keeps only a
//    day) is left out, never counted at noon.
//  - Session length: the median per week, from start/end timestamps, ignoring under 5 min and over
//    4 h (a forgotten timer). A week with no usable session has no point.
//  - A pattern needs 6 sessions in the window; a length trend needs 3 weeks with a median.
import { weekKey, weekStartOf, todayISO } from './format.ts'
import { workoutDay, workoutDuration } from './history/volume.ts'
import { dayNum, isoOfDay, median, WEEKS } from './training-load.ts'
import type { ISODate, State, Workout } from '../types/model.ts'

export const MIN_SESSIONS = 6
export type Slot = 'morning' | 'afternoon' | 'evening' | 'night'
export const SLOTS: Slot[] = ['morning', 'afternoon', 'evening', 'night']
export const slotOf = (hour: number): Slot => (hour >= 5 && hour < 12 ? 'morning' : hour >= 12 && hour < 17 ? 'afternoon' : hour >= 17 && hour < 22 ? 'evening' : 'night')

export interface Consistency {
  total: number; enough: boolean
  weeks: { wk: ISODate; n: number; current: boolean }[]
  weeksTrained: number; run: number
  weekday: { dow: number; n: number }[]
  topDay: number | null
  slots: { key: Slot; n: number }[]; timed: number
  length: { wk: ISODate; t: number; min: number; n: number }[]
}

export function consistencyOf(S: State, today: ISODate = todayISO(), weeks: number = WEEKS): Consistency {
  const ws = weekStartOf(S)
  const cur = weekKey(today, ws)
  const keys = Array.from({ length: weeks }, (_, i) => isoOfDay(dayNum(cur) - 7 * (weeks - 1 - i)))
  const from = keys[0]!
  const wkRows = new Map(keys.map(k => [k, { wk: k, n: 0, current: k === cur }]))
  const dow = Array(7).fill(0) as number[]
  const slots = { morning: 0, afternoon: 0, evening: 0, night: 0 }
  const lens = new Map<string, number[]>()
  let total = 0, timed = 0
  for (const w of (Array.isArray(S?.workouts) ? S.workouts : []) as Workout[]) {
    const d = workoutDay(w)
    if (!d || d < from || d > today) continue
    total++
    wkRows.get(weekKey(d, ws))!.n++
    dow[new Date(d + 'T12:00:00').getDay()]!++
    if (Number.isFinite(w.start)) { slots[slotOf(new Date(w.start!).getHours())]++; timed++ }
    const ms = workoutDuration(w)
    if (ms >= 5 * 60000 && ms <= 4 * 3600000) { const k = weekKey(d, ws); (lens.get(k) || lens.set(k, []).get(k)!).push(ms / 60000) }
  }
  const rows = keys.map(k => wkRows.get(k)!)
  let run = 0
  for (let i = rows.length - 1; i >= 0; i--) {
    if (rows[i]!.n > 0) run++
    else if (rows[i]!.current) continue
    else break
  }
  const weekday = Array.from({ length: 7 }, (_, i) => { const d = (ws + i) % 7; return { dow: d, n: dow[d]! } })
  const enough = total >= MIN_SESSIONS
  const top = Math.max(...weekday.map(x => x.n))
  return {
    total, enough, weeks: rows, weeksTrained: rows.filter(r => r.n > 0).length, run,
    weekday, topDay: enough && top > 0 && weekday.filter(x => x.n === top).length === 1 ? weekday.find(x => x.n === top)!.dow : null,
    slots: SLOTS.map(key => ({ key, n: slots[key] })), timed,
    length: keys.filter(k => lens.has(k)).map(k => ({ wk: k, t: Date.parse(k + 'T12:00:00'), min: Math.round(median(lens.get(k)!)!), n: lens.get(k)!.length })),
  }
}

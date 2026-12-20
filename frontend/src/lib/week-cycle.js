// A multi-week schedule (#2161): a fixed week that alternates, week 1, week 2 ... week N, then
// week 1 again. Monday, Wednesday and Friday can stay the same while Tuesday and Thursday differ
// between week 1 and week 2.
//
//   S.week      = { [getDay()]: rid[] }                    week 1, as it always was
//   S.weekCycle = undefined | { start: iso, weeks: Week[] } weeks 2..N, 1 to 4 of them
//
// Week 1 stays in S.week, so a profile that never makes a second week is unchanged byte for byte,
// and an older app that has never heard of weekCycle simply trains week 1 every week. `start` is
// any date in the calendar week (the profile's week start) that counts as week 1; the cycle runs
// forwards and backwards from it. The whole object is one plain setting for the sync merge
// (stamped and taken from the copy that changed it last, lib/sync-merge.ts).
//
// A running programme writes its own days into S.week (lib/programmes.js), so the cycle steps
// aside while one is set: every week of the block reads S.week.
import { weekKey, weekStartOf } from './format.ts'

export const MAX_CYCLE_WEEKS = 5

const isMap = v => !!v && typeof v === 'object' && !Array.isArray(v)
const ISO = /^\d{4}-\d{2}-\d{2}$/

/** One week as stored: only the weekdays that hold something, ids as strings. */
export function cleanCycleWeek(w) {
  const out = {}
  if (!isMap(w)) return out
  for (let d = 0; d < 7; d++) {
    const ids = [].concat(w[d] ?? []).filter(id => typeof id === 'string' && id)
    if (ids.length) out[d] = [...new Set(ids)]
  }
  return out
}

/** A weekCycle as stored, or null when it does not describe a second week. */
export function cleanWeekCycle(v) {
  if (!isMap(v) || !ISO.test(String(v.start)) || !Array.isArray(v.weeks)) return null
  const weeks = v.weeks.slice(0, MAX_CYCLE_WEEKS - 1).map(cleanCycleWeek)
  return weeks.length ? { start: v.start, weeks } : null
}

/** How many weeks the fixed schedule spans: 1 without a cycle (or while a programme runs). */
export function cycleLength(S) {
  if (S?.programme) return 1
  const c = cleanWeekCycle(S?.weekCycle)
  return c ? c.weeks.length + 1 : 1
}

const DAY = 86400000
const weeksBetween = (a, b) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / (7 * DAY))

/** Which week of the cycle a date falls in, 0-based (0 = week 1, which is S.week). */
export function cycleWeekIndex(S, iso) {
  const n = cycleLength(S)
  if (n < 2) return 0
  const ws = weekStartOf(S)
  const k = weeksBetween(weekKey(S.weekCycle.start, ws), weekKey(iso, ws))
  return ((k % n) + n) % n
}

/** The weekday map of week `i` (0-based): S.week for week 1, the cycle's own for the rest. */
export function weekAt(S, i) {
  if (!i || i >= cycleLength(S)) return S?.week || {}
  return cleanWeekCycle(S.weekCycle).weeks[i - 1]
}

/** The weekday map that applies on a date. */
export const weekFor = (S, iso) => weekAt(S, cycleWeekIndex(S, iso))

/** The routines a weekday of week `i` holds, as written (no filtering of missing routines). */
export const weekdayIdsAt = (S, i, wd) => [].concat(weekAt(S, i)?.[wd] || [])

/**
 * Sets how many weeks the schedule spans (mutates S). Going up copies week 1 into each new week,
 * so a second week starts as the first and you change only the days that differ; going down
 * drops the last weeks. `start` anchors week 1 the first time (today by default).
 */
export function setCycleLength(S, n, start) {
  const want = Math.max(1, Math.min(MAX_CYCLE_WEEKS, Math.round(Number(n) || 1)))
  const cur = cleanWeekCycle(S.weekCycle)
  if (want === 1) { delete S.weekCycle; return S }
  const weeks = (cur?.weeks || []).slice(0, want - 1)
  while (weeks.length < want - 1) weeks.push(cleanCycleWeek(S.week))
  S.weekCycle = { start: cur?.start || start, weeks }
  return S
}

/** Makes the calendar week holding `iso` week `i` (0-based) of the cycle (mutates S). */
export function setCycleWeekNow(S, iso, i) {
  const cur = cleanWeekCycle(S.weekCycle)
  if (!cur) return S
  const n = cur.weeks.length + 1
  const ws = weekStartOf(S)
  const d = new Date(weekKey(iso, ws) + 'T12:00:00')
  d.setDate(d.getDate() - 7 * (((Number(i) || 0) % n + n) % n))
  const p = x => String(x).padStart(2, '0')
  S.weekCycle = { ...cur, start: `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}` }
  return S
}

/** Writes a weekday of week `i` (mutates S): week 1 is S.week, the rest the cycle's. */
export function setWeekdayAt(S, i, wd, ids) {
  const next = [...new Set([].concat(ids || []).filter(Boolean))]
  if (!i) {
    S.week = S.week && typeof S.week === 'object' ? S.week : {}
    if (next.length) S.week[wd] = next; else delete S.week[wd]
    return S
  }
  const cur = cleanWeekCycle(S.weekCycle)
  if (!cur || i > cur.weeks.length) return S
  const weeks = cur.weeks.map(w => ({ ...w }))
  if (next.length) weeks[i - 1][wd] = next; else delete weeks[i - 1][wd]
  S.weekCycle = { ...cur, weeks }
  return S
}

/** Every routine id on any weekday of any week of the cycle (week 1 included). */
export function cycleRoutineIds(S) {
  const out = new Set()
  for (let i = 0; i < cycleLength(S); i++) for (const ids of Object.values(weekAt(S, i))) [].concat(ids || []).forEach(id => out.add(id))
  return out
}

/** Takes a routine off every week of the cycle (mutates S; week 1 is the caller's to clean). */
export function dropFromCycle(S, id) {
  const cur = cleanWeekCycle(S.weekCycle)
  if (!cur) return S
  S.weekCycle = { ...cur, weeks: cur.weeks.map(w => cleanCycleWeek(Object.fromEntries(Object.entries(w).map(([d, ids]) => [d, ids.filter(x => x !== id)])))) }
  return S
}

// Shared builders for the training-load, period-compare and consistency tests.
import { isoOfDay, dayNum } from './training-load.ts'
export const TODAY = '2026-12-16' // a Thursday
export const BENCH = '0025'
export const ASSISTED = '0017'
export const at = (iso, h = 18, m = 0) => { const [y, mo, d] = iso.split('-').map(Number); return new Date(y, mo - 1, d, h, m).getTime() }
export const rows = (n, w = 100, r = 5, extra = {}) => Array.from({ length: n }, () => ({ w, r, done: true, ...extra }))
export function wo(iso, sets = rows(3), { id = BENCH, h = 18, mins = 60, timed = true, entries } = {}) {
  const start = at(iso, h)
  return { id: 'w' + iso + h + id, d: iso, ...(timed ? { start } : {}), ...(timed ? { end: start + mins * 60000 } : {}), entries: entries || [{ id, sets }] }
}
export const back = (n, from = TODAY) => isoOfDay(dayNum(from) - n)
/** One session every `every` days for `days` days back, ending today. */
export const steady = (days, every = 2, make = () => rows(3)) => {
  const out = []
  for (let i = days; i >= 0; i -= every) out.push(wo(back(i), make(i)))
  return out
}
export const stateOf = (workouts, extra = {}) => ({ unit: 'kg', workouts, bodyweight: [], ...extra })

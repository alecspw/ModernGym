// More loops (#2157): training loops that run beside the plan, each moving on by itself.
//
//   S.loops = null | Loop[]
//   Loop = {
//     id:     string
//     name:   string
//     ids:    string[]   routine ids in the order the loop trains them
//     days:   number[]   weekdays it runs on (0 = Sunday … 6 = Saturday); [] = any day, no fixed day
//     at:     number     index into ids of the routine up next
//     lastOn?: 'YYYY-MM-DD'  the date the loop last moved on (a session of it finished that day)
//     lastId?: string    the routine trained that day
//   }
//
// A loop is a queue, like the main rotation: what is next stays next until you train it. On its
// days the next routine joins the day's plan (effectiveRoutineIds, history/day-plan.ts), after the
// fixed week's or rotation's own; a date's own pick (dayPlan / dayPlanIds) still wins. Days ahead
// read as if every loop day before them gets trained. A loop without days never joins a day: Home
// shows what is next in it, one tap to start.
//
// Sync: `loops` is a plain setting to lib/sync-merge.ts (stamped and merged as one field, the
// newer edit wins), so no merge rule changed. A deleted routine stays in the stored list, as in
// the saved rotation (an Undo puts it back); loopsOf skips it. Absent means no loops: older profiles read as before.
import { todayISO } from './format.ts'

export const MAX_LOOPS = 4
const isoRe = /^\d{4}-\d{2}-\d{2}$/
const wdOf = iso => new Date(iso + 'T12:00:00').getDay()
const addDays = (iso, n) => {
  const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + n)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** One loop in a usable shape, or null. Tolerant: another device or an older copy may write it. */
export function cleanLoop(v) {
  if (!v || typeof v !== 'object' || typeof v.id !== 'string' || !v.id) return null
  const ids = Array.isArray(v.ids) ? v.ids.filter(x => typeof x === 'string' && x) : []
  const days = [...new Set((Array.isArray(v.days) ? v.days : []).filter(d => Number.isInteger(d) && d >= 0 && d <= 6))].sort((a, b) => a - b)
  const at = Number.isInteger(v.at) && v.at >= 0 ? v.at : 0
  const out = { id: v.id, name: typeof v.name === 'string' ? v.name : '', ids, days, at }
  if (typeof v.lastOn === 'string' && isoRe.test(v.lastOn)) out.lastOn = v.lastOn
  if (typeof v.lastId === 'string' && v.lastId) out.lastId = v.lastId
  return out
}

/** Every loop as stored, cleaned (routines that no longer exist kept: the editor shows them gone). */
export const rawLoops = S => (Array.isArray(S?.loops) ? S.loops.map(cleanLoop).filter(Boolean) : [])

/**
 * The loops that can run: routines that no longer exist dropped, and a loop left with none left
 * out. `at` is folded into the shortened list.
 */
export function loopsOf(S) {
  const have = new Set((S?.routines || []).map(r => r?.id))
  return rawLoops(S).map(l => {
    const keep = l.ids.map((id, i) => [id, i]).filter(([id]) => have.has(id))
    if (!keep.length) return null
    // The next one: the first routine still there at or after the stored place.
    let at = keep.findIndex(([, i]) => i >= (l.at % l.ids.length))
    if (at < 0) at = 0
    return { ...l, ids: keep.map(([id]) => id), at }
  }).filter(Boolean)
}

const runsOn = (l, iso) => l.days.includes(wdOf(iso))

/**
 * The routine a loop has on a date, or null. Past dates have none (what happened is in History).
 * Today, once the loop moved on today, is the routine trained today. A later date counts the loop
 * days from today up to it as trained.
 */
export function loopRoutineOn(l, iso, today = todayISO()) {
  if (!l?.ids?.length || !l.days.length || iso < today || !runsOn(l, iso)) return null
  const doneToday = l.lastOn === today
  if (iso === today) return doneToday ? (l.lastId && l.ids.includes(l.lastId) ? l.lastId : null) : l.ids[l.at % l.ids.length]
  let n = 0
  for (let d = doneToday ? addDays(today, 1) : today; d < iso; d = addDays(d, 1)) if (runsOn(l, d)) n++
  return l.ids[(l.at + n) % l.ids.length]
}

/** Every loop's routine for a date, in loop order, without repeats. */
export function loopIdsOn(S, iso, today = todayISO()) {
  const out = []
  for (const l of loopsOf(S)) {
    const id = loopRoutineOn(l, iso, today)
    if (id && !out.includes(id)) out.push(id)
  }
  return out
}

/** The first date from `today` (within two weeks) the loop has a routine on, or null. */
export function loopNextDate(l, today = todayISO()) {
  for (let i = 0; i < 14; i++) {
    const d = addDays(today, i)
    if (i === 0 && l.lastOn === today) continue
    if (loopRoutineOn(l, d, today)) return d
  }
  return null
}

/**
 * Home's "next up" per loop: `{ loop, id, on, doneToday }`. `id` is the routine up next, `on` the
 * date it is planned for (null for a loop with no days), `doneToday` whether one of the loop's
 * routines was trained today.
 */
export function loopsNextUp(S, today = todayISO()) {
  return loopsOf(S).map(l => ({ loop: l, id: l.ids[l.at % l.ids.length], on: l.days.length ? loopNextDate(l, today) : null, doneToday: l.lastOn === today }))
}

const routineIdsOf = w => (Array.isArray(w?.routineIds) ? w.routineIds : (w?.routineId ? [w.routineId] : []))

/**
 * A finished workout moves each loop it trained on: past the routine up next when that was
 * trained, or else past the loop's routine it did train (out of order, as on Home), searching
 * from the next one on. Mutates `s`; returns whether anything moved.
 */
export function advanceLoops(s, w, today = todayISO()) {
  if (!Array.isArray(s?.loops)) return false
  const rids = new Set(routineIdsOf(w))
  if (!rids.size) return false
  const live = new Map(loopsOf(s).map(l => [l.id, l]))
  let moved = false
  s.loops = s.loops.map(raw => {
    const l = live.get(raw?.id)
    if (!l) return raw
    const len = l.ids.length
    let j = -1
    for (let k = 0; k < len; k++) { const i = (l.at + k) % len; if (rids.has(l.ids[i])) { j = i; break } }
    if (j < 0) return raw
    moved = true
    // `at` is stored against the full list (routines gone included), so it points at the same routine.
    const full = Array.isArray(raw.ids) ? raw.ids : l.ids
    const nextId = l.ids[(j + 1) % len]
    const at = Math.max(0, full.indexOf(nextId))
    return { ...raw, at, lastOn: today, lastId: l.ids[j] }
  })
  return moved
}

/** Adds an empty loop. Mutates `s`; returns its id, or null when the most are there already. */
export function addLoop(s, id, name = '') {
  const list = Array.isArray(s.loops) ? s.loops : []
  if (list.length >= MAX_LOOPS) return null
  s.loops = [...list, { id, name, ids: [], days: [], at: 0 }]
  return id
}

/** Changes one loop: name, ids or days. A new list of routines starts again from its first. */
export function editLoop(s, id, patch) {
  if (!Array.isArray(s.loops)) return
  s.loops = s.loops.map(raw => {
    if (raw?.id !== id) return raw
    const next = { ...cleanLoop(raw), ...patch }
    if ('ids' in patch) {
      // Keep the routine up next where it still is; otherwise start from the top.
      const cur = cleanLoop(raw), was = cur.ids[cur.at % (cur.ids.length || 1)]
      const i = next.ids.indexOf(was)
      next.at = i >= 0 ? i : 0
    }
    return cleanLoop(next)
  })
}

/** Removes a loop. The last one gone leaves no field behind. */
export function removeLoop(s, id) {
  if (!Array.isArray(s.loops)) return
  const left = s.loops.filter(l => l?.id !== id)
  if (left.length) s.loops = left; else delete s.loops
}

// Small pure helpers behind the live workout's quick bits: the "Last time" chips over an
// exercise's sets, the Fill that copies them in, and the work/rest split of the Duration tile.

import { isWarmupRow as isWarm } from './workout-model.ts'
const dropList = s => (s && Array.isArray(s.drops) ? s.drops : [])

/** One chip per set of the last session, drops after their set as D1, D2…
 *  `last`: { sets: [{ w, r, drops? }] } (work sets only, lib/history lookups). */
export function lastTimeChips(last) {
  const out = []
  let n = 0
  for (const s of last?.sets || []) {
    if (!s || isWarm(s)) continue
    n++
    out.push({ key: String(n), label: String(n), w: Number(s.w) || 0, r: Number(s.r) || 0 })
    dropList(s).forEach((d, k) => out.push({ key: n + 'd' + k, label: 'D' + (k + 1), w: Number(d.w) || 0, r: Number(d.r) || 0, drop: true }))
  }
  return out
}

/** Today's sets with each open work set taking last time's weight and reps, matched by its
 *  place among the work sets. Done sets and warm-ups stay as they are. Returns the same array
 *  when nothing changes. */
export function fillFromLast(sets, last) {
  const prev = (last?.sets || []).filter(s => s && !isWarm(s))
  if (!prev.length || !Array.isArray(sets)) return sets
  let k = -1, changed = false
  const next = sets.map(s => {
    if (isWarm(s)) return s
    k++
    const p = prev[k]
    if (!p || s.done || s.sides) return s
    const w = Number(p.w) || 0, r = Number(p.r) || 0
    if (s.w === w && s.r === r) return s
    changed = true
    return { ...s, w, r }
  })
  return changed ? next : sets
}

/** Whether Fill has anything to do. */
export const canFill = (sets, last) => fillFromLast(sets, last) !== sets

/** The session split into work and rest, in ms: the gaps between ticked sets are rest (a gap
 *  over 10 minutes counts only 10), the remainder of the elapsed time is work. */
export function workRestSplit(active, now = Date.now()) {
  if (active?.start == null) return { total: 0, work: 0, rest: 0 }
  const end = active.pausedAt || now
  const total = Math.max(0, end - active.start)
  const ats = []
  for (const e of active.entries || []) for (const s of e.sets || []) if (s?.done && s.at > 0) ats.push(s.at)
  ats.sort((a, b) => a - b)
  let rest = 0
  for (let i = 1; i < ats.length; i++) rest += Math.min(10 * 60000, Math.max(0, ats[i] - ats[i - 1]))
  rest = Math.min(rest, total)
  return { total, work: total - rest, rest }
}

/** The rest presets of the Rest tile, in seconds. */
export const REST_PRESETS = [60, 90, 120, 180]

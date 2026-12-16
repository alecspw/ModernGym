// Rebuild routines from imported history: group workouts by title, read the latest few sessions.
import { isWarmupRow, isDropSet, isFailureSet } from './workout-model.ts'
import { uid } from './format.ts'

const median = a => { const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2 }
const pct = (a, q) => { const s = [...a].sort((x, y) => x - y); const i = (s.length - 1) * q; const f = Math.floor(i); return s[f] + (s[Math.min(f + 1, s.length - 1)] - s[f]) * (i - f) }
const key = n => String(n || '').toLowerCase().replace(/\s+/g, ' ').trim()

/** [{ name, sessions, exists, ex: RoutineSlot[] }], most-used title first. `exists` = a routine has that name. */
export function routinesFromHistory(workouts, existing = [], { last = 3 } = {}) {
  const groups = new Map()
  for (const w of workouts || []) {
    const k = key(w.name)
    if (!k || k === 'imported' || !w.entries?.length) continue
    if (!groups.has(k)) groups.set(k, [])
    groups.get(k).push(w)
  }
  const out = []
  for (const list of groups.values()) {
    list.sort((a, b) => (b.start || 0) - (a.start || 0) || (b.d > a.d ? 1 : -1))
    const recent = list.slice(0, last)
    const ex = []
    for (const e of recent[0].entries) {
      const rows = recent.flatMap(w => w.entries.filter(x => x.id === e.id).map(x => x.sets.filter(s => !isWarmupRow(s))))
      const all = rows.flat()
      if (!all.length) continue
      const sets = Math.max(1, Math.round(median(rows.filter(r => r.length).map(r => r.length))))
      // Drops and to-failure extras are not the plan; fall back to all work sets if nothing else is left.
      const plain = all.filter(s => !isDropSet(s) && !isFailureSet(s))
      const reps = (plain.some(s => s.r > 0) ? plain : all).map(s => s.r).filter(r => r > 0)
      const sec = all.map(s => s.sec).filter(x => x > 0)
      const m = all.map(s => s.m).filter(x => x > 0)
      const slot = { id: e.id, sets }
      if (reps.length) {
        let lo = Math.round(pct(reps, 0.25)), hi = Math.round(pct(reps, 0.75))
        if (hi - lo > 4) { const c = Math.round(median(reps)); lo = Math.max(1, c - 2); hi = lo + 4 }
        slot.reps = hi; if (lo < hi) slot.repsMin = lo
      }
      else if (sec.length) slot.sec = Math.round(median(sec))
      if (m.length) slot.m = Math.round(median(m))
      ex.push(slot)
    }
    if (ex.length) out.push({ name: recent[0].name, sessions: list.length, exists: existing.some(r => key(r.name) === key(recent[0].name)), ex })
  }
  return out.sort((a, b) => b.sessions - a.sessions)
}

/** Add the picked routines to S; one already named so is replaced in place (keeps its id and folder). */
export function addRoutinesFromHistory(S, picks) {
  S.routines = S.routines || []
  let added = 0
  for (const p of picks) {
    const at = S.routines.findIndex(r => key(r.name) === key(p.name))
    if (at >= 0) S.routines[at] = { ...S.routines[at], ex: p.ex }
    else S.routines.push({ id: uid(), name: p.name, emoji: 'figureStrength', ex: p.ex })
    added++
  }
  return added
}

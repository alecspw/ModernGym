// Smarter swaps for a busy machine: same target muscle (required), ranked by same movement family,
// shared secondary muscles, other kit than the busy one, and what you've done before.
// shortcut: movement = the reviewed families of lib/exercise-substitutes.js, not exercise-patterns.json.
import { allExercises } from './exercises.ts'
import { exAvailable } from './equipment.js'
import { suggestedSubstitutes } from './exercise-substitutes.js'

/**
 * Up to `limit` [{ exId, reason: { move, eq, done, needsEq } }] for `exId`. `gym` ('' = any kit,
 * an equipment profile id, null = the active gym) only filters this call; `used` maps exId -> count.
 */
export function swapCandidates(S, exId, { gym = null, limit = 5, used = {} } = {}) {
  const all = allExercises(S)
  const busy = all.find(e => e.id === exId)
  if (!busy?.tg) return []
  const view = gym == null ? S : { ...S, equipFilterOn: !!gym, activeEquipId: gym || S.activeEquipId }
  const sm = new Set(busy.sm || [])
  const sameMove = new Set(suggestedSubstitutes(all, busy, 99).map(e => e.id))
  const swappedAway = new Set([exId])
  const pool = all.filter(e => e.tg === busy.tg && !swappedAway.has(e.id) && !(e.cat && busy.cat && e.cat !== busy.cat))
  const rows = pool.map(e => {
    const reason = { move: sameMove.has(e.id), eq: e.eq && e.eq !== busy.eq ? e.eq : '', done: !!used[e.id], needsEq: !exAvailable(view, e) }
    const score = (reason.move ? 4 : 0) + (e.sm || []).filter(m => sm.has(m)).length + (reason.eq ? 2 : 0) + (reason.done ? 1 : 0)
    return { exId: e.id, reason, score }
  })
  // Kit the gym has comes first; only when none qualifies are the rest offered, marked.
  const ok = rows.filter(r => !r.reason.needsEq)
  return (ok.length ? ok : rows).sort((a, b) => b.score - a.score).slice(0, limit).map(({ exId, reason }) => ({ exId, reason }))
}

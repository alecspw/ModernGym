import { EXDB } from './exercises-data.js'

// The pre-workout warm-up (#warm-up): a 5-8 minute run of catalogue mobility and stretching moves
// for the muscles today's routine trains. Pure and deterministic: same muscles, same seed, same
// plan. It is never a logged set (nothing here touches S.active or history).
export const WARMUP_MIN_SEC = 300
export const WARMUP_MAX_SEC = 480
const MOVE_SEC = { mobility: 40, stretching: 30 }
const MAX_MOVES = 12
// What a routine with no known muscle, or muscles with no move, warms up: the joints every lift uses.
export const GENERAL_MUSCLES = ['spine', 'glutes', 'hip flexors', 'front delts', 'upper back', 'calves']

const pool = (db) => db.filter(e => e.cat === 'mobility' || e.cat === 'stretching')
// 3 = it is the move's target, 2 = its focus group, 1 = a secondary muscle.
const fit = (e, m) => e.tg === m ? 3 : e.mg === m ? 2 : (e.sm || []).includes(m) ? 1 : 0

/** Target muscles of the exercises (ids), most trained first. Unknown ids are skipped. */
export function routineMuscles(exIds, db = EXDB) {
  const byId = new Map(db.map(e => [e.id, e]))
  const n = new Map()
  for (const id of exIds || []) { const tg = byId.get(id)?.tg; if (tg) n.set(tg, (n.get(tg) || 0) + 1) }
  return [...n].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).map(x => x[0])
}

/** { moves: [{ id, sec, muscle, side? }], totalSec }. A one-sided stretch (catalogue `sd`) is two moves, left then right. `seed` rotates which equal-fit move is chosen. */
export function warmupFor(muscles, { db = EXDB, seed = 0 } = {}) {
  const all = pool(db).sort((a, b) => (a.cat === b.cat ? 0 : a.cat === 'mobility' ? -1 : 1) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
  let want = [...new Set(muscles || [])].slice(0, 6)
  if (!want.some(m => all.some(e => fit(e, m)))) want = GENERAL_MUSCLES
  const used = new Set()
  const moves = []
  let total = 0
  const take = m => {
    // Best fit first, mobility before stretching (the sort above), rotated by the seed.
    const best = Math.max(0, ...all.filter(e => !used.has(e.id)).map(e => fit(e, m)))
    if (!best) return false
    const c = all.filter(e => !used.has(e.id) && fit(e, m) === best)
    const e = c[Math.abs(seed) % c.length]
    const sec = MOVE_SEC[e.cat]
    const sides = e.sd ? ['L', 'R'] : [undefined]
    if (total + sec * sides.length > WARMUP_MAX_SEC) return false
    used.add(e.id)
    for (const side of sides) { moves.push({ id: e.id, sec, muscle: m, ...(side ? { side } : {}) }); total += sec }
    return true
  }
  // One move per muscle, then more rounds over the same muscles until there are five minutes.
  for (let round = 0; round < MAX_MOVES && total < WARMUP_MIN_SEC && moves.length < MAX_MOVES; round++) {
    let any = false
    for (const m of want) if (total < WARMUP_MIN_SEC && moves.length < MAX_MOVES && take(m)) any = true
    if (!any) break
  }
  return { moves, totalSec: total }
}

// Hold records: the longest hold of an exercise at the same added weight or more (on an assistance
// machine, the same help or less), the counterpart of the reps record in lib/set-records.js. Pure
// and separate from the weight/reps PR count (sessionPrs / prs are untouched). Warm-ups never count;
// a per-side hold counts each side as its own set.
import { isSideSet } from './workout-model.ts'
import { metricRowsForEntry } from './history.ts'
import { isAssisted } from './exercises.ts'

type Any = any // eslint-disable-line @typescript-eslint/no-explicit-any
export interface HoldPoint { sec: number; w: number }
export interface HoldPr { exId: string; sec: number; w: number; prev: number }

const EPS = 1e-9
const num = (v: unknown): number => Number(v) || 0

/** Every done timed work set (side) of one entry as { sec, w }. */
function holdsOf(entry: Any): HoldPoint[] {
  const out: HoldPoint[] = []
  for (const row of metricRowsForEntry(entry, 'time')) {
    for (const s of isSideSet(row) ? [row.sides.L, row.sides.R] : [row]) {
      if ((s as Any)?.done === true && num((s as Any).sec) > 0) out.push({ sec: num((s as Any).sec), w: num((s as Any).w) })
    }
  }
  return out
}

const pointsOf = (H: Any, exId: string, skipId?: string): HoldPoint[] => {
  const out: HoldPoint[] = []
  for (const w of Array.isArray(H?.workouts) ? H.workouts : []) {
    if (!w || (skipId != null && w.id === skipId)) continue
    for (const en of Array.isArray(w.entries) ? w.entries : []) if (en?.id === exId) out.push(...holdsOf(en))
  }
  return out
}

/** The longest hold ever of `exId` in the history `H`: { sec, w } (heavier wins a tie), or null. */
export function holdBest(H: Any, exId: string): HoldPoint | null {
  const assisted = isAssisted(exId)
  let best: HoldPoint | null = null
  for (const p of pointsOf(H, exId)) {
    if (!best || p.sec > best.sec || (p.sec === best.sec && (assisted ? p.w < best.w : p.w > best.w))) best = p
  }
  return best
}

/**
 * The hold records the workout `entries` set against the history `H` (the workout itself left out
 * by `skipId` when it is in `H`): per exercise its best new hold that beats every earlier hold at
 * the same added weight or a harder one. An exercise never held before sets none (everything would
 * be one). A loaded hold never stands for a bodyweight one and back.
 */
export function holdPrs(H: Any, entries: Any[], { skipId }: { skipId?: string } = {}): HoldPr[] {
  const out = new Map<string, HoldPr>()
  const seen = new Map<string, HoldPoint[]>()
  for (const en of Array.isArray(entries) ? entries : []) {
    const exId = en?.id
    if (exId == null) continue
    if (!seen.has(exId)) seen.set(exId, pointsOf(H, exId, skipId))
    const base = seen.get(exId)!
    if (!base.length) continue
    const assisted = isAssisted(exId)
    for (const h of holdsOf(en)) {
      let prev = 0
      for (const p of base) {
        if ((p.w > 0) !== (h.w > 0)) continue
        if (assisted ? p.w <= h.w + EPS : p.w >= h.w - EPS) prev = Math.max(prev, p.sec)
      }
      if (prev > 0 && h.sec > prev + EPS) {
        const cur = out.get(exId)
        if (!cur || h.sec > cur.sec) out.set(exId, { exId, sec: h.sec, w: h.w, prev })
      }
    }
    base.push(...holdsOf(en)) // later entries of the same exercise in this workout compete with it
  }
  return [...out.values()]
}

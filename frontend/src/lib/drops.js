// Drop-set helpers the set table shares: the "80×8 ↘ 60×8 ↘ 45×6" text, and the snapshot that
// lets the Undo on a removed drop put it back (also on a per-side row, where a drop sits on both
// limbs). Pure, so the rules are tested apart from the screen (drops.test.js).
import { dropsOf, isSideSet } from './workout-model.ts'

const num = v => Math.round((Number(v) || 0) * 100) / 100

/** A row's chain, main set first: "80×8 ↘ 60×8 ↘ 45×6" (reps alone for a bodyweight set).
 *  `unit` goes once after the first weight ("80 kg×8"); a row with no drops is just its set. */
export function dropChainText(row, unit = '') {
  if (!row) return ''
  const one = (w, r, u) => (Number(w) > 0 ? num(w) + (u ? ' ' + u : '') + '×' + num(r) : String(num(r)))
  const drops = dropsOf(row)
  return [one(row.w, row.r, unit), ...drops.map(d => one(d.w, d.r, ''))].join(' ↘ ')
}

/** What to restore after a drop is removed: the row's type and drops, and each side's too. */
export function dropsSnapshot(row) {
  const pick = r => ({ type: r.type, drops: structuredClone(r.drops || []) })
  return isSideSet(row) ? { ...pick(row), sides: { L: pick(row.sides.L), R: pick(row.sides.R) } } : pick(row)
}

/** Puts a snapshot back on the row, leaving every other field (weight, reps, ticks) as it is now. */
export function restoreDrops(row, snap) {
  const put = (r, s) => ({ ...r, type: s.type, drops: structuredClone(s.drops) })
  if (isSideSet(row) && snap.sides) return { ...put(row, snap), sides: { L: put(row.sides.L, snap.sides.L), R: put(row.sides.R, snap.sides.R) } }
  return put(row, snap)
}

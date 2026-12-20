import { describe, expect, it } from 'vitest'
import { cascadeWeight } from '../history.ts'
import { makeSideSet, WEIGHT_ORIGIN_MANUAL } from '../workout-model.ts'

// What the − / + buttons and typing do: mark the row manual, set its weight, cascade with the
// weight it had before (Workout.jsx setField).
const edit = (rows, i, v) => {
  const prev = rows[i].w
  const next = rows.slice()
  next[i] = { ...rows[i], w: v, weightOrigin: WEIGHT_ORIGIN_MANUAL }
  return cascadeWeight(next, i, v, undefined, 0, { prev })
}
const ws = rows => rows.map(r => r.w)
const start = weights => weights.map(w => ({ w, r: 5, done: false }))

describe('cascadeWeight keeps the followers of a set\'s first edit (#2156)', () => {
  it('a set the − button steps past does not start following', () => {
    let rows = start([100, 95, 85])
    for (const v of [97.5, 95, 92.5, 90]) rows = edit(rows, 0, v)
    expect(ws(rows)).toEqual([90, 95, 85])
  })

  it('down to a tie and back again leaves the other set alone', () => {
    let rows = start([100, 95, 85])
    for (const v of [97.5, 95, 97.5, 100]) rows = edit(rows, 0, v)
    expect(ws(rows)).toEqual([100, 95, 85])
  })

  it('the sets that followed on the first tap keep following, past a tie', () => {
    let rows = start([100, 95, 100, 85])
    for (const v of [97.5, 95, 92.5]) rows = edit(rows, 0, v)
    expect(ws(rows)).toEqual([92.5, 95, 92.5, 85])
    for (const v of [95, 97.5, 100]) rows = edit(rows, 0, v)
    expect(ws(rows)).toEqual([100, 95, 100, 85])
  })

  it('a flat plan still moves together on every tap', () => {
    let rows = start([75, 75, 75])
    rows = edit(rows, 0, 77.5)
    rows = edit(rows, 0, 80)
    expect(ws(rows)).toEqual([80, 80, 80])
  })

  it('a follower edited by hand stops following', () => {
    let rows = start([75, 75, 75])
    rows = edit(rows, 0, 77.5)
    rows = edit(rows, 2, 70)
    rows = edit(rows, 0, 80)
    expect(ws(rows)).toEqual([80, 80, 70])
  })

  it('per-side rows keep each limb\'s followers', () => {
    const editSide = (rows, i, side, v) => {
      const prev = rows[i].sides[side].w
      const next = rows.slice()
      next[i] = { ...rows[i], sides: { ...rows[i].sides, [side]: { ...rows[i].sides[side], w: v, weightOrigin: WEIGHT_ORIGIN_MANUAL } } }
      return cascadeWeight(next, i, v, side, 0, { prev })
    }
    let rows = [makeSideSet({ w: 20, r: 8 }), makeSideSet({ w: 18, r: 8 })]
    for (const v of [19, 18, 17]) rows = editSide(rows, 0, 'L', v)
    expect(rows.map(r => r.sides.L.w)).toEqual([17, 18])
  })
})

import { describe, expect, it } from 'vitest'
import { dropChainText, dropsSnapshot, restoreDrops } from './drops.js'
import { removeDropAt, removeSideDropAt, addDrop, makeSideSet } from './workout-model.ts'

const row = { w: 80, r: 8, type: 'dropset', drops: [{ w: 60, r: 8 }, { w: 45, r: 6 }] }

describe('dropChainText', () => {
  it('chains the main set and each drop', () => {
    expect(dropChainText(row)).toBe('80×8 ↘ 60×8 ↘ 45×6')
    expect(dropChainText(row, 'kg')).toBe('80 kg×8 ↘ 60×8 ↘ 45×6')
  })
  it('is the plain set without drops, reps alone at bodyweight, empty without a row', () => {
    expect(dropChainText({ w: 50, r: 5 })).toBe('50×5')
    expect(dropChainText({ w: 0, r: 12 })).toBe('12')
    expect(dropChainText(null)).toBe('')
  })
})

describe('undoing a removed drop', () => {
  it('brings back a middle drop and the type when the last one went', () => {
    const snap = dropsSnapshot(row)
    expect(restoreDrops(removeDropAt(row, 0), snap)).toEqual(row)
    const one = addDrop({ w: 20, r: 10 }, { w: 15, r: 10 })
    expect(restoreDrops(removeDropAt(one, 0), dropsSnapshot(one))).toEqual(one)
  })
  it('keeps edits made since to the main set', () => {
    const back = restoreDrops({ ...removeDropAt(row, 1), w: 82.5, done: true }, dropsSnapshot(row))
    expect(back).toMatchObject({ w: 82.5, done: true, drops: row.drops })
  })
  it('restores both limbs of a per-side row', () => {
    const side = addDrop(makeSideSet({ w: 20, r: 10 }), { w: 15, r: 10 })
    const sided = { ...side, sides: { L: addDrop(side.sides.L, { w: 15, r: 10 }), R: addDrop(side.sides.R, { w: 14, r: 9 }) } }
    const gone = removeSideDropAt(sided, 0)
    expect(restoreDrops(gone, dropsSnapshot(sided)).sides.R.drops).toEqual([{ w: 14, r: 9 }])
    expect(restoreDrops(gone, dropsSnapshot(sided)).sides.L.type).toBe('dropset')
  })
})

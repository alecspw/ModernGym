import { describe, expect, it } from 'vitest'
import { EXIDX } from './exercises.ts'
import { matchKind, duplicateDays, newWorkoutCount, importSnapshot, restoreImport } from './import-review.js'

const lib = Object.values(EXIDX).find(e => !e.custom && e.n)

describe('matchKind', () => {
  it('says exact when the name is the library name', () => {
    expect(matchKind({ name: lib.n.toUpperCase(), id: lib.id })).toBe('exact')
  })
  it('says guessed when the name only resembles it', () => {
    expect(matchKind({ name: lib.n + ' zorblax', id: lib.id })).toBe('guessed')
  })
  it('says new for no id or an id that is not in the library', () => {
    expect(matchKind({ name: 'x', id: null })).toBe('new')
    expect(matchKind({ name: 'x', id: 'cx-nope' })).toBe('new')
  })
  it('says picked when you chose it', () => {
    expect(matchKind({ name: 'x', id: lib.id }, true)).toBe('picked')
  })
})

describe('duplicates', () => {
  const file = [{ d: '2026-01-02' }, { d: '2026-01-03' }, { d: '2026-01-03' }, { d: '2026-01-05' }]
  const here = [{ d: '2026-01-03' }, { d: '2026-01-05' }, { d: '2026-02-01' }]
  it('lists the days already logged, once and sorted', () => {
    expect(duplicateDays(file, here)).toEqual(['2026-01-03', '2026-01-05'])
    expect(duplicateDays(file, [])).toEqual([])
    expect(duplicateDays(null, null)).toEqual([])
  })
  it('counts only the workouts that would be added', () => {
    expect(newWorkoutCount(file, here)).toBe(1)
    expect(newWorkoutCount(file, [])).toBe(4)
  })
})

describe('undo', () => {
  it('puts back exactly what the import changed', () => {
    const S = { unit: 'kg', workouts: [{ d: '2026-01-01' }], customEx: [], exWeights: { a: { w: 1 } } }
    const snap = importSnapshot(S)
    S.workouts.push({ d: '2026-01-02' })
    S.customEx.push({ id: 'c' })
    S.exWeights.b = { w: 2 }
    S.exAliases = { x: ['y'] }
    S.unit = 'lb'
    restoreImport(S, snap)
    expect(S.workouts).toEqual([{ d: '2026-01-01' }])
    expect(S.customEx).toEqual([])
    expect(S.exWeights).toEqual({ a: { w: 1 } })
    expect('exAliases' in S).toBe(false)
    expect(S.unit).toBe('lb')
  })
})

describe('the unit picked on the review', () => {
  it('reads a file in the unit you chose', async () => {
    const { parseWorkoutCSV } = await import('./import-csv.js')
    const csv = ['Date,Exercise Name,Set Order,Weight (kg),Reps',
      '2026-03-02 06:00:00,Bench Press (Barbell),1,100,5'].join('\n')
    const kg = parseWorkoutCSV(csv, { unit: 'kg' })
    const lb = parseWorkoutCSV(csv, { unit: 'kg', srcUnit: 'lb' })
    const w = p => p.workouts[0].entries[0].sets[0].w
    expect(w(kg)).toBe(100)
    expect(w(lb)).toBeCloseTo(45.4, 0)
  })
})

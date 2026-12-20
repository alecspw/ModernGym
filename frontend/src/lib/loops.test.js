import { describe, it, expect } from 'vitest'
import { cleanLoop, loopsOf, loopRoutineOn, loopIdsOn, loopsNextUp, advanceLoops, addLoop, editLoop, removeLoop, MAX_LOOPS } from './loops.js'
import { effectiveRoutineIds } from './history.ts'

// 2026-12-21 is a Monday (1); 22 Tue, 23 Wed, 24 Thu, 25 Fri.
const MON = '2026-12-21'
const routines = ['A', 'B', 'C', 'U', 'L'].map(id => ({ id, name: id, ex: [] }))
const base = extra => ({ routines, week: {}, dayPlan: {}, workouts: [], ...extra })
const loop = over => ({ id: 'l1', name: 'Conditioning', ids: ['A', 'B', 'C'], days: [1, 3, 5], at: 0, ...over })

describe('cleanLoop', () => {
  it('reads a bad shape as null and tidies the rest', () => {
    expect(cleanLoop(null)).toBe(null)
    expect(cleanLoop({ name: 'x' })).toBe(null)
    expect(cleanLoop({ id: 'x', ids: ['A', 3, ''], days: [5, 1, 9, 1], at: -2 })).toEqual({ id: 'x', name: '', ids: ['A'], days: [1, 5], at: 0 })
  })
})

describe('loopsOf', () => {
  it('drops gone routines and loops left empty, keeping the next one in place', () => {
    const S = base({ loops: [loop({ ids: ['X', 'B', 'C'], at: 1 }), loop({ id: 'l2', ids: ['X'] })] })
    const ls = loopsOf(S)
    expect(ls).toHaveLength(1)
    expect(ls[0].ids).toEqual(['B', 'C'])
    expect(ls[0].ids[ls[0].at]).toBe('B')
  })
  it('a profile without loops has none', () => {
    expect(loopsOf(base())).toEqual([])
  })
})

describe('loopRoutineOn', () => {
  const l = loopsOf(base({ loops: [loop()] }))[0]
  it('gives the next routine today, the following ones on later loop days, nothing off them', () => {
    expect(loopRoutineOn(l, MON, MON)).toBe('A')
    expect(loopRoutineOn(l, '2026-12-22', MON)).toBe(null)
    expect(loopRoutineOn(l, '2026-12-23', MON)).toBe('B')
    expect(loopRoutineOn(l, '2026-12-25', MON)).toBe('C')
    expect(loopRoutineOn(l, '2026-12-28', MON)).toBe('A')
  })
  it('past dates have nothing', () => {
    expect(loopRoutineOn(l, '2026-12-18', MON)).toBe(null)
  })
  it('once trained today, today shows that one and the next day the next', () => {
    const done = { ...l, at: 1, lastOn: MON, lastId: 'A' }
    expect(loopRoutineOn(done, MON, MON)).toBe('A')
    expect(loopRoutineOn(done, '2026-12-23', MON)).toBe('B')
  })
  it('a loop without days joins no day', () => {
    expect(loopRoutineOn({ ...l, days: [] }, MON, MON)).toBe(null)
  })
})

describe('effectiveRoutineIds with loops', () => {
  it('adds each loop after the weekday plan, and a date pick still wins', () => {
    const S = base({ week: { 1: ['U'] }, loops: [loop()] })
    expect(effectiveRoutineIds(S, MON, MON)).toEqual(['U', 'A'])
    expect(effectiveRoutineIds({ ...S, dayPlan: { [MON]: 'L' } }, MON, MON)).toEqual(['L'])
    expect(effectiveRoutineIds({ ...S, dayPlan: { [MON]: 'rest' } }, MON, MON)).toEqual([])
  })
  it('no repeat when the weekday already has it', () => {
    const S = base({ week: { 1: ['A'] }, loops: [loop()] })
    expect(effectiveRoutineIds(S, MON, MON)).toEqual(['A'])
  })
  it('two loops each add their own', () => {
    const S = base({ loops: [loop(), loop({ id: 'l2', ids: ['U', 'L'], days: [1] })] })
    expect(effectiveRoutineIds(S, MON, MON)).toEqual(['A', 'U'])
    expect(loopIdsOn(S, '2026-12-28', MON)).toEqual(['A', 'L'])
  })
  it('without loops nothing changes', () => {
    const S = base({ week: { 1: ['U'] } })
    expect(effectiveRoutineIds(S, MON, MON)).toEqual(['U'])
  })
})

describe('advanceLoops', () => {
  it('moves past the routine trained, each loop on its own', () => {
    const s = base({ loops: [loop(), loop({ id: 'l2', ids: ['U', 'L'], days: [] })] })
    expect(advanceLoops(s, { routineIds: ['A'] }, MON)).toBe(true)
    expect(s.loops[0]).toMatchObject({ at: 1, lastOn: MON, lastId: 'A' })
    expect(s.loops[1].at).toBe(0)
    advanceLoops(s, { routineId: 'U' }, MON)
    expect(s.loops[1]).toMatchObject({ at: 1, lastId: 'U' })
  })
  it('out of order jumps past the one trained, and wraps round', () => {
    const s = base({ loops: [loop()] })
    advanceLoops(s, { routineIds: ['C'] }, MON)
    expect(s.loops[0].at).toBe(0)
  })
  it('a workout outside every loop moves nothing', () => {
    const s = base({ loops: [loop()] })
    expect(advanceLoops(s, { routineIds: ['U'] }, MON)).toBe(false)
    expect(s.loops[0].at).toBe(0)
    expect(advanceLoops(base(), { routineIds: ['A'] }, MON)).toBe(false)
  })
  it('keeps pointing at the same routine when one in the list is gone', () => {
    const s = base({ loops: [loop({ ids: ['A', 'X', 'B'] })] })
    advanceLoops(s, { routineIds: ['A'] }, MON)
    expect(s.loops[0].at).toBe(2)
  })
})

describe('loopsNextUp', () => {
  it('names the next routine and the date it is planned for', () => {
    const S = base({ loops: [loop({ at: 1, lastOn: MON, lastId: 'A' }), loop({ id: 'l2', ids: ['U'], days: [] })] })
    const up = loopsNextUp(S, MON)
    expect(up[0]).toMatchObject({ id: 'B', on: '2026-12-23', doneToday: true })
    expect(up[1]).toMatchObject({ id: 'U', on: null, doneToday: false })
  })
})

describe('editing', () => {
  it('adds, edits and removes, leaving no field behind', () => {
    const s = base()
    for (let i = 0; i < MAX_LOOPS; i++) expect(addLoop(s, 'x' + i)).toBe('x' + i)
    expect(addLoop(s, 'more')).toBe(null)
    editLoop(s, 'x0', { name: 'Skill', ids: ['A', 'B'], days: [2] })
    expect(s.loops[0]).toMatchObject({ name: 'Skill', ids: ['A', 'B'], days: [2], at: 0 })
    s.loops[0].at = 1
    editLoop(s, 'x0', { ids: ['C', 'B'] })
    expect(s.loops[0].at).toBe(1)
    for (let i = 0; i < MAX_LOOPS; i++) removeLoop(s, 'x' + i)
    expect('loops' in s).toBe(false)
  })
})

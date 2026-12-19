import { describe, expect, it, vi } from 'vitest'
import { bestWeightFor, pinnedNoteFor, lastEntryFor } from '../history.ts'

describe('history lookups on a ragged history', () => {
  it('bestWeightFor skips a workout without entries and an empty entry', () => {
    const S = { workouts: [{ d: '2026-01-01' }, { d: '2026-01-02', entries: [null, { id: '0025', sets: [{ w: 60, r: 5, done: true }] }] }] }
    expect(bestWeightFor(S, '0025')).toBe(60)
  })
  it('pinnedNoteFor finds a pin in a later matching slot of the latest workout', () => {
    const S = { workouts: [
      { d: '2026-01-01', entries: [{ id: '0025', note: 'Old pin', notePin: true }] },
      { d: '2026-01-02', entries: [{ id: '0025' }, { id: '0025', note: ' Grip wide ', notePin: true }] },
    ] }
    expect(pinnedNoteFor(S, '0025')).toEqual({ note: 'Grip wide', d: '2026-01-02' })
  })

  it('pinnedNoteFor does not look past an unpinned workout with duplicate slots', () => {
    const S = { workouts: [
      { d: '2026-01-01', entries: [{ id: '0025', note: 'Old pin', notePin: true }] },
      { d: '2026-01-02', entries: [{ id: '0025' }, { id: '0025', note: 'Session only' }] },
    ] }
    expect(pinnedNoteFor(S, '0025')).toBeNull()
  })

  it('pinnedNoteFor skips an empty entry', () => {
    const S = { workouts: [{ d: '2026-01-02', entries: [null, { id: '0025', note: 'Grip wide', notePin: true, sets: [] }] }] }
    expect(pinnedNoteFor(S, '0025')).toEqual({ note: 'Grip wide', d: '2026-01-02' })
  })
})

describe('bestWeightFor cache', () => {
  it('matches a fresh scan and reuses the per-workouts map', () => {
    const set = w => ({ w, r: 5, done: true })
    const S = { workouts: [{ entries: [{ id: 'a', sets: [set(50)] }, null, { id: 'b', sets: [set(20)] }] }, { entries: [{ id: 'a', sets: [set(60)] }] }] }
    expect(bestWeightFor(S, 'a')).toBe(60)
    expect(bestWeightFor(S, 'b')).toBe(20)
    expect(bestWeightFor(S, 'zz')).toBe(0)
    const spy = vi.spyOn(Array.prototype, 'forEach')
    bestWeightFor(S, 'a')
    expect(spy).not.toHaveBeenCalled()
    spy.mockRestore()
    expect(bestWeightFor({ workouts: [...S.workouts, { entries: [{ id: 'a', sets: [set(70)] }] }] }, 'a')).toBe(70)
  })
})

describe('bestWeightFor cache stays right when the same array is edited in place', () => {
  it('sees a push and a replaced workout', () => {
    const rec = w => ({ entries: [{ id: 'a', sets: [{ w, r: 5, done: true }] }] })
    const S = { workouts: [rec(50)] }
    expect(bestWeightFor(S, 'a')).toBe(50)
    S.workouts.push(rec(80))
    expect(bestWeightFor(S, 'a')).toBe(80)
    S.workouts[1] = rec(30)
    expect(bestWeightFor(S, 'a')).toBe(50)
    S.workouts.sort(() => 0)
    expect(bestWeightFor(S, 'a')).toBe(50)
  })
})

describe('lastEntryFor work rows (#2102)', () => {
  it('returns every work row only when some were not done', () => {
    const rows = [{ w: 40, r: 8, done: false }, { w: 40, r: 12, done: true }]
    const mk = sets => ({ workouts: [{ id: 'a', d: '2026-01-01', entries: [{ id: '0025', sets }] }] })
    expect(lastEntryFor(mk(rows), '0025').work).toEqual(rows)
    expect(lastEntryFor(mk([rows[1]]), '0025').work).toBeUndefined()
  })
})

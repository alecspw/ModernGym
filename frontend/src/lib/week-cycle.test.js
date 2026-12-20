import { describe, it, expect } from 'vitest'
import { cleanWeekCycle, cycleLength, cycleWeekIndex, weekFor, setCycleLength, setCycleWeekNow, setWeekdayAt, weekdayIdsAt } from './week-cycle.js'
import { effectiveRoutineIds, nextTrainingDay } from './history.ts'
import { routineSchedule } from './routine-ics.js'

const R = id => ({ id, name: id, ex: [{ id: 'squat' }] })
// 2026-12-14 is a Monday. Week 1 (S.week): Mon A, Tue B. Week 2: Mon A, Tue C.
const base = () => ({ routines: [R('A'), R('B'), R('C')], week: { 1: ['A'], 2: ['B'] }, dayPlan: {} })
const twoWeeks = () => ({ ...base(), weekCycle: { start: '2026-12-16', weeks: [{ 1: ['A'], 2: ['C'] }] } })

describe('week cycle', () => {
  it('leaves a one-week profile alone', () => {
    const S = base()
    expect(cycleLength(S)).toBe(1)
    expect(cycleWeekIndex(S, '2027-03-02')).toBe(0)
    expect(weekFor(S, '2027-03-02')).toBe(S.week)
    expect(effectiveRoutineIds(S, '2026-12-15', '2026-12-15')).toEqual(['B'])
  })
  it('counts calendar weeks from the start, both ways, by the profile week start', () => {
    const S = twoWeeks()
    expect(cycleWeekIndex(S, '2026-12-14')).toBe(0)
    expect(cycleWeekIndex(S, '2026-12-20')).toBe(0) // Sunday ends a Monday week
    expect(cycleWeekIndex(S, '2026-12-21')).toBe(1)
    expect(cycleWeekIndex(S, '2026-12-28')).toBe(0)
    expect(cycleWeekIndex(S, '2026-12-07')).toBe(1)
    expect(cycleWeekIndex({ ...S, weekStart: 0 }, '2026-12-20')).toBe(1) // Sunday starts a new one
  })
  it('gives each date the routines of its own week', () => {
    const S = twoWeeks()
    expect(effectiveRoutineIds(S, '2026-12-14', '2026-12-14')).toEqual(['A'])
    expect(effectiveRoutineIds(S, '2026-12-15', '2026-12-14')).toEqual(['B'])
    expect(effectiveRoutineIds(S, '2026-12-22', '2026-12-14')).toEqual(['C'])
    expect(effectiveRoutineIds(S, '2026-12-29', '2026-12-14')).toEqual(['B'])
    expect(nextTrainingDay(S, '2026-12-21').routine.id).toBe('C')
  })
  it('an override on a date still wins', () => {
    const S = { ...twoWeeks(), dayPlan: { '2026-12-22': 'rest' } }
    expect(effectiveRoutineIds(S, '2026-12-22', '2026-12-14')).toEqual([])
  })
  it('steps aside while a programme runs', () => {
    const S = { ...twoWeeks(), programme: { id: 'p', startedOn: '2026-12-14' } }
    expect(cycleLength(S)).toBe(1)
    expect(effectiveRoutineIds(S, '2026-12-22', '2026-12-14')).toEqual(['B'])
  })
  it('growing copies week 1, shrinking drops weeks, 1 removes the field', () => {
    const S = base()
    setCycleLength(S, 3, '2026-12-16')
    expect(S.weekCycle).toEqual({ start: '2026-12-16', weeks: [{ 1: ['A'], 2: ['B'] }, { 1: ['A'], 2: ['B'] }] })
    setWeekdayAt(S, 2, 2, ['C'])
    setCycleLength(S, 9, '2027-01-01')
    expect(S.weekCycle.weeks).toHaveLength(4)
    expect(S.weekCycle.start).toBe('2026-12-16')
    expect(weekdayIdsAt(S, 2, 2)).toEqual(['C'])
    setCycleLength(S, 1)
    expect('weekCycle' in S).toBe(false)
  })
  it('writes week 1 into S.week and the others into the cycle', () => {
    const S = twoWeeks()
    setWeekdayAt(S, 0, 4, ['C'])
    setWeekdayAt(S, 1, 2, [])
    expect(S.week[4]).toEqual(['C'])
    expect(S.weekCycle.weeks[0]).toEqual({ 1: ['A'] })
  })
  it('moves the start so the current week is the one picked', () => {
    const S = twoWeeks()
    setCycleWeekNow(S, '2026-12-17', 1)
    expect(cycleWeekIndex(S, '2026-12-17')).toBe(1)
    expect(cycleWeekIndex(S, '2026-12-21')).toBe(0)
  })
  it('ignores what a stranger could write', () => {
    expect(cleanWeekCycle({ start: 'x', weeks: [{}] })).toBe(null)
    expect(cleanWeekCycle({ start: '2026-12-14', weeks: [] })).toBe(null)
    expect(cleanWeekCycle({ start: '2026-12-14', weeks: Array(9).fill({ 1: ['A', 'A', 3] }) }).weeks).toEqual(Array(4).fill({ 1: ['A'] }))
    expect(cycleLength({ week: {}, weekCycle: 'nope' })).toBe(1)
  })
  it('exports a routine every N weeks on its weekdays', () => {
    const S = twoWeeks()
    const today = '2026-12-14'
    const day = iso => effectiveRoutineIds(S, iso, today)
    expect(routineSchedule(S, 'C', today, day)).toEqual([{ start: '2026-12-22', rrule: 'FREQ=WEEKLY;INTERVAL=2;BYDAY=TU' }])
    expect(routineSchedule(S, 'A', today, day)).toEqual([
      { start: '2026-12-14', rrule: 'FREQ=WEEKLY;INTERVAL=2;BYDAY=MO' },
      { start: '2026-12-21', rrule: 'FREQ=WEEKLY;INTERVAL=2;BYDAY=MO' },
    ])
  })
})

describe('week cycle sync', async () => {
  const { stampChange, mergeStates } = await import('./sync-merge.ts')
  const clone = o => JSON.parse(JSON.stringify(o))
  const edit = (S, fn, wall) => { const n = clone(S); fn(n); n._ts = stampChange(S, n, wall); return n }
  for (const order of ['phone newer', 'laptop newer']) {
    it(`a second week made on one device survives a weekday changed on the other (${order})`, () => {
      const S = { _ts: 1000, unit: 'kg', ...base(), workouts: [] }
      const phone = edit(S, s => { setCycleLength(s, 2, '2026-12-14'); setWeekdayAt(s, 1, 2, ['C']) }, order === 'phone newer' ? 3000 : 2000)
      const laptop = edit(S, s => { s.week[5] = ['B'] }, order === 'phone newer' ? 2000 : 3000)
      const [a, b] = order === 'phone newer' ? [phone, laptop] : [laptop, phone]
      const m = mergeStates(a, b)
      expect(m.weekCycle.weeks[0][2]).toEqual(['C'])
      expect(m.week[5]).toEqual(['B'])
    })
  }
})

describe('deleting a routine', () => {
  it('takes it off every week of the schedule, and Undo puts the schedule back', async () => {
    const { deleteRoutine, routineSnapshot, restoreRoutine } = await import('./routines.ts')
    const S = { routines: [{ id: 'a', name: 'A', ex: [] }, { id: 'b', name: 'B', ex: [] }], week: { mon: ['a'] }, weekCycle: { start: '2026-12-14', weeks: [{ mon: ['a'] }, { tue: ['a', 'b'] }] } }
    const snap = routineSnapshot(S, 'a')
    deleteRoutine(S, 'a')
    expect(JSON.stringify(S.weekCycle)).not.toContain('"a"')
    expect(restoreRoutine(S, snap)).toBe(true)
    expect(JSON.stringify(S.weekCycle)).toContain('"a"')
  })
})

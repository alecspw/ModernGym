// @vitest-environment happy-dom
import { describe, it, expect } from 'vitest'
import { historyStartOf, onOrAfterStart } from './history-start.js'
import { bestWeightFor } from './history.ts'
import { historyRows } from '../views/History.jsx'

const w = (d, kg) => ({ d, entries: [{ id: 'bench', sets: [{ w: kg, r: 5, done: true }] }] })
const S = start => ({ historyStart: start, workouts: [w('2026-01-10', 100), w('2026-06-01', 80)] })

describe('start history from (#1385)', () => {
  it('reads only a valid ISO day', () => {
    expect(historyStartOf({ historyStart: '2026-03-01' })).toBe('2026-03-01')
    expect(historyStartOf({ historyStart: 'soon' })).toBe('')
    expect(historyStartOf({})).toBe('')
    expect(onOrAfterStart('2026-03-01', '2026-03-01')).toBe(true)
    expect(onOrAfterStart('2026-03-01', '2026-02-28')).toBe(false)
    expect(onOrAfterStart('', undefined)).toBe(true)
  })
  it('records ignore workouts before the start, and return when it is cleared', () => {
    const s = S('')
    expect(bestWeightFor(s, 'bench')).toBe(100)
    s.historyStart = '2026-03-01'
    expect(bestWeightFor(s, 'bench')).toBe(80)
    expect(bestWeightFor(s, 'bench', 'as')).toBe(80)
    s.historyStart = ''
    expect(bestWeightFor(s, 'bench')).toBe(100)
  })
  it('History lists only days on or after it and never edits the workouts', () => {
    const s = S('2026-03-01')
    expect(historyRows(s).map(r => r.d)).toEqual(['2026-06-01'])
    expect(s.workouts).toHaveLength(2)
    expect(historyRows(S('')).length).toBe(2)
  })
})

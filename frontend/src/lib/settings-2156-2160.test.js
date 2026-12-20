import { describe, it, expect } from 'vitest'
import { cascadeWeight } from './history.ts'
import { pauseForNextExercise } from './workout-pause.js'

const rows = ws => ws.map(w => ({ w, r: 5, done: false }))

describe('cascadeWeight carry setting (#2156)', () => {
  it('carries a flat edit to later sets by default', () => {
    const out = cascadeWeight(rows([75, 75, 75]), 0, 77.5, undefined, 0, { prev: 75 })
    expect(out.map(r => r.w)).toEqual([75, 77.5, 77.5])
  })
  it('leaves later sets alone with carry off', () => {
    const out = cascadeWeight(rows([75, 75, 75]), 0, 77.5, undefined, 0, { prev: 75, carry: false })
    expect(out.map(r => r.w)).toEqual([75, 75, 75])
  })
  it('leaves back-off sets alone with carry off', () => {
    const out = cascadeWeight(rows([100, 90, 80]), 0, 105, undefined, 10, { carry: false })
    expect(out.map(r => r.w)).toEqual([100, 90, 80])
  })
})

describe('pauseForNextExercise (#2160)', () => {
  const A = () => ({ start: 1000, entries: [] })
  const flow = { isNew: true, unitDone: true, hasNext: true }
  it('is off unless the setting is on', () => {
    expect(pauseForNextExercise({}, A(), flow)).toBe(false)
    expect(pauseForNextExercise({ pauseBetweenExercises: true }, A(), flow)).toBe(true)
  })
  it('only pauses after the last set of an exercise with another to come', () => {
    const S = { pauseBetweenExercises: true }
    expect(pauseForNextExercise(S, A(), { ...flow, unitDone: false })).toBe(false)
    expect(pauseForNextExercise(S, A(), { ...flow, hasNext: false })).toBe(false)
    expect(pauseForNextExercise(S, A(), { ...flow, isNew: false })).toBe(false)
  })
  it('does not pause a paused or past workout', () => {
    const S = { pauseBetweenExercises: true }
    expect(pauseForNextExercise(S, { ...A(), pausedAt: 2000 }, flow)).toBe(false)
    expect(pauseForNextExercise(S, { ...A(), backfill: true }, flow)).toBe(false)
  })
})

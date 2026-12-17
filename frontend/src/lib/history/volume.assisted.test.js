import { describe, it, expect } from 'vitest'
import { workoutVolume } from './volume.ts'

// 0017 is an assistance machine: its logged weight is help, not lifted load.
const w = { entries: [{ id: '0017', sets: [{ w: 40, r: 10, done: true }] }] }
describe('assisted volume', () => {
  it('counts nothing for the help when body weight is off', () => expect(workoutVolume(w)).toBe(0))
  it('body weight on: share less help, as before', () => expect(workoutVolume(w, { bodyweight: 80 })).toBeGreaterThan(0))
})

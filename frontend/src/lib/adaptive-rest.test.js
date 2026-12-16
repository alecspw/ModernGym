import { describe, expect, it } from 'vitest'
import { adaptRest, adaptedRestFor } from './adaptive-rest.js'

describe('adaptRest', () => {
  it('lengthens after heavy sets, capped at +60 s', () => {
    expect(adaptRest(120, { r: 5 })).toBe(150)
    expect(adaptRest(90, { r: 8 }, { rir: 1 })).toBe(115)
    expect(adaptRest(300, { r: 3 })).toBe(360)
  })
  it('shortens after light sets, floored at 30 s', () => {
    expect(adaptRest(120, { r: 12 })).toBe(95)
    expect(adaptRest(120, { r: 15 }, { rir: 3 })).toBe(95)
    expect(adaptRest(35, { r: 12 })).toBe(30)
    expect(adaptRest(20, { r: 12 })).toBe(20)
  })
  it('leaves everything else as it is', () => {
    expect(adaptRest(90, { r: 8 })).toBe(90)
    expect(adaptRest(90, { r: 12 }, { rir: 2 })).toBe(90)
    expect(adaptRest(90, { r: 5 }, { mode: 'time' })).toBe(90)
    expect(adaptRest(0, { r: 5 })).toBe(0)
    expect(adaptRest(90, { r: 5, warmup: true })).toBe(90)
    expect(adaptRest(90, { r: 5, restSec: 60 })).toBe(90)
  })
  it('adaptedRestFor honours the setting, supersets and pyramid rests', () => {
    const entry = { id: 'bench', target: { restSec: 90 }, sets: [{ r: 5, done: true }] }
    expect(adaptedRestFor({ adaptiveRest: true }, entry, 0, 90)).toBe(115)
    expect(adaptedRestFor({}, entry, 0, 90)).toBe(90)
    expect(adaptedRestFor({ adaptiveRest: true }, { ...entry, sg: 'a' }, 0, 90)).toBe(90)
  })
})

import { describe, expect, it } from 'vitest'
import { REST_PRESETS, restPresetOf, restWarnOf, defaultRestFor, compoundSuggestion } from './rest-preset.js'
import { restSecFor } from './supersetFlow.js'

const squat = { id: '0043' }, curl = { id: '0294' }

describe('rest presets (#1895)', () => {
  it('names the three focuses and finds a time\'s preset', () => {
    expect(REST_PRESETS).toEqual({ strength: 180, hypertrophy: 90, conditioning: 45 })
    expect(restPresetOf(90)).toBe('hypertrophy')
    expect(restPresetOf(100)).toBeNull()
  })
  it('reads the warning as off, 10 or 30', () => {
    expect([undefined, 5, 10, 30, '30'].map(v => restWarnOf({ restWarnSec: v }))).toEqual([0, 0, 10, 30, 0])
    expect(compoundSuggestion(90)).toBe(135)
  })
  it('knows the compound sets the default, and that off stays off', () => {
    expect(defaultRestFor(90, 150, { id: squat.id })).toBe(150)
    expect(defaultRestFor(90, 150, { id: curl.id })).toBe(90)
    expect(defaultRestFor(90, 0, { id: squat.id })).toBe(90)
    expect(defaultRestFor(0, 150, { id: squat.id })).toBe(0)
  })
  it('keeps precedence: set > exercise own > compound > profile', () => {
    const entries = [{ id: squat.id, target: {} }, { id: curl.id, target: {} }]
    expect(restSecFor(entries, [0], 90, null, 150)).toBe(150)
    expect(restSecFor(entries, [1], 90, null, 150)).toBe(90)
    const own = [{ id: squat.id, target: { restSec: 60 } }]
    expect(restSecFor(own, [0], 90, null, 150)).toBe(60)
    expect(restSecFor([{ id: squat.id, target: { restOff: true } }], [0], 90, null, 150)).toBe(0)
    expect(restSecFor(entries, [0], 90, { idx: 0, sec: 200 }, 150)).toBe(200)
    expect(restSecFor(entries, [0, 1], 90, null, 150)).toBe(150)
    expect(restSecFor(entries, [0], 0, null, 150)).toBe(0)
  })
})

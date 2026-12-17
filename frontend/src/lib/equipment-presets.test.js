import { describe, it, expect } from 'vitest'
import { PLATE_PRESETS, DUMBBELL_PRESETS, platePresetsFor, dumbbellPresetsFor, withPlatePreset, activePlatePreset, dumbbellPresetWeights, activeDumbbellPreset } from './equipment-presets.ts'
import { inventoryFor, withPlatePairs, isPlateSize } from './plates.ts'
import { withDumbbells } from './dumbbells.ts'

describe('equipment presets', () => {
  it('follows the profile unit', () => {
    expect(platePresetsFor({ unit: 'lb' })).toBe(PLATE_PRESETS.lb)
    expect(platePresetsFor({})).toBe(PLATE_PRESETS.kg)
    expect(dumbbellPresetsFor({ unit: 'lb' })[0].weights.at(-1)).toBe(100)
  })
  it('only holds loadable plate sizes', () => {
    for (const u of ['kg', 'lb']) for (const p of PLATE_PRESETS[u]) for (const w of Object.keys(p.pairs)) expect(isPlateSize(w)).toBe(true)
  })
  it('the standard kg preset matches the built-in standard set', () => {
    expect(activePlatePreset({ unit: 'kg' })).toBe('standard')
    const S = { unit: 'kg', plates: withPlatePreset({ unit: 'kg' }, 'standard', 5) }
    expect(inventoryFor(S)).toEqual(inventoryFor({ unit: 'kg' }))
    expect(activePlatePreset(S)).toBe('standard')
  })
  it('writes a stamped list for one unit and keeps the other', () => {
    const plates = withPlatePreset({ unit: 'lb', plates: { kg: { 20: 1, _ts: 1 } } }, 'home', 9)
    expect(plates.kg).toEqual({ 20: 1, _ts: 1 })
    expect(plates.lb._ts).toBe(9)
    const S = { unit: 'lb', plates }
    expect(inventoryFor(S).find(p => p.w === 45).n).toBe(2)
    expect(activePlatePreset(S)).toBe('home')
    expect(activePlatePreset({ unit: 'lb', plates: withPlatePairs(S, 45, 3) })).toBe(null)
  })
  it('ignores an unknown preset', () => {
    expect(withPlatePreset({ unit: 'kg' }, 'nope')).toEqual({})
  })
  it('dumbbell presets fill and are recognised', () => {
    const ws = dumbbellPresetWeights({ unit: 'kg' }, 'gym')
    expect(ws[0]).toBe(2.5); expect(ws[1]).toBe(5); expect(ws.at(-1)).toBe(50)
    expect(dumbbellPresetWeights({ unit: 'kg' }, 'adjustable').at(-1)).toBe(24)
    const S = { unit: 'kg', dumbbells: withDumbbells({ unit: 'kg' }, ws) }
    expect(activeDumbbellPreset(S)).toBe('gym')
    expect(activeDumbbellPreset({ unit: 'kg' })).toBe(null)
    expect(activeDumbbellPreset({ unit: 'kg', dumbbells: withDumbbells({ unit: 'kg' }, [1, 3]) })).toBe(null)
    expect(dumbbellPresetWeights({}, 'x')).toEqual([])
    for (const u of ['kg', 'lb']) for (const p of DUMBBELL_PRESETS[u]) expect([...p.weights].sort((a, b) => a - b)).toEqual(p.weights)
  })
})

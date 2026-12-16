import { describe, expect, it } from 'vitest'
import { machineOf, withMachine, machineLine } from './machine-settings.ts'
import { mergeStates, STAMPED_MAPS } from './sync-merge.ts'
import { STAMPED_MAPS as API_STAMPED_MAPS } from '../../../api/sync-stamps.js'
import { INV_KEYS } from './gym-inventory.ts'
import { MARKED } from './gym-marker.ts'

describe('machine settings', () => {
  it('reads trimmed fields and nothing else', () => {
    const S = { machineSettings: { a: { seat: ' 4 ', pin: '', handle: 'B', note: undefined, _ts: 1 } } }
    expect(machineOf(S, 'a')).toEqual({ seat: '4', handle: 'B' })
    expect(machineOf(S, 'b')).toEqual({})
    expect(machineOf(null, 'a')).toEqual({})
  })
  it('writes a stamped entry and keeps the others; empty stays as a stamped clear', () => {
    const S = { machineSettings: { z: { seat: '1', _ts: 1 } } }
    const w = withMachine(S, 'a', { seat: '4', pin: '  ', note: 'x'.repeat(300) }, 9)
    expect(w.z).toEqual({ seat: '1', _ts: 1 })
    expect(w.a.seat).toBe('4'); expect(w.a.pin).toBeUndefined(); expect(w.a.note).toHaveLength(200); expect(w.a._ts).toBe(9)
    expect(withMachine(S, 'z', {}, 5).z).toEqual({ _ts: 5 })
  })
  it('joins a compact line', () => {
    expect(machineLine({ seat: '4', pin: '7', note: 'wide' }, k => k)).toBe('seat 4 · pin 7 · wide')
    expect(machineLine({}, k => k)).toBe('')
  })
  it('is a stamped, per-gym map on both sides of the sync', () => {
    expect(STAMPED_MAPS).toContain('machineSettings')
    expect(API_STAMPED_MAPS).toContain('machineSettings')
    expect(INV_KEYS).toContain('machineSettings')
    expect(MARKED).toContain('machineSettings')
  })
  it('the newer stamp wins a sync, per exercise', () => {
    const mk = (seat, _ts) => ({ unit: 'kg', workouts: [], machineSettings: { a: { seat, _ts } } })
    const m = mergeStates(mk('3', 1), mk('5', 2))
    expect(m.machineSettings.a.seat).toBe('5')
  })
})

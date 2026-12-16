import { describe, expect, it } from 'vitest'
import { swapCandidates } from './smart-swaps.js'

describe('swapCandidates', () => {
  const S = { customEx: [], equipFilterOn: false }
  it('keeps the same muscle, excludes itself, ranks the same movement first and flags history', () => {
    const out = swapCandidates(S, '0025', { used: { '0289': 3 } })
    expect(out.length).toBeGreaterThan(0)
    expect(out.length).toBeLessThanOrEqual(5)
    expect(out.some(r => r.exId === '0025')).toBe(false)
    expect(out[0].reason.move).toBe(true)
    expect(out.find(r => r.exId === '0289')?.reason.done).toBe(true)
  })
  it('returns nothing for unknown ids', () => {
    expect(swapCandidates(S, 'nope')).toEqual([])
  })
})

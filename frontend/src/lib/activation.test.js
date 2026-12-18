import { describe, expect, it } from 'vitest'
import { activationOf } from './workout-model.ts'

const rp = (r, bursts, extra = {}) => ({ w: 80, r, type: 'restpause', clusters: bursts.map(b => ({ r: b, restSec: 15 })), ...extra })

describe('the activation set of a rest-pause row (upstream #2129)', () => {
  it('is the total less the bursts', () => {
    expect(activationOf(rp(20, [5, 3, 1, 1]))).toEqual({ reps: 10, low: false })
  })
  it('flags a total that was typed as the activation reps', () => {
    expect(activationOf(rp(11, [5, 3, 1, 1]))).toEqual({ reps: 1, low: true })
    expect(activationOf(rp(8, [5, 3]))).toEqual({ reps: 0, low: true })
  })
  it('is null without bursts, for cluster sets and for plain rows', () => {
    expect(activationOf(rp(10, []))).toBeNull()
    expect(activationOf(rp(12, [4, 4, 4], { cluster: true }))).toBeNull()
    expect(activationOf({ w: 80, r: 8 })).toBeNull()
    expect(activationOf(null)).toBeNull()
  })
})

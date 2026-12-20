import { describe, expect, it } from 'vitest'
import { figureSpecFor } from './spec.js'

// Upstream #2170: Hip Raise Bridge showed a face-down plank. It is a glute bridge on the back.
describe('Hip Raise Bridge (0486)', () => {
  it('is a body-weight glute bridge lying on the back', async () => {
    expect(await figureSpecFor('0486')).toMatchObject({ pattern: 'glute_bridge', params: { equipment: 'body weight', position: 'lying' } })
  })
})

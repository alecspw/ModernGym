import { describe, it, expect } from 'vitest'
import { mirrorPose } from './scene.js'
import { poseVec, N } from './anim.js'

// Alternating sides (one-arm and one-leg work) swaps each rep for its mirror image, so the mirror has to be
// exact: done twice it is the same pose, and a left-arm pose becomes the same pose on the right arm.
describe('figure3d mirrorPose', () => {
  const left = poseVec({ root: [0.05, 0.9, 0.02], rot: [10, 20, 5], hL: [0.3, 0.2, 0.1], hR: [-0.2, -0.3, 0], fL: [0.15, 0.075, 0.1], pitch: [10, 0] })
  it('is its own inverse', () => {
    const twice = mirrorPose(mirrorPose(left, new Float32Array(N)), new Float32Array(N))
    for (let i = 0; i < N; i++) expect(twice[i]).toBeCloseTo(left[i], 6)
  })
  it('puts the left side on the right', () => {
    const m = mirrorPose(left, new Float32Array(N)), right = poseVec({ root: [-0.05, 0.9, 0.02], rot: [10, -20, -5], hR: [-0.3, 0.2, 0.1], hL: [0.2, -0.3, 0], fL: [0.15, 0.075, 0.1], pitch: [0, 10] })
    for (let i = 0; i < 45; i++) expect(m[i]).toBeCloseTo(right[i], 5)
  })
})

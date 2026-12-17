import { describe, it, expect } from 'vitest'
import { lensMap } from './liquid-glass.js'

const px = (d, w, x, y) => { const i = (y * w + x) * 4; return [d[i], d[i + 1]] }

describe('lensMap', () => {
  const w = 120, h = 40, r = 20, bezel = 12
  const d = lensMap(w, h, r, bezel)

  it('leaves the middle of the glass calm', () => {
    expect(px(d, w, 60, 20)).toEqual([128, 128])
  })

  it('pushes the backdrop outward at the rim, strongest at the very edge', () => {
    const [, top] = px(d, w, 60, 0)
    const [, bottom] = px(d, w, 60, h - 1)
    expect(top).toBeLessThan(128)
    expect(bottom).toBeGreaterThan(128)
    const [, nearTop] = px(d, w, 60, 6)
    expect(128 - top).toBeGreaterThan(128 - nearTop)
  })

  it('bends the left and right ends sideways, mirrored', () => {
    const [left] = px(d, w, 0, 20)
    const [right] = px(d, w, w - 1, 20)
    expect(left).toBeLessThan(128)
    expect(right).toBeGreaterThan(128)
    expect(128 - left).toBe(right - 128)
  })

  it('is opaque everywhere so the filter reads every channel', () => {
    for (let i = 3; i < d.length; i += 4) if (d[i] !== 255) throw new Error('alpha ' + i)
  })
})

import { describe, it, expect } from 'vitest'
import { smoothPath } from './smooth-path.js'

// the y values of a cubic bezier segment, sampled
const sampleY = (y0, c1, c2, y1) => Array.from({ length: 21 }, (_, k) => {
  const t = k / 20, u = 1 - t
  return u * u * u * y0 + 3 * u * u * t * c1 + 3 * u * t * t * c2 + t * t * t * y1
})
const segments = d => [...d.matchAll(/C([\d.-]+),([\d.-]+) ([\d.-]+),([\d.-]+) ([\d.-]+),([\d.-]+)/g)].map(m => m.slice(1).map(Number))

describe('smoothPath', () => {
  it('is empty without points and straight with one or two', () => {
    expect(smoothPath([])).toBe('')
    expect(smoothPath([[0, 5]])).toBe('M0,5')
    expect(smoothPath([[0, 5], [10, 1]])).toBe('M0,5 L10,1')
  })
  it('passes through every point', () => {
    const pts = [[0, 50], [10, 20], [20, 35], [30, 10]]
    const d = smoothPath(pts)
    expect(d.startsWith('M0,50')).toBe(true)
    const ends = segments(d).map(s => [s[4], s[5]])
    expect(ends).toEqual(pts.slice(1))
  })
  it('never overshoots its neighbours (no invented peak or dip)', () => {
    const pts = [[0, 80], [10, 10], [20, 12], [30, 90], [40, 85], [50, 85]]
    let prev = pts[0]
    segments(smoothPath(pts)).forEach((s, i) => {
      const lo = Math.min(prev[1], s[5]) - 0.05, hi = Math.max(prev[1], s[5]) + 0.05
      for (const y of sampleY(prev[1], s[1], s[3], s[5])) { expect(y).toBeGreaterThanOrEqual(lo); expect(y).toBeLessThanOrEqual(hi) }
      prev = pts[i + 1]
    })
  })
  it('keeps a flat run flat', () => {
    const s = segments(smoothPath([[0, 5], [10, 5], [20, 5]]))
    expect(s.every(c => c[1] === 5 && c[3] === 5)).toBe(true)
  })
})

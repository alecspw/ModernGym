import { describe, it, expect } from 'vitest'
import { hrTimeline } from './hr-timeline.js'

const M = 60000
const set = (at, hr, restHr) => ({ r: 8, w: 50, done: true, at, ...(hr ? { hr } : {}), ...(restHr ? { restHr } : {}) })

describe('hrTimeline', () => {
  it('puts each set at its tick and its rest halfway to the next', () => {
    const w = { start: 0, end: 30 * M, entries: [{ id: 'a', sets: [
      set(2 * M, { avg: 120, max: 140 }, { avg: 100, max: 130 }),
      set(6 * M, { avg: 130, max: 150 }),
      set(10 * M, { avg: 135, max: 160 }),
    ] }] }
    const tl = hrTimeline(w)
    expect(tl.points.map(p => [p.min, p.kind])).toEqual([[2, 'set'], [4, 'rest'], [6, 'set'], [10, 'set']])
    expect(tl.max).toBe(160)
    expect(tl.min).toBe(100)
    expect(tl.dur).toBe(30)
  })

  it('is null with too few readings, or none', () => {
    expect(hrTimeline({ start: 0, entries: [{ sets: [set(M, { avg: 120, max: 130 }), set(2 * M)] }] })).toBeNull()
    expect(hrTimeline({ start: 0, entries: [{ sets: [set(M), set(2 * M), set(3 * M)] }] })).toBeNull()
    expect(hrTimeline(null)).toBeNull()
  })

  it('drops implausible readings and sets without a time', () => {
    const w = { start: 0, entries: [{ sets: [
      set(M, { avg: 120, max: 130 }), set(2 * M, { avg: 900, max: 990 }), { r: 5, done: true, hr: { avg: 110, max: 120 } },
      set(3 * M, { avg: 125, max: 135 }), set(4 * M, { avg: 128, max: 138 }),
    ] }] }
    expect(hrTimeline(w).points.map(p => p.avg)).toEqual([120, 125, 128])
  })
})

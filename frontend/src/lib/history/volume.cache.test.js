import { describe, it, expect } from 'vitest'
import { sessionVolume } from '../history.ts'

const mk = (r = 10) => ({ id: 'w', d: '2026-01-01', end: 2, entries: [{ id: 'bench', sets: [{ w: 100, r, done: true }, { w: 40, r: 10, done: true, warmup: true }] }] })

describe('sessionVolume cache', () => {
  it('matches the uncached count and hits on repeat (in-place edit stays stale)', () => {
    const w = mk()
    const S = {}
    const first = sessionVolume(w, S)
    expect(first).toBe(1000)
    w.entries[0].sets[0].r = 20
    expect(sessionVolume(w, S)).toBe(first)
  })
  it('recounts when the workout object is replaced', () => {
    const S = {}
    sessionVolume(mk(10), S)
    expect(sessionVolume(mk(20), S)).toBe(2000)
  })
  it('recounts when a setting input changes', () => {
    const w = mk()
    const a = sessionVolume(w, {})
    const b = sessionVolume(w, { volumeWarmups: true })
    expect(b).toBeGreaterThan(a)
    expect(sessionVolume(w, {})).toBe(a)
  })
  it('never caches an unfinished (live) workout', () => {
    const w = mk(); delete w.end
    sessionVolume(w, {})
    w.entries[0].sets[0].r = 20
    expect(sessionVolume(w, {})).toBe(2000)
  })
})

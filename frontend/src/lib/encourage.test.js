// @vitest-environment happy-dom
import { describe, expect, it, beforeEach } from 'vitest'
import { LINES, pickLine, finishContext, finishFacts, lineFor, recentLines } from './encourage.js'

const all = Object.values(LINES).flat().map(f => f())
describe('encourage', () => {
  beforeEach(() => localStorage.clear())
  it('has 60 to 80 plain lines: no em dashes, no emoji, no repeats', () => {
    expect(all.length).toBeGreaterThanOrEqual(60); expect(all.length).toBeLessThanOrEqual(80)
    expect(new Set(all).size).toBe(all.length)
    for (const l of all) { expect(l).not.toMatch(/—|–/); expect(l).not.toMatch(/\p{Extended_Pictographic}/u) }
  })
  it('is repeatable with a seed and skips recent lines', () => {
    expect(pickLine('record', { seed: 0.3 })).toEqual(pickLine('record', { seed: 0.3 }))
    const recent = LINES.record.map((_, i) => 'record.' + i).slice(1)
    expect(pickLine('record', { seed: 0.9, recent }).id).toBe('record.0')
    expect(pickLine('nope', { seed: 0.1 }).id).toMatch(/^done\./)
  })
  it('picks the context that matters most', () => {
    expect(finishContext({ first: true, records: 2 })).toBe('first')
    expect(finishContext({ records: 1, gapDays: 30 })).toBe('record')
    expect(finishContext({ records: 0, gapDays: 20 })).toBe('comeback')
    expect(finishContext({ records: 0, gapDays: 2, volPct: 8 })).toBe('more')
    expect(finishContext({ records: 0, gapDays: 2, minutes: 90 })).toBe('hard')
    expect(finishContext({ records: 0, gapDays: 2, weekFirst: true, streak: 3 })).toBe('streak')
    expect(finishContext({ records: 0, gapDays: 2, weekFirst: true })).toBe('weekFirst')
    expect(finishContext({ records: 0, gapDays: 1 })).toBe('done')
  })
  it('reads the facts off the profile', () => {
    const a = { id: 1, start: Date.parse('2026-12-01T10:00:00'), end: Date.parse('2026-12-01T11:00:00'), d: '2026-12-01', entries: [] }
    const w = { id: 2, start: Date.parse('2026-12-20T10:00:00'), end: Date.parse('2026-12-20T11:30:00'), d: '2026-12-20', entries: [], prs: [] }
    const f = finishFacts({ workouts: [a, w] }, w)
    expect(f.first).toBe(false); expect(f.gapDays).toBe(19); expect(f.weekFirst).toBe(true); expect(f.minutes).toBe(90)
    expect(finishFacts({ workouts: [w] }, w).first).toBe(true)
  })
  it('lineFor honours the switch and remembers', () => {
    expect(lineFor({ encourage: false }, 'done')).toBe(null)
    const l = lineFor({}, 'done', 0.5)
    expect(recentLines()[0]).toBe(l.id)
  })
})

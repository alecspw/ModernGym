// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { workoutStoryCards } from './workout-story.js'
import { layoutWrappedCard } from './wrapped-cards.js'

const sets = (w, r, n) => Array.from({ length: n }, () => ({ w, r, done: true }))
const w = { id: 7, name: 'Push day', d: '2026-12-20', start: Date.parse('2026-12-20T10:00:00'), end: Date.parse('2026-12-20T11:05:00'),
  entries: [{ id: 'barbell-bench-press', sets: sets(80, 5, 3) }, { id: 'push-up', sets: sets(0, 15, 2) }], prs: ['barbell-bench-press'] }
const S = { unit: 'kg', workouts: [w] }

describe('workoutStoryCards', () => {
  it('headline, records with the medal, lifts, week and a line, in order', () => {
    const cards = workoutStoryCards(S, w, { streak: 3, seed: 0.2 })
    const ids = cards.map(c => c.id)
    expect(ids[0]).toBe('intro'); expect(ids.at(-1)).toBe('words')
    expect(ids).toContain('records'); expect(ids).toContain('lifts'); expect(ids).toContain('streak')
    expect(cards[0].big).toBe('Push day')
    expect(cards[0].tiles.map(x => x.label)).toEqual(['Duration', 'Volume', 'Sets'])
    const rec = cards.find(c => c.id === 'records')
    expect(rec.medal).toBe(true); expect(rec.num).toBe(1)
    expect(cards.find(c => c.id === 'words').lineId).toMatch(/^first\./)
  })
  it('leaves out records without any, and the line when switched off', () => {
    const ids = workoutStoryCards(S, { ...w, prs: [] }, { encourage: false }).map(c => c.id)
    expect(ids).not.toContain('records'); expect(ids).not.toContain('words')
  })
  it('lays the medal out above the number', () => {
    const rec = workoutStoryCards(S, w).find(c => c.id === 'records')
    const L = layoutWrappedCard(rec, { measure: s => String(s).length * 20, format: 'story' })
    const trophy = L.items.find(i => i.kind === 'trophy')
    const big = L.items.find(i => i.kind === 'text' && i.text === '1')
    expect(trophy.y).toBeLessThan(big.y)
  })
})

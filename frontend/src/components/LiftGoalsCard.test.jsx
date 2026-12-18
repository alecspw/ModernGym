// @vitest-environment happy-dom
import React, { act } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { createRoot } from 'react-dom/client'
import { isoOf } from '../lib/format.ts'
import LiftGoalsCard from './LiftGoalsCard.jsx'

const mounted = []
function render(node) {
  const host = document.createElement('div'); document.body.appendChild(host)
  const root = createRoot(host); mounted.push([root, host])
  act(() => root.render(node)); return host
}
afterEach(() => { while (mounted.length) { const [r, h] = mounted.pop(); act(() => r.unmount()); h.remove() } })

const day = n => isoOf(new Date(Date.now() - n * 86400000))
const workouts = [20, 10, 1].map((ago, i) => ({ id: 'w' + i, date: day(ago), entries: [{ exId: 'bench', sets: [{ w: 80 + i * 5, r: 1, done: true }] }] }))

describe('LiftGoalsCard', () => {
  it('shows each goal with the estimate, a progress bar and the gain', () => {
    const S = { unit: 'kg', workouts, liftGoals: { bench: { w: 100, from: 80 } } }
    const h = render(<LiftGoalsCard S={S} lifts={[{ value: 'bench', label: 'Bench press' }]} labelOf={() => 'Bench press'} />)
    expect(h.textContent).toContain('Bench press')
    expect(h.textContent).toContain('of 100 kg')
    expect(h.querySelector('[role="progressbar"]')).not.toBeNull()
  })
  it('shows the plan with a deadline: ahead or behind, remaining, required pace', () => {
    const ws = [20, 10, 1].map((ago, i) => ({ id: 'w' + i, d: day(ago), entries: [{ id: 'bench', sets: [{ w: 80 + i * 5, r: 1, done: true }] }] }))
    const S = { unit: 'kg', workouts: ws, liftGoals: { bench: { w: 100, from: 80, set: Date.now() - 21 * 86400000, by: day(-60) } } }
    const h = render(<LiftGoalsCard S={S} lifts={[{ value: 'bench', label: 'Bench press' }]} labelOf={() => 'Bench press'} />)
    expect(h.textContent).toContain('Ahead of plan')
    expect(h.textContent).toContain('Remaining')
    expect(h.textContent).toContain('10 kg')
    expect(h.textContent).toContain('Required pace')
    expect(h.querySelector('.lift-goal-plan')).not.toBeNull()
  })
  it('invites a first goal when there is none', () => {
    const h = render(<LiftGoalsCard S={{ unit: 'lb', workouts: [], liftGoals: {} }} lifts={[{ value: 'bench', label: 'Bench press' }]} labelOf={x => x} />)
    expect(h.textContent).toContain('Add goal')
  })
})

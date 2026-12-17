// @vitest-environment happy-dom
import React, { act } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { createRoot } from 'react-dom/client'
import { isoOf } from '../lib/format.ts'
import ForecastBlock from './ForecastBlock.jsx'
import PrChance from './PrChance.jsx'

const mounted = []
function render(node) {
  const host = document.createElement('div'); document.body.appendChild(host)
  const root = createRoot(host); mounted.push([root, host])
  act(() => root.render(node)); return host
}
afterEach(() => { while (mounted.length) { const [r, h] = mounted.pop(); act(() => r.unmount()); h.remove() } })

const ago = i => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - i); return isoOf(d) }
// n bench sessions every 3 days ending yesterday, 8 reps, the load climbing 0.5 kg a session.
const stateOf = (n, extra = {}) => ({
  unit: 'kg', liftGoals: {}, ...extra,
  workouts: Array.from({ length: n }, (_, i) => ({ id: 'w' + i, d: ago(1 + (n - 1 - i) * 3), entries: [{ id: '0025', sets: [{ w: 60 + i * 0.5 + (i % 3) * 0.7, r: 8, done: true }] }] })),
})

describe('forecast block', () => {
  it('says the range, the goal and its data', () => {
    const h = render(<ForecastBlock S={stateOf(12, { liftGoals: { '0025': { w: 90 } } })} exId="0025" />)
    expect(h.querySelector('[data-forecast-block]').textContent).toMatch(/e1RM \d+ kg, likely .+ kg in 8 weeks/)
    expect(h.textContent).toMatch(/Goal 90 kg: /)
    expect(h.textContent).toMatch(/Based on 12 workouts since /)
    expect(h.textContent).toMatch(/not a promise/)
  })
  it('names the minimum below it and says nothing without an estimate', () => {
    expect(render(<ForecastBlock S={stateOf(4)} exId="0025" />).textContent).toContain('Needs 6 workouts in the last 16 weeks for a forecast. You have 4.')
    expect(render(<ForecastBlock S={stateOf(0)} exId="0025" />).textContent).toBe('')
  })
  it('PR chance stays out below the minimum data', () => {
    expect(render(<PrChance S={stateOf(3)} exId="0025" />).textContent).toBe('')
  })
})

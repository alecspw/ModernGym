// @vitest-environment happy-dom
import React, { act } from 'react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createRoot } from 'react-dom/client'
import { DEF, useStore } from '../store/useStore.js'
import TrainingLoadCard from './TrainingLoadCard.jsx'
import PeriodCompareCard from './PeriodCompareCard.jsx'
import ConsistencyCard from './ConsistencyCard.jsx'
import { TODAY, wo, rows, back } from '../lib/analytics-e.fixtures.js'

const mounted = []
const render = el => {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  mounted.push(root)
  act(() => root.render(el))
  return host
}
const many = Array.from({ length: 40 }, (_, i) => wo(back(i * 2), rows(3, 100, 5, { rir: 2 }), { h: i % 3 ? 18 : 7 }))
const S = { ...structuredClone(DEF), workouts: many }
const Empty = { ...structuredClone(DEF), workouts: [] }
beforeEach(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; useStore.setState({ S, user: null }) })
afterEach(() => { act(() => { mounted.splice(0).forEach(r => r.unmount()) }) })
const click = el => act(() => { el.dispatchEvent(new MouseEvent('click', { bubbles: true })) })

describe('TrainingLoadCard', () => {
  it('shows the ratio with its label and sentence, 12 bars, and switches to hard sets', () => {
    const h = render(<TrainingLoadCard S={S} today={TODAY} />)
    expect(h.querySelector('[data-acwr] .v').textContent).toMatch(/\d/)
    expect(h.querySelector('.acwr-s').textContent).toMatch(/Steady|Easing off|Building fast|Big jump/)
    expect(h.textContent).toContain('This week vs your 4-week average')
    expect(h.querySelectorAll('.cbars-col')).toHaveLength(12)
    expect(h.querySelector('.cbars-read').textContent).toMatch(/This week so far/)
    click([...h.querySelectorAll('.seg button')].find(b => b.textContent === 'Hard sets'))
    expect(h.querySelector('.cbars-read').textContent).toMatch(/hard sets?/)
  })
  it('hides the ratio below four weeks and says why; empty history says no data', () => {
    const short = { ...S, workouts: many.slice(0, 5) }
    expect(render(<TrainingLoadCard S={short} today={TODAY} />).textContent).toContain('Needs 4 weeks of training')
    expect(render(<TrainingLoadCard S={Empty} today={TODAY} />).querySelector('.cbars')).toBe(null)
  })
})

describe('PeriodCompareCard', () => {
  it('table with a change column, muscles, and a custom range', () => {
    const h = render(<PeriodCompareCard S={S} today={TODAY} />)
    expect(h.querySelectorAll('[data-compare-table] tbody tr').length).toBeGreaterThanOrEqual(4)
    expect(h.querySelectorAll('.sbar-row').length).toBeGreaterThan(0)
    click([...h.querySelectorAll('.seg button')].find(b => b.textContent === 'Custom'))
    expect(h.querySelector('.cmp-range')).not.toBe(null)
  })
  it('says what it needs when a side is empty', () => {
    expect(render(<PeriodCompareCard S={Empty} today={TODAY} />).textContent).toContain('Needs workouts in both periods')
  })
})

describe('ConsistencyCard', () => {
  it('calendar strip, weekday and time-of-day bars, length chart', () => {
    const h = render(<ConsistencyCard S={S} today={TODAY} />)
    expect(h.querySelectorAll('.cons-weeks span')).toHaveLength(12)
    expect(h.querySelectorAll('.cbars')).toHaveLength(2)
    expect(h.querySelectorAll('.cbars')[0].querySelectorAll('.cbars-col')).toHaveLength(7)
    expect(h.querySelector('svg')).not.toBe(null)
  })
  it('empty and sparse', () => {
    expect(render(<ConsistencyCard S={Empty} today={TODAY} />).textContent).toContain('No data yet')
    expect(render(<ConsistencyCard S={{ ...S, workouts: many.slice(0, 2) }} today={TODAY} />).textContent).toContain('Needs 6 workouts')
  })
})

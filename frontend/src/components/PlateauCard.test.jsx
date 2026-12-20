// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it, vi } from 'vitest'
import { useStore } from '../store/useStore.js'

const coach = vi.hoisted(() => ({ on: false }))
vi.mock('../lib/coach.js', () => ({ coachAvailable: () => coach.on }))
vi.mock('../lib/modules.js', async o => ({ ...(await o()), isOn: () => true }))
const navs = vi.hoisted(() => [])
vi.mock('../lib/nav.js', async o => ({ ...(await o()), nav: (...a) => navs.push(a) }))
import PlateauCard from './PlateauCard.jsx'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

describe('PlateauCard', () => {
  it('hides without plateaus', () => {
    const host = document.createElement('div'); act(() => createRoot(host).render(<PlateauCard S={{ unit: 'kg', workouts: [] }} />))
    expect(host.innerHTML).toBe('')
  })
  it('lists a flat lift', () => {
    const day = n => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10)
    const S = { unit: 'kg', workouts: [40, 30, 15, 8, 2].map(n => ({ id: 'w' + n, d: day(n), entries: [{ id: 'bench', sets: [{ w: 100, r: 5, done: true }] }] })) }
    const host = document.createElement('div'); act(() => createRoot(host).render(<PlateauCard S={S} />))
    expect(host.querySelector('[data-plateau="bench"]')).toBeTruthy()
    expect(host.textContent).toMatch(/No new best in 3 sessions since/)
    expect(host.textContent).toMatch(/Best e1RM \d+ kg/)
    expect(host.textContent).toContain('Next step')
    expect(host.textContent).toContain('e1RM: your estimated')
    expect(host.querySelectorAll('.plat-spark polyline, .plat-spark circle')).toHaveLength(2)
  })
  const flat = () => {
    const day = n => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10)
    return { unit: 'kg', workouts: [40, 30, 15, 8, 2].map(n => ({ id: 'w' + n, d: day(n), entries: [{ id: 'bench', sets: [{ w: 100, r: 5, done: true }] }] })) }
  }
  const btn = (host, txt) => [...host.querySelectorAll('button')].find(b => b.textContent === txt)
  it('offers a second fix, and hides a lift until it improves', () => {
    useStore.setState({ S: { ...useStore.getState().S, ...flat(), plateauSnooze: undefined } })
    const host = document.createElement('div'); const root = createRoot(host)
    act(() => root.render(<PlateauCard S={useStore.getState().S} />))
    expect(host.textContent).toContain('Or:')
    expect(btn(host, 'Ask the Coach')).toBeUndefined()
    act(() => btn(host, 'Hide until it improves').click())
    expect(useStore.getState().S.plateauSnooze.bench).toBeGreaterThan(0)
    act(() => root.render(<PlateauCard S={useStore.getState().S} />))
    expect(host.querySelector('[data-plateau]')).toBeNull()
    expect(host.querySelector('[data-plateaus-none]').textContent).toBe('Nothing has stalled. Nice.')
  })
  it('asks the Coach with a prefilled question when it is available', () => {
    coach.on = true
    const host = document.createElement('div')
    act(() => createRoot(host).render(<PlateauCard S={flat()} />))
    act(() => btn(host, 'Ask the Coach').click())
    expect(navs.at(-1)[0]).toBe('/coach')
    expect(navs.at(-1)[1].state.draft).toMatch(/4 weeks|weeks/)
    coach.on = false
  })
})

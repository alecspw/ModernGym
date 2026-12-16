// @vitest-environment happy-dom
import React, { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRoot } from 'react-dom/client'
import { DEF, useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { isoOf, todayISO } from '../lib/format.ts'

let health
vi.mock('../lib/mobile.js', async o => ({ ...(await o()), MOBILE: true }))
vi.mock('../lib/health-sync.js', async o => ({
  ...(await o()),
  loadHealth: async () => health,
  onHealthChange: () => () => {},
  healthCaps: async () => ({ reads: null }),
}))
const { default: ReadinessCard } = await import('./ReadinessCard.jsx')

const clone = v => JSON.parse(JSON.stringify(v))
const ago = n => isoOf(new Date(Date.now() - n * 86400000))
const vitals = today => {
  const days = {}
  for (let i = 1; i <= 14; i++) days[ago(i)] = { sleepMin: 450 + (i % 3) * 10, rhr: 55 + (i % 2), hrv: 60 + (i % 4) }
  days[todayISO()] = today
  return { days, hrvKind: 'rmssd' }
}
let root, host
const render = async () => {
  function Card() { const S = useStore(s => s.S); return <ReadinessCard S={S} /> }
  await act(async () => { root.render(<Card />) })
  return host
}
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host)
  useStore.setState({ S: clone(DEF), user: null })
})
afterEach(() => { act(() => root.unmount()); host.remove() })

describe('ReadinessCard', () => {
  it('says go easy after a short night, with one line why and a hint', async () => {
    health = { readVitals: true, vitals: vitals({ sleepMin: 312, rhr: 63, hrv: 44 }) }
    const el = await render()
    const card = el.querySelector('[data-readiness]')
    expect(card.getAttribute('data-readiness')).toBe('easy')
    expect(card.textContent).toContain('Consider a lighter session or swap')
    expect(card.textContent).toMatch(/Slept 5\.2 h|Resting heart rate|HRV/)
  })
  it('opens a sheet with each signal', async () => {
    health = { readVitals: true, vitals: vitals({ sleepMin: 540, rhr: 52, hrv: 72 }) }
    const spy = vi.spyOn(useUI.getState(), 'openSheet').mockImplementation(() => {})
    const el = await render()
    expect(el.querySelector('[data-readiness]').getAttribute('data-readiness')).toBe('push')
    act(() => { el.querySelector('.tap-main').click() })
    const body = document.createElement('div'); document.body.appendChild(body)
    const r = createRoot(body); act(() => r.render(spy.mock.calls[0][0]()))
    expect(body.querySelectorAll('[data-signal]').length).toBe(3)
    act(() => r.unmount()); body.remove(); spy.mockRestore()
  })
  it('is hidden without the switch, without data, or with the Health module off', async () => {
    health = { readVitals: false, vitals: vitals({ sleepMin: 312, rhr: 63, hrv: 44 }) }
    expect((await render()).querySelector('[data-readiness]')).toBeNull()
    health = { readVitals: true, vitals: vitals({ sleepMin: 312 }) }
    health.vitals.days[ago(1)] = { sleepMin: 450 }
    for (const d of Object.keys(health.vitals.days)) delete health.vitals.days[d].rhr, delete health.vitals.days[d].hrv
    expect((await render()).querySelector('[data-readiness]')).toBeNull()
    health = { readVitals: true, vitals: vitals({ sleepMin: 312, rhr: 63, hrv: 44 }) }
    useStore.setState({ S: { ...clone(DEF), modules: { ...(DEF.modules || {}), health: false } } })
    expect((await render()).querySelector('[data-readiness]')).toBeNull()
  })
})

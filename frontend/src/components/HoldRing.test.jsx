// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { it, expect, vi } from 'vitest'
import HoldRing from './HoldRing.jsx'
import { useUI } from '../store/useUI.js'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
vi.mock('../lib/sound.js', () => ({ badgeBuzz: vi.fn(), prepareAudio: vi.fn(), beep: vi.fn(), chime: vi.fn(), vibrate: vi.fn(), alertBuzz: vi.fn() }))

it('shows the seconds left of a hold as a timer and adds 10 s', () => {
  useUI.setState({ countIn: null, work: { left: 20, total: 30, endsAt: Date.now() + 20000, label: 'Plank' } })
  const host = document.createElement('div'); document.body.appendChild(host)
  const root = createRoot(host)
  act(() => root.render(<HoldRing close={() => {}} />))
  expect(host.querySelector('[role=timer] .hr-t').textContent).toBe('20')
  act(() => [...host.querySelectorAll('button')].find(b => b.textContent.includes('10s')).click())
  expect(useUI.getState().work.total).toBe(40)
  act(() => root.render(null)); useUI.setState({ work: null })
})

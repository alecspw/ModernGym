// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it } from 'vitest'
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
  })
})

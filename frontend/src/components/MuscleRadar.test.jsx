// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import MuscleRadar from './MuscleRadar.jsx'

const groups = ['chest', 'back', 'shoulders', 'arms', 'core', 'legs'].map((id, i) => ({ id, name: ['Chest', 'Back muscles', 'Shoulders', 'Arms', 'Core', 'Legs'][i], v: 0.5 + i * 0.2 }))
let host, root
beforeEach(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host) })
afterEach(() => { act(() => root.unmount()); host.remove() })

describe('MuscleRadar', () => {
  it('draws six axes, the rings and the current period', () => {
    act(() => root.render(<MuscleRadar groups={groups} />))
    expect(host.querySelectorAll('.mradar-l')).toHaveLength(6)
    expect(host.querySelectorAll('.mradar-ring')).toHaveLength(3)
    expect(host.querySelector('.mradar-cur')).toBeTruthy()
    expect(host.querySelector('.mradar-prev')).toBeNull()
    expect(host.querySelector('svg').getAttribute('aria-label')).toContain('Chest: 50% of target')
  })
  it('overlays the previous period and says so in the label', () => {
    act(() => root.render(<MuscleRadar groups={groups} prev={groups.map(g => ({ ...g, v: 1 }))} />))
    expect(host.querySelector('.mradar-prev')).toBeTruthy()
    expect(host.querySelector('svg').getAttribute('aria-label')).toContain('Chest: 50% of target, 100% before')
    expect(host.textContent).toContain('Previous period')
  })
})

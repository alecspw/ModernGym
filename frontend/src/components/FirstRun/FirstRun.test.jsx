// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
vi.mock('../../sheets.jsx', () => ({ loadStarterPlan: vi.fn(), importFromApp: vi.fn() }))

import { useStore, DEF } from '../../store/useStore.js'
import { loadStarterPlan } from '../../sheets.jsx'
import { firstRunDue } from './due.js'
import FirstRun from './FirstRun.jsx'

const clone = o => JSON.parse(JSON.stringify(o))
let root, host
const mount = () => {
  useStore.setState({ S: clone({ ...DEF, workouts: [], routines: [] }) })
  host = document.createElement('div'); document.body.appendChild(host)
  root = createRoot(host)
  act(() => root.render(<MemoryRouter><FirstRun /></MemoryRouter>))
}
const click = sel => act(() => { host.querySelector(sel).click() })
const byText = txt => [...host.querySelectorAll('button')].find(b => b.textContent.includes(txt))
afterEach(() => { if (root) act(() => root.unmount()); host?.remove(); root = host = null })

describe('firstRunDue', () => {
  it('is for an empty, never-set-up profile only', () => {
    expect(firstRunDue({ workouts: [], routines: [] })).toBe(true)
    expect(firstRunDue({ workouts: [], routines: [], firstRunDone: true })).toBe(false)
    expect(firstRunDue({ workouts: [{}], routines: [] })).toBe(false)
    expect(firstRunDue({ workouts: [], routines: [{}] })).toBe(false)
    expect(firstRunDue({ workouts: [], routines: [], active: {} })).toBe(false)
  })
})

describe('FirstRun', () => {
  it('walks the four steps, saves a home profile, loads a plan and sets the flag', () => {
    mount()
    act(() => byText('Sunday').click())
    expect(useStore.getState().S.weekStart).toBe(0)
    act(() => byText('Next').click())
    act(() => byText('Home gym').click())
    act(() => byText('Next').click())
    const p = useStore.getState().S.equipProfiles[0]
    expect(p.equipment.sort()).toEqual(['bench', 'dumbbell'])
    expect(useStore.getState().S.activeEquipId).toBe(p.id)
    click('[data-plan="ppl"]')
    expect(loadStarterPlan).toHaveBeenCalledWith('ppl', expect.objectContaining({ id: p.id }))
    click('[data-preset="training"]')
    expect(useStore.getState().S.modules.coach).toBe(false)
    act(() => byText('Start training').click())
    expect(useStore.getState().S.firstRunDone).toBe(true)
  })
  it('Skip sets the flag without touching anything else', () => {
    mount()
    act(() => byText('Skip').click())
    const S = useStore.getState().S
    expect(S.firstRunDone).toBe('skip')
    expect(S.equipProfiles || []).toEqual([])
  })
  it('moves focus to each step heading', () => {
    mount()
    act(() => byText('Next').click())
    expect(document.activeElement.id).toBe('fr-h')
  })
})

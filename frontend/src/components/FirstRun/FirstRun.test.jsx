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
import FirstRun, { localeDefaults } from './FirstRun.jsx'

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
afterEach(() => { vi.mocked(loadStarterPlan).mockClear(); if (root) act(() => root.unmount()); host?.remove(); root = host = null })

describe('firstRunDue', () => {
  it('is for an empty, never-set-up profile only', () => {
    expect(firstRunDue({ workouts: [], routines: [] })).toBe(true)
    expect(firstRunDue({ workouts: [], routines: [], firstRunDone: true })).toBe(false)
    expect(firstRunDue({ workouts: [{}], routines: [] })).toBe(false)
    expect(firstRunDue({ workouts: [], routines: [{}] })).toBe(false)
    expect(firstRunDue({ workouts: [], routines: [], active: {} })).toBe(false)
  })
})

describe('localeDefaults', () => {
  it('uses lb only where the region does, and its week start', () => {
    expect(localeDefaults('en-US').unit).toBe('lb')
    expect(localeDefaults('en-US').weekStart).toBe(0)
    expect(localeDefaults('en-GB')).toEqual({ unit: 'kg', weekStart: 1 })
    expect(localeDefaults('de-DE').unit).toBe('kg')
    expect(localeDefaults('not a tag')).toEqual({ unit: 'kg', weekStart: 1 })
  })
})

describe('FirstRun', () => {
  it('has two steps: basics (saves a home profile), then a plan that loads and finishes', () => {
    mount()
    expect(host.querySelector('[role=img]').getAttribute('aria-label')).toBe('Step 1 of 2')
    act(() => byText('Saturday').click())
    expect(useStore.getState().S.weekStart).toBe(6)
    act(() => byText('Home gym').click())
    act(() => byText('Next').click())
    expect(host.querySelector('#fr-h').textContent).toBe('Pick a plan')
    expect(byText('Skip')).toBeTruthy()
    const p = useStore.getState().S.equipProfiles[0]
    expect(p.equipment.sort()).toEqual(['bench', 'dumbbell'])
    expect(useStore.getState().S.activeEquipId).toBe(p.id)
    click('[data-plan="ppl"]')
    expect(loadStarterPlan).toHaveBeenCalledWith('ppl', expect.objectContaining({ id: p.id }))
    expect(useStore.getState().S.firstRunDone).toBe(true)
  })
  it('defaults the unit from the locale (lb for en-US) and Back returns to the basics', () => {
    vi.spyOn(navigator, 'language', 'get').mockReturnValue('en-US')
    mount()
    expect(useStore.getState().S.unit).toBe('lb')
    act(() => byText('Next').click())
    act(() => byText('Back').click())
    expect(host.querySelector('#fr-h').textContent).toBe('Your basics')
    vi.restoreAllMocks()
  })
  it('keeps a unit and week start the profile already has', () => {
    vi.spyOn(navigator, 'language', 'get').mockReturnValue('en-US')
    useStore.setState({ S: clone({ ...DEF, workouts: [], routines: [], unit: 'kg', unitSet: { at: 1, convert: true }, weekStart: 6 }) })
    host = document.createElement('div'); document.body.appendChild(host)
    root = createRoot(host)
    act(() => root.render(<MemoryRouter><FirstRun /></MemoryRouter>))
    expect(useStore.getState().S.unit).toBe('kg')
    expect(useStore.getState().S.weekStart).toBe(6)
    vi.restoreAllMocks()
  })
  it('I\u2019ll build my own finishes without a plan', () => {
    mount()
    act(() => byText('Next').click())
    click('[data-act="own"]')
    expect(useStore.getState().S.firstRunDone).toBe(true)
    expect(loadStarterPlan).not.toHaveBeenCalled()
  })
  it('Skip sets the flag on either step without touching anything else', () => {
    mount()
    act(() => byText('Next').click())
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

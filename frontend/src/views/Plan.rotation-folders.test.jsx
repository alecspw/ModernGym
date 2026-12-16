// @vitest-environment happy-dom
// #1973: the rotation picker keeps routine folders: a folder is its own group with "Add all".
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const mocks = vi.hoisted(() => {
  const state = { S: null, nav: null }
  state.snapshot = () => ({
    S: state.S,
    update: mut => { const next = structuredClone(state.S); mut(next); state.S = next },
    config: {}, user: null, isGuest: () => false, coachLocal: { mode: 'off' },
  })
  return state
})
vi.mock('../store/useStore.js', () => {
  const useStore = selector => selector ? selector(mocks.snapshot()) : mocks.snapshot()
  useStore.getState = mocks.snapshot
  return { useStore }
})
vi.mock('react-router-dom', () => ({ useNavigate: () => mocks.nav }))
vi.mock('../sheets.jsx', () => ({
  dayAssignSheet: vi.fn(), starterPlanSheet: vi.fn(), menuSheet: vi.fn(), confirmSheet: vi.fn(),
  planHasRoutines: () => true, exportPlanFile: vi.fn(), printWholePlan: vi.fn(), importPlanFile: vi.fn(),
}))
vi.mock('../lib/mobile.js', () => ({ MOBILE: false }))
vi.mock('../lib/demo.js', () => ({ DEMO: false }))
vi.mock('../lib/coach.js', () => ({ coachAvailable: () => false }))

import Plan from './Plan.jsx'
import { menuSheet } from '../sheets.jsx'

const routines = [
  { id: 'a', name: 'A', emoji: null, ex: [{ id: '0025' }] },
  { id: 'b', name: 'Push 1', emoji: null, ex: [{ id: '0025' }], folder: 'Block 2' },
  { id: 'c', name: 'Pull 1', emoji: null, ex: [{ id: '0025' }], folder: 'Block 2' },
]
let host, root
beforeEach(() => {
  localStorage.removeItem('gym_plan_view')
  host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host)
  menuSheet.mockClear(); mocks.nav = vi.fn()
})
afterEach(() => { act(() => root.unmount()); host.remove() })
const mount = over => { mocks.S = { routines, week: {}, dayPlan: {}, workouts: [], queue: null, rotation: null, scheduleMode: 'rotation', ...over }; act(() => root.render(<Plan />)) }
const addBtn = () => [...host.querySelectorAll('button')].find(b => b.getAttribute('aria-label') === 'Add routine to the rotation')

describe('Plan: the rotation picker with folders (#1973)', () => {
  it('lists loose routines, then each folder with "Add all" first; Add all adds the folder in order', () => {
    mount()
    act(() => addBtn().dispatchEvent(new MouseEvent('click', { bubbles: true })))
    const { sections } = menuSheet.mock.calls.at(-1)[0]
    expect(sections.map(s => s.title)).toEqual([undefined, 'Block 2'])
    expect(sections[0].items.map(i => i.label)).toEqual(['A'])
    expect(sections[1].items.map(i => i.label)).toEqual(['Add all', 'Push 1', 'Pull 1'])
    act(() => sections[1].items[0].onClick())
    expect(mocks.S.rotation.sequence).toEqual(['b', 'c'])
  })
  it('without folders it is the flat list it always was', () => {
    mount({ routines: routines.map(r => ({ ...r, folder: undefined })) })
    act(() => addBtn().dispatchEvent(new MouseEvent('click', { bubbles: true })))
    const arg = menuSheet.mock.calls.at(-1)[0]
    expect(arg.sections).toBeUndefined()
    expect(arg.items.map(i => i.label)).toEqual(['A', 'Push 1', 'Pull 1'])
  })
})

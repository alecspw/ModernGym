// @vitest-environment happy-dom
// #2108: while a search is on, the list is a filtered subset, so it must not be reorderable.
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useStore } from '../store/useStore.js'
import Plan from './Plan.jsx'

vi.mock('react-router-dom', () => ({ useNavigate: () => vi.fn() }))
vi.mock('../sheets.jsx', () => ({
  dayAssignSheet: vi.fn(), starterPlanSheet: vi.fn(), confirmSheet: vi.fn(), menuSheet: vi.fn(),
  planHasRoutines: () => true, exportPlanFile: vi.fn(), printWholePlan: vi.fn(), importPlanFile: vi.fn(),
}))

let host, root
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  localStorage.setItem('gym_plan_view', 'routines')
  host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host)
  const rs = 'ABCDEFGH'.split('').map(c => ({ id: c, name: 'Zed' + c, emoji: null, ex: [{ id: '0025' }] }))
  useStore.setState(s => ({ S: { ...s.S, routines: rs, week: {}, dayPlan: {} }, user: null }))
})
afterEach(() => { act(() => root.unmount()); host.remove(); localStorage.removeItem('gym_plan_view') })

describe('Plan routine search', () => {
  it('filters, and drops the reorder rows while a query is set', () => {
    act(() => root.render(<Plan />))
    expect(host.querySelectorAll('[data-reorder-row]').length).toBe(8)
    const input = host.querySelector('.searchf input')
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, 'zedc')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(host.querySelectorAll('.plan-routine').length).toBe(1)
    expect(host.querySelectorAll('[data-reorder-row]').length).toBe(0)
    expect(useStore.getState().S.routines.map(r => r.id).join('')).toBe('ABCDEFGH')
  })
})

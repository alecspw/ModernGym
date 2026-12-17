// @vitest-environment happy-dom
import React, { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRoot } from 'react-dom/client'
import { useStore } from '../store/useStore.js'
import PlanBuilder from './PlanBuilder.jsx'

const nav = vi.fn()
vi.mock('react-router-dom', () => ({ useNavigate: () => nav }))

let host, root
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  useStore.setState(s => ({ S: { ...s.S, routines: [], week: {}, equipProfiles: [] } }))
  host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host)
})
afterEach(() => { act(() => root.unmount()); host.remove() })

const click = text => act(() => [...host.querySelectorAll('button')].find(b => b.textContent.includes(text)).click())

describe('PlanBuilder', () => {
  it('walks the questions and creates the plan', () => {
    act(() => root.render(<PlanBuilder />))
    click('Muscle'); click('Next')
    click('4 days'); click('Next')
    click('45 min'); click('Next')
    click('Intermediate'); click('Next')
    click('Next')
    expect(host.textContent).toContain('Upper A')
    click('Create plan')
    const S = useStore.getState().S
    expect(S.routines).toHaveLength(4)
    expect(S.week[1]).toHaveLength(1)
    expect(nav).toHaveBeenCalledWith('/plan')
  })
})

// @vitest-environment happy-dom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { useUI } from '../store/useUI.js'
import { InlineRest, LastTimeChips, AnchorMenu, openAnchorMenu, restRowFor } from './WorkoutQuick.jsx'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
let container, root
const mount = el => { container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container); act(() => root.render(el)) }
beforeEach(() => { useUI.setState({ timer: null, work: null, countIn: null, wqMenu: null }) })
afterEach(() => { act(() => root?.unmount()); container?.remove() })

describe('restRowFor', () => {
  it('matches only the running rest of that set', () => {
    const tm = { forIdx: 1, forSet: 2, left: 30, total: 90 }
    expect(restRowFor(tm, 1, 2)).toBe(true)
    expect(restRowFor(tm, 1, 1)).toBe(false)
    expect(restRowFor({ ...tm, ready: true }, 1, 2)).toBe(false)
    expect(restRowFor({ ...tm, kind: 'switch' }, 1, 2)).toBe(false)
  })
})

describe('InlineRest', () => {
  it('shows the countdown under its set, with +30s and Skip rest', () => {
    const addRest = vi.fn(), skipRest = vi.fn()
    useUI.setState({ timer: { forIdx: 0, forSet: 1, left: 75, total: 90 }, addRest, skipRest })
    mount(<><InlineRest entryIdx={0} setIdx={0} /><InlineRest entryIdx={0} setIdx={1} /></>)
    expect(container.querySelectorAll('.wq-rest')).toHaveLength(1)
    expect(container.querySelector('.wq-rest-t').textContent).toBe('1:15')
    const [plus, skip] = container.querySelectorAll('.wq-rest-b')
    act(() => plus.click()); act(() => skip.click())
    expect(addRest).toHaveBeenCalledWith(30)
    expect(skipRest).toHaveBeenCalled()
    act(() => useUI.setState({ timer: null }))
    expect(container.querySelector('.wq-rest')).toBeNull()
  })
})

describe('LastTimeChips', () => {
  it('draws a chip per set, drops as D1, and fills', () => {
    const onFill = vi.fn()
    mount(<LastTimeChips last={{ sets: [{ w: 90, r: 8 }, { w: 90, r: 8, kind: 'dropset', drops: [{ w: 70, r: 8 }] }] }} sets={[{ w: 0, r: 0 }, { w: 0, r: 0 }]} unit="kg" onFill={onFill} />)
    expect([...container.querySelectorAll('.wq-chip')].map(c => c.textContent)).toEqual(['190 × 8', '290 × 8', 'D170 × 8'])
    act(() => container.querySelector('.wq-fill').click())
    expect(onFill).toHaveBeenCalled()
  })
  it('hides Fill when today already matches', () => {
    mount(<LastTimeChips last={{ sets: [{ w: 90, r: 8 }] }} sets={[{ w: 90, r: 8 }]} unit="kg" onFill={() => {}} />)
    expect(container.querySelector('.wq-fill')).toBeNull()
  })
})

describe('AnchorMenu', () => {
  it('opens by its anchor, runs an item and closes', () => {
    const del = vi.fn()
    mount(<AnchorMenu />)
    const anchor = document.createElement('button'); document.body.appendChild(anchor)
    act(() => openAnchorMenu(anchor, [{ icon: 'sunrise', label: 'Mark as warm-up', onClick: () => {} }, false, { icon: 'trash', label: 'Delete set', danger: true, onClick: del }], 'Set 1'))
    const items = [...document.querySelectorAll('.wq-menu [role=menuitem]')]
    expect(items.map(b => b.textContent)).toEqual(['Mark as warm-up', 'Delete set'])
    act(() => items[1].click())
    expect(del).toHaveBeenCalled()
    expect(document.querySelector('.wq-menu')).toBeNull()
    anchor.remove()
  })
  it('closes on Escape', () => {
    mount(<AnchorMenu />)
    const anchor = document.createElement('button'); document.body.appendChild(anchor)
    act(() => openAnchorMenu(anchor, [{ icon: 'trash', label: 'Delete set', onClick: () => {} }], 'Set 1'))
    act(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })))
    expect(document.querySelector('.wq-menu')).toBeNull()
    anchor.remove()
  })
})

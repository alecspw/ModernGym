// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { builtinById } from '../lib/exercises.ts'
import { figureSpecFor } from '../lib/figure3d/spec.js'
import { useUI, readExView } from '../store/useUI.js'
import { useStore } from '../store/useStore.js'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

// three.js needs WebGL: the scene module is replaced by a recorder.
const fig = { setActive: vi.fn(), setPlates: vi.fn(() => 1), dispose: vi.fn() }
const createFigure = vi.fn(() => fig)
vi.mock('../lib/figure3d/scene.js', () => ({ createFigure: (...a) => createFigure(...a) }))
vi.mock('./Media.jsx', () => ({ default: () => <div data-testid="media" /> }))

import ExerciseViews from './ExerciseViews.jsx'

let container, root
beforeAll(() => import('../lib/body-paths.js'))
beforeEach(() => {
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container)
  useUI.setState({ exView: '3d' }); createFigure.mockClear(); fig.setActive.mockClear(); fig.setPlates.mockClear(); fig.dispose.mockClear()
})
afterEach(() => { act(() => root.unmount()); container.remove(); useStore.setState(s => ({ S: { ...s.S, active: null, modules: undefined } })) })

const mount = async ex => { await act(async () => { root.render(<ExerciseViews ex={ex} />) }); await act(async () => { await new Promise(r => setTimeout(r, 30)) }) }
const bench = () => builtinById('0025')

describe('figure3d spec', () => {
  it('gives a pattern for a catalogue exercise and null for an unknown id', async () => {
    expect((await figureSpecFor('0025')).pattern).toBe('bench_press')
    expect(await figureSpecFor('my-own-1')).toBeNull()
  })
})

describe('ExerciseViews', () => {
  it('remembers the chosen tab per device', async () => {
    localStorage.removeItem('gym_ex_view')
    useUI.getState().setExView('muscles')
    expect(localStorage.getItem('gym_ex_view')).toBe('muscles')
    useUI.getState().setExView('3d')
    expect(localStorage.getItem('gym_ex_view')).toBe('3d')
    expect(readExView()).toBe('3d')
  })

  it('opens on Demo by default, and a stored legacy move reads as 3D', async () => {
    localStorage.removeItem('gym_ex_view')
    expect(readExView()).toBe('demo')
    localStorage.setItem('gym_ex_view', 'move')
    expect(readExView()).toBe('3d')
    localStorage.setItem('gym_ex_view', 'junk')
    expect(readExView()).toBe('demo')
    useUI.setState({ exView: 'demo' })
    await mount(bench())
    expect([...container.querySelectorAll('.seg button')].map(b => b.textContent)).toEqual(['Demo', '3D', 'Muscles'])
    expect(container.querySelector('[aria-pressed="true"]').textContent).toBe('Demo')
    expect(container.querySelector('[data-testid="media"]')).toBeTruthy()
  })

  it('shows 3D when chosen and mounts the figure once', async () => {
    await mount(bench())
    expect(container.querySelector('[aria-pressed="true"]').textContent).toBe('3D')
    expect(createFigure).toHaveBeenCalledTimes(1)
    expect(createFigure.mock.calls[0][1].pattern).toBe('bench_press')
    expect(fig.setActive).toHaveBeenLastCalledWith(true)
  })

  it('pauses the figure while the app is hidden and resumes when visible', async () => {
    await mount(bench())
    const hidden = v => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => v }); document.dispatchEvent(new Event('visibilitychange')) }
    act(() => hidden(true))
    expect(fig.setActive).toHaveBeenLastCalledWith(false)
    act(() => hidden(false))
    expect(fig.setActive).toHaveBeenLastCalledWith(true)
  })

  it('switches to Muscles without remounting the figure, and back', async () => {
    await mount(bench())
    const [, move, muscles] = container.querySelectorAll('.seg button')
    await act(async () => { muscles.click() })
    expect(useUI.getState().exView).toBe('muscles')
    expect(fig.setActive).toHaveBeenLastCalledWith(false)
    expect(fig.dispose).not.toHaveBeenCalled()
    await act(async () => { move.click() })
    expect(fig.setActive).toHaveBeenLastCalledWith(true)
    expect(createFigure).toHaveBeenCalledTimes(1)
  })

  it('shades target and supporting muscles and turns front to back', async () => {
    await mount(bench())
    await act(async () => { container.querySelectorAll('.seg button')[2].click() })
    await vi.waitFor(() => expect(container.querySelectorAll('.bm-v').length).toBe(2))
    expect(container.querySelector('.bm-m.l4')).toBeTruthy()
    expect(container.querySelector('.bm-m.l2')).toBeTruthy()
    const card = container.querySelector('.fig-card')
    const turn = container.querySelector('.fig-turn')
    expect(card.dataset.side).toBe('front')
    expect(turn.getAttribute('aria-label')).toBe('Turn to the back')
    await act(async () => { turn.click() })
    expect(card.dataset.side).toBe('back')
    expect(turn.getAttribute('aria-label')).toBe('Turn to the front')
    await act(async () => { turn.click() })
    expect(card.dataset.side).toBe('front')
  })

  it('your own exercise with no media is Muscles only, without a switch', async () => {
    await mount({ id: 'mine-1', n: 'My lift', custom: true })
    expect(container.querySelector('.seg')).toBeNull()
    expect(container.querySelector('[data-testid="media"]')).toBeNull()
    expect(container.querySelector('.fig-card')).toBeTruthy()
    expect(createFigure).not.toHaveBeenCalled()
  })

  it('your own exercise with a link keeps Demo | Muscles, no 3D', async () => {
    await mount({ id: 'mine-2', n: 'My row', custom: true, url: 'https://example.com/row' })
    expect([...container.querySelectorAll('.seg button')].map(b => b.textContent)).toEqual(['Demo', 'Muscles'])
    expect(createFigure).not.toHaveBeenCalled()
  })

  it('loads the bar with the next undone set of the live workout', async () => {
    const live = { id: '0025', sets: [{ w: 60, r: 5, done: true }, { w: 100, r: 5 }] }
    useStore.setState(s => ({ S: { ...s.S, unit: 'kg', active: { entries: [live] } } }))
    await mount(bench())
    const call = fig.setPlates.mock.calls.at(-1)[0]
    expect(call.reduce((a, b) => a + b, 0)).toBe(40) // (100 - 20 kg bar) / 2
    expect(container.querySelector('.fig3d [role="img"]').getAttribute('aria-label')).toContain('Bar loaded with')
    expect(createFigure).toHaveBeenCalledTimes(1)
    useStore.setState(s => ({ S: { ...s.S, modules: { plates: false } } }))
    await act(async () => { await new Promise(r => setTimeout(r, 10)) })
    expect(fig.setPlates).toHaveBeenLastCalledWith(null)
  })

  it('keeps the decorative plates without a live workout', async () => {
    await mount(bench())
    expect(fig.setPlates).toHaveBeenLastCalledWith(null)
  })

  it('releases the figure on unmount', async () => {
    await mount(bench())
    act(() => root.unmount())
    expect(fig.dispose).toHaveBeenCalledTimes(1)
    root = createRoot(container)
  })

  it('falls back to the picture when the figure cannot start', async () => {
    createFigure.mockImplementationOnce(() => { throw new Error('no webgl') })
    await mount(bench())
    await vi.waitFor(() => expect([...container.querySelectorAll('.seg button')].map(b => b.textContent)).toEqual(['Demo', 'Muscles']))
  })
})

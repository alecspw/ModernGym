// @vitest-environment happy-dom
// The long-press preview: the card, the item's own actions, and the ways out.
import { act } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const mocks = vi.hoisted(() => {
  const state = { S: { workouts: [{ d: '2026-12-10', routineIds: ['r1'], entries: [] }], routines: [], favEx: [] } }
  state.snapshot = () => ({ S: state.S, update: mut => { const next = structuredClone(state.S); mut(next); state.S = next } })
  return state
})
vi.mock('../store/useStore.js', () => {
  const useStore = sel => sel ? sel(mocks.snapshot()) : mocks.snapshot()
  useStore.getState = mocks.snapshot
  return { useStore }
})
// The real sheet stack and its host (Modals.jsx), which mounts the preview as a bare sheet.
vi.mock('../lib/haptics.js', () => ({ haptic: vi.fn(), setHaptics: vi.fn() }))
vi.mock('../sheets.jsx', async () => {
  const React = await import('react')
  const { useStore } = await import('../store/useStore.js')
  const { useUI } = await import('../store/useUI.js')
  const i18n = await import('../lib/i18n.js')
  const fmt = await import('../lib/format.ts')
  const hist = await import('../lib/history.ts')
  const exu = await import('../lib/ex-unit.js')
  const exs = await import('../lib/exercises.ts')
  const fav = await import('../lib/favourites.js')
  return { kit: () => ({ ...fav, bestSetFor: () => null, MUSCLE_NAME: {}, glyphOf: () => 'dumbbell', speedUnitOf: () => 'kmh', nav: vi.fn(),
    Thumb: () => null, isCustomEx: exs.isCustomEx, exOr: exs.exOr, setLabel: hist.setLabel, exLine: hist.exLine, viewTarget: exu.viewTarget, exUnitOf: exu.exUnitOf,
    haptic: vi.fn(), Icon: () => null, useStore, useUI, t: i18n.t, exerciseNameFor: i18n.exerciseNameFor, exerciseNameClass: i18n.exerciseNameClass,
    exerciseNameText: fmt.exerciseNameText, fmtDaysAgo: fmt.fmtDaysAgo, useEffect: React.useEffect, useRef: React.useRef, useState: React.useState,
    addToRoutineSheet: vi.fn(), exerciseDetailSheet: vi.fn(), duplicateExercise: vi.fn(), startFlow: vi.fn(), shareRoutineSheet: vi.fn() }) }
})
const { kit } = await import('../sheets.jsx')
const { createRoot } = await import('react-dom/client')
const { default: Modals } = await import('./Modals.jsx')
const CP = await import('./ContextPreview.jsx')
CP.takeKit(kit())
const { openRoutinePreview, openExercisePreview, openWorkoutExercisePreview } = CP
const host = document.createElement('div')
document.body.appendChild(host)
const root = createRoot(host)
act(() => root.render(<Modals />))
const del = vi.fn()

const dialog = () => document.querySelector('[role="dialog"]')
const labels = () => [...document.querySelectorAll('.cxp-act')].map(b => b.textContent)
const routine = { id: 'r1', name: 'Push day', emoji: '', ex: [{ id: 'barbell-bench-press', sets: 3, reps: 8 }] }

afterEach(async () => { const { useUI } = await import('../store/useUI.js'); act(() => useUI.getState().closeAll()) })

describe('ContextPreview', () => {
  it('lifts a routine with its exercises, last time and the routine actions', () => {
    const edit = vi.fn(), duplicate = vi.fn()
    act(() => { openRoutinePreview(routine, { edit, duplicate, remove: del }) })
    expect(dialog().getAttribute('aria-label')).toBe('Push day')
    expect(dialog().getAttribute('aria-modal')).toBe('true')
    expect(document.querySelector('.cxp-list li')).toBeTruthy()
    expect(document.querySelector('.cxp-sub').textContent).toMatch(/Last time/)
    expect(labels()).toEqual(['Start', 'Edit', 'Duplicate', 'Share', 'Delete'])
    expect(document.activeElement.textContent).toBe('Start')
  })

  it('runs an action after it closes, and Delete goes through the undo', async () => {
    vi.useFakeTimers()
    act(() => { openRoutinePreview(routine, { remove: del }) })
    act(() => { [...document.querySelectorAll('.cxp-act')].find(b => b.textContent === 'Delete').click() })
    await act(async () => { vi.runAllTimers() })
    expect(del).toHaveBeenCalled()
    expect(dialog()).toBeNull()
    vi.useRealTimers()
  })

  it('closes on Escape and on a tap outside', async () => {
    vi.useFakeTimers()
    act(() => { openRoutinePreview(routine, {}) })
    act(() => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })) })
    await act(async () => { vi.runAllTimers() })
    expect(dialog()).toBeNull()
    act(() => { openRoutinePreview(routine, {}) })
    act(() => { document.querySelector('.cxp-scrim').click() })
    await act(async () => { vi.runAllTimers() })
    expect(dialog()).toBeNull()
    vi.useRealTimers()
  })

  it('shows an exercise with its menu and toggles the favourite', async () => {
    vi.useFakeTimers()
    const ex = { id: 'x1', n: 'Test lift', tg: 'pectorals', eq: 'barbell', bp: 'chest' }
    act(() => { openExercisePreview(ex) })
    expect(labels()).toEqual(['Add to my plan', 'Add to favourites', 'Details', 'Make a custom copy'])
    act(() => { [...document.querySelectorAll('.cxp-act')][1].click() })
    await act(async () => { vi.runAllTimers() })
    expect(mocks.S.favEx).toContain('x1')
    vi.useRealTimers()
  })

  it('keeps the motion to transform and opacity, and stops it for reduced motion', async () => {
    const { readFileSync } = await import('node:fs')
    const css = readFileSync(process.cwd() + '/src/components/ContextPreview.css', 'utf8')
    expect(css).toMatch(/prefers-reduced-motion:reduce/)
    for (const m of css.matchAll(/transition:([^;}]+)/g)) expect(m[1]).toMatch(/^(none|transform )/)
  })

  it('holds a workout exercise: "Create superset with…" opens in place into the others, one tap pairs', async () => {
    vi.useFakeTimers()
    const pick = vi.fn(), remove = vi.fn()
    act(() => { openWorkoutExercisePreview({ id: 'barbell-bench-press', n: 'Bench Press' }, { sub: '1/3 sets', actions: [
      { icon: 'link', label: 'Create superset with…', items: [{ label: 'Dumbbell Fly', onClick: pick }, { label: 'Cable Crossover', onClick: vi.fn() }] },
      { icon: 'trash', label: 'Remove from workout', danger: true, onClick: remove },
    ] }) })
    expect(document.querySelector('.cxp-sub').textContent).toBe('1/3 sets')
    expect(labels()).toEqual(['Create superset with…', 'Remove from workout'])
    const head = document.querySelector('[aria-expanded]')
    expect(head.getAttribute('aria-expanded')).toBe('false')
    act(() => { head.click() })
    expect(head.getAttribute('aria-expanded')).toBe('true')
    expect(labels()).toEqual(['Create superset with…', 'Dumbbell Fly', 'Cable Crossover', 'Remove from workout'])
    act(() => { [...document.querySelectorAll('.cxp-subact')][0].click() })
    await act(async () => { vi.runAllTimers() })
    expect(pick).toHaveBeenCalledTimes(1)
    expect(remove).not.toHaveBeenCalled()
    expect(dialog()).toBeNull()
    vi.useRealTimers()
  })
})

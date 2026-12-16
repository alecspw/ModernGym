// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it } from 'vitest'
import HoldRecords, { holdList } from './HoldRecords.jsx'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
const mk = (id, sec, w = 0) => ({ id: 'w' + id + sec, entries: [{ id, sets: [{ sec, w, done: true }] }] })

describe('HoldRecords', () => {
  it('hides without holds', () => {
    const host = document.createElement('div'); act(() => createRoot(host).render(<HoldRecords S={{ unit: 'kg', workouts: [] }} />))
    expect(host.innerHTML).toBe('')
  })
  it('keeps the best per exercise, at most 8', () => {
    const ids = Array.from({ length: 10 }, (_, i) => 'x' + i)
    const S = { unit: 'kg', workouts: [mk('x0', 30), mk('x0', 60), ...ids.slice(1).map((id, i) => mk(id, 10 + i))] }
    const l = holdList(S)
    expect(l.length).toBe(8)
    expect(l[0].best.sec).toBe(60)
  })
})

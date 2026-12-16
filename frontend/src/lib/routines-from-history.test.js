import { describe, it, expect } from 'vitest'
import { routinesFromHistory, addRoutinesFromHistory } from './routines-from-history.js'

const set = (w, r, extra) => ({ w, r, done: true, ...extra })
const wk = (d, name, entries) => ({ id: d, d, start: Date.parse(d), name, entries })

describe('routinesFromHistory', () => {
  const ws = [
    wk('2026-01-01', 'Push', [{ id: 'bench', sets: [set(60, 10, { phase: 'warmup' }), set(80, 6), set(80, 8)] }]),
    wk('2026-01-08', 'Push', [{ id: 'row', sets: [set(1, 1)] }, { id: 'bench', sets: [set(80, 8), set(80, 8), set(80, 10)] }, { id: 'run', sets: [{ sec: 600 }] }]),
    wk('2026-01-15', 'Push', [{ id: 'bench', sets: [set(85, 8), set(85, 8), set(85, 8)] }, { id: 'run', sets: [{ sec: 1200 }] }]),
    wk('2026-01-16', 'Imported', [{ id: 'x', sets: [set(1, 1)] }]),
  ]
  it('groups by title, uses latest order, work sets, median sets, rep range', () => {
    const [r, ...rest] = routinesFromHistory(ws, [{ name: 'push' }])
    expect(rest).toEqual([])
    expect(r.exists).toBe(true)
    expect(r.ex.map(e => e.id)).toEqual(['bench', 'run'])
    expect(r.ex[0]).toEqual({ id: 'bench', sets: 3, reps: 10, repsMin: 6 })
    expect(r.ex[1]).toEqual({ id: 'run', sets: 1, sec: 900 })
  })
  it('replaces by name and adds new', () => {
    const S = { routines: [{ id: 'a', name: 'Push', ex: [] }] }
    addRoutinesFromHistory(S, [{ name: 'push', ex: [{ id: 'bench', sets: 3 }] }, { name: 'Pull', ex: [{ id: 'row', sets: 3 }] }])
    expect(S.routines.map(r => [r.id, r.ex.length])).toEqual([['a', 1], [expect.any(String), 1]])
  })
})

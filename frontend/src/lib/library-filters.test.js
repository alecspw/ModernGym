import { describe, it, expect } from 'vitest'
import { byMuscles, byShow, countBy, showContext } from './library-filters.ts'

const L = [
  { id: 'a', tg: 'lats', eq: 'cable' },
  { id: 'b', tg: 'lats', eq: 'barbell' },
  { id: 'c', tg: 'glutes', eq: 'barbell' },
  { id: 'u1', tg: 'biceps', eq: 'dumbbell' },
]

describe('library filters', () => {
  it('counts a key across the list', () => {
    expect(countBy(L, e => e.eq)).toEqual({ cable: 1, barbell: 2, dumbbell: 1 })
  })

  it('offers the muscles present, most first, and narrows to the picks', () => {
    const r = byMuscles(L, ['glutes'])
    expect(r.opts).toEqual(['lats', 'biceps', 'glutes'])
    expect(r.list.map(e => e.id)).toEqual(['c'])
  })

  it('drops a muscle pick the list no longer has, never a dead end', () => {
    const r = byMuscles(L.slice(0, 2), ['glutes'])
    expect(r.on).toEqual([])
    expect(r.list).toHaveLength(2)
  })

  it('quick picks keep favourites, your own and done exercises, any of them', () => {
    const ctx = showContext({ favEx: ['a'], customEx: [{ id: 'u1' }], workouts: [{ entries: [{ id: 'c' }] }] })
    expect(byShow(L, ['favourites'], ctx).list.map(e => e.id)).toEqual(['a'])
    expect(byShow(L, ['mine', 'done'], ctx).list.map(e => e.id)).toEqual(['c', 'u1'])
    expect(byShow(L, [], ctx).list).toHaveLength(4)
  })

  it('offers only quick picks that have exercises', () => {
    const ctx = showContext({ favEx: [], customEx: undefined, workouts: [{ entries: [{ id: 'b' }] }] })
    expect(byShow(L, ['favourites'], ctx)).toMatchObject({ opts: ['done'], on: [] })
  })
})

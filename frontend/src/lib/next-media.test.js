// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'
import { nextToWarm, warmExercise, startNextMediaWarm } from './next-media.js'

const E = (id, ...done) => ({ id, sets: done.map(d => ({ done: d })) })

describe('nextToWarm', () => {
  it('names the current exercise, and the next only when the last set is near', () => {
    expect(nextToWarm({ entries: [E('a', true, false, false), E('b', false)] })).toEqual(['a'])
    expect(nextToWarm({ entries: [E('a', true, true, false), E('b', false), E('c', false)] })).toEqual(['a', 'b'])
    expect(nextToWarm({ entries: [E('a', true, true), E('b', false, false)] })).toEqual(['b'])
  })
  it('nothing when finished or without a session', () => {
    expect(nextToWarm({ entries: [E('a', true)] })).toEqual([])
    expect(nextToWarm(null)).toEqual([])
  })
})

describe('warmExercise', () => {
  it('prefetches the urls and warms the figure', () => {
    const prefetch = vi.fn(async () => ({})), figure = vi.fn()
    warmExercise({}, 'a', { prefetch, urlsFor: () => ['/x.mp4'], figure })
    expect(prefetch).toHaveBeenCalledWith(['/x.mp4'])
    expect(figure).toHaveBeenCalledWith('a')
  })
  it('does nothing with workout media off', () => {
    const prefetch = vi.fn(), figure = vi.fn()
    warmExercise({ gifSize: 'off' }, 'a', { prefetch, urlsFor: () => ['/x'], figure })
    expect(prefetch).not.toHaveBeenCalled(); expect(figure).not.toHaveBeenCalled()
  })
})

describe('startNextMediaWarm', () => {
  it('warms each id once as sets are ticked', async () => {
    vi.useFakeTimers()
    let S = { active: { entries: [E('a', false, false), E('b', false)] } }
    const subs = []
    const store = { getState: () => ({ S }), subscribe: f => { subs.push(f); return () => {} } }
    const prefetch = vi.fn(async () => ({}))
    startNextMediaWarm(store, { prefetch, urlsFor: (_, ) => ['/u'], figure: () => {} })
    S = { active: { entries: [E('a', true, false), E('b', false)] } }
    subs.forEach(f => f())
    S = { active: { entries: [E('a', true, true), E('b', false)] } }
    subs.forEach(f => f())
    await vi.runAllTimersAsync()
    expect(prefetch).toHaveBeenCalledTimes(2) // a, then b
    vi.useRealTimers()
  })
})

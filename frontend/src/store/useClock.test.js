// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest'
const m = vi.hoisted(() => ({ tone: vi.fn(), say: vi.fn(), sched: vi.fn(), cancel: vi.fn() }))
vi.mock('./useStore.js', () => ({ useStore: { getState: () => ({ S: {} }) } }))
vi.mock('../lib/cue-tone.js', () => ({ cueTone: m.tone, sayCount: m.say }))
vi.mock('../lib/sound.js', () => ({ badgeBuzz: vi.fn(), vibrate: vi.fn() }))
vi.mock('../lib/clock-alert.js', () => ({ scheduleClockEnd: m.sched, cancelClockEnd: m.cancel }))
import { useClock, CLOCK_KEY } from './useClock.js'

describe('useClock', () => {
  beforeEach(() => { useClock.getState().swReset(); useClock.getState().tmSet(10); vi.clearAllMocks() })
  it('persists under gym_clock_v1 and runs the stopwatch', () => {
    useClock.getState().swStart()
    expect(JSON.parse(localStorage.getItem(CLOCK_KEY)).sw.at).toBeTypeOf('number')
  })
  it('books the end, cues down to zero and finishes', () => {
    useClock.getState().tmStart()
    expect(m.sched).toHaveBeenCalled()
    const at = useClock.getState().tm.at
    useClock.getState().tick(at - 3500)
    useClock.getState().tick(at)
    expect(m.say.mock.calls.map(c => c[0])).toEqual(['5', 3, 2, 1, 'Time'])
    expect(useClock.getState().done).toBe(true)
    expect(useClock.getState().tm.at).toBe(null)
  })
  it('cancels the notification on pause and reset', () => {
    useClock.getState().tmStart(); useClock.getState().tmPause(); useClock.getState().tmReset()
    expect(m.cancel).toHaveBeenCalledTimes(2)
  })
})

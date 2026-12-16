import { describe, expect, it } from 'vitest'
import { swNew, swStart, swPause, swLap, swElapsed, lapRows, tmSet, tmStart, tmPause, tmLeft, tmAdd, fmtClock } from './stopwatch'

describe('stopwatch', () => {
  it('runs, laps, pauses and keeps the time', () => {
    let s = swStart(swNew(), 1000)
    s = swLap(s, 4000)
    s = swLap(s, 10000)
    expect(lapRows(s)).toEqual([{ n: 2, total: 9000, split: 6000 }, { n: 1, total: 3000, split: 3000 }])
    s = swPause(s, 12000)
    expect(swElapsed(s, 99999)).toBe(11000)
  })
  it('counts down, pauses and adds time', () => {
    let m = tmStart(tmSet(60), 0)
    expect(tmLeft(m, 20000)).toBe(40000)
    m = tmPause(m, 20000)
    expect(tmLeft(m, 90000)).toBe(40000)
    m = tmAdd(tmStart(m, 100000), 30000, 100000)
    expect(tmLeft(m, 100000)).toBe(70000)
    expect(tmLeft(m, 999999)).toBe(0)
  })
  it('formats', () => {
    expect(fmtClock(65300, true)).toBe('1:05.3')
    expect(fmtClock(3725000)).toBe('1:02:05')
  })
})

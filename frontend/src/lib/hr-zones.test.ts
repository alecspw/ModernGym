import { describe, expect, it } from 'vitest'
import { zoneSeconds, addZoneSample, zoneSecondsOf } from './hr-zones.ts'

const NOW = Date.UTC(2026, 5, 1)
const S = { birthYear: 1996 } // 30 y: max 187; z1 94, z2 112.2, z3 130.9, z4 149.6, z5 168.3
const s = (sec: number) => 1_000_000 + sec * 1000

describe('zoneSeconds', () => {
  it('holds each sample until the next', () => {
    const z = zoneSeconds([[s(0), 100], [s(60), 120], [s(90), 140], [s(100), 175], [s(130), 100]], S, NOW)
    expect(z).toEqual([60, 30, 10, 0, 30])
  })
  it('caps a gap and skips below zone 1', () => {
    expect(zoneSeconds([[s(0), 150], [s(3600), 60]], S, NOW)).toEqual([0, 0, 0, 60, 0])
    expect(zoneSeconds([[s(0), 60], [s(60), 60]], S, NOW)).toEqual([0, 0, 0, 0, 0])
  })
  it('is zero without a birth year, samples or enough of them', () => {
    expect(zoneSeconds([[s(0), 150], [s(60), 150]], {}, NOW)).toEqual([0, 0, 0, 0, 0])
    expect(zoneSeconds([], S, NOW)).toEqual([0, 0, 0, 0, 0])
    expect(zoneSeconds([[s(0), 150]], S, NOW)).toEqual([0, 0, 0, 0, 0])
    expect(zoneSeconds(null, S, NOW)).toEqual([0, 0, 0, 0, 0])
  })
  it('accepts {t,bpm} samples and unsorted input', () => {
    expect(zoneSeconds([{ t: s(30), bpm: 100 }, { t: s(0), bpm: 100 }, { t: s(45), bpm: 100 }], S, NOW)).toEqual([45, 0, 0, 0, 0])
  })
})

describe('addZoneSample', () => {
  it('adds up to what zoneSeconds says over the same readings', () => {
    const list: [number, number][] = [[s(0), 100], [s(60), 120], [s(90), 140], [s(100), 175], [s(130), 100]]
    let acc: any = null
    for (const [t, bpm] of list) acc = addZoneSample(acc, t, bpm, S, NOW)
    expect(zoneSecondsOf(acc)).toEqual(zoneSeconds(list, S, NOW))
  })
  it('caps a gap, ignores a reading that is not newer or not a number, and survives a JSON round trip', () => {
    let acc: any = addZoneSample(null, s(0), 150, S, NOW)
    acc = JSON.parse(JSON.stringify(addZoneSample(acc, s(3600), 150, S, NOW)))
    expect(zoneSecondsOf(acc)).toEqual([0, 0, 0, 60, 0])
    expect(addZoneSample(acc, s(10), 150, S, NOW)).toEqual(acc)
    expect(addZoneSample(acc, s(4000), NaN, S, NOW)).toEqual(acc)
  })
  it('is empty without a birth year, and for nothing', () => {
    let acc: any = addZoneSample(null, s(0), 150, {}, NOW)
    acc = addZoneSample(acc, s(60), 150, {}, NOW)
    expect(zoneSecondsOf(acc)).toEqual([0, 0, 0, 0, 0])
    expect(zoneSecondsOf(undefined)).toEqual([0, 0, 0, 0, 0])
  })
})

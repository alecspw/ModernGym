// Seconds in each heart-rate zone (1 to 5, lib/live-tiles.js hrZone: 50..100% of 208 - 0.7 x age).
// Each [ms, bpm] sample holds until the next one, capped so a gap in the data is not a zone.
import { cleanSamples } from './heart-rate.js'
import { hrZone } from './live-tiles.js'

type Any = any // eslint-disable-line @typescript-eslint/no-explicit-any
/** The longest a sample stands for. */
export const ZONE_GAP_MS = 60_000

/**
 * One more live reading into running zone milliseconds `acc` ({ ms: [5], last: [t, bpm] | null }): the
 * reading before it holds until this one (capped at ZONE_GAP_MS), as zoneSeconds does over a list.
 * Pure and plain data, so a run keeps it across a reload. Returns a new object.
 */
export function addZoneSample(acc: Any, t: number, bpm: number, S: Any, now = Date.now()): { ms: number[]; last: [number, number] | null } {
  const ms = Array.isArray(acc?.ms) && acc.ms.length === 5 ? [...acc.ms] : [0, 0, 0, 0, 0]
  const last = Array.isArray(acc?.last) ? acc.last as [number, number] : null
  if (!(bpm > 0) || !Number.isFinite(t)) return { ms, last }
  if (last && t > last[0]) {
    const z = hrZone(last[1], S, now)
    if (z) ms[z - 1]! += Math.min(t - last[0], ZONE_GAP_MS)
  }
  return { ms, last: last && t <= last[0] ? last : [t, bpm] }
}

/** [s1..s5] whole seconds of an addZoneSample total. */
export const zoneSecondsOf = (acc: Any): number[] => (Array.isArray(acc?.ms) && acc.ms.length === 5 ? acc.ms.map((v: number) => Math.round(v / 1000)) : [0, 0, 0, 0, 0])

/** [s1..s5] whole seconds per zone; all zero without a known birth year or samples. */
export function zoneSeconds(samples: Any, S: Any, now = Date.now()): number[] {
  const ms = [0, 0, 0, 0, 0]
  const pts = cleanSamples(samples) as [number, number][]
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i]!, b = pts[i + 1]!, z = hrZone(a[1], S, now)
    if (z) ms[z - 1]! += Math.min(b[0] - a[0], ZONE_GAP_MS)
  }
  return ms.map(v => Math.round(v / 1000))
}

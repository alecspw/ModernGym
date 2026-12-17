// One-tap starting points for the equipment lists (Settings > Equipment): plate sets and dumbbell
// racks, per unit. A preset only writes the same stamped lists lib/plates.ts and lib/dumbbells.ts
// already keep, so everything after it (editing a count, removing a bell) works as before.

import { inventoryFor, ownsPlates } from './plates.ts'
import { dumbbellsOf } from './dumbbells.ts'
import type { Millis, State, WeightUnit } from '../types/model.ts'

type PresetState = Partial<State> | null | undefined

export interface PlatePreset { id: string; name: string; pairs: Record<number, number> }
export interface DumbbellPreset { id: string; name: string; weights: number[] }

const unitOf = (S: PresetState | { unit?: unknown }): WeightUnit => (S?.unit === 'lb' ? 'lb' : 'kg')
const each = (sizes: number[], n: number): Record<number, number> => Object.fromEntries(sizes.map(w => [w, n]))
const range = (from: number, to: number, step: number): number[] => {
  const out: number[] = []
  for (let w = from; w <= to + 1e-9; w += step) out.push(Math.round(w * 1000) / 1000)
  return out
}

/** Plate sets, pairs per size. Names are English source strings for t(). */
export const PLATE_PRESETS: Record<WeightUnit, PlatePreset[]> = {
  kg: [
    { id: 'standard', name: 'Commercial gym', pairs: each([25, 20, 15, 10, 5, 2.5, 1.25], 6) },
    { id: 'home', name: 'Home set', pairs: { 20: 2, 10: 2, 5: 2, 2.5: 2, 1.25: 2 } },
    { id: 'bumper', name: 'Bumper plates', pairs: { ...each([25, 20, 15, 10, 5], 3), ...each([2.5, 1.25], 2) } },
  ],
  lb: [
    { id: 'standard', name: 'Commercial gym', pairs: each([45, 35, 25, 10, 5, 2.5], 6) },
    { id: 'home', name: 'Home set', pairs: { 45: 2, 25: 2, 10: 2, 5: 2, 2.5: 2 } },
    { id: 'bumper', name: 'Bumper plates', pairs: { ...each([45, 35, 25, 15, 10], 3), ...each([5, 2.5], 2) } },
  ],
}

/** Dumbbell racks, single bells lightest first. */
export const DUMBBELL_PRESETS: Record<WeightUnit, DumbbellPreset[]> = {
  kg: [
    { id: 'gym', name: 'Commercial gym', weights: range(2.5, 50, 2.5) },
    { id: 'adjustable', name: 'Adjustable pair', weights: range(2, 24, 2) },
    { id: 'home', name: 'Home pair', weights: [2, 4, 6, 8, 10, 12] },
  ],
  lb: [
    { id: 'gym', name: 'Commercial gym', weights: range(5, 100, 5) },
    { id: 'adjustable', name: 'Adjustable pair', weights: range(5, 52.5, 2.5) },
    { id: 'home', name: 'Home pair', weights: [5, 10, 15, 20, 25, 30] },
  ],
}

export const platePresetsFor = (S: PresetState): PlatePreset[] => PLATE_PRESETS[unitOf(S)]
export const dumbbellPresetsFor = (S: PresetState): DumbbellPreset[] => DUMBBELL_PRESETS[unitOf(S)]

/** S.plates with the profile's unit set to the preset, stamped. Other units are kept. */
export function withPlatePreset(S: PresetState, id: string, now: Millis = Date.now()): NonNullable<State['plates']> {
  const unit = unitOf(S)
  const p = PLATE_PRESETS[unit].find(x => x.id === id)
  if (!p) return { ...(S?.plates || {}) } as NonNullable<State['plates']>
  return { ...(S?.plates || {}), [unit]: { ...p.pairs, _ts: now } } as NonNullable<State['plates']>
}

/** The id of the plate preset the profile's list matches exactly, or null. A profile with no list of its own is on 'standard'. */
export function activePlatePreset(S: PresetState): string | null {
  if (!ownsPlates(S)) return 'standard'
  const inv = inventoryFor(S)
  for (const p of PLATE_PRESETS[unitOf(S)]) {
    const sizes = Object.entries(p.pairs).filter(([, n]) => n > 0)
    if (sizes.length === inv.length && sizes.every(([w, n]) => inv.some(x => x.w === Number(w) && x.n === n))) return p.id
  }
  return null
}

/** The weights of a dumbbell preset for the profile's unit ([] when the id is unknown). */
export const dumbbellPresetWeights = (S: PresetState, id: string): number[] =>
  [...(DUMBBELL_PRESETS[unitOf(S)].find(x => x.id === id)?.weights || [])]

/** The id of the dumbbell preset the profile's list matches exactly, or null. */
export function activeDumbbellPreset(S: PresetState): string | null {
  const own = dumbbellsOf(S)
  if (!own.length) return null
  const hit = DUMBBELL_PRESETS[unitOf(S)].find(p => p.weights.length === own.length && p.weights.every((w, i) => w === own[i]))
  return hit ? hit.id : null
}

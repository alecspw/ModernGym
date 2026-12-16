// A machine's settings per exercise, per gym: seat height, pin, handle and a free note. Kept as
// S.machineSettings[exId] = { seat, pin, handle, note, _ts }, a gym list like stackWeights
// (gym-inventory.ts INV_KEYS, gym-marker.ts MARKED), so each gym remembers its own machines.
import type { State } from '../types/model.ts'

export const MACHINE_FIELDS = ['seat', 'pin', 'handle', 'note'] as const
export type MachineField = typeof MACHINE_FIELDS[number]
export type MachineSettings = Partial<Record<MachineField, string>>
const MAX = 200

const isMap = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

/** The exercise's settings at the gym in use, trimmed; only the fields that say something. */
export function machineOf(S: { machineSettings?: unknown } | null | undefined, exId: string | undefined): MachineSettings {
  const e = isMap(S?.machineSettings) ? S!.machineSettings[exId!] : null
  const out: MachineSettings = {}
  if (isMap(e)) for (const k of MACHINE_FIELDS) { const v = typeof e[k] === 'string' ? e[k].trim() : ''; if (v) out[k] = v }
  return out
}

/** S.machineSettings with this exercise's settings replaced, stamped. All empty is a stamped empty entry, so the clear wins a sync. */
export function withMachine(S: { machineSettings?: unknown } | null | undefined, exId: string, settings: MachineSettings, now: number = Date.now()): NonNullable<State['machineSettings']> {
  const e: Record<string, unknown> = { _ts: now }
  for (const k of MACHINE_FIELDS) { const v = String(settings?.[k] ?? '').trim().slice(0, MAX); if (v) e[k] = v }
  return { ...(isMap(S?.machineSettings) ? S!.machineSettings as NonNullable<State['machineSettings']> : {}), [exId]: e }
}

/** One compact line for the workout: "Seat 4 · Pin 7 · Handle B · note", or '' when there is nothing. */
export function machineLine(m: MachineSettings, label: (k: MachineField) => string): string {
  return MACHINE_FIELDS.filter(k => m[k]).map(k => (k === 'note' ? m[k] : label(k) + ' ' + m[k])).join(' · ')
}

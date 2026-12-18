// Saved schedules (upstream openGym #1388): named week layouts, "Heavy week", "Light week", and
// rotation loops, "PPL rotation", kept in a library to load in one tap instead of rebuilding the
// week by hand. One setting, S.weekTemplates, synced whole like any other (lib/sync-merge.ts).
//
//   { id, name, mode: 'week' | 'rotation', week: { 0..6: routineId[] }, sequence: routineId[] }
//
// Loading replaces the weekdays (and for a rotation, the loop) with the saved ones. A routine
// deleted since is left out; the rest of the layout still loads.
import { saveRotation, chooseRotation, chooseFixedWeek, scheduleModeOf, sequenceOf, REST } from './rotation.js'

const NAME_MAX = 40
const uid = () => 'wt' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6)

export const templatesOf = S => (Array.isArray(S?.weekTemplates) ? S.weekTemplates.filter(x => x && x.id && x.name) : [])

const weekCopy = week => Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map(d => [d, [].concat(week?.[d] || []).filter(Boolean)]))

/** The schedule as it stands, ready to save (without id or name). */
export function currentLayout(S) {
  const mode = scheduleModeOf(S)
  return { mode, week: weekCopy(S?.week), sequence: mode === 'rotation' ? [...sequenceOf(S)] : [] }
}

const sameList = (a, b) => a.length === b.length && a.every((x, i) => x === b[i])
/** True when the schedule now is exactly this template's: nothing would be lost loading another. */
export function isCurrent(S, tpl) {
  const now = currentLayout(S)
  if (now.mode !== tpl.mode) return false
  if (![0, 1, 2, 3, 4, 5, 6].every(d => sameList(now.week[d], [].concat(tpl.week?.[d] || [])))) return false
  return tpl.mode !== 'rotation' || sameList(now.sequence, tpl.sequence || [])
}
/** The saved template the schedule matches, or null when it is unsaved. */
export const currentTemplate = S => templatesOf(S).find(x => isCurrent(S, x)) || null

/** Saves the schedule as it stands under `name`; returns the new template's id. */
export function saveTemplate(s, name, id = uid()) {
  const clean = String(name || '').trim().slice(0, NAME_MAX)
  if (!clean) return null
  s.weekTemplates = [...templatesOf(s), { id, name: clean, ...currentLayout(s) }]
  return id
}

export function renameTemplate(s, id, name) {
  const clean = String(name || '').trim().slice(0, NAME_MAX)
  if (!clean) return
  s.weekTemplates = templatesOf(s).map(x => (x.id === id ? { ...x, name: clean } : x))
}

export function duplicateTemplate(s, id, name, newId = uid()) {
  const src = templatesOf(s).find(x => x.id === id)
  if (!src) return null
  s.weekTemplates = [...templatesOf(s), { ...src, id: newId, name: String(name).trim().slice(0, NAME_MAX) || src.name, week: weekCopy(src.week), sequence: [...(src.sequence || [])] }]
  return newId
}

export function deleteTemplate(s, id) {
  s.weekTemplates = templatesOf(s).filter(x => x.id !== id)
}

/** Replaces the schedule with the template's. Routines deleted since are dropped. */
export function loadTemplate(s, id) {
  const tpl = templatesOf(s).find(x => x.id === id)
  if (!tpl) return false
  // Already the schedule in use: loading it again would only start the rotation's pass over
  // (chooseRotation below), losing the sessions already done in it.
  if (isCurrent(s, tpl)) return true
  const have = new Set((s.routines || []).map(r => r.id))
  const week = weekCopy(tpl.week)
  for (const d of Object.keys(week)) week[d] = week[d].filter(x => have.has(x))
  s.week = week
  if (tpl.mode === 'rotation') {
    const seq = (tpl.sequence || []).filter(x => x === REST || have.has(x))
    if (seq.some(x => x !== REST)) saveRotation(s, seq, tpl.name)
    chooseRotation(s)
  } else {
    chooseFixedWeek(s)
  }
  return true
}

export const TEMPLATE_NAME_MAX = NAME_MAX

// Routine search (#2108): every word of the query must appear (case- and accent-insensitive) in the
// routine's name, its folder, or the names of its exercises (catalogue name, translation, aliases).
import { normalizeStr, exOr } from './exercises.ts'
import { exerciseNameSearchText } from './i18n.js'
import { exerciseAliases } from './exercise-aliases.js'

/** Searching only pays off past this many routines. */
export const ROUTINE_SEARCH_MIN = 6

const exText = e => { const x = exOr(e.id); return [exerciseNameSearchText(x), ...exerciseAliases(x)].join(' ') }

/** The routines matching `q`; all of them for a blank query. `exText` is injectable for tests. */
export function filterRoutines(routines, q, text = exText) {
  const words = normalizeStr(q).split(/\s+/).filter(Boolean)
  if (!words.length) return routines
  return routines.filter(r => {
    const hay = normalizeStr([r.name, r.folder, ...(r.ex || []).map(text)].join(' '))
    return words.every(w => hay.includes(w))
  })
}

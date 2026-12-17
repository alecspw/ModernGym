// The import summary's review step: the names in a file that did not match the library, each with
// the three closest library exercises and the ones of your own that share a word with it. Pure;
// the picks themselves go through import-choices.js, which remembers them as other names.

import { exerciseCandidates, wordsOf, keyOf } from './exercise-match.js'
import { EXIDX } from './exercises.ts'
import { exerciseAliases } from './exercise-aliases.js'
import { nameKey } from './import-choices.js'

/**
 * names: combineNames output. unmatched: the names the parse could not place (parsed.unmatchedNames).
 * remembered: Set of name keys an earlier pick already steers (those are not asked again).
 * Each: { key, name, sets, candidates: [id x3], own: [custom id x3] }, most sets first.
 */
export function reviewItems(names, unmatched, remembered, customEx) {
  const miss = new Set((unmatched || []).map(nameKey))
  const mine = (Array.isArray(customEx) ? customEx : []).filter(c => c && c.id && c.name)
  return (names || []).filter(n => n.sets > 0 && miss.has(n.key) && !remembered?.has(n.key)).map(n => {
    const w = new Set(wordsOf(n.name))
    const own = mine.map(c => ({ id: c.id, hits: wordsOf(c.name).filter(x => w.has(x)).length }))
      .filter(c => c.hits > 0).sort((a, b) => b.hits - a.hits).slice(0, 3).map(c => c.id)
    return { key: n.key, name: n.name, sets: n.sets, candidates: exerciseCandidates(n.name, 3).candidates.slice(0, 3), own }
  })
}

// How a name in the file found its exercise, for the review: 'picked' (you chose it, now or on an
// earlier import), 'new' (it becomes an exercise of your own), 'exact' (the file's name is the
// library exercise's name or one of its other names) or 'guessed' (the closest word match).
const isLibrary = id => !!id && !!EXIDX[id] && !EXIDX[id].custom
export function matchKind(n, picked = false) {
  if (picked) return 'picked'
  if (!isLibrary(n?.id)) return 'new'
  const ex = EXIDX[n.id]
  const want = keyOf(n.name)
  return [ex.n, ...exerciseAliases(ex)].some(a => keyOf(a) === want) ? 'exact' : 'guessed'
}

/**
 * The file's workouts on a day that already has one here: mergeImport leaves those days alone, so
 * the review lists them as duplicates that are skipped. Returns the sorted ISO days.
 */
export function duplicateDays(workouts, existing) {
  const have = new Set((existing || []).map(w => w?.d).filter(Boolean))
  return [...new Set((workouts || []).map(w => w?.d).filter(d => have.has(d)))].sort()
}

/** How many of the file's workouts an import would add (duplicates left out). */
export const newWorkoutCount = (workouts, existing) => {
  const dup = new Set(duplicateDays(workouts, existing))
  return (workouts || []).filter(w => w?.d && !dup.has(w.d)).length
}

// What an import can change, kept so Undo can put it back exactly.
const IMPORT_KEYS = ['workouts', 'customEx', 'bands', 'exWeights', 'exAliases', 'routines', 'activities', 'bodyweight', 'measurements']

/** A copy of what an import may touch. */
export function importSnapshot(S) {
  const snap = {}
  for (const k of IMPORT_KEYS) snap[k] = S?.[k] === undefined ? undefined : structuredClone(S[k])
  return snap
}

/** Put the state back as it was before the import (Undo). */
export function restoreImport(S, snap) {
  if (!S || !snap) return
  for (const k of IMPORT_KEYS) {
    if (snap[k] === undefined) delete S[k]
    else S[k] = structuredClone(snap[k])
  }
}

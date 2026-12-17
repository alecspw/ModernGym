// The import summary's review step: the names in a file that did not match the library, each with
// the three closest library exercises and the ones of your own that share a word with it. Pure;
// the picks themselves go through import-choices.js, which remembers them as other names.

import { exerciseCandidates, wordsOf } from './exercise-match.js'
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

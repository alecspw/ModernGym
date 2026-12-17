import { describe, expect, it } from 'vitest'
import { parseWorkoutCSV } from './import-csv.js'
import { choiceOpts, combineNames, rememberPicks } from './import-choices.js'
import { reviewItems } from './import-review.js'

// Synthetic Lyfta-shaped rows with names the catalogue does not know.
const H = 'Title,Date,Duration,Exercise,Superset id,Weight,Reps,Distance,Time,Set Type'
const row = (d, ex, w) => `Day,${d} 06:00:00,00:30:00,${ex},,${w},8,,,NORMAL_SET`
const CSV = [H,
  row('2026-03-02', 'Dumbbell Bench Press', 20), row('2026-03-02', 'Zorblax Chest Squeezer', 10),
  row('2026-03-02', 'Zorblax Chest Squeezer', 10), row('2026-03-02', 'Mystery Pull Machine', 30),
].join('\n')
const S0 = () => ({ unit: 'kg', workouts: [], customEx: [{ id: 'me1', name: 'My Pull Machine' }], exWeights: {}, exAliases: {} })

describe('the import review', () => {
  const p = parseWorkoutCSV(CSV, { unit: 'kg' })
  const names = combineNames(p.names)

  it('lists only the names that did not match, with their sets and up to 3 candidates', () => {
    const items = reviewItems(names, p.unmatchedNames, new Set(), [])
    expect(items.map(i => i.key)).toEqual(['zorblax chest squeezer', 'mystery pull machine'])
    expect(items[0].sets).toBe(2)
    for (const i of items) expect(i.candidates.length).toBeLessThanOrEqual(3)
    expect(items[0].candidates.length).toBeGreaterThan(0)
  })

  it('offers your own exercises that share a word, and skips remembered names', () => {
    const items = reviewItems(names, p.unmatchedNames, new Set(['zorblax chest squeezer']), S0().customEx)
    expect(items.map(i => i.key)).toEqual(['mystery pull machine'])
    expect(items[0].own).toEqual(['me1'])
  })

  it('applies a remembered pick on the next import of the same file', () => {
    const S = S0()
    const [first] = reviewItems(names, p.unmatchedNames, new Set(), S.customEx)
    const id = first.candidates[0]
    const picks = new Map([[first.key, { name: first.name, id }]])
    rememberPicks(S, picks)
    const again = parseWorkoutCSV(CSV, choiceOpts(S, {}))
    expect(again.names.find(n => n.key === first.key).id).toBe(id)
    expect(again.unmatchedNames.map(n => n.toLowerCase())).not.toContain(first.key)
  })
})

import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { PINNED } from '../../../../scripts/figure3d/pinned.mjs'
import { PATTERNS } from './patterns.js'
import data from './exercise-patterns.json'
import { specIn } from './spec.js'

const catalogue = id => JSON.parse(readFileSync(new URL(`../../../../catalogue/exercises/${id}.json`, import.meta.url), 'utf8'))

// The popular exercises are pinned to a movement someone checked (scripts/figure3d/pinned.mjs). They must keep
// it in the generated file, still be the exercise they were checked as, and name a movement that exists.
describe('figure3d pinned exercises', () => {
  const pins = Object.entries(PINNED)
  it('pins a fair share of the library', () => expect(pins.length).toBeGreaterThanOrEqual(150))

  it('shows every pinned exercise with its pinned movement', () => {
    const wrong = pins.filter(([id, [pattern]]) => specIn(data, id)?.pattern !== pattern).map(([id, [p, n]]) => `${id} ${n}: ${p} but ${specIn(data, id)?.pattern}`)
    expect(wrong).toEqual([])
  })

  it('pins real movements to exercises that are still what they were checked as', () => {
    const bad = pins.filter(([id, [pattern, name]]) => !PATTERNS[pattern] || catalogue(id).name !== name).map(([id, [p, n]]) => `${id} ${n} (${p})`)
    expect(bad).toEqual([])
  })
})

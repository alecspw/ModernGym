import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { PATTERNS } from './patterns.js'
import data from './exercise-patterns.json'
import { specIn } from './spec.js'

// Every catalogue exercise moves its own way. A variant (catalogue variantOf) is the same exercise listed again
// and shows its parent's motion; every other exercise's final spec (keys, timing, equipment) must differ from all
// the others'. The report names the groups that do not.
const dir = new URL('../../../../catalogue/exercises/', import.meta.url)
const own = readdirSync(dir).filter(f => f.endsWith('.json')).map(f => JSON.parse(readFileSync(new URL(f, dir), 'utf8'))).filter(e => !e.variantOf)

describe('figure3d one motion per exercise', () => {
  it('gives every catalogue exercise a motion no other exercise has', () => {
    const by = new Map()
    for (const e of own) {
      const s = specIn(data, e.id)
      expect(s, e.id).toBeTruthy()
      const spec = PATTERNS[s.pattern](s.params || {})
      const k = s.pattern + JSON.stringify([spec.keys.map(x => [+x.t.toFixed(5), x.stop, x.p]), spec.period || 3.2, spec.frames, spec.held, spec.lines, spec.props])
      if (!by.has(k)) by.set(k, [])
      by.get(k).push(`${e.id} ${e.name}`)
    }
    const dup = [...by.values()].filter(g => g.length > 1)
    expect(dup.map(g => g.join(' = '))).toEqual([])
  }, 300_000)
})

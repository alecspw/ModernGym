import { describe, it, expect } from 'vitest'
import { PATTERNS } from './patterns.js'
import data from './exercise-patterns.json'
import { everySpec } from './spec.js'
import { fitSupports, poseSamples, surfaces, gap, RADIUS } from './supports.js'

const SPECS = everySpec(data)
const SEATS = new Set(['bench', 'crossBench', 'ball', 'box', 'bike', 'slab', 'treadmill'])
const SINK = 0.04 // how far a body part may press into a pad before it reads as passing through it
const TOUCH = 0.06 // how far a resting part may sit above its support before it reads as floating

// Every catalogue motion over a full cycle, on the supports it is drawn with (patterns.js plus supports.js):
// - nothing sinks through a bench, box, ball, bar or wall;
// - a sitting pelvis sits on its seat, hands on parallel or pull-up bars hold them, a wall sit's back meets the wall;
// - a seated pose off the floor, a ball exercise, a still overhead hang and a wall sit all get their support.
describe('figure3d supports', () => {
  const rows = SPECS.map(([pattern, params]) => {
    const spec = fitSupports(PATTERNS[pattern](params || {}), params || {})
    return { pattern, params, spec, S: surfaces([...(spec.props || []), ...(spec.hprops || [])]), P: poseSamples(spec, 16), tag: `${pattern} ${params.variant || ''} ${params.position || ''} ${params.support || ''} ${params.equipment}` }
  })

  it('never sinks a body part into a support', () => {
    const bad = new Set()
    for (const { S, P, tag } of rows) for (const s of S) for (const f of P) for (const k in RADIUS) {
      if (s.kind === 'bar') continue // a hand wraps round its bar
      if (s.kind === 'wall' && k !== 'back' && k !== 'pelvis') continue
      const g = gap(s, f[k], RADIUS[k])
      if (g != null && g < -SINK) bad.add(`${tag}: ${k} ${(-g).toFixed(2)} m into the ${s.name}`)
    }
    expect([...bad]).toEqual([])
    expect(rows.length).toBeGreaterThan(1000)
  }, 600_000)

  it('keeps a sitting pelvis on its seat and gripping hands on their bars', () => {
    const bad = new Set()
    for (const { params, spec, S, P, tag } of rows) {
      const seats = S.filter((s) => s.kind === 'seat' || s.kind === 'ball')
      if (params.position === 'seated' && seats.length) {
        // over a seat in every frame it is over one: on it, not hovering
        for (const f of P) for (const s of seats) { const g = gap(s, f.pelvis, RADIUS.pelvis); if (g != null && g > TOUCH && g < 0.15) bad.add(`${tag}: pelvis ${g.toFixed(2)} m above the ${s.name}`) }
      }
      const bars = S.filter((s) => s.kind === 'bar'), fr = spec.frames || {}
      if (bars.length && fr.hL === 'w' && fr.hR === 'w') for (const f of P) for (const h of ['handL', 'handR']) {
        const g = Math.min(...bars.map((s) => gap(s, f[h], RADIUS[h])))
        if (g > 0.02 && g < 0.12) bad.add(`${tag}: ${h} ${g.toFixed(2)} m off the bar it reaches for`)
      }
    }
    expect([...bad]).toEqual([])
  }, 600_000)

  it('gives every exercise that needs a support one', () => {
    const bad = new Set()
    for (const { params, spec, S, P, tag } of rows) {
      const names = [...(spec.props || []), ...(spec.hprops || [])].map((p) => p[0])
      const low = Math.min(...P.map((f) => f.pelvis.y))
      const still = Math.max(...P.map((f) => f.pelvis.y)) - low < 0.05
      const sitting = low < 0.7 && P.every((f) => f.footL.y < low - 0.2 && f.footR.y < low - 0.2)
      if (params.position === 'seated' && low > 0.3 && still && sitting && !names.some((n) => SEATS.has(n) || n === 'stackTower' || n === 'column' || n === 'smith')) {
        const held = P.every((f) => S.some((s) => { const g = gap(s, f.pelvis, RADIUS.pelvis); return g != null && g < 0.1 }))
        if (!held) bad.add(`${tag}: sits ${low.toFixed(2)} m up on nothing`)
      }
      if (params.support === 'ball' && params.position === 'seated' && low > 0.3 && still && sitting && !names.includes('ball')) bad.add(`${tag}: no stability ball`)
      const fr = spec.frames || {}, hy = P.map((f) => f.handL.y)
      if (params.position === 'hanging' && fr.hL === 'w' && Math.min(...hy) > 1.7 && Math.max(...hy) - Math.min(...hy) < 0.03 && !S.some((s) => s.kind === 'bar') && !names.includes('rod')) bad.add(`${tag}: hangs from nothing`)
      if (params.support === 'wall' && P.every((f) => f.back.y > f.pelvis.y + 0.15)) {
        const w = S.filter((s) => s.kind === 'wall')
        if (!w.length) bad.add(`${tag}: no wall`)
        else if (!P.some((f) => w.some((s) => gap(s, f.back, RADIUS.back) < TOUCH || gap(s, f.pelvis, RADIUS.pelvis) < TOUCH))) bad.add(`${tag}: back never meets the wall`)
      }
    }
    expect([...bad]).toEqual([])
  }, 600_000)

  it('fits the supports of a few known exercises', () => {
    const fit = (p, o) => fitSupports(PATTERNS[p](o), o)
    const names = (s) => s.props.map((p) => p[0])
    expect(names(fit('biceps_curl', { equipment: 'dumbbell', position: 'seated', support: 'ball' }))).toContain('ball')
    expect(names(fit('jump', { variant: 'box', equipment: 'body weight' }))).toContain('box')
    expect(names(fit('step_up', { equipment: 'dumbbell' }))).toContain('box')
    expect(names(fit('split_squat', { variant: 'bulgarian', equipment: 'dumbbell' })).some((n) => n === 'crossBench' || n === 'bench' || n === 'box')).toBe(true)
  })
})

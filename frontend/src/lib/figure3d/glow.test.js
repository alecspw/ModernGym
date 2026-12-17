import { describe, it, expect } from 'vitest'
import { Mannequin } from './rig.js'
import { addGlow, REGIONS, TONES } from './glow.js'
import { MUSCLES } from '../muscles.ts'

describe('figure3d muscle glow', () => {
  it('has a place on the body for every muscle the body map draws', () => {
    expect(MUSCLES.filter(m => !REGIONS[m])).toEqual([])
    for (const [m, rs] of Object.entries(REGIONS)) for (const r of rs) expect(new Mannequin().parts[r.part], m).toBeTruthy()
  })

  it('lights the worked muscles, brightest for the target, and takes them off again', () => {
    const rig = new Mannequin()
    const before = rig.root.children.length
    const g = addGlow(rig, { quadriceps: 1, gluteal: 0.4, 'cardiovascular system': 1 })
    expect(g.count).toBe(6) // quads on both thighs and glutes on the pelvis, each a skin and a haze
    const level = m => rig.parts[m][0].children.filter(c => c.material?.uniforms?.uLevel).map(c => c.material.uniforms.uLevel.value)
    expect(Math.min(...level('thigh'))).toBeGreaterThan(Math.max(...level('pelvis')))
    g.pulse(0); g.pulse(1); g.pulse(null)
    g.dispose()
    expect(rig.parts.thigh[0].children.some(c => c.material?.uniforms?.uLevel)).toBe(false)
    expect(rig.root.children.length).toBe(before)
    expect(addGlow(rig, null).count).toBe(0)
  })

  it('glows red on a working muscle and blue on a stretch', () => {
    const color = tone => { const rig = new Mannequin(); addGlow(rig, { hamstring: 1 }, tone); return rig.parts.thigh[0].children.find(c => c.material?.uniforms?.uLevel).material.uniforms.uColor.value }
    expect(color('work')).toBe(TONES.work)
    expect(color('stretch')).toBe(TONES.stretch)
    expect(color(undefined)).toBe(TONES.work)
  })
})

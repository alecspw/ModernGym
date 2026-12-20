import { describe, it, expect } from 'vitest'
import { PATTERNS } from './patterns.js'
import data from './exercise-patterns.json'
import { everySpec, specIn } from './spec.js'
import fs from 'node:fs'
import { fitSupports, poseSamples, surfaces, gap, RADIUS, R_FOOT } from './supports.js'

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

  // Exercises once drawn on the wrong base (a floor plank for a bar hang, a squat for a roman chair sit-up, a post
  // for rings, a box jump for a depth jump, a bar across the face for a face pull): each by its catalogue spec.
  describe('named exercises on their own equipment', () => {
    const byId = (id) => { const { pattern: p, params: o } = specIn(data, id); return { p, o, spec: fitSupports(PATTERNS[p](o), o) } }
    const names = (s) => [...(s.props || []), ...(s.hprops || [])].map((q) => q[0])
    const near = (spec, part, kind, tol = 0.06, n = 16) => {
      const S = surfaces([...(spec.props || []), ...(spec.hprops || [])]).filter((s) => s.kind === kind)
      return poseSamples(spec, n).map((f) => Math.min(...S.map((s) => { const g = gap(s, f[part], RADIUS[part]); return g == null ? Infinity : Math.abs(g) })) <= tol)
    }
    const deg = (a, b) => Math.atan2(Math.abs(b.y - a.y), Math.hypot(b.x - a.x, b.z - a.z)) * 180 / Math.PI // slope of a-b from level
    it('keeps the hands (or the feet) on the ball of a ball push-up', () => {
      for (const id of ['0655', '2328', '0663', '1701', '0653']) { const { spec } = byId(id); expect(names(spec), id).toContain('ball'); expect(near(spec, 'handL', 'ball').every(Boolean), id).toBe(true); expect(near(spec, 'handR', 'ball').every(Boolean), id).toBe(true) }
      { const { spec } = byId('4121'); expect(near(spec, 'handL', 'ball').every(Boolean)).toBe(true) } // one hand on the medicine ball
      for (const id of ['0278', '1296']) { const { spec } = byId(id); expect(near(spec, 'footL', 'ball').every(Boolean), id).toBe(true); expect(near(spec, 'footR', 'ball').every(Boolean), id).toBe(true) }
    })
    it('hangs levers and the hanging L-sit from a bar, the body in its line', () => {
      for (const id of ['3296', '9045', '9043', '9044', '7251', '3295', '11090', '3297', '11877']) {
        const { spec } = byId(id)
        expect(names(spec), id).toContain('pullupBar')
        expect(near(spec, 'handL', 'bar', 0.06).every(Boolean), id).toBe(true)
      }
      for (const id of ['3296', '9045']) for (const f of poseSamples(byId(id).spec, 8)) { expect(deg(f.pelvis, f.back)).toBeLessThan(10); expect(deg(f.pelvis, f.footL)).toBeLessThan(10) } // level
      for (const f of poseSamples(byId('3297').spec, 8)) expect(deg(f.pelvis, f.footL)).toBeLessThan(10)
      const raise = poseSamples(byId('7251').spec, 16), slope = raise.map((f) => deg(f.pelvis, f.footL))
      expect(Math.max(...slope)).toBeGreaterThan(80); expect(Math.min(...slope)).toBeLessThan(15) // from a hang up to level
      for (const f of poseSamples(byId('11877').spec, 8)) { expect(deg(f.pelvis, f.back)).toBeGreaterThan(70); expect(deg(f.pelvis, f.footL)).toBeLessThan(25) } // trunk upright, legs level
      for (const f of poseSamples(byId('9043').spec, 8)) expect(f.footL.distanceTo(f.back)).toBeLessThan(0.7) // knees in to the chest
    })
    it('sits up on the roman chair, feet hooked, trunk from below level to upright', () => {
      const { p, spec } = byId('3329')
      expect(p).toBe('sit_up')
      expect(names(spec)).toContain('slab')
      const P = poseSamples(spec, 16), up = P.map((f) => (f.back.y - f.pelvis.y) / f.back.distanceTo(f.pelvis))
      expect(Math.min(...up)).toBeLessThan(0); expect(Math.max(...up)).toBeGreaterThan(0.8)
      for (const f of P) expect(f.footL.y).toBeGreaterThan(0.6)
    })
    it('hangs ring work from straps overhead, never a post', () => {
      for (const id of ['4818', '4921', '4922', '4923', '6252', '1113', '6259', '6234']) {
        const { spec } = byId(id), all = [...(spec.props || []), ...(spec.hprops || [])].map((q) => q[0])
        expect(all, id).not.toContain('post'); expect(all, id).toContain('pullupBar')
        expect((spec.held || []).filter((h) => h.name === 'ring').length, id).toBe(2)
        for (const l of (spec.lines || []).filter((x) => x.kind === 'strap')) expect(l.from[1], id).toBeGreaterThan(2)
      }
      const row = poseSamples(byId('4818').spec, 8) // body leaning back under the rings, heels down
      for (const f of row) { expect(f.footL.y).toBeLessThan(0.12); expect(f.handL.y).toBeGreaterThan(f.pelvis.y) }
      const fly = poseSamples(byId('4922').spec, 16) // push-up position on the rings, arms opening
      for (const f of fly) { expect(f.footL.y).toBeLessThan(0.15); expect(f.back.y).toBeGreaterThan(f.footL.y) }
      expect(Math.max(...fly.map((f) => f.handL.x)) - Math.min(...fly.map((f) => f.handL.x))).toBeGreaterThan(0.25)
    })
    it('twists on the stability ball, sat on it or lying over it', () => {
      for (const id of ['0694', '0093', '0849']) { const { spec } = byId(id); expect(names(spec), id).toContain('ball'); expect(near(spec, 'pelvis', 'ball').every(Boolean), id).toBe(true) }
      for (const id of ['0686', '0211', '4041']) { const { spec } = byId(id); expect(names(spec), id).toContain('ball'); expect(near(spec, 'back', 'ball', 0.1).every(Boolean), id).toBe(true) }
      { const { spec } = byId('1707'); expect(near(spec, 'footL', 'ball').every(Boolean)).toBe(true) }
      expect(byId('0131').spec.held.map((h) => h.name)).toContain('swissball')
    })
    it('drops off the box for a depth jump: on it first, then the floor, then airborne', () => {
      for (const id of ['4844', '9606', '4843', '1374']) {
        const { spec } = byId(id), P = poseSamples(spec, 40)
        expect(names(spec), id).toContain('box')
        expect(P[0].footL.y, id).toBeGreaterThan(0.4) // starts on the box
        const floor = P.findIndex((f) => f.footL.y < 0.1 && f.footR.y < 0.1)
        expect(floor, id).toBeGreaterThan(0)
        expect(P[floor].footL.z, id).toBeGreaterThan(0.3) // landed in front of it
        if (id !== '1374') expect(P.slice(floor).some((f) => f.footL.y > 0.2 && f.footR.y > 0.2 && f.footL.z > 0.3), id).toBe(true) // the rebound
      }
    })
    it('pulls the face-pull rope to the face from a pulley at head height', () => {
      for (const id of ['5609', '5656', '7744', '5607', '7743', '5658', '4445', '4195', '11060', '7745']) {
        const { o, spec } = byId(id)
        expect(o.variant, id).toBe('face_pull')
        const ropes = (spec.lines || []).filter((l) => l.kind === 'rope')
        expect(ropes.length, id).toBe(2)
        const end = poseSamples(spec, 16)[8] // the hands at the face (end of the pull)
        const head = end.back.y + 0.25
        expect(Math.abs(end.handL.y - head), id).toBeLessThan(0.2)
        expect(end.handL.distanceTo(end.handR), id).toBeLessThan(0.55) // rope ends by the ears, not a bar's width apart
        const pulley = (spec.props || []).concat(spec.hprops || []).find((q) => q[0] === 'cable' || q[0] === 'post')
        if (pulley && pulley[0] === 'cable') expect(Math.abs(pulley[1].y - (end.back.y + 0.15)), id).toBeLessThan(0.3)
      }
      for (const id of ['0200', '5033']) { const { spec } = byId(id); const rope = (spec.lines || []).some((l) => l.kind === 'rope') || (spec.held || []).some((h) => h.name === 'handle'); expect(rope, id).toBe(true) }
    })
    it('pins a stability ball between the lower back and the wall for wall squats and calf raises', () => {
      for (const id of ['0412', '0435', '1562', '1603', '1382', '3240', '3241']) {
        const { o, spec } = byId(id)
        expect(o.support, id).toBe('wallball')
        const ball = (spec.held || []).find((h) => h.name === 'wallball'), wall = surfaces(spec.props).find((x) => x.kind === 'wall')
        expect(ball && wall, id).toBeTruthy()
        const P = poseSamples(spec, 16), r = 0.3
        for (const f of P) {
          const c = f.pelvis.clone().add({ x: ball.off[0], y: ball.off[1], z: ball.off[2] })
          expect(Math.abs(c.z - r - wall.z), id).toBeLessThan(0.035) // on the wall (the pelvis turns a little with the lift)
          expect(c.distanceTo(f.pelvis) - r - RADIUS.pelvis, id).toBeLessThan(0.035) // on the lower back
          expect(Math.max(f.footL.y, f.footR.y) < 0.3, id).toBe(true)
        }
      }
      for (const id of ['0412', '1562']) { const y = poseSamples(byId(id).spec, 16).map((f) => f.pelvis.y); expect(Math.max(...y) - Math.min(...y), id).toBeGreaterThan(0.2) }
    })
    it('dips with the hands or the feet on the ball, and rows a renegade with the feet on it', () => {
      { const { spec } = byId('1744'); expect(names(spec)).toContain('ball'); expect(names(spec)).not.toContain('dipBars'); expect(near(spec, 'handL', 'ball').every(Boolean)).toBe(true); expect(near(spec, 'handR', 'ball').every(Boolean)).toBe(true) }
      { const { spec } = byId('5513'); expect(names(spec)).toContain('crossBench'); expect(near(spec, 'footL', 'ball').every(Boolean)).toBe(true); expect(near(spec, 'footR', 'ball').every(Boolean)).toBe(true) }
      { const { spec } = byId('8223'); expect(near(spec, 'footL', 'ball').every(Boolean)).toBe(true); expect(near(spec, 'footR', 'ball').every(Boolean)).toBe(true) }
    })
    it('curls standing for the standing concentration and preacher curls', () => {
      for (const id of ['0418', '0421', '2414', '0428', '2293', '2900']) {
        const { o, spec } = byId(id), P = poseSamples(spec, 16)
        expect(o.position, id).toBe('standing')
        expect(Math.min(...P.map((f) => f.pelvis.y)), id).toBeGreaterThan(0.65)
        for (const f of P) { expect(f.footL.y, id).toBeLessThan(0.12); expect(f.footR.y, id).toBeLessThan(0.12) }
        expect(surfaces(spec.props).some((x) => x.kind === 'seat'), id).toBe(false)
      }
      for (const id of ['0428', '2293', '2900']) expect(names(byId(id).spec), id).toContain('slab') // the tall preacher pad
    })
    it('lies on the bench for the lying cable raises, rows and shrugs, the cable running to the hands', () => {
      for (const id of ['4013', '9872', '9873', '9874', '4225', '4226', '9492', '4224']) {
        const { spec } = byId(id), P = poseSamples(spec, 16)
        for (const f of P) { expect(f.back.y, id).toBeLessThan(0.75); expect(Math.abs(f.back.y - f.pelvis.y), id).toBeLessThan(0.15) }
        expect(near(spec, 'back', 'pad', 0.08).every(Boolean), id).toBe(true)
        expect((spec.lines || []).some((l) => l.kind === 'cable'), id).toBe(true)
        expect((spec.held || []).some((h) => h.name === 'handle' || h.name === 'bar' || h.name === 'rope'), id).toBe(true)
      }
    })
    it('holds the seated, lying and kneeling stretches on the floor, easing in and out', () => {
      const KIND = { '0693': 'seated_fold', 1169: 'butterfly', 1902: 'wide_fold', 1424: 'seated_figure4', 1056: 'figure4', 4299: 'prone_quad', 1053: 'kneel_lunge', 1913: 'kneel_ham', 1785: 'child', 5904: 'thread_needle', 1168: 'cobra', '0561': 'kneel_wrist', 1898: 'kneel_adductor', 1803: 'seated_fold' }
      for (const [id, k] of Object.entries(KIND)) {
        const { o, spec } = byId(id.padStart(4, '0')), P = poseSamples(spec, 16)
        expect(o.kind, id).toBe(k)
        expect(Math.min(...P.map((f) => f.pelvis.y)), id).toBeLessThan(0.55)
        const moved = Math.max(...['back', 'handL', 'footL', 'pelvis'].map((q) => Math.max(...P.map((f) => f[q].distanceTo(P[0][q])))))
        expect(moved, id).toBeGreaterThan(0.03) // a visible loop into the stretch and back
      }
      // an arm stretch named seated is drawn sitting, one named kneeling kneeling
      for (const id of ['1745', '1835', '1975', '1988']) expect(Math.max(...poseSamples(byId(id).spec, 8).map((f) => f.pelvis.y)), id).toBeLessThan(0.6)
    })
    it('draws each moving push-up its own way: rolling to a side plank, crossing, walking round, knee to elbow, staggered, sliding', () => {
      const V = { 3553: 'rotate', 3964: 'rotate', '0681': 'rotate', 3492: 'rotate', 3979: 'cross', 3784: 'crossed', 3985: 'hand_walk', '0258': 'clock', 1138: 'spider', 5278: 'staggered', 3922: 'slide', '0261': 'corkscrew' }
      for (const [id, v] of Object.entries(V)) expect(byId(id.padStart(4, '0')).o.variant, id).toBe(v)
      const P = (id) => poseSamples(byId(id).spec, 48)
      for (const id of ['3553', '0681']) expect(P(id).some((f) => Math.max(f.handL.y, f.handR.y) > 1.1 && Math.min(f.handL.y, f.handR.y) < 0.1), id).toBe(true) // one arm to the ceiling, the other on the floor
      expect(P('3979').some((f) => f.handL.x < 0 && f.handL.y < 0.1 && f.handR.y < 0.1)).toBe(true) // a hand placed across the other
      for (const f of P('3784')) expect(f.handL.x).toBeLessThan(f.handR.x) // wrists crossed throughout
      { const w = P('3985').map((f) => f.handL.x - f.handR.x); expect(Math.min(...w)).toBeLessThan(0.4); expect(Math.max(...w)).toBeGreaterThan(0.7) } // narrow, then wide
      { const c = P('0258'), mx = c.map((f) => (f.handL.x + f.handR.x) / 2), fz = c.map((f) => f.footL.z); expect(Math.max(...mx) - Math.min(...mx)).toBeGreaterThan(0.4); expect(Math.max(...fz) - Math.min(...fz)).toBeLessThan(0.2) } // hands round, feet put
      expect(P('1138').some((f) => f.footL.x > 0.35 && f.footL.y > 0.1)).toBe(true) // the knee out to the elbow
      expect(P('5278').some((f) => Math.abs(f.handL.z - f.handR.z) > 0.2)).toBe(true)
      expect(P('3922').some((f) => f.handL.x - f.handR.x > 0.75)).toBe(true)
      { const x = P('0261').map((f) => f.footL.x + f.footR.x); expect(Math.max(...x) - Math.min(...x)).toBeGreaterThan(0.3) } // the hips swing the feet round
    })
    it('perches the frog stand and crow on the hands: hips high, knees on the arms, feet off the floor', () => {
      for (const id of ['3301', '0946']) {
        const { o, spec } = byId(id), P = poseSamples(spec, 16)
        expect(o.variant, id).toBe('frog')
        for (const f of P) { expect(f.pelvis.y, id).toBeGreaterThan(0.5); expect(f.handL.y, id).toBeLessThan(0.1); expect(f.pelvis.y, id).toBeGreaterThan(f.back.y - 0.1) }
        expect(P.some((f) => f.footL.y > 0.35 && f.footR.y > 0.35), id).toBe(true)
      }
    })
    it('keeps the raised leg straight on the box for the leg-up hamstring stretch, bent for the bent-knee one', () => {
      // the raised heel rests on the box top in every frame, in front of the planted standing foot (the old check
      // looked only at hip-to-ankle distance and the box's presence, so a heel off the box or a hidden leg passed)
      for (const id of ['1910', '1912']) {
        const { spec } = byId(id), box = (spec.props || []).find((p) => p[0] === 'box')
        expect(box, id).toBeTruthy()
        const { h, x = 0, z, w, d } = box[1]
        for (const f of poseSamples(spec, 32)) {
          const heel = f.footL.y - R_FOOT
          expect(Math.abs(heel - h), `${id} heel to box top`).toBeLessThan(0.05)
          expect(Math.abs(f.footL.x - x) < w / 2 && Math.abs(f.footL.z - z) < d / 2, `${id} heel over the box`).toBe(true)
          expect(f.footR.y, `${id} standing foot planted`).toBeLessThan(0.1)
          expect(f.footR.z, `${id} box in front of the standing foot`).toBeLessThan(z - d / 2)
          const knee = f.hipL.clone().sub(f.kneeL).angleTo(f.footL.clone().sub(f.kneeL)) * 180 / Math.PI
          if (id === '1910') expect(knee, `${id} knee straight`).toBeGreaterThan(170)
          else expect(knee, `${id} knee bent`).toBeLessThan(140)
        }
      }
    })
    it('lies face down on a flat bench for the cable supine reverse fly', () => {
      const { o, spec } = byId('0240')
      expect(o.variant).toBe('flat'); expect(names(spec)).toContain('bench'); expect(names(spec)).not.toContain('slab')
      for (const f of poseSamples(spec, 16)) expect(Math.abs(f.back.y - f.pelvis.y)).toBeLessThan(0.08)
      expect(near(spec, 'pelvis', 'pad', 0.08).every(Boolean)).toBe(true)
    })
    it('kneels for the chair-supported knee bend and the lat stretches, the bench one sinking the chest', () => {
      { const { spec } = byId('10543'), P = poseSamples(spec, 16); expect(names(spec)).toContain('slab'); for (const f of P) { expect(f.pelvis.y).toBeLessThan(0.5); expect(f.handL.y).toBeGreaterThan(0.8) } const y = P.map((f) => f.pelvis.y); expect(Math.max(...y) - Math.min(...y)).toBeGreaterThan(0.04) }
      { const { o, spec } = byId('4559'), P = poseSamples(spec, 16); expect(o.kind).toBe('kneel_lat'); expect(names(spec)).toContain('bench'); for (const f of P) expect(f.pelvis.y).toBeLessThan(0.55); const b = P.map((f) => f.back.y); expect(Math.max(...b) - Math.min(...b)).toBeGreaterThan(0.12) }
      for (const f of poseSamples(byId('1346').spec, 8)) expect(f.pelvis.y).toBeLessThan(0.55) // kneeling, leaning to the side as its instructions say
    })
    it('frames the small floor stretches close', () => {
      expect(byId('1424').spec.cam.zoom).toBeGreaterThan(1.1)
      expect(byId('4299').spec.cam.el).toBeGreaterThan(25) // from above, so the heel drawn to the seat shows
    })
  })
})

// An exercise whose name says sitting, lying, kneeling or face down is never drawn standing up (pelvis at
// standing height, both feet on the floor, trunk upright), whatever pattern it falls into.
describe('figure3d positions by name', () => {
  // [id]: why it may stand
  const EXCEPT = {}
  it('never stands an exercise named seated, lying, kneeling, supine or prone', () => {
    const dir = new URL('../../../../catalogue/exercises/', import.meta.url), bad = []
    for (const f of fs.readdirSync(dir)) {
      const e = JSON.parse(fs.readFileSync(new URL(f, dir), 'utf8'))
      if (e.variantOf || !e.name || EXCEPT[e.id]) continue
      const n = e.name.toLowerCase().replace(/[-–_/]/g, ' ')
      if (!/\b(seated|sitting|lying|kneeling|supine|prone)\b/.test(n) || /\bstanding\b|supine grip/.test(n)) continue
      const s = specIn(data, e.id); if (!s) continue
      const spec = fitSupports(PATTERNS[s.pattern](s.params), s.params), P = poseSamples(spec, 8)
      if (P.every((q) => q.pelvis.y > 0.72 && q.footL.y < 0.2 && q.footR.y < 0.2 && q.back.y > q.pelvis.y + 0.25)) bad.push(`${e.id} ${e.name}`)
    }
    expect(bad).toEqual([])
  }, 300_000)
})

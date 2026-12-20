import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { Mannequin, outlineMat, toon, COL } from './rig.js'
import { Track, N } from './anim.js'
import { buildStatic, held, lineMesh, setLine, stackMesh, plateRig, PLATED } from './equipment.js'
import { PATTERNS, VIEW } from './patterns.js'
import { addGlow } from './glow.js'
import { lineEnds, nodePos as propNode, swapNode, flipX } from './props.js'
import { acquireGL } from './shared-gl.js'
import { fitSupports } from './supports.js'
import { parseTempo } from '../tempo.js'

// The 3D exercise figure: a toon mannequin doing one movement pattern on its equipment, with real
// cast shadows, light spring physics (head bob, swinging rings and kettlebells, weight stacks that
// settle) and an orbit camera. The worked muscles glow and pulse on the body (glow.js, `muscles`), off with
// Settings → Muscle glow on the 3D figure. Loaded with dynamic import() from components/ExerciseFigure3D.jsx so three.js stays out
// of the main bundle. Every figure draws through one shared WebGL renderer (shared-gl.js) into its own 2D canvas.
//
// On top of the keyframes: heavy lifts leave the floor slowly and brace first, the hips ride a spring so fast
// moves overshoot a touch and settle, and one-arm or one-leg exercises switch sides every rep. A tap pauses,
// a drag while paused steps through the rep, and the auto-rotation waits a few seconds after a hand turns it.

// Damped spring: x chases `target` at natural frequency w (rad/s) with damping ratio z. Sub-stepped so a
// slow frame cannot blow it up.
const _d = new THREE.Vector3()
function chase(x, v, target, w, z, dt) {
  for (let n = Math.ceil(dt * 90), h = dt / n; n > 0; n--) {
    v.addScaledVector(_d.subVectors(target, x), w * w * h).multiplyScalar(Math.max(0, 1 - 2 * z * w * h)); x.addScaledVector(v, h)
  }
}
const X1 = new THREE.Vector3(1, 0, 0), Y1 = new THREE.Vector3(0, 1, 0), Z1 = new THREE.Vector3(0, 0, 1)
const ease = x => x * x * (3 - 2 * x)
const clamp01 = x => Math.min(1, Math.max(0, x))

// The same pose on the other side of the body (anim.js channel layout): the root and every x flip, each
// left target and pole trades places with its right one, and the turns mirror (w, x, -y, -z).
const QUATS = [3, 7, 11], PAIRS = [[15, 18], [21, 24], [27, 30], [33, 36]]
export function mirrorPose(src, out) {
  out.set(src)
  out[0] = -src[0]
  for (const i of QUATS) { out[i + 2] = -src[i + 2]; out[i + 3] = -src[i + 3] }
  for (const [a, b] of PAIRS) for (let k = 0; k < 3; k++) { const f = k ? 1 : -1; out[a + k] = f * src[b + k]; out[b + k] = f * src[a + k] }
  for (const i of [39, 41, 43]) { out[i] = src[i + 1]; out[i + 1] = src[i] }
  return out
}

function groundTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 512
  const g = c.getContext('2d')
  const grd = g.createRadialGradient(256, 256, 0, 256, 256, 256)
  grd.addColorStop(0, 'rgba(255,255,255,0.55)'); grd.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = grd; g.fillRect(0, 0, 512, 512)
  g.globalCompositeOperation = 'source-atop'; g.strokeStyle = 'rgba(70,90,130,0.13)'; g.lineWidth = 2
  for (let i = 0; i <= 512; i += 32) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 512); g.moveTo(0, i); g.lineTo(512, i); g.stroke() }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

/**
 * createFigure(host, { pattern, params, reduced }) mounts a canvas in `host` and starts drawing.
 * Returns { setActive(bool), setPlates(list), dispose() }. setPlates puts the real per-side plates
 * (heaviest first) on a barbell / EZ bar, an empty list shows the bare bar, null the decorative plates. `reduced` holds one mid-rep pose and never auto-rotates.
 */
// How the hands look for an exercise: a fist round whatever they hold, a hook on a hang bar, otherwise left
// to poseAt (flat on the floor, else relaxed); and the forearm rotation of the grip.
export function handsFor(pattern, params, spec) {
  const shape = { L: null, R: null }, put = (n, v) => { if (n === 'hands') shape.L = shape.R = v; else if (/^hand[LR]$/.test(n)) shape[n.slice(-1)] = v }
  for (const h of spec.held || []) put(h.node, 'fist')
  for (const l of spec.lines || []) { if (typeof l.to === 'string') put(l.to, 'fist'); if (typeof l.from === 'string') put(l.from, 'fist') }
  const props = (spec.props || []).map(p => p[0])
  if (props.includes('dipBars')) shape.L = shape.R = 'fist'
  if (props.includes('pullupBar') && params.position === 'hanging' && !(spec.held || []).length) shape.L = shape.R = 'hook'
  const curl = pattern === 'biceps_curl' || pattern === 'wrist_curl'
  const bar = (spec.held || []).some(h => h.node === 'hands' && /barbell|ezbar|bar/.test(h.name))
  const press = ['bench_press', 'overhead_press', 'pull_up', 'pulldown', 'bent_over_row', 'deadlift', 'romanian_deadlift', 'upright_row', 'shrug', 'triceps_pushdown'].includes(pattern)
  const grip = params.grip || (curl ? 'underhand' : bar || (press && (spec.held || []).length) ? 'overhand' : 'neutral')
  return { shape, grip }
}

export function createFigure(host, { pattern, params, reduced = false, freeze = null, az, tempo = null, muscles = null, glowTone = 'work', onState = null }) {
  if (reduced && freeze == null) freeze = 0.5
  // Plates, dumbbells, rings, bands and stacks are always the accent green (COL.blue), whatever theme
  // accent the user picked: the figure looks the same everywhere. Set again in case anything tinted it.
  toon(COL.blue).color.set(COL.blue)
  const gl = acquireGL() // throws without WebGL: the component shows its fallback
  const PR = Math.min(window.devicePixelRatio || 1, 2)
  let pr = PR, cw = 0, ch = 0
  const canvas = document.createElement('canvas'), ctx2d = canvas.getContext('2d')
  canvas.style.cssText = 'display:block;width:100%;height:100%;touch-action:pan-y'
  host.appendChild(canvas)
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(32, 1, 0.05, 50)
  scene.add(new THREE.AmbientLight(0xffffff, 1.9))
  const sun = new THREE.DirectionalLight(0xffffff, 2.3); scene.add(sun, sun.target)
  sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.025 // normalBias keeps rounded limbs from shadowing themselves in stripes
  const fill = new THREE.DirectionalLight(0xdfe8ff, 0.5); fill.position.set(-3, 1, -2); scene.add(fill)

  const controls = new OrbitControls(camera, canvas)
  controls.enableDamping = true; controls.dampingFactor = 0.08; controls.enablePan = false; controls.enableZoom = false
  controls.autoRotate = freeze == null; controls.autoRotateSpeed = 0.7

  const groundTex = groundTexture()
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(4.5, 4.5), new THREE.MeshBasicMaterial({ map: groundTex, transparent: true, depthWrite: false }))
  ground.rotation.x = -Math.PI / 2; ground.renderOrder = -2; scene.add(ground)

  // the figure and equipment cast and receive shadows (rig.js outlined); the floor only catches them
  // the low-quality stand-in for cast shadows: one soft disc under the body
  const blobCanvas = document.createElement('canvas'); blobCanvas.width = blobCanvas.height = 64
  { const g = blobCanvas.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(29,42,74,0.32)'); r.addColorStop(1, 'rgba(29,42,74,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64) }
  const blob = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(blobCanvas), transparent: true, depthWrite: false }))
  blob.visible = false; blob.renderOrder = -1; scene.add(blob)
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(9, 9), new THREE.ShadowMaterial({ color: 0x1d2a4a, opacity: 0.3, depthWrite: false }))
  floor.rotation.x = -Math.PI / 2; floor.position.y = 0.002; floor.receiveShadow = true; floor.renderOrder = -1; scene.add(floor)

  const rig = new Mannequin()
  scene.add(rig.root)
  let glow = addGlow(rig, muscles, glowTone)

  const cur = new Float32Array(N)
  const helds = [], lines = [], stacks = []
  const tmpP = new THREE.Vector3(), tmpQ = new THREE.Quaternion(), tmpV = new THREE.Vector3(), tmpW = new THREE.Vector3(), tmpX = new THREE.Vector3()
  const tmpM = new THREE.Matrix4()
  const head = { p: new THREE.Vector3(), v: new THREE.Vector3() } // a point trailing the neck: the head bobs toward it
  let track, spec, staticGroup, period = 3.2, warm = false
  let heavy = false, alternate = false, side = 0, mirror = 0, flipped = false
  const rootP = new THREE.Vector3(), rootV = new THREE.Vector3(), rootT = new THREE.Vector3(), mirBuf = new Float32Array(N)
  const braceQ = new THREE.Quaternion(), qa = new THREE.Quaternion(), braceE = new THREE.Euler()

  const nodePos = (name, out) => propNode(rig, name, out)
  // A battle rope: anchored at its far end, the near end in the hand. Each point along it repeats what the hand
  // did a moment earlier (the further from the hand, the later and the closer to the floor line), so the waves
  // start in the hand and run out to the anchor. dt = 0 (snapshots, reduced motion): a still rope.
  function waveLine(l, hand, anchor, dt) {
    const W = l.wave, n = W.segs.length
    if (dt > 0) { W.clock += dt; W.hist.push([W.clock, hand.x, hand.y, hand.z]); while (W.hist.length > 2 && W.hist[1][0] < W.clock - W.delay - 0.05) W.hist.shift() } else { W.hist.length = 0 }
    const at = (ago, out) => { // the hand's position `ago` seconds back (linear between frames)
      const H = W.hist
      if (!H.length) return out.copy(hand)
      const t = W.clock - ago
      let i = H.length - 1; while (i > 0 && H[i][0] > t) i--
      const a = H[i], b = H[Math.min(H.length - 1, i + 1)], s = b[0] > a[0] ? Math.min(1, Math.max(0, (t - a[0]) / (b[0] - a[0]))) : 0
      return out.set(a[1] + (b[1] - a[1]) * s, a[2] + (b[2] - a[2]) * s, a[3] + (b[3] - a[3]) * s)
    }
    let px = hand.x, py = hand.y, pz = hand.z
    for (let i = 1; i <= n; i++) {
      const f = i / n, past = at(f * W.delay, W.p)
      // the point's own place on the straight rope, plus the hand's earlier offset from now, fading toward the anchor
      const k = (1 - f) * (1 - f * 0.35)
      const x = hand.x + (anchor.x - hand.x) * f + (past.x - hand.x) * k * 0.2
      const y = hand.y + (anchor.y - hand.y) * f + (past.y - hand.y) * k
      const z = hand.z + (anchor.z - hand.z) * f
      setLine(W.segs[i - 1], W.a.set(px, py, pz), W.b.set(x, Math.max(0.02, y), z))
      px = x; py = Math.max(0.02, y); pz = z
    }
  }

  function placeHeld(h) {
    const o = h.obj
    if (h.node === 'hands' || h.node === 'feet') {
      const A = h.node === 'hands' ? rig.hand : rig.ankle
      o.position.copy(A.L).add(A.R).multiplyScalar(0.5)
      if (h.fixed) o.quaternion.copy(h.fixed)
      else { tmpV.subVectors(A.L, A.R); const l = tmpV.length(); if (l > 1e-4) o.quaternion.setFromUnitVectors(X1, tmpV.multiplyScalar(1 / l)) }
    } else {
      rig.nodeFrame(h.node, o.position, o.quaternion)
      if (h.axis) { // handle axis: chest-frame axis, orthogonalised against the forearm (or world up)
        rig.chest.getWorldQuaternion(tmpQ)
        const Y = tmpW.copy(Y1)
        if (!h.grav) Y.applyQuaternion(o.quaternion)
        else {
          // A kettlebell hangs straight down from the hand. A ring (h.aim = its strap's anchor) is pulled taut
          // up its strap and sags a little under its own weight. Both ride a spring, so they swing on.
          const t = tmpX.copy(o.position)
          if (h.aim) { t.fromArray(h.aim).sub(o.position).normalize().multiplyScalar(0.16).add(o.position); t.y -= 0.025 } else t.y -= 0.16
          if (dtNow > 0) { if (!warm) { h.bob.copy(t); h.vel.set(0, 0, 0) } chase(h.bob, h.vel, t, 9, 0.18, dtNow) } else h.bob.copy(t)
          Y.subVectors(h.bob, o.position); if (!h.aim) Y.negate()
          if (Y.lengthSq() > 1e-6 && (h.aim || Y.y > 0.05)) Y.normalize(); else Y.copy(Y1)
        }
        const Xa = tmpV.copy(h.axis === 'x' ? X1 : Z1).applyQuaternion(tmpQ)
        Xa.addScaledVector(Y, -Xa.dot(Y)).normalize()
        tmpX.crossVectors(Xa, Y)
        tmpM.makeBasis(Xa, Y, tmpX); o.quaternion.setFromRotationMatrix(tmpM)
      }
    }
    if (h.off) { tmpV.fromArray(h.off).applyQuaternion(o.quaternion); o.position.add(tmpV) }
  }

  // What the keyframes leave out, applied to the sampled pose `cur` at rep position u:
  // - a heavy lift braces before it leaves the floor: chest up, hips settle;
  // - one-arm and one-leg work changes sides in the pause at the start of each rep (side flips per rep);
  // - the hips ride a spring, so a fast move overshoots a touch and settles (only while animating).
  function shape(u, dt) {
    const m = spec.keys.tempo
    if (heavy && m) {
      const x = u - (m.ecc === 'AB' ? m.c : m.a) // the lift starts here
      const b = x < -0.07 || x > 0.05 ? 0 : x < 0 ? ease((x + 0.07) / 0.07) : 1 - ease(x / 0.05)
      if (b > 0) {
        qa.set(cur[8], cur[9], cur[10], cur[7]).multiply(braceQ.setFromEuler(braceE.set(-6 * b * Math.PI / 180, 0, 0)))
        cur[7] = qa.w; cur[8] = qa.x; cur[9] = qa.y; cur[10] = qa.z
        cur[1] -= 0.008 * b
      }
    }
    mirror = 0
    if (alternate && m) { const e = ease(clamp01(u / Math.max(0.02, m.a * 0.9))); mirror = side ? e : 1 - e }
    flipped = mirror >= 0.5
    if (mirror > 0) {
      mirrorPose(cur, mirBuf)
      for (let i = 0; i < N; i++) cur[i] += (mirBuf[i] - cur[i]) * mirror
      for (const i of QUATS) { const l = Math.hypot(cur[i], cur[i + 1], cur[i + 2], cur[i + 3]) || 1; for (let k = 0; k < 4; k++) cur[i + k] /= l }
    }
    if (dt > 0) {
      rootT.set(cur[0], cur[1], cur[2])
      if (!warm) { rootP.copy(rootT); rootV.set(0, 0, 0) }
      chase(rootP, rootV, rootT, 20, 0.6, dt)
      cur[0] = rootP.x; cur[1] = rootP.y; cur[2] = rootP.z
    }
  }

  // dt > 0 runs the springs; dt = 0 is the plain pose (camera fit, reduced motion, snapshots)
  let dtNow = 0
  function poseAt(u, time, idle, dt = 0) {
    dtNow = dt
    track.sample(u, cur)
    shape(u, dt)
    for (const s of ['L', 'R']) rig.handShape[s] = hands.shape[flipped ? (s === 'L' ? 'R' : 'L') : s] || 'auto' // a free hand settles flat as it nears the floor (rig.js shapeHand)
    rig.dt = dt
    rig.apply(cur, spec.frames, time, idle)
    if (dt > 0) {
      rig.neck.getWorldPosition(tmpP)
      if (!warm) { head.p.copy(tmpP); head.v.set(0, 0, 0) }
      chase(head.p, head.v, tmpP, 11, 0.38, dt)
      rig.lag.subVectors(head.p, tmpP) // used by the next rig.apply
    } else rig.lag.set(0, 0, 0)
    // switching sides: whatever one hand or foot holds shrinks away and grows back in the other one
    const swap = Math.abs(1 - 2 * mirror)
    for (const h of helds) {
      h.node = flipped ? swapNode(h.node0) : h.node0
      placeHeld(h); h.rig?.step(dt)
      if (h.node0 !== swapNode(h.node0)) h.obj.scale.setScalar(Math.max(0.001, swap))
    }
    const F = flipped ? flipX : a => a, Fn = flipped ? swapNode : n => n
    for (const l of lines) {
      lineEnds(rig, l, flipped, tmpW, tmpX)
      if (l.wave) waveLine(l, tmpX, tmpW, dt)
      else setLine(l.mesh, tmpW, tmpX)
    }
    staticGroup.scale.x = flipped ? -1 : 1
    // a weight stack rises by exactly the cable its handle has drawn out
    for (const s of stacks) {
      s.len = tmpW.fromArray(F(s.pulley)).distanceTo(nodePos(Fn(s.to), tmpX))
      const goal = 0.09 + Math.min(Math.max(0, s.len - s.min), s.top - 0.55)
      if (dt > 0 && warm) { // the stack has weight: it overshoots a touch and settles
        for (let n = Math.ceil(dt * 90), h = dt / n; n > 0; n--) { s.vy = (s.vy + (goal - s.y) * 324 * h) * Math.max(0, 1 - 12 * h); s.y += s.vy * h }
      } else { s.y = goal; s.vy = 0 }
      const y = Math.max(0.09, s.y)
      const sx = flipped ? -s.at[0] : s.at[0]
      s.mesh.position.set(sx, y + 0.15, s.at[1])
      setLine(s.wire, tmpW.set(sx, y + 0.3, s.at[1]), tmpX.set(sx, s.top - 0.04, s.at[1]))
    }
    if (dt > 0) warm = true
  }

  function fitCamera(eqBox) {
    const box = new THREE.Box3()
    for (let i = 0; i < 8; i++) {
      poseAt(i / 8, 0, 0)
      rig.head.getWorldPosition(tmpP); box.expandByPoint(tmpP.setY(tmpP.y + 0.35))
      for (const p of [rig.hand.L, rig.hand.R, rig.ankle.L, rig.ankle.R]) box.expandByPoint(p)
      rig.pelvis.getWorldPosition(tmpP); box.expandByPoint(tmpP)
    }
    box.expandByPoint(tmpP.set(box.min.x, 0, box.min.z))
    if (!eqBox.isEmpty()) { const e = eqBox.clone(); box.union(e.intersect(new THREE.Box3(box.min.clone().subScalar(0.4), box.max.clone().addScalar(0.4)))) }
    box.expandByScalar(0.2)
    const c = box.getCenter(new THREE.Vector3()), s = box.getSize(new THREE.Vector3())
    const r = Math.max(s.y, Math.hypot(s.x, s.z) * 0.92) / 2 / Math.min(1, camera.aspect)
    // spec.cam.zoom > 1 moves in on a small floor pose whose mat and margins would otherwise leave it tiny
    const dist = (r / Math.tan((camera.fov * Math.PI / 180) / 2) + 0.35) / (spec.cam?.zoom ?? 1)
    const azr = (az ?? VIEW[pattern] ?? spec.cam?.az ?? 35) * Math.PI / 180
    const el = (spec.cam?.el ?? 12) * Math.PI / 180
    // sun over the shoulder; its shadow box covers the whole rep and the equipment
    const ext = Math.max(s.x, s.y, s.z) / 2 + 1.1, sc = sun.shadow.camera
    sun.target.position.set(c.x, 0, c.z); sun.position.set(c.x + 2.2, 5.5, c.z + 2.6)
    sc.left = sc.bottom = -ext; sc.right = sc.top = ext; sc.near = 0.5; sc.far = 12; sc.updateProjectionMatrix()
    controls.target.copy(c)
    camera.position.set(c.x + Math.sin(azr) * Math.cos(el) * dist, c.y + Math.sin(el) * dist, c.z + Math.cos(azr) * Math.cos(el) * dist)
    camera.updateProjectionMatrix(); controls.update()
  }

  const fn = PATTERNS[pattern] || PATTERNS.stretch_static
  spec = fitSupports(fn(params || {}), params || {})
  spec.frames = { hL: 'c', hR: 'c', fL: 'w', fR: 'w', ...spec.frames }
  track = new Track(spec.keys)
  const hands = handsFor(pattern, params || {}, spec)
  rig.handGrip.L = rig.handGrip.R = hands.grip
  period = spec.period || 3.2
  heavy = !!spec.keys.tempo && /barbell|trap|smith/.test(params?.equipment || '') && ['squat', 'deadlift', 'romanian_deadlift', 'good_morning', 'bench_press', 'overhead_press', 'bent_over_row', 'hip_thrust', 'split_squat', 'lunge'].includes(pattern)
  alternate = freeze == null && !!spec.keys.tempo && !!params?.unilateral && spec.frames.hL === spec.frames.hR && spec.frames.fL === spec.frames.fR
  // Tempo (lib/tempo.js, e.g. 3-1-1-0): each part of the rep takes its own seconds. Holds and moves keep a
  // floor so a 0 still reads as a stop; a pattern that is not a two-ended rep (runs, circles) keeps its timing.
  let warp = null
  function setTempo(t) {
    const meta = spec.keys.tempo, tp = t && parseTempo(t)
    warp = null; period = spec.period || 3.2
    if (!meta || !tp) return false
    const low = meta.ecc === 'AB' // A to B is the lowering
    const d = [Math.max(0.15, low ? tp.top : tp.bottom), Math.max(0.4, low ? tp.down : tp.up), Math.max(0.15, low ? tp.bottom : tp.top), Math.max(0.4, low ? tp.up : tp.down)]
    period = d[0] + d[1] + d[2] + d[3]
    const at = [0]; d.reduce((acc, x) => (at.push((acc + x) / period), acc + x), 0)
    warp = { at, u: [0, meta.a, meta.b, meta.c, 1] }
    return true
  }
  const tempoU = p => {
    if (!warp) return p
    let i = 0; while (i < 3 && p >= warp.at[i + 1]) i++
    return warp.u[i] + (warp.u[i + 1] - warp.u[i]) * (p - warp.at[i]) / Math.max(1e-6, warp.at[i + 1] - warp.at[i])
  }
  // A heavy bar leaves the floor slowly and speeds up through the lift (the stop keys keep both ends still).
  const uOf = p => {
    const u = tempoU(p), m = spec.keys.tempo
    if (!heavy || !m) return u
    const [a, b] = m.ecc === 'AB' ? [m.c, 1] : [m.a, m.b]
    return u <= a || u >= b ? u : a + (b - a) * ((u - a) / (b - a)) ** 1.35
  }
  setTempo(tempo)
  staticGroup = buildStatic([...(spec.props || []), ...(spec.hprops || [])])
  scene.add(staticGroup)
  for (const h of spec.held || []) {
    const obj = held(h.name, h.o); scene.add(obj)
    helds.push({ ...h, node0: h.node, obj, bob: new THREE.Vector3(), vel: new THREE.Vector3(), fixed: h.rot ? new THREE.Quaternion().setFromEuler(new THREE.Euler(...h.rot.map(d => d * Math.PI / 180))) : null })
  }
  for (const l of spec.lines || []) {
    if (l.wave) { // a battle rope bends: one short piece per segment
      const segs = Array.from({ length: 16 }, () => lineMesh(l.kind || 'rope')); scene.add(...segs)
      lines.push({ ...l, wave: { segs, hist: [], clock: 0, delay: l.wave.delay || 0.45, p: new THREE.Vector3(), a: new THREE.Vector3(), b: new THREE.Vector3() } })
    } else { const mesh = lineMesh(l.kind || 'cable'); scene.add(mesh); lines.push({ ...l, mesh }) }
  }
  for (const s of spec.stacks || []) { const mesh = stackMesh(), wire = lineMesh('cable'); scene.add(mesh, wire); stacks.push({ ...s, mesh, wire, min: 0, len: 0, y: 0, vy: 0 }) }
  for (const s of stacks) { // slack-free length: the shortest the cable gets over one rep
    let m = Infinity
    for (let i = 0; i < 24; i++) { poseAt(i / 24, 0, 0); m = Math.min(m, s.len) }
    s.min = m
  }
  const bb = new THREE.Box3().setFromObject(staticGroup)

  // Matches the 3D box: re-sizes only this figure's canvas, the camera keeps the user's orbit.
  const resize = () => {
    const w = host.clientWidth, h = host.clientHeight
    if (!w || !h) return
    cw = Math.round(w * pr); ch = Math.round(h * pr)
    if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch }
    camera.aspect = w / h; camera.updateProjectionMatrix()
  }
  resize()
  fitCamera(bb)
  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(resize) : null
  ro?.observe(host)

  let raf = 0, active = true, last = 0, time = 0, phase = 0.5, step = 0, paused = false, speed = 1
  // How hard the muscles work at this point of the rep, for the glow: it builds as the movement goes into its
  // loaded end (B: the bottom of a squat, the top of a curl), peaks in the hold there and eases off on the
  // way back. A pattern that is not a rep (holds, stretches, runs) breathes instead, in a little quicker
  // than out. Low-passed, so the light swells and fades rather than following every keyframe.
  let glowK = 0.6
  function effort(dt) {
    const m = spec.keys.tempo
    let target
    if (m) {
      const u = uOf(phase)
      target = u < m.a ? 0 : u < m.b ? ease((u - m.a) / (m.b - m.a)) : u < m.c ? 1 : 1 - ease((u - m.c) / (1 - m.c))
    } else {
      const b = (time / 4.6) % 1, x = b < 0.4 ? b / 0.4 : 1 - (b - 0.4) / 0.6
      target = 0.25 + 0.75 * ease(x)
    }
    glowK += (target - glowK) * (1 - Math.exp(-(dt || 0) * 5))
    return glowK
  }
  const draw = () => {
    if (freeze != null) poseAt(freeze, 0, 0)
    else poseAt(uOf(phase), time, 1, step)
    glow.pulse(freeze != null ? null : effort(step))
    step = 0
    if (blob.visible) { rig.pelvis.getWorldPosition(tmpP); blob.position.set(tmpP.x, 0.003, tmpP.z) }
    controls.update()
    outlineMat.uniforms.uWidth.value = 2.1 * pr
    gl.draw(scene, camera, cw, ch, ctx2d)
  }
  const advance = d => { // d: a share of one rep, either way; crossing a rep boundary switches sides
    const p = phase + d, n = Math.floor(p)
    if (alternate && n % 2) side ^= 1
    phase = p - n
  }
  const frame = now => {
    raf = requestAnimationFrame(frame)
    const dt = Math.min(0.1, Math.max(0, (now - last) / 1000)); last = now
    step = dt // paused: the springs still settle on the held pose
    if (!paused) { time += dt * speed; advance(dt * speed / period) }
    draw()
    watch(dt)
  }

  // Touch: a tap pauses and plays; while paused, a sideways drag steps through the rep (one width is one rep)
  // instead of turning the camera. After the camera is turned by hand it holds still for a few seconds.
  const AUTO = freeze == null
  let idle = 0, press = null
  const tell = () => onState?.({ paused, speed })
  const setPaused = v => { paused = !!v && AUTO; controls.enabled = !paused; controls.autoRotate = AUTO && !paused; clearTimeout(idle); tell(); if (!raf) draw() }
  controls.addEventListener('start', () => { controls.autoRotate = false; clearTimeout(idle) })
  controls.addEventListener('end', () => { clearTimeout(idle); idle = setTimeout(() => { controls.autoRotate = AUTO && !paused }, 4000) })
  const onDown = e => { press = { x: e.clientX, y: e.clientY, t: performance.now(), lx: e.clientX, moved: false }; if (paused) canvas.setPointerCapture?.(e.pointerId) }
  const onMove = e => {
    if (!press) return
    if (Math.hypot(e.clientX - press.x, e.clientY - press.y) > 6) press.moved = true
    if (paused && press.moved) { advance((e.clientX - press.lx) / Math.max(120, canvas.clientWidth)); press.lx = e.clientX; if (!raf) draw() }
    else press.lx = e.clientX
  }
  const onUp = () => { if (press && !press.moved && performance.now() - press.t < 350 && AUTO) setPaused(!paused); press = null }
  canvas.addEventListener('pointerdown', onDown); canvas.addEventListener('pointermove', onMove)
  canvas.addEventListener('pointerup', onUp); canvas.addEventListener('pointercancel', () => { press = null })
  // Phones: a small device starts lighter; frames that keep running long step the quality down (shadow map,
  // then pixel ratio, then soft blob shadow instead of cast shadows); nothing is drawn while off-screen.
  let tier = -1, slow = [], skip = 30
  function setTier(t) {
    if (t === tier) return
    tier = t
    pr = t >= 2 ? 1 : t === 1 ? Math.min(PR, 1.5) : PR; resize()
    const shadows = t < 2 // the shared renderer keeps its shadow map on; this figure's sun just stops casting
    sun.castShadow = shadows; floor.visible = shadows; blob.visible = !shadows
    const size = t === 0 ? 1024 : 512
    if (shadows && sun.shadow.mapSize.x !== size) { sun.shadow.mapSize.set(size, size); sun.shadow.map?.dispose(); sun.shadow.map = null }
  }
  function watch(dt) {
    if (skip > 0) { skip--; return } // shader compiles and the first layout
    slow.push(dt)
    if (slow.length < 60) return
    slow.sort((a, b) => a - b)
    const median = slow[30]; slow = []
    if (median > 0.026 && tier < 2) { setTier(tier + 1); skip = 30 } // under ~38 fps
  }
  setTier((navigator.hardwareConcurrency || 8) <= 4 || (navigator.deviceMemory || 8) <= 3 ? 1 : 0)
  let onScreen = true
  const io = typeof IntersectionObserver === 'function' ? new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; if (onScreen && active) start(); else stop() }) : null
  io?.observe(host)
  const start = () => { if (!raf) { last = performance.now(); warm = false; raf = requestAnimationFrame(frame) } }
  const stop = () => { cancelAnimationFrame(raf); raf = 0 }
  start()

  return {
    // A hidden canvas stays mounted (keeps its orbit and phase) but stops drawing.
    render: draw, // one synchronous frame (snapshots, tests)
    // IK misses and sole / hand heights over one rep (debug harness: prototypes/figure3d-debug)
    diag(steps = 24) {
      const r = { miss: { hL: 0, hR: 0, fL: 0, fR: 0 }, minSole: 9, maxSole: -9, minHand: 9, feet: [] }
      for (let i = 0; i < steps; i++) {
        poseAt(i / steps, 0, 0)
        for (const k in r.miss) r.miss[k] = Math.max(r.miss[k], rig.reach[k])
        for (const a of [rig.ankle.L, rig.ankle.R]) { r.minSole = Math.min(r.minSole, a.y - 0.07); r.maxSole = Math.max(r.maxSole, a.y - 0.07) }
        r.minHand = Math.min(r.minHand, rig.hand.L.y, rig.hand.R.y)
        const q = v => [+v.x.toFixed(2), +v.y.toFixed(2), +v.z.toFixed(2)]
        r.feet.push([q(rig.ankle.L), q(rig.ankle.R), +rig.reach.hL.toFixed(2)])
      }
      for (const k in r.miss) r.miss[k] = +r.miss[k].toFixed(3)
      return r
    },
    setPlates(list) {
      let bars = 0
      for (const h of helds) {
        if (!PLATED.has(h.name)) continue
        if (!!h.bare !== !!list) { // swap the bar between decorative plates and bare
          scene.remove(h.obj); h.obj.traverse(o => { if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose() })
          h.bare = !!list; h.obj = held(h.name, { ...h.o, bare: h.bare }); scene.add(h.obj)
          if (h.rig) h.obj.add(h.rig.group)
        }
        if (list && !h.rig) { h.rig = plateRig(h.name, h.o); h.obj.add(h.rig.group) }
        if (!list && h.rig) { h.obj.remove(h.rig.group); h.rig.dispose(); h.rig = null }
        h.rig?.set(list); if (list) bars++
      }
      if (freeze != null) draw()
      return bars
    },
    setActive(on) { active = !!on; if (active && onScreen) { resize(); start() } else stop() },
    setTempo(t) { const on = setTempo(t); phase = 0; return on },
    setPaused,
    // moves the rep on by d reps (1.5: the middle of the next rep, on the other side); the debug harness
    seek(d) { advance(d); draw() },
    // 1 normal, below 1 slow motion
    setSpeed(v) { speed = Math.min(2, Math.max(0.1, +v || 1)); tell() },
    // { slug: weight } or null: swaps the glow without rebuilding the scene (the settings switch, another exercise's muscles)
    setMuscles(m, tone = 'work') { glow.dispose(); glow = addGlow(rig, m, tone); if (freeze != null || !raf) draw(); return glow.count },
    quality: () => tier,
    dispose() {
      stop(); clearTimeout(idle); ro?.disconnect(); io?.disconnect(); controls.dispose(); glow.dispose()
      blob.geometry.dispose(); blob.material.map.dispose(); blob.material.dispose()
      for (const h of helds) h.rig?.dispose()
      scene.traverse(o => { if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose() })
      floor.material.dispose(); ground.material.dispose(); groundTex.dispose()
      gl.release()
      canvas.remove()
    },
  }
}

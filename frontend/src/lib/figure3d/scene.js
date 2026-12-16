import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { Mannequin, outlineMat, toon, COL } from './rig.js'
import { Track, N } from './anim.js'
import { buildStatic, held, lineMesh, setLine, stackMesh, plateRig, PLATED } from './equipment.js'
import { PATTERNS } from './patterns.js'
import { parseTempo } from '../tempo.js'

// The 3D exercise figure: a toon mannequin doing one movement pattern on its equipment, with real
// cast shadows, light spring physics (head bob, swinging rings and kettlebells, weight stacks that
// settle) and an orbit camera. Movement only, no muscle shading (the body map does
// that). Loaded with dynamic import() from components/ExerciseFigure3D.jsx so three.js stays out
// of the main bundle.

// Damped spring: x chases `target` at natural frequency w (rad/s) with damping ratio z. Sub-stepped so a
// slow frame cannot blow it up.
const _d = new THREE.Vector3()
function chase(x, v, target, w, z, dt) {
  for (let n = Math.ceil(dt * 90), h = dt / n; n > 0; n--) {
    v.addScaledVector(_d.subVectors(target, x), w * w * h).multiplyScalar(Math.max(0, 1 - 2 * z * w * h)); x.addScaledVector(v, h)
  }
}
const X1 = new THREE.Vector3(1, 0, 0), Y1 = new THREE.Vector3(0, 1, 0), Z1 = new THREE.Vector3(0, 0, 1)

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
function handsFor(pattern, params, spec) {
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

export function createFigure(host, { pattern, params, reduced = false, freeze = null, az, tempo = null }) {
  if (reduced && freeze == null) freeze = 0.5
  // Plates, dumbbells, rings, bands and stacks wear the app's accent (the user's choice, lime by default).
  // One shared material, so every figure follows; read where the figure mounts, so the theme applies.
  const acc = typeof getComputedStyle === 'function' ? getComputedStyle(host).getPropertyValue('--acc').trim() : ''
  try { toon(COL.blue).color.set(acc || '#84cc16') } catch { toon(COL.blue).color.set('#84cc16') }
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' })
  const PR = Math.min(window.devicePixelRatio || 1, 2)
  renderer.setPixelRatio(PR)
  renderer.domElement.style.cssText = 'display:block;width:100%;height:100%;touch-action:pan-y'
  host.appendChild(renderer.domElement)
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(32, 1, 0.05, 50)
  scene.add(new THREE.AmbientLight(0xffffff, 1.9))
  const sun = new THREE.DirectionalLight(0xffffff, 2.3); scene.add(sun, sun.target)
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap
  sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.025 // normalBias keeps rounded limbs from shadowing themselves in stripes
  const fill = new THREE.DirectionalLight(0xdfe8ff, 0.5); fill.position.set(-3, 1, -2); scene.add(fill)

  const controls = new OrbitControls(camera, renderer.domElement)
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

  const cur = new Float32Array(N)
  const helds = [], lines = [], stacks = []
  const tmpP = new THREE.Vector3(), tmpQ = new THREE.Quaternion(), tmpV = new THREE.Vector3(), tmpW = new THREE.Vector3(), tmpX = new THREE.Vector3()
  const tmpM = new THREE.Matrix4()
  const head = { p: new THREE.Vector3(), v: new THREE.Vector3() } // a point trailing the neck: the head bobs toward it
  let track, spec, staticGroup, period = 3.2, warm = false

  const nodePos = (name, out) => {
    if (name === 'hands') return out.copy(rig.hand.L).add(rig.hand.R).multiplyScalar(0.5)
    if (name === 'feet') return out.copy(rig.ankle.L).add(rig.ankle.R).multiplyScalar(0.5)
    rig.nodeFrame(name, out, tmpQ); return out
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

  // dt > 0 runs the springs; dt = 0 is the plain pose (camera fit, reduced motion, snapshots)
  let dtNow = 0
  function poseAt(u, time, idle, dt = 0) {
    dtNow = dt
    track.sample(u, cur)
    for (const s of ['L', 'R']) rig.handShape[s] = hands.shape[s] // a free hand drops flat once it reaches the floor (previous frame's height)
      || (rig.hand[s].y > 0 && rig.hand[s].y < 0.14 ? 'flat' : 'open')
    rig.apply(cur, spec.frames, time, idle)
    if (dt > 0) {
      rig.neck.getWorldPosition(tmpP)
      if (!warm) { head.p.copy(tmpP); head.v.set(0, 0, 0) }
      chase(head.p, head.v, tmpP, 11, 0.38, dt)
      rig.lag.subVectors(head.p, tmpP) // used by the next rig.apply
    } else rig.lag.set(0, 0, 0)
    for (const h of helds) { placeHeld(h); h.rig?.step(dt) }
    for (const l of lines) {
      const a = Array.isArray(l.from) ? tmpW.fromArray(l.from) : nodePos(l.from, tmpW)
      if (l.fromOff) a.add(tmpV.fromArray(l.fromOff)) // world offsets: a band leaves from under the sole, not the ankle
      let c
      if (l.along) { // a rigid lever arm that turns with a limb (machine arm on the shin or forearm): len metres down it
        rig.nodeFrame(l.along, tmpX, tmpQ)
        c = tmpX.set(0, -1, 0).applyQuaternion(tmpQ).multiplyScalar(l.len).add(a)
      } else { c = nodePos(l.to, tmpX); if (l.toOff) c.add(tmpV.fromArray(l.toOff)) }
      setLine(l.mesh, a, c)
    }
    // a weight stack rises by exactly the cable its handle has drawn out
    for (const s of stacks) {
      s.len = tmpW.fromArray(s.pulley).distanceTo(nodePos(s.to, tmpX))
      const goal = 0.09 + Math.min(Math.max(0, s.len - s.min), s.top - 0.55)
      if (dt > 0 && warm) { // the stack has weight: it overshoots a touch and settles
        for (let n = Math.ceil(dt * 90), h = dt / n; n > 0; n--) { s.vy = (s.vy + (goal - s.y) * 324 * h) * Math.max(0, 1 - 12 * h); s.y += s.vy * h }
      } else { s.y = goal; s.vy = 0 }
      const y = Math.max(0.09, s.y)
      s.mesh.position.set(s.at[0], y + 0.15, s.at[1])
      setLine(s.wire, tmpW.set(s.at[0], y + 0.3, s.at[1]), tmpX.set(s.at[0], s.top - 0.04, s.at[1]))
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
    const dist = r / Math.tan((camera.fov * Math.PI / 180) / 2) + 0.35
    const azr = (az ?? spec.cam?.az ?? 35) * Math.PI / 180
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
  spec = fn(params || {})
  spec.frames = { hL: 'c', hR: 'c', fL: 'w', fR: 'w', ...spec.frames }
  track = new Track(spec.keys)
  const hands = handsFor(pattern, params || {}, spec)
  rig.handGrip.L = rig.handGrip.R = hands.grip
  period = spec.period || 3.2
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
  const uOf = p => {
    if (!warp) return p
    let i = 0; while (i < 3 && p >= warp.at[i + 1]) i++
    return warp.u[i] + (warp.u[i + 1] - warp.u[i]) * (p - warp.at[i]) / Math.max(1e-6, warp.at[i + 1] - warp.at[i])
  }
  setTempo(tempo)
  staticGroup = buildStatic([...(spec.props || []), ...(spec.hprops || [])])
  scene.add(staticGroup)
  for (const h of spec.held || []) {
    const obj = held(h.name, h.o); scene.add(obj)
    helds.push({ ...h, obj, bob: new THREE.Vector3(), vel: new THREE.Vector3(), fixed: h.rot ? new THREE.Quaternion().setFromEuler(new THREE.Euler(...h.rot.map(d => d * Math.PI / 180))) : null })
  }
  for (const l of spec.lines || []) { const mesh = lineMesh(l.kind || 'cable'); scene.add(mesh); lines.push({ ...l, mesh }) }
  for (const s of spec.stacks || []) { const mesh = stackMesh(), wire = lineMesh('cable'); scene.add(mesh, wire); stacks.push({ ...s, mesh, wire, min: 0, len: 0, y: 0, vy: 0 }) }
  for (const s of stacks) { // slack-free length: the shortest the cable gets over one rep
    let m = Infinity
    for (let i = 0; i < 24; i++) { poseAt(i / 24, 0, 0); m = Math.min(m, s.len) }
    s.min = m
  }
  const bb = new THREE.Box3().setFromObject(staticGroup)

  // Matches the 3D box: re-fits only the renderer, the camera keeps the user's orbit.
  const resize = () => {
    const w = host.clientWidth, h = host.clientHeight
    if (!w || !h) return
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix()
    renderer.getDrawingBufferSize(outlineMat.uniforms.uRes.value)
    outlineMat.uniforms.uWidth.value = 2.1 * PR
  }
  resize()
  fitCamera(bb)
  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(resize) : null
  ro?.observe(host)

  let raf = 0, active = true, last = 0, time = 0, phase = 0.5, step = 0
  const draw = () => {
    if (freeze != null) poseAt(freeze, 0, 0)
    else poseAt(uOf(phase), time, 1, step)
    step = 0
    if (blob.visible) { rig.pelvis.getWorldPosition(tmpP); blob.position.set(tmpP.x, 0.003, tmpP.z) }
    controls.update()
    renderer.render(scene, camera)
  }
  const frame = now => {
    raf = requestAnimationFrame(frame)
    const dt = Math.min(0.1, Math.max(0, (now - last) / 1000)); last = now
    time += dt; step = dt; phase = (phase + dt / period) % 1
    draw()
    watch(dt)
  }
  // Phones: a small device starts lighter; frames that keep running long step the quality down (shadow map,
  // then pixel ratio, then soft blob shadow instead of cast shadows); nothing is drawn while off-screen.
  let tier = -1, slow = [], skip = 30
  function setTier(t) {
    if (t === tier) return
    tier = t
    renderer.setPixelRatio(t >= 2 ? 1 : t === 1 ? Math.min(PR, 1.5) : PR); resize()
    const shadows = t < 2
    if (renderer.shadowMap.enabled !== shadows) { renderer.shadowMap.enabled = shadows; scene.traverse(o => { if (o.material) o.material.needsUpdate = true }) }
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
    quality: () => tier,
    dispose() {
      stop(); ro?.disconnect(); io?.disconnect(); controls.dispose()
      blob.geometry.dispose(); blob.material.map.dispose(); blob.material.dispose()
      for (const h of helds) h.rig?.dispose()
      scene.traverse(o => { if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose() })
      floor.material.dispose(); ground.material.dispose(); groundTex.dispose()
      renderer.dispose(); renderer.forceContextLoss()
      renderer.domElement.remove()
    },
  }
}

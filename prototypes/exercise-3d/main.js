import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Mannequin, outlineMat } from './rig.js';
import { Track, N } from './anim.js';
import { buildStatic, held, lineMesh, setLine } from './equipment.js';
import { PATTERNS } from './patterns.js';
import { buildHighlight } from './muscles.js';
import { DEMO } from './exercises.js';

const Q = new URLSearchParams(location.search);
const FROZEN = Q.has('u') ? Math.min(1, Math.max(0, +Q.get('u'))) : null;

// ---------- renderer / scene ----------
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
const PR = Math.min(window.devicePixelRatio || 1, 2);
renderer.setPixelRatio(PR);
document.getElementById('stage').appendChild(renderer.domElement);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(32, 1, 0.05, 50);
scene.add(new THREE.AmbientLight(0xffffff, 1.9));
const sun = new THREE.DirectionalLight(0xffffff, 2.3); sun.position.set(2.5, 4, 3); scene.add(sun);
const fill = new THREE.DirectionalLight(0xdfe8ff, 0.5); fill.position.set(-3, 1, -2); scene.add(fill);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true; controls.dampingFactor = 0.08; controls.enablePan = false;
controls.autoRotate = Q.get('rotate') !== '0' && FROZEN === null; controls.autoRotateSpeed = 0.7;
controls.minDistance = 1.5; controls.maxDistance = 12;

// ground: faint grid disc
{
  const c = document.createElement('canvas'); c.width = c.height = 512;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(256, 256, 0, 256, 256, 256);
  grd.addColorStop(0, 'rgba(255,255,255,0.55)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 512, 512);
  g.globalCompositeOperation = 'source-atop'; g.strokeStyle = 'rgba(70,90,130,0.13)'; g.lineWidth = 2;
  for (let i = 0; i <= 512; i += 32) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 512); g.moveTo(0, i); g.lineTo(512, i); g.stroke(); }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(4.5, 4.5), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
  m.rotation.x = -Math.PI / 2; m.renderOrder = -2; scene.add(m);
}

// soft contact shadows: one instanced blob per body node + one for the equipment footprint
const BLOBS = 8;
const shadow = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
  transparent: true, depthWrite: false,
  vertexShader: `varying vec2 vUv; varying float vA;
    void main(){ vUv = uv; vA = instanceColor.r; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }`,
  fragmentShader: `varying vec2 vUv; varying float vA;
    void main(){ float d = length(vUv - 0.5) * 2.0; float a = 1.0 - smoothstep(0.0, 1.0, d); gl_FragColor = vec4(0.13, 0.17, 0.3, a * a * vA * 0.42); }`,
}), BLOBS);
shadow.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(BLOBS * 3), 3);
shadow.renderOrder = -1; shadow.frustumCulled = false; scene.add(shadow);

const rig = new Mannequin();
scene.add(rig.root);

// ---------- scene state for the current exercise ----------
let track = null, spec = null, staticGroup = null, period = 3.2;
const cur = new Float32Array(N);
const helds = [], lines = [];
const tmpP = new THREE.Vector3(), tmpQ = new THREE.Quaternion(), tmpV = new THREE.Vector3(), tmpW = new THREE.Vector3(), tmpX = new THREE.Vector3();
const tmpM = new THREE.Matrix4();
const X1 = new THREE.Vector3(1, 0, 0), Y1 = new THREE.Vector3(0, 1, 0), Z1 = new THREE.Vector3(0, 0, 1);
const blobM = new THREE.Matrix4(), blobS = new THREE.Vector3(), blobQ = new THREE.Quaternion();
let eqBlob = null;

function nodePos(name, out) {
  if (name === 'hands') return out.copy(rig.hand.L).add(rig.hand.R).multiplyScalar(0.5);
  if (name === 'feet') return out.copy(rig.ankle.L).add(rig.ankle.R).multiplyScalar(0.5);
  rig.nodeFrame(name, out, tmpQ); return out;
}

function placeHeld(h) {
  const o = h.obj;
  if (h.node === 'hands' || h.node === 'feet') {
    const A = h.node === 'hands' ? rig.hand : rig.ankle;
    o.position.copy(A.L).add(A.R).multiplyScalar(0.5);
    if (h.fixed) o.quaternion.copy(h.fixed);
    else { tmpV.subVectors(A.L, A.R); const l = tmpV.length(); if (l > 1e-4) o.quaternion.setFromUnitVectors(X1, tmpV.multiplyScalar(1 / l)); }
  } else {
    rig.nodeFrame(h.node, o.position, o.quaternion);
    if (h.axis) { // handle axis: chest-frame axis, orthogonalised against the forearm (or world up)
      rig.chest.getWorldQuaternion(tmpQ);
      const Y = tmpW.copy(Y1); if (!h.grav) Y.applyQuaternion(o.quaternion);
      const Xa = tmpV.copy(h.axis === 'x' ? X1 : Z1).applyQuaternion(tmpQ);
      Xa.addScaledVector(Y, -Xa.dot(Y)).normalize();
      tmpX.crossVectors(Xa, Y);
      tmpM.makeBasis(Xa, Y, tmpX); o.quaternion.setFromRotationMatrix(tmpM);
    }
  }
  if (h.off) { tmpV.fromArray(h.off).applyQuaternion(o.quaternion); o.position.add(tmpV); }
}

function setBlob(i, x, y, z, size, alpha, fade = 1.4) {
  const h = Math.max(0, y);
  const k = Math.max(0, 1 - h / fade);
  blobS.set(size * (1 + h * 0.7), 1, size * (1 + h * 0.7));
  blobM.compose(tmpP.set(x, 0.003, z), blobQ.identity(), blobS);
  shadow.setMatrixAt(i, blobM);
  shadow.instanceColor.setX(i, alpha * k);
}
const headP = new THREE.Vector3(), chestP = new THREE.Vector3(), pelP = new THREE.Vector3();
function updateShadows() {
  rig.head.getWorldPosition(headP); rig.chest.getWorldPosition(chestP); rig.pelvis.getWorldPosition(pelP);
  setBlob(0, pelP.x, pelP.y - 0.3, pelP.z, 0.55, 0.9);
  setBlob(1, chestP.x, chestP.y - 0.3, chestP.z, 0.55, 0.7);
  setBlob(2, headP.x, headP.y - 0.3, headP.z, 0.4, 0.5);
  setBlob(3, rig.hand.L.x, rig.hand.L.y - 0.05, rig.hand.L.z, 0.16, 0.8, 0.35);
  setBlob(4, rig.hand.R.x, rig.hand.R.y - 0.05, rig.hand.R.z, 0.16, 0.8, 0.35);
  setBlob(5, rig.ankle.L.x, rig.ankle.L.y - 0.07, rig.ankle.L.z + 0.04, 0.3, 1, 0.8);
  setBlob(6, rig.ankle.R.x, rig.ankle.R.y - 0.07, rig.ankle.R.z + 0.04, 0.3, 1, 0.8);
  if (eqBlob) { blobM.compose(tmpP.set(eqBlob.x, 0.002, eqBlob.z), blobQ.identity(), blobS.set(eqBlob.w, 1, eqBlob.d)); shadow.setMatrixAt(7, blobM); shadow.instanceColor.setX(7, 0.55); }
  else shadow.instanceColor.setX(7, 0);
  shadow.instanceMatrix.needsUpdate = true; shadow.instanceColor.needsUpdate = true;
}

function poseAt(u, time, idle) {
  track.sample(u, cur);
  rig.apply(cur, spec.frames, time, idle);
  for (const h of helds) placeHeld(h);
  for (const l of lines) {
    const a = Array.isArray(l.from) ? tmpW.fromArray(l.from) : nodePos(l.from, tmpW);
    setLine(l.mesh, a, nodePos(l.to, tmpX));
  }
}

function disposeGroup(g) { g.traverse((o) => { if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose(); }); }

function loadPattern(pattern, params) {
  const fn = PATTERNS[pattern] || PATTERNS.stretch_static;
  if (!PATTERNS[pattern]) console.warn('[patterns] unknown pattern', pattern);
  spec = fn(params || {});
  spec.frames = { hL: 'c', hR: 'c', fL: 'w', fR: 'w', ...spec.frames };
  track = new Track(spec.keys);
  period = spec.period || 3.2;
  if (staticGroup) { scene.remove(staticGroup); disposeGroup(staticGroup); }
  staticGroup = buildStatic([...(spec.props || []), ...(spec.hprops || [])]);
  scene.add(staticGroup);
  for (const h of helds) { scene.remove(h.obj); disposeGroup(h.obj); }
  helds.length = 0;
  for (const h of spec.held || []) {
    const obj = held(h.name, h.o); scene.add(obj);
    helds.push({ ...h, obj, fixed: h.rot ? new THREE.Quaternion().setFromEuler(new THREE.Euler(...h.rot.map((d) => d * Math.PI / 180))) : null });
  }
  for (const l of lines) scene.remove(l.mesh);
  lines.length = 0;
  for (const l of spec.lines || []) { const mesh = lineMesh(l.kind || 'cable'); scene.add(mesh); lines.push({ ...l, mesh }); }
  // equipment footprint shadow
  const bb = new THREE.Box3().setFromObject(staticGroup);
  eqBlob = bb.isEmpty() ? null : { x: (bb.min.x + bb.max.x) / 2, z: (bb.min.z + bb.max.z) / 2, w: (bb.max.x - bb.min.x) * 1.3 + 0.3, d: (bb.max.z - bb.min.z) * 1.3 + 0.3 };
  fitCamera(bb);
}

function fitCamera(eqBox) {
  const box = new THREE.Box3();
  for (let i = 0; i < 8; i++) {
    poseAt(i / 8, 0, 0);
    rig.head.getWorldPosition(tmpP); box.expandByPoint(tmpP.setY(tmpP.y + 0.35));
    for (const p of [rig.hand.L, rig.hand.R, rig.ankle.L, rig.ankle.R]) box.expandByPoint(p);
    rig.pelvis.getWorldPosition(tmpP); box.expandByPoint(tmpP);
  }
  box.expandByPoint(tmpP.set(box.min.x, 0, box.min.z));
  if (!eqBox.isEmpty()) { const e = eqBox.clone(); box.union(e.intersect(new THREE.Box3(box.min.clone().subScalar(0.4), box.max.clone().addScalar(0.4)))); }
  box.expandByScalar(0.2);
  const c = box.getCenter(new THREE.Vector3()), s = box.getSize(new THREE.Vector3());
  const r = Math.max(s.y, Math.hypot(s.x, s.z) * 0.92) / 2 / Math.min(1, camera.aspect);
  const dist = r / Math.tan((camera.fov * Math.PI / 180) / 2) + 0.35;
  const az = (Q.has('az') ? +Q.get('az') : spec.cam?.az ?? 35) * Math.PI / 180;
  const el = (Q.has('el') ? +Q.get('el') : spec.cam?.el ?? 12) * Math.PI / 180;
  controls.target.copy(c);
  camera.position.set(c.x + Math.sin(az) * Math.cos(el) * dist, c.y + Math.sin(el) * dist, c.z + Math.cos(az) * Math.cos(el) * dist);
  camera.updateProjectionMatrix(); controls.update();
}

// ---------- UI ----------
const $ = (id) => document.getElementById(id);
let list = DEMO;
const chips = (el, arr, cls) => { el.replaceChildren(...[].concat(arr || []).map((t) => Object.assign(document.createElement('span'), { className: 'chip ' + cls, textContent: t }))); };
function show(ex) {
  $('name').textContent = ex.name;
  $('eq').textContent = [ex.equipment, ex.pattern.replace(/_/g, ' ')].filter(Boolean).join(' · ');
  chips($('tg'), ex.target, 't'); chips($('sec'), ex.secondaryMuscles, 's');
  rig.setHighlight(buildHighlight(ex.target, ex.secondaryMuscles));
  loadPattern(ex.pattern, ex.params);
  for (const b of $('list').children) b.classList.toggle('on', b.dataset.id === ex.id);
}
function renderList() {
  const q = $('q').value.trim().toLowerCase();
  const hits = [];
  for (const ex of list) { if (!q || ex.name.toLowerCase().includes(q) || ex.id.includes(q)) { hits.push(ex); if (hits.length >= 250) break; } }
  $('list').replaceChildren(...hits.map((ex) => {
    const b = document.createElement('button'); b.dataset.id = ex.id;
    b.innerHTML = '<b></b><small></small>'; b.firstChild.textContent = ex.name; b.lastChild.textContent = ex.pattern.replace(/_/g, ' ');
    b.onclick = () => { show(ex); history.replaceState(null, '', '?id=' + ex.id); };
    return b;
  }));
}
$('q').addEventListener('input', renderList);

// ---------- loop ----------
let last = performance.now(), time = 0, phase = 0;
const FPS = Q.get('fps') === '1';
const ft = new Float32Array(240), ftSort = new Float32Array(240);
let ftN = 0, ftI = 0, fpsNext = 0;
if (FPS) $('fps').hidden = false;
if (Q.get('ui') === '0') { $('card').hidden = true; $('pick').hidden = true; }
function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
  renderer.getDrawingBufferSize(outlineMat.uniforms.uRes.value);
  outlineMat.uniforms.uWidth.value = 2.1 * PR;
}
addEventListener('resize', resize); resize();

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, Math.max(0, (now - last) / 1000)); last = now;
  if (track) {
    if (FROZEN !== null) poseAt(FROZEN, 0, 0);
    else { time += dt; phase = (phase + dt / period) % 1; poseAt(phase, time, 1); }
    updateShadows();
  }
  controls.update(dt);
  renderer.render(scene, camera);
  if (FPS) {
    ft[ftI] = dt * 1000; ftI = (ftI + 1) % ft.length; ftN = Math.min(ft.length, ftN + 1);
    if (now > fpsNext && ftN > 10) {
      fpsNext = now + 500;
      let s = 0; for (let i = 0; i < ftN; i++) s += ft[i];
      ftSort.set(ft); const v = ftSort.subarray(0, ftN); v.sort();
      const p95 = v[Math.min(ftN - 1, Math.floor(ftN * 0.95))];
      $('fps').textContent = `${(1000 / (s / ftN)).toFixed(0)} fps · p95 ${p95.toFixed(1)} ms · ${renderer.info.render.calls} draws`;
      window.__fps = { fps: 1000 / (s / ftN), p95, calls: renderer.info.render.calls };
    }
  }
}

// diagnostics for automated checks: IK misses, lowest sole / hand heights over a rep
window.__diag = (steps = 24) => {
  const r = { miss: { hL: 0, hR: 0, fL: 0, fR: 0 }, minSole: 9, maxSole: -9, minHand: 9 };
  for (let i = 0; i < steps; i++) {
    poseAt(i / steps, 0, 0);
    for (const k in r.miss) r.miss[k] = Math.max(r.miss[k], rig.reach[k]);
    for (const a of [rig.ankle.L, rig.ankle.R]) { r.minSole = Math.min(r.minSole, a.y - 0.07); r.maxSole = Math.max(r.maxSole, a.y - 0.07); }
    r.minHand = Math.min(r.minHand, rig.hand.L.y, rig.hand.R.y);
  }
  for (const k in r.miss) r.miss[k] = +r.miss[k].toFixed(3);
  r.minSole = +r.minSole.toFixed(3); r.maxSole = +r.maxSole.toFixed(3); r.minHand = +r.minHand.toFixed(3);
  return r;
};
window.__patterns = Object.keys(PATTERNS);
window.__scene = scene; window.__rig = rig; window.__cam = camera;

// ---------- boot ----------
(async () => {
  try {
    const res = await fetch('./index.json');
    if (res.ok) { const data = await res.json(); if (Array.isArray(data) && data.length) list = data; }
  } catch { /* classifier output not there yet: demo list */ }
  renderList();
  if (Q.has('pattern')) {
    let params = {};
    try { params = JSON.parse(Q.get('params') || '{}'); } catch { console.warn('bad params json'); }
    const ex = { id: 'debug', name: Q.get('pattern').replace(/_/g, ' '), equipment: params.equipment || '', target: Q.get('t') || '', secondaryMuscles: [], pattern: Q.get('pattern'), params };
    show(ex);
  } else show(list.find((e) => e.id === Q.get('id')) || list.find((e) => e.id === '0025') || list[0]);
  document.body.dataset.ready = '1';
  requestAnimationFrame(frame);
})();

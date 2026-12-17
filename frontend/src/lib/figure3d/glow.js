// The worked muscles on the 3D figure: a pulsing red glow over the part of the body each one sits on, brighter
// for the target than for the helpers. Muscle names are the body map's slugs (lib/muscles.ts MUSCLES), so the
// figure lights what the Muscles tab shades. Each glow is a thin shell over one mannequin part (rig.js
// parts), masked in the part's own coordinates: the lathe parts turn around their y axis, so the mask is a
// direction around that axis (front, back, a side) and a band of heights along it.
//
// Part frames: torso parts face +z with the figure's left on +x. Limb parts (rig.js solve) run down -y from
// the joint, +z is the front of the limb (the side a knee points to, the front of the upper arm) and +x is
// the same world side for both limbs, so the inside of a leg is -x on the left and +x on the right.
import * as THREE from 'three';

// side: 'in' / 'out' turn a +x direction toward the body's midline or away from it, per limb.
// dir: [x, z] around the part's axis, cone: how far round from it (1 a sliver, -1 all round), y: [from, to].
// sym: mirror x, for a pair of muscles on one torso part (lats, obliques, serratus).
const ALL = { dir: [0, 1], cone: -2 };
export const REGIONS = {
  chest: [{ part: 'chest', dir: [0, 1], cone: 0.35, y: [0.05, 0.27] }],
  'front-delts': [{ part: 'upper', dir: [0, 1], cone: -0.25, y: [-0.1, 0.1] }],
  'side-delts': [{ part: 'upper', dir: [1, 0], side: 'out', cone: -0.2, y: [-0.1, 0.1] }],
  'rear-delts': [{ part: 'upper', dir: [0, -1], cone: -0.25, y: [-0.1, 0.1] }],
  deltoids: [{ part: 'upper', ...ALL, y: [-0.1, 0.1] }],
  trapezius: [{ part: 'chest', dir: [0, -1], cone: -0.35, y: [0.2, 0.34] }, { part: 'neck', dir: [0, -1], cone: -0.2, y: [-0.1, 0.2] }],
  'upper-back': [{ part: 'chest', dir: [0, -1], cone: 0.25, y: [0.06, 0.28] }],
  lats: [{ part: 'chest', dir: [0.7, -0.7], sym: true, cone: 0.25, y: [-0.06, 0.22] }, { part: 'waist', dir: [0.7, -0.7], sym: true, cone: 0.35, y: [0.04, 0.17] }],
  serratus: [{ part: 'chest', dir: [0.8, 0.6], sym: true, cone: 0.45, y: [-0.05, 0.13] }],
  biceps: [{ part: 'upper', dir: [0, 1], cone: -0.1, y: [-0.23, -0.05] }],
  triceps: [{ part: 'upper', dir: [0, -1], cone: -0.1, y: [-0.23, -0.03] }],
  forearm: [{ part: 'fore', ...ALL, y: [-0.24, 0.02] }],
  abs: [{ part: 'waist', dir: [0, 1], cone: 0.35, y: [-0.04, 0.17] }, { part: 'chest', dir: [0, 1], cone: 0.4, y: [-0.07, 0.05] }, { part: 'pelvis', dir: [0, 1], cone: 0.4, y: [-0.02, 0.1] }],
  obliques: [{ part: 'waist', dir: [1, 0], sym: true, cone: 0.55, y: [-0.04, 0.17] }, { part: 'pelvis', dir: [1, 0], sym: true, cone: 0.6, y: [0, 0.1] }],
  'lower-back': [{ part: 'waist', dir: [0, -1], cone: 0.35, y: [-0.04, 0.17] }, { part: 'pelvis', dir: [0, -1], cone: 0.4, y: [0.02, 0.1] }],
  gluteal: [{ part: 'pelvis', dir: [0, -1], cone: 0.1, y: [-0.15, 0.06] }],
  'hip-flexors': [{ part: 'pelvis', dir: [0, 1], cone: 0.35, y: [-0.13, 0.02] }, { part: 'thigh', dir: [0, 1], cone: 0, y: [-0.12, 0.02] }],
  quadriceps: [{ part: 'thigh', dir: [0, 1], cone: -0.15, y: [-0.33, -0.02] }],
  hamstring: [{ part: 'thigh', dir: [0, -1], cone: -0.15, y: [-0.33, -0.02] }],
  adductors: [{ part: 'thigh', dir: [1, 0], side: 'in', cone: 0.2, y: [-0.26, 0] }],
  calves: [{ part: 'shin', dir: [0, -1], cone: -0.1, y: [-0.3, 0] }],
  tibialis: [{ part: 'shin', dir: [0, 1], cone: 0.15, y: [-0.3, -0.02] }],
};

// Red where a muscle works; a cool blue on a stretch, where the muscle lengthens and you should feel the pull.
export const TONES = { work: new THREE.Color(0xff2d1f), stretch: new THREE.Color(0x2f9bff) };
const vertexShader = `uniform float uInflate; varying vec3 vP; varying vec3 vN; varying vec3 vV;
  void main(){
    vP = position;
    vec4 mv = modelViewMatrix * vec4(position + normal * uInflate, 1.0);
    vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz);
    gl_Position = projectionMatrix * mv;
  }`;
// The mask is a soft blob, not a painted band: it fades from the middle of the muscle out to its edges, so
// the light seems to come from under the skin. uHalo: the outer shell, only its rim, a haze past the outline.
const fragmentShader = `uniform vec3 uColor; uniform vec2 uDir; uniform float uCone; uniform float uSym; uniform vec2 uY;
  uniform float uLevel; uniform float uPulse; uniform float uHalo;
  varying vec3 vP; varying vec3 vN; varying vec3 vV;
  void main(){
    vec2 d = vP.xz; float l = length(d); d = l > 1e-4 ? d / l : vec2(0.0, 1.0);
    if (uSym > 0.5) d.x = abs(d.x);
    float m = uCone < -1.5 ? 1.0 : smoothstep(uCone - 0.45, uCone + 0.6, dot(d, uDir));
    float c = 0.5 * (uY.x + uY.y), h = max(0.02, 0.5 * (uY.y - uY.x) + 0.03);
    m *= 1.0 - smoothstep(0.3, 1.0, abs(vP.y - c) / h);
    float rim = 1.0 - abs(dot(normalize(vN), normalize(vV)));
    float a = uHalo > 0.5 ? m * pow(rim, 2.2) * 0.7 : m * (0.46 + 0.5 * pow(rim, 1.5));
    a = clamp(a * uLevel * uPulse, 0.0, 0.85);
    if (a < 0.004) discard;
    gl_FragColor = vec4(uColor * (1.0 + 0.3 * rim), a);
  }`;

function glowMat(r, sx, level, halo, color) {
  let [x, z] = r.dir;
  if (r.side === 'in') x = -sx * x; else if (r.side === 'out') x = sx * x;
  return new THREE.ShaderMaterial({
    vertexShader, fragmentShader, transparent: true, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    uniforms: {
      uColor: { value: color }, uDir: { value: new THREE.Vector2(x, z).normalize() }, uCone: { value: r.cone },
      uSym: { value: r.sym ? 1 : 0 }, uY: { value: new THREE.Vector2(r.y[0], r.y[1]) },
      uLevel: { value: level }, uPulse: { value: 1 }, uHalo: { value: halo ? 1 : 0 }, uInflate: { value: halo ? 0.022 : 0.004 },
    },
  });
}

/**
 * Glow shells on `rig` for `muscles` ({ slug: weight }, any scale: the strongest becomes 1), in `tone` ('work' red,
 * 'stretch' blue). Returns
 * { pulse(k), dispose() }; pulse(null) holds a steady glow (reduced motion, still frames).
 */
export function addGlow(rig, muscles, tone = 'work') {
  const color = TONES[tone] || TONES.work;
  const shells = [];
  const w = Object.entries(muscles || {}).filter(([m, v]) => v > 0 && REGIONS[m]);
  const max = Math.max(0, ...w.map(([, v]) => v));
  for (const [m, v] of w) {
    // the target glows full, a helper at about half: never so faint it reads as nothing
    const level = 0.45 + 0.55 * (v / max);
    for (const r of REGIONS[m]) {
      for (const part of rig.parts[r.part] || []) {
        const sx = part.userData.side === 'R' ? -1 : 1;
        for (const halo of [false, true]) {
          const shell = new THREE.Mesh(part.geometry, glowMat(r, sx, level, halo, color));
          shell.renderOrder = halo ? 3 : 2; shell.castShadow = shell.receiveShadow = false;
          part.add(shell); shells.push(shell);
        }
      }
    }
  }
  return {
    count: shells.length,
    // k: how hard the muscles work right now, 0..1 (scene.js follows the rep); null: a steady glow
    pulse(k) {
      k = k == null ? 0.9 : 0.5 + 0.5 * Math.min(1, Math.max(0, k));
      for (const s of shells) {
        const u = s.material.uniforms; u.uPulse.value = k;
        if (u.uHalo.value) u.uInflate.value = 0.014 + 0.016 * k; // the haze breathes out and in with it
      }
    },
    dispose() { for (const s of shells) { s.removeFromParent(); s.material.dispose(); } shells.length = 0; },
  };
}

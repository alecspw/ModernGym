// Where each prop line starts and ends on a posed rig, shared by scene.js and the grip tests. Every end that
// names a body node (handL, handR, hands, footL...) is read from the rig on the frame it is drawn, so a rope,
// band, cable or strap can only move with the hand or foot that holds it.
import * as THREE from 'three'

const SWAP = { handL: 'handR', handR: 'handL', footL: 'footR', footR: 'footL' }
export const swapNode = n => (typeof n === 'string' && SWAP[n]) || n
export const flipX = a => (Array.isArray(a) ? [-a[0], ...a.slice(1)] : a)
const _q = new THREE.Quaternion(), _a = new THREE.Vector3(), _m = new THREE.Vector3()

export function nodePos(rig, name, out) {
  if (name === 'hands') return out.copy(rig.hand.L).add(rig.hand.R).multiplyScalar(0.5)
  if (name === 'feet') return out.copy(rig.ankle.L).add(rig.ankle.R).multiplyScalar(0.5)
  rig.nodeFrame(name, out, _q); return out
}

// The knot of a rope attachment: just below the hands, on the cable's side. Its two strands run from it into
// each hand, so the rope opens and closes with them (a face pull, a rope pushdown) instead of hanging rigid.
export const KNOT = 0.13
function knotPos(rig, anchor, flipped, out) {
  nodePos(rig, 'hands', _m)
  if (Array.isArray(anchor)) _a.fromArray(flipped ? flipX(anchor) : anchor)
  else nodePos(rig, flipped ? swapNode(anchor) : anchor, _a)
  _a.sub(_m); const l = _a.length()
  return out.copy(_m).addScaledVector(l > 1e-5 ? _a.multiplyScalar(1 / l) : _a.set(0, -1, 0), Math.min(KNOT, l * 0.5))
}

function end(rig, l, ref, off, flipped, out) {
  const r = flipped ? swapNode(ref) : ref
  if (r === 'knot') knotPos(rig, l.knot, flipped, out)
  else if (Array.isArray(r)) out.fromArray(flipped ? flipX(r) : r)
  else nodePos(rig, r, out)
  if (off) out.add(_a.fromArray(flipped ? flipX(off) : off))
  return out
}

// a and c receive the two ends of line `l` (see patterns.js hold()); flipped: the figure works the other side.
export function lineEnds(rig, l, flipped, a, c) {
  end(rig, l, l.from, l.fromOff, flipped, a)
  if (l.along) { // a rigid lever arm that turns with a limb (machine arm on the shin or forearm): len metres down it
    rig.nodeFrame(flipped ? swapNode(l.along) : l.along, c, _q)
    c.set(0, -1, 0).applyQuaternion(_q).multiplyScalar(l.len).add(a)
  } else end(rig, l, l.to, l.toOff, flipped, c)
}

// One WebGL renderer for every 3D figure on screen. Phones allow only a handful of WebGL contexts (Safari about
// eight, older Androids fewer) and each costs memory, so a list of moving figures would lose the oldest ones.
// Instead each figure owns a plain 2D canvas: it draws its scene into the corner of the shared renderer and
// copies that corner across, in the same frame (so no preserveDrawingBuffer is needed). The renderer only
// grows, and is released a moment after the last figure goes, so flipping between exercises keeps it warm.
import * as THREE from 'three'
import { outlineMat } from './rig.js'

let gl = null, users = 0, idle = 0

function create() {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' })
  renderer.setPixelRatio(1) // figures pass device pixels
  renderer.setScissorTest(true)
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap
  return { renderer, w: 0, h: 0 }
}

/** A handle on the shared renderer; throws where there is no WebGL (the caller shows its fallback). */
export function acquireGL() {
  clearTimeout(idle)
  if (!gl) gl = create()
  users++
  let live = true
  return {
    renderer: gl.renderer,
    /** Draws `scene` through `camera` at w x h device pixels and copies it onto `ctx` (a 2D context that size). */
    draw(scene, camera, w, h, ctx) {
      if (!live || !w || !h) return
      const g = gl
      if (w > g.w || h > g.h) { g.w = Math.max(g.w, w); g.h = Math.max(g.h, h); g.renderer.setSize(g.w, g.h, false) }
      const y = g.h - h // WebGL counts rows from the bottom, drawImage from the top
      g.renderer.setViewport(0, y, w, h); g.renderer.setScissor(0, y, w, h)
      outlineMat.uniforms.uRes.value.set(w, h) // the outline is a fixed pixel width of this figure's view
      g.renderer.setClearColor(0x000000, 0); g.renderer.clear()
      g.renderer.render(scene, camera)
      ctx.clearRect(0, 0, w, h)
      ctx.drawImage(g.renderer.domElement, 0, 0, w, h, 0, 0, w, h)
    },
    release() {
      if (!live) return
      live = false
      if (--users > 0) return
      idle = setTimeout(() => { if (users || !gl) return; gl.renderer.dispose(); gl.renderer.forceContextLoss(); gl = null }, 4000)
    },
  }
}

/** For the tests and the debug harness: how many figures share the renderer now. */
export const sharedUsers = () => users

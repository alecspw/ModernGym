import { useEffect, useRef, useState } from 'react'
import { reducedMotion } from '../lib/display-prefs.js'
import { t } from '../lib/i18n.js'

// One exercise as a 3D figure you can drag around. three.js and the scene load on first mount
// (dynamic import), so none of it is in the main bundle. `active` false pauses drawing while the
// canvas stays mounted, which keeps its angle and phase for when the Movement tab comes back.
// The renderer, geometries and listeners are released on unmount. `onError`: no WebGL.
export default function ExerciseFigure3D({ pattern, params, load = null, tempo = null, active = true, onError }) {
  const host = useRef(null)
  const fig = useRef(null)
  const on = useRef(active)
  const [bars, setBars] = useState(0)
  const loadRef = useRef(load)
  loadRef.current = load
  const tempoRef = useRef(tempo)
  tempoRef.current = tempo
  on.current = active
  const key = JSON.stringify(params || {})
  useEffect(() => {
    let dead = false
    import('../lib/figure3d/scene.js').then(m => {
      if (dead) return
      fig.current = m.createFigure(host.current, { pattern, params, reduced: reducedMotion(), tempo: tempoRef.current })
      fig.current.setActive(on.current && !document.hidden)
      setBars(fig.current.setPlates(loadRef.current))
    }).catch(() => { if (!dead) onError?.() })
    return () => { dead = true; fig.current?.dispose(); fig.current = null }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pattern, key])
  useEffect(() => { fig.current?.setActive(active) }, [active])
  // App hidden (tab switched, phone locked): stop drawing; resume when visible and still `active`.
  useEffect(() => {
    const onVis = () => fig.current?.setActive(on.current && !document.hidden)
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [])
  // The figure moves at the exercise's tempo (3-1-1-0) when it has one.
  useEffect(() => { fig.current?.setTempo(tempo) }, [tempo])
  // Plates go in through the handle, not params: params rebuild the whole scene.
  const loadKey = JSON.stringify(load)
  useEffect(() => { if (fig.current) setBars(fig.current.setPlates(load)) }, [loadKey]) // eslint-disable-line react-hooks/exhaustive-deps
  const base = t('3D figure of the movement. Drag to rotate.')
  const label = bars && load ? base + ' ' + (load.length ? t('Bar loaded with {0}', load.join(' + ')) : '') : base
  return <div ref={host} className="fig3d" role="img" aria-label={label} />
}

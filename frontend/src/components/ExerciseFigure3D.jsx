import { useEffect, useRef, useState } from 'react'
import { reducedMotion } from '../lib/display-prefs.js'
import { t } from '../lib/i18n.js'
import Icon from './Icon.jsx'

// One exercise as a 3D figure you can drag around. three.js and the scene load on first mount
// (dynamic import), so none of it is in the main bundle. `active` false pauses drawing while the
// canvas stays mounted, which keeps its angle and phase for when the Movement tab comes back.
// The renderer, geometries and listeners are released on unmount. `onError`: no WebGL.
// `muscles`: { slug: weight } to glow on the body (lib/figure3d/glow.js), null for none (the setting is off);
// `glowTone` 'stretch' turns it blue, where a stretch pulls rather than a muscle working.
// A tap on the figure pauses it (a sideways drag then steps through the rep); the corner button plays it slowly.
export default function ExerciseFigure3D({ pattern, params, load = null, tempo = null, muscles = null, glowTone = 'work', active = true, onError }) {
  const host = useRef(null)
  const fig = useRef(null)
  const on = useRef(active)
  const [bars, setBars] = useState(0)
  const [state, setState] = useState({ paused: false, speed: 1 })
  const [still, setStill] = useState(false)
  const loadRef = useRef(load)
  loadRef.current = load
  const tempoRef = useRef(tempo)
  tempoRef.current = tempo
  const musclesRef = useRef(muscles)
  musclesRef.current = muscles
  const toneRef = useRef(glowTone)
  toneRef.current = glowTone
  on.current = active
  const key = JSON.stringify(params || {})
  useEffect(() => {
    let dead = false
    import('../lib/figure3d/scene.js').then(m => {
      if (dead) return
      fig.current = m.createFigure(host.current, { pattern, params, reduced: reducedMotion(), tempo: tempoRef.current, muscles: musclesRef.current, glowTone: toneRef.current, onState: s => { if (!dead) setState(s) } })
      setStill(reducedMotion()); setState({ paused: false, speed: 1 })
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
  // The glow goes in through the handle too, so the settings switch does not rebuild the scene.
  const musclesKey = JSON.stringify(muscles) + glowTone
  useEffect(() => { fig.current?.setMuscles?.(muscles, glowTone) }, [musclesKey]) // eslint-disable-line react-hooks/exhaustive-deps
  // Plates go in through the handle, not params: params rebuild the whole scene.
  const loadKey = JSON.stringify(load)
  useEffect(() => { if (fig.current) setBars(fig.current.setPlates(load)) }, [loadKey]) // eslint-disable-line react-hooks/exhaustive-deps
  const base = t('3D figure of the movement. Drag to rotate.')
  const label = bars && load ? base + ' ' + (load.length ? t('Bar loaded with {0}', load.join(' + ')) : '') : base
  const slow = state.speed < 1
  return (
    <div className="fig3d">
      <div ref={host} className="fig3d-host" role="img" aria-label={label} />
      {state.paused && <div className="fig3d-hint" aria-live="polite">{t('Paused. Drag sideways to step through the rep.')}</div>}
      {!still && (
        <button type="button" className={'fig3d-slow' + (slow ? ' on' : '')} aria-pressed={slow} aria-label={t('Slow motion')} title={t('Slow motion')}
          onClick={() => fig.current?.setSpeed?.(slow ? 1 : 0.4)}>
          <Icon name="gauge" size={18} />
        </button>
      )}
    </div>
  )
}

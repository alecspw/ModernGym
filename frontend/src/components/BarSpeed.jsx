import { useEffect, useRef, useState } from 'react'
import { useUI } from '../store/useUI.js'
import { t } from '../lib/i18n.js'
import { haptic } from '../lib/haptics.js'
import { barSpeedReps, velocityLoss, fmtVel } from '../lib/bar-speed.js'
import { Button } from './ui.jsx'

// "Measure bar speed" (ModernGym list #7, lib/bar-speed.js): the phone on the bar records the set
// through its motion sensor, then shows each rep's mean lifting speed and the speed lost across
// the set. "Save to set" keeps the speeds on the set row (`vel`, m/s per rep).

export function barSpeedSheet({ name, onSave }) {
  useUI.getState().openSheet(close => <BarSpeed name={name} close={close} onSave={v => { close(); onSave(v) }} />)
}

const supported = () => typeof window !== 'undefined' && 'DeviceMotionEvent' in window

function BarSpeed({ name, close, onSave }) {
  const [phase, setPhase] = useState('ready')          // ready | recording | done | denied
  const [reps, setReps] = useState([])
  const samples = useRef([])
  const listener = useRef(null)
  const stopListening = () => { if (listener.current) window.removeEventListener('devicemotion', listener.current); listener.current = null }
  // The sheet can be swiped away while iOS still asks for motion access: no listener after that.
  const alive = useRef(true)
  useEffect(() => { alive.current = true; return () => { alive.current = false; stopListening() } }, [])

  const start = async () => {
    // iOS asks once, and only from a tap.
    const DME = window.DeviceMotionEvent
    if (DME && typeof DME.requestPermission === 'function') {
      try { if (await DME.requestPermission() !== 'granted') { if (alive.current) setPhase('denied'); return } } catch { if (alive.current) setPhase('denied'); return }
      if (!alive.current) return
    }
    stopListening()
    samples.current = []
    listener.current = e => {
      const g = e.accelerationIncludingGravity
      if (!g || g.x == null) return
      samples.current.push({ t: performance.now(), x: g.x, y: g.y, z: g.z })
    }
    window.addEventListener('devicemotion', listener.current)
    haptic('medium')
    setPhase('recording')
  }
  const stop = () => {
    stopListening()
    setReps(barSpeedReps(samples.current))
    haptic('success')
    setPhase('done')
  }
  const loss = velocityLoss(reps.map(r => r.mean))
  const best = reps.length ? Math.max(...reps.map(r => r.mean)) : 0

  return <>
    <h3>{t('Bar speed')}</h3>
    {name && <div className="muted small" style={{ marginBottom: 10 }}>{name}</div>}
    {!supported() || phase === 'denied'
      ? <div className="empty">{phase === 'denied' ? t('Motion access was refused. Allow it in the phone’s settings to measure bar speed.') : t('This device has no motion sensor to measure with.')}</div>
      : phase === 'ready' ? <div className="muted small bs-how">{t('Strap the phone to the bar, or hold it flat against it, screen up. Tap Start, do the set, then tap Stop.')}</div>
        : phase === 'recording' ? <div className="bs-live" role="status" aria-live="polite"><span className="bs-dot" aria-hidden="true" />{t('Recording. Lift when ready.')}</div>
          : <>
            {reps.length ? <div className="bs-reps" data-bar-speed>
              {reps.map((r, i) => <div key={i} className="bs-rep">
                <span className="bs-n">{t('Rep {0}', i + 1)}</span>
                <span className="bs-bar" aria-hidden="true"><span style={{ width: `${Math.round((r.mean / best) * 100)}%` }} /></span>
                <span className="bs-v">{t('{0} m/s', fmtVel(r.mean))}</span>
              </div>)}
              {loss != null && <div className="small muted" style={{ marginTop: 8 }}>{t('Speed lost across the set: {0}%', Math.round(loss * 100))}</div>}
            </div> : <div className="empty">{t('No reps found. Keep the phone fixed to the bar and pause briefly between reps.')}</div>}
          </>}
    <div style={{ height: 14 }} />
    {phase === 'ready' && supported() && <Button variant="primary" icon="play" onClick={start}>{t('Start')}</Button>}
    {phase === 'recording' && <Button variant="primary" icon="stop" onClick={stop}>{t('Stop')}</Button>}
    {phase === 'done' && <>
      {reps.length > 0 && <><Button variant="primary" icon="check" onClick={() => onSave(reps.map(r => r.mean))}>{t('Save to set')}</Button><div style={{ height: 8 }} /></>}
      <Button variant="tinted" icon="reset" onClick={() => { setReps([]); setPhase('ready') }}>{t('Again')}</Button>
    </>}
    <div style={{ height: 8 }} />
    <Button variant="ghost" className="dim" onClick={() => { stopListening(); close() }}>{t('Close')}</Button>
  </>
}

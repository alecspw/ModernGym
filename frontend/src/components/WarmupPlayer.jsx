import { useEffect, useMemo, useRef, useState } from 'react'
import { useUI } from '../store/useUI.js'
import { t, exerciseNameFor, exerciseNameClass } from '../lib/i18n.js'
import { setWarmupCues } from '../lib/spoken-cues.js'
import { routineMuscles, warmupFor } from '../lib/warmup-plan.js'
import { exOr } from '../lib/exercises.ts'
import Media from './Media.jsx'
import { Button } from './ui.jsx'
import './HoldRing.css'
import './WarmupPlayer.css'

const R = 90, C = 2 * Math.PI * R

// The warm-up (lib/warmup-plan.js): each move runs as a timed hold on the shared hold timer
// (useUI.startWork: its ring, tick, 3-2-1 and 10/5 s cue tones), then `onDone` starts the workout.
// Nothing is logged: no owner, no set, no history. Lazy-loaded from StartSheets.
// The catalogue's "(male)" / "(female)" tags are about the demo figure, not the move.
const nameOf = ex => exerciseNameFor(ex).replace(/\s*\((fe)?male\)/i, '')

export default function WarmupPlayer({ exIds, close, onDone }) {
  const plan = useMemo(() => warmupFor(routineMuscles(exIds)), [exIds])
  const [i, setI] = useState(0)
  const work = useUI(s => s.work)
  const finished = useRef(false)
  const n = plan.moves.length
  const mv = plan.moves[i]
  const ex = mv && exOr(mv.id)
  const done = () => { if (finished.current) return; finished.current = true; useUI.getState().stopWork(); close(); onDone() }
  const next = () => { useUI.getState().stopWork(); if (i + 1 >= n) done(); else setI(i + 1) }
  useEffect(() => {
    if (!mv) return
    useUI.getState().startWork(mv.sec, nameOf(ex), () => setI(k => k + 1))
  }, [i]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (i >= n) done() }, [i, n]) // eslint-disable-line react-hooks/exhaustive-deps
  // Closed some other way (swipe down): the hold goes with it, and nothing starts.
  useEffect(() => { setWarmupCues(true); return () => setWarmupCues(false) }, [])
  useEffect(() => () => { if (!finished.current) useUI.getState().stopWork() }, [])
  if (!mv) return null
  const left = work?.left ?? mv.sec
  const frac = Math.max(0, Math.min(1, left / mv.sec))
  const toggle = () => (work?.paused ? useUI.getState().resumeWork() : useUI.getState().pauseWork())
  return <div className="wu">
    <div className="wu-step muted small">{t('Warm-up')} · {i + 1}/{n}</div>
    <h3 className={'wu-name ' + exerciseNameClass(ex)}>{nameOf(ex)}{mv.side && <span className="wu-side"> · {t(mv.side === 'L' ? 'Left side' : 'Right side')}</span>}</h3>
    <div className="wu-media"><Media ex={ex} id={ex.id} compact /></div>
    <div className="hr-dial wu-dial" role="timer" aria-label={nameOf(ex)}>
      <svg viewBox="0 0 200 200" aria-hidden="true">
        <circle className="hr-track" cx="100" cy="100" r={R} />
        <circle className="hr-arc" cx="100" cy="100" r={R} strokeDasharray={C} strokeDashoffset={C * (1 - frac)} />
      </svg>
      <div className="hr-n"><span className="hr-t">{Math.max(0, left)}</span></div>
    </div>
    <div className="hr-acts wu-acts">
      <Button size="lg" icon={work?.paused ? 'play' : 'pause'} aria-label={t(work?.paused ? 'Resume' : 'Pause')} onClick={toggle} />
      <Button size="lg" icon="skipForward" onClick={next}>{t('Next')}</Button>
    </div>
    <Button variant="ghost" className="dim" onClick={done}>{t('Skip warm-up')}</Button>
  </div>
}

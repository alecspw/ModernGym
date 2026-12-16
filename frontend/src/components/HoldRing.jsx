import { useEffect, useRef, useState } from 'react'
import { useUI } from '../store/useUI.js'
import { t } from '../lib/i18n.js'
import { cueAt } from '../lib/countdown-cues.ts'
import { Button } from './ui.jsx'
import './HoldRing.css'

const R = 90, C = 2 * Math.PI * R

// A hold's big ring (opened from the bar's clock, components/RestTimer.jsx): the same countdown as
// the bar, in a thumb-sized view. The count-in is a different colour and says "Get ready".
export default function HoldRing({ close }) {
  const work = useUI(s => s.work)
  const countIn = useUI(s => s.countIn)
  const ph = countIn || work
  const left = ph?.left ?? 0
  // The live region speaks only at cue points (10, 5, 3, 2, 1), not every second.
  const [say, setSay] = useState('')
  const prev = useRef(left)
  useEffect(() => {
    if (left !== prev.current && cueAt(left, ph?.total || 0) !== null && left > 0) setSay(String(left))
    prev.current = left
  }, [left, ph?.total])
  useEffect(() => { if (!ph) close() }, [!ph])
  if (!ph) return null
  const frac = ph.total > 0 ? Math.max(0, Math.min(1, left / ph.total)) : 0
  const over = !countIn && left < 0
  const pause = () => (countIn ? (countIn.paused ? useUI.getState().resumeAuto() : useUI.getState().pauseAuto()) : (work.paused ? useUI.getState().resumeWork() : useUI.getState().pauseWork()))
  // +10 s moves the end out; the work's own tick reads it again. shortcut: a phone alarm booked for the old end is not moved, re-arm on the next pause and resume.
  const plus = () => useUI.setState(s => s.work ? { work: { ...s.work, endsAt: s.work.endsAt + 10000, total: s.work.total + 10, left: s.work.left + 10 } } : s)
  const stop = () => { if (countIn) useUI.getState().stopAuto(); else useUI.getState().stopWork(); close() }
  return (
    <div className={'hr' + (countIn ? ' hr-in' : '')} role="timer" aria-label={countIn ? t('Get ready') : (work.label || t('Hold'))}>
      <div className="hr-dial">
        <svg viewBox="0 0 200 200" aria-hidden="true">
          <circle className="hr-track" cx="100" cy="100" r={R} />
          <circle className="hr-arc" cx="100" cy="100" r={R} strokeDasharray={C} strokeDashoffset={C * (1 - frac)} />
        </svg>
        <div className="hr-n">
          <span className="hr-lbl">{countIn ? t('Get ready') : (work.label || '')}</span>
          <span className="hr-t">{over ? '+' + -left : left}</span>
        </div>
      </div>
      <span className="vh" role="status" aria-live="polite">{say}</span>
      <div className="hr-acts">
        <Button size="lg" icon={ph.paused ? 'play' : 'pause'} aria-label={t(ph.paused ? 'Resume' : 'Pause')} aria-pressed={!!ph.paused} onClick={pause} />
        {!countIn && <Button size="lg" icon="plus" onClick={plus}>10s</Button>}
        <Button size="lg" icon="xmark" aria-label={t('Stop')} onClick={stop} />
      </div>
    </div>
  )
}

export const holdRingSheet = () => useUI.getState().openSheet(close => <HoldRing close={close} />)

import { useEffect, useRef } from 'react'
import { useUI } from '../store/useUI.js'
import { useStore } from '../store/useStore.js'
import { t } from '../lib/i18n.js'
import { REST_MAX } from '../lib/duration.js'
import { restNextLine } from '../lib/rest-next.js'
import { adjustRestSheet } from './RestTimer.jsx'
import { Button } from './ui.jsx'
import './RestCard.css'

const R = 54
const C = 2 * Math.PI * R
const clock = sec => Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0')

// The rest as a big ring in the exercise whose set started it (presentation only: the same timer
// state and actions as the bar in RestTimer.jsx). While it is on screen the bar steps aside
// (body.rest-card-on, RestCard.css); scrolled away, or minimised, the bar is the one that shows.
// `withoutSet`: only a rest no set started; one that did shows as a row under that set
// (WorkoutQuick.jsx InlineRest).
export default function RestCard({ entryIdx, withoutSet = false }) {
  const timer = useUI(s => s.timer)
  const busy = useUI(s => !!(s.work || s.countIn))
  const S = useStore(s => s.S)
  const { addRest, skipRest } = useUI.getState()
  const ref = useRef(null)
  const shown = !!timer && !busy && timer.forIdx === entryIdx && !timer.ready && !timer.paused && timer.kind !== 'switch' && !(withoutSet && timer.forSet != null)
  useEffect(() => {
    const el = ref.current
    if (!shown || !el || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver(([e]) => document.body.classList.toggle('rest-card-on', !!e?.isIntersecting), { threshold: 0.6 })
    io.observe(el)
    return () => { io.disconnect(); document.body.classList.remove('rest-card-on') }
  }, [shown])
  if (!shown) return null
  const frac = timer.total > 0 ? Math.max(0, Math.min(1, timer.left / timer.total)) : 0
  let next = ''
  try { next = restNextLine(S, timer.forIdx, timer.forSet) } catch { /* no next line */ }
  return <div className="restcard" ref={ref} role="group" aria-label={t('Rest')}>
    <button type="button" className="rc-dial" onClick={adjustRestSheet} aria-label={clock(timer.left) + '. ' + t('Change the time left')}>
      <svg viewBox="0 0 128 128" aria-hidden="true">
        <circle className="rc-track" cx="64" cy="64" r={R} />
        <circle className="rc-arc" cx="64" cy="64" r={R} strokeDasharray={C} strokeDashoffset={C * (1 - frac)} />
      </svg>
      <span className="rc-t" aria-hidden="true">{clock(timer.left)}</span>
    </button>
    {next && <div className="rc-next"><span className="small dim">{t('Next set')}</span><b>{next}</b></div>}
    <div className="rc-acts">
      <Button size="sm" icon="minus" aria-label={t('Less time') + ', ' + t('{0} seconds', 15)} onClick={() => addRest(-15)}>15s</Button>
      <Button size="sm" icon="plus" aria-label={t('More time') + ', ' + t('{0} seconds', 15)} disabled={timer.left >= REST_MAX} onClick={() => addRest(15)}>15s</Button>
      <Button size="sm" variant="primary" onClick={() => skipRest()}>{t('Skip')}</Button>
    </div>
  </div>
}

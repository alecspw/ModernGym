// The 'flow' workout layout (lib/workout-flow.js): one scrolling list where only the current
// exercise is open; every other one is a single line with its set count, a check once done, or
// the rest counting down when the rest is its own. Supersets carry "A1", "A2" and a bracket.
// The open exercise is the screen's own ExerciseBlock (renderCurrent), so ticking, the inline
// rest row and every menu work as in the other layouts.
import { memo, useEffect, useState } from 'react'
import { useUI } from '../store/useUI.js'
import { t } from '../lib/i18n.js'
import { exOr } from '../lib/exercises.ts'
import { exerciseNameText } from '../lib/format.ts'
import { haptic } from '../lib/haptics.js'
import { supersetLabels, setTiming, fmtClock } from '../lib/workout-flow.js'
import Icon from './Icon.jsx'
import './WorkoutFlow.css'

const RestPill = ({ idx }) => {
  const left = useUI(s => (s.timer && s.timer.forIdx === idx && !s.timer.ready && s.timer.kind !== 'switch' ? s.timer.left : null))
  if (left == null) return null
  return <span className="wf-pill rest" role="timer" aria-label={t('Rest') + ' ' + fmtClock(left)}><Icon name="timer" />{fmtClock(left)}</span>
}

const SlimRow = memo(function SlimRow({ idx, id, count, done, label, onSelect }) {
  const resting = useUI(s => !!(s.timer && s.timer.forIdx === idx && !s.timer.ready && s.timer.kind !== 'switch'))
  const name = exerciseNameText(exOr(id))
  return <button type="button" className={'wf-slim' + (done ? ' done' : '')} data-exidx={idx} onClick={() => onSelect(idx)}>
    <span className="wf-ico" aria-hidden="true">{done ? <Icon name="check" /> : (name[0] || '').toUpperCase()}</span>
    {label && <span className="wf-ss">{label}</span>}
    <span className="wf-name">{name}</span>
    {resting ? <RestPill idx={idx} /> : <span className={'wf-pill' + (done ? ' ok' : '')}>{'x' + count}</span>}
  </button>
})

/** The set timer on a row: start, a running m:ss (tap finishes the set), then the time it took. */
export function SetClock({ set, say, onStart, onFinish, onUndo }) {
  const tm = setTiming(set)
  const [, tick] = useState(0)
  useEffect(() => {
    if (!tm.running) return undefined
    const id = setInterval(() => tick(n => n + 1), 1000)
    return () => clearInterval(id)
  }, [tm.running])
  // Done: how long it took (or a plain check), and a tap undoes it like the tick would.
  if (set.done) return <button type="button" className="wf-clock took" aria-pressed="true" aria-label={say.undo + (tm.sec != null ? ', ' + t('Took {0}', fmtClock(tm.sec)) : '')} onClick={() => { haptic('light'); onUndo?.() }}>
    <Icon name="check" />{tm.sec != null ? fmtClock(tm.sec) : null}</button>
  if (tm.running) return <button type="button" className="wf-clock run" aria-label={say.finish} onClick={() => { haptic('medium'); onFinish() }}>{fmtClock(tm.sec)}</button>
  return <button type="button" className="wf-clock go" aria-label={say.start} onClick={() => { haptic('light'); onStart() }}><Icon name="play" /></button>
}

export default function WorkoutFlow({ units, cur, entries, renderCurrent, onSelect }) {
  const labels = supersetLabels(units)
  return <div className="wf" data-testid="workout-flow">
    {units.map(u => {
      const rows = u.map(idx => {
        const e = entries[idx]
        if (idx === cur) return <div key={idx} className="wf-cur" data-exidx={idx}>
          {labels[idx] && <span className="wf-ss wf-ss-cur">{labels[idx]}</span>}
          {renderCurrent(idx)}
        </div>
        const done = e.sets.length > 0 && e.sets.every(x => x.done)
        return <SlimRow key={idx} idx={idx} id={e.id} count={e.sets.length} done={done} label={labels[idx]} onSelect={onSelect} />
      })
      return u.length > 1 ? <div key={u.join('-')} className="wf-group">{rows}</div> : rows[0]
    })}
  </div>
}

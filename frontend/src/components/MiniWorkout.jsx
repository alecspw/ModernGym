// The workout in progress, minimised: a small card above the tab bar on every other screen,
// with the exercise you are on and the rest counting down. A tap goes back to it. Loaded lazily
// by App.jsx only while a workout runs off its own screen. While it shows, the floating rest
// bar steps aside for it (body.mini-wk-on); a finished rest still shows the bar's own actions.
import { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { t } from '../lib/i18n.js'
import { exOr } from '../lib/exercises.ts'
import { exerciseNameText } from '../lib/format.ts'
import Icon from './Icon.jsx'
import Elapsed from './Elapsed.jsx'
import './MiniWorkout.css'

const clock = sec => Math.floor(Math.max(0, sec) / 60) + ':' + String(Math.max(0, sec) % 60).padStart(2, '0')

function RestLeft() {
  const left = useUI(s => (s.timer && !s.timer.ready && !s.timer.paused && s.timer.kind !== 'switch' ? s.timer.left : null))
  if (left == null) return null
  return <span className={"mwk-rest" + (left <= 5 ? " is-low" : "")} role="timer" aria-live="off"><Icon name="timer" />{clock(left)}</span>
}

export default function MiniWorkout() {
  const nav = useNavigate()
  const A = useStore(s => s.S.active)
  const on = !!A && !A.editingWorkoutId && !A.backfill && A.start > 0
  useEffect(() => {
    if (!on) return undefined
    document.body.classList.add('mini-wk-on')
    return () => document.body.classList.remove('mini-wk-on')
  }, [on])
  if (!on) return null
  const e = A.entries?.[A.cur] || A.entries?.[0]
  const name = e ? exerciseNameText(exOr(e.id)) : A.name
  const done = e ? e.sets.filter(x => x.done).length : 0
  return <button type="button" className="mwk" onClick={() => nav('/workout')} aria-label={t('Back to workout') + ': ' + name}>
    <span className="mwk-dot" aria-hidden="true" />
    <span className="mwk-m">
      <b>{name}</b>
      <span className="mwk-s">{e ? t('{0} sets', done + '/' + e.sets.length) + ' · ' : ''}<Elapsed start={A.start} pausedAt={A.pausedAt} /></span>
    </span>
    <RestLeft />
    <Icon name="chevronUp" />
  </button>
}

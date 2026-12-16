import { useEffect, useMemo, useState } from 'react'
import CardHead from './CardHead.jsx'
import './ReadinessCard.css'
import { useStore } from '../store/useStore.js' // eslint-disable-line no-unused-vars -- load order: breaks the useStore/useUI cycle
import { useUI } from '../store/useUI.js'
import { t } from '../lib/i18n.js'
import { fmtNum, todayISO } from '../lib/format.ts'
import { MOBILE } from '../lib/mobile.js'
import { loadHealth, onHealthChange, healthCaps } from '../lib/health-sync.js'
import { vitalsReadable } from '../lib/health-caps.ts'
import { readiness, plannedFatigue } from '../lib/readiness.ts'
import { fatigueOf, LB_TO_KG } from '../lib/recovery.ts'
import { loadOfRoutine } from '../lib/muscles.ts'
import { effectiveRoutines, lastBW } from '../lib/history.ts'
import { activityStimuli } from '../lib/activities.js'
import { readForm, formScore } from '../lib/daily-form.js'
import { isOn } from '../lib/modules.js'

// Home: "push / normal / go easy" from sleep, resting heart rate and HRV against your own 14 days,
// how tired today's planned muscles are, and today's check-in (lib/readiness.ts). Needs the vitals
// read switched on (Health module + Settings → Integrations); hidden until two signals exist.
// Tap for each signal next to your usual.

const LOOK = {
  push: { icon: 'arrowUp', tint: 'var(--green)' },
  normal: { icon: 'check', tint: 'var(--blue)' },
  easy: { icon: 'moon', tint: 'var(--indigo)' },
}
const title = l => (l === 'push' ? t('Ready to push') : l === 'easy' ? t('Go easy today') : t('Normal day'))
const hint = l => (l === 'push' ? t('Good day to push a little') : l === 'easy' ? t('Consider a lighter session or swap') : t('Keep today’s weights'))
const hm = n => fmtNum(Math.round(n * 10) / 10)
const gap = x => (x.base == null ? '' : hm(Math.abs(x.v - x.base)))

// One signal in words; `good` picks the wording. Literal t() calls so the source-string check sees them.
function words(x, good) {
  const g = gap(x)
  switch (x.key) {
    case 'sleep': return good ? t('Slept {0} h, {1} h above your usual', hm(x.v), g) : t('Slept {0} h, {1} h below your usual', hm(x.v), g)
    case 'rhr': return good ? t('Resting heart rate {0} bpm, {1} below your usual', fmtNum(x.v), g) : t('Resting heart rate {0} bpm, {1} above your usual', fmtNum(x.v), g)
    case 'hrv': return good ? t('HRV {0} ms, {1} above your usual', fmtNum(x.v), g) : t('HRV {0} ms, {1} below your usual', fmtNum(x.v), g)
    case 'load': return good ? t('Today’s muscles are well rested') : t('Today’s muscles are still recovering')
    default: return good ? t('Your check-in says a good day') : t('Your check-in says a rough day')
  }
}

function Details({ r }) {
  const label = { sleep: t('Sleep'), rhr: t('Resting heart rate'), hrv: t('HRV'), load: t('Muscle recovery'), check: t('Check-in') }
  return <>
    <h3>{title(r.level)}</h3>
    <div className="muted small rdy-note">{hint(r.level)}</div>
    {r.signals.map(x => <div className="rdy-row" key={x.key} data-signal={x.key}>
      <span className="rdy-k">{label[x.key]}</span>
      <span className="rdy-v">{words(x, x.z >= 0)}</span>
    </div>)}
    <div className="small dim rdy-note">{t('A rough guide from your own numbers, not medical advice.')}</div>
  </>
}

export default function ReadinessCard({ S }) {
  const [h, setH] = useState(null)
  const [ok, setOk] = useState(false)
  useEffect(() => {
    if (!MOBILE) return
    let gone = false
    loadHealth().then(f => { if (!gone) setH(f) }).catch(() => {})
    healthCaps().then(c => { if (!gone) setOk(vitalsReadable(c)) }).catch(() => {})
    const off = onHealthChange(f => { if (!gone) setH(f) })
    return () => { gone = true; off() }
  }, [])
  const today = todayISO()
  const days = h?.readVitals && ok ? h.vitals?.days : null
  const r = useMemo(() => {
    if (!days || !isOn(S, 'health')) return null
    const now = Date.now()
    const bw = lastBW(S)
    const bodyweightKg = bw && bw.w > 0 ? (S.unit === 'lb' ? bw.w * LB_TO_KG : bw.w) : undefined
    const routines = effectiveRoutines(S, today).filter(x => (x?.ex || []).length)
    const load = routines.length ? plannedFatigue(
      fatigueOf(S.workouts, now, { bodyweightKg, unit: S.unit, activities: activityStimuli(S, now) }),
      loadOfRoutine({ ex: routines.flatMap(x => x.ex || []) })) : null
    return readiness(days, { today, load, check: formScore(readForm(S.dayForm?.[today])) })
  }, [days, S.workouts, S.activities, S.dayForm, S.week, S.dayPlan, S.dayPlanIds, S.queue, S.routines, S.unit, S.modules, today]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!r) return null
  const look = LOOK[r.level]
  const why = r.reasons.map(x => words(x, x.good))[0]
  return <div className="card tap-host readiness-card" data-readiness={r.level}>
    <CardHead icon={look.icon} tint={look.tint} eyebrow={t('Readiness')} title={title(r.level)} sub={why ? why + '. ' + hint(r.level) : hint(r.level)}
      open={{ onClick: () => useUI.getState().openSheet(() => <Details r={r} />), haspopup: 'dialog' }} />
  </div>
}

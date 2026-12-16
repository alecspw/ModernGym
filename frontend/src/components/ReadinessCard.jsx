import { useEffect, useMemo, useState } from 'react'
import CardHead from './CardHead.jsx'
import './ReadinessCard.css'
import { useStore } from '../store/useStore.js' // eslint-disable-line no-unused-vars -- load order: breaks the useStore/useUI cycle
import { useUI } from '../store/useUI.js'
import { t } from '../lib/i18n.js'
import { todayISO } from '../lib/format.ts'
import { MOBILE } from '../lib/mobile.js'
import { loadHealth, onHealthChange, healthCaps } from '../lib/health-sync.js'
import { vitalsReadable } from '../lib/health-caps.ts'
import { readinessToday, readinessTitle, readinessHint, readinessWords } from '../lib/readiness-today.js'

// Home: "push / normal / go easy" from sleep, resting heart rate and HRV against your own 14 days,
// how tired today's planned muscles are, and today's check-in (lib/readiness.ts). Needs the vitals
// read switched on (Health module + Settings → Integrations); hidden until two signals exist.
// Tap for each signal next to your usual.

const LOOK = {
  push: { icon: 'arrowUp', tint: 'var(--green)' },
  normal: { icon: 'check', tint: 'var(--blue)' },
  easy: { icon: 'moon', tint: 'var(--indigo)' },
}
const title = readinessTitle, hint = readinessHint, words = readinessWords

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
  const r = useMemo(() => readinessToday(S, days, today),
    [days, S.workouts, S.activities, S.dayForm, S.week, S.dayPlan, S.dayPlanIds, S.queue, S.routines, S.unit, S.modules, today]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!r) return null
  const look = LOOK[r.level]
  const why = r.reasons.map(x => words(x, x.good))[0]
  return <div className="card tap-host readiness-card" data-readiness={r.level}>
    <CardHead icon={look.icon} tint={look.tint} eyebrow={t('Readiness')} title={title(r.level)} sub={why ? why + '. ' + hint(r.level) : hint(r.level)}
      open={{ onClick: () => useUI.getState().openSheet(() => <Details r={r} />), haspopup: 'dialog' }} />
  </div>
}

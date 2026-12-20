// Plateaus (lib/plateau.js): lifts that have not improved for 3+ weeks, each with concrete fixes,
// an "Ask the Coach" way in where the Coach is on, and a per-lift snooze until the lift improves.
// The Stats card, one row inside a lift's history sheet, and a one-line note on Home.
import { useMemo } from 'react'
import { useStore } from '../store/useStore.js'
import { t, tn } from '../lib/i18n.js'
import '../plateau.css'
import { EXIDX } from '../lib/exercises.ts'
import { activePlateaus, snoozePlateau } from '../lib/plateau.js'
import { addDeload, plusWeeks } from '../lib/deload-cycle.js'
import { weekKey, weekStartOf, todayISO, exerciseNameText, fmtDate, fmtDur, fmtNum, fmtWeight } from '../lib/format.ts'
import { coachAvailable } from '../lib/coach.js'
import { DEMO } from '../lib/demo.js'
import { MOBILE } from '../lib/mobile.js'
import { isOn } from '../lib/modules.js'
import { exerciseHistorySheet } from '../sheets.jsx'
import { nav, onSheetEntry } from '../lib/nav.js'
import Icon from './Icon.jsx'
import { Button } from './ui.jsx'

const nameOf = id => (EXIDX[id] ? exerciseNameText(EXIDX[id]) : id)

export function plateauHint(p) {
  const s = p.suggestion
  if (s.kind === 'deload') return t('Deload for a week')
  if (s.kind === 'range') return t('Change the rep range: try {0} reps instead of {1}', s.to, s.from)
  return s.alts.length ? t('Try a variation: {0}', s.alts.map(nameOf).join(', ')) : t('Try a variation')
}

/** The main fix first, then the other two in a short line, so there is always more than one way out. */
export function plateauOthers(p) {
  const k = p.suggestion.kind
  return [
    k !== 'deload' && t('Take about 10% off for a week, then build back up'),
    k !== 'range' && t('Change the rep range'),
    k !== 'variation' && t('Swap to a variation for a few weeks'),
  ].filter(Boolean).slice(0, 1)
}

const useActive = S => useMemo(() => activePlateaus(S), [S.workouts, S.deloadCycle, S.weekStart, S.unit, S.plateauSnooze]) // eslint-disable-line react-hooks/exhaustive-deps

function useCoachOn(S) {
  const config = useStore(s => s.config)
  const user = useStore(s => s.user)
  const coachMode = useStore(s => s.coachLocal?.mode)
  return isOn(S, 'coach') && coachAvailable(config, user, { demo: DEMO, mobile: MOBILE, coachMode })
}

/** The lift's best in plain words: "Best e1RM 112 kg", "Best hold 1m 30s", and so on. */
export function plateauBest(p, unit) {
  if (p.metric === 'time') return t('Best hold {0}', fmtDur(p.best * 1000))
  if (p.metric === 'assisted') return t('Least assistance {0}', fmtWeight(p.best, unit))
  if (p.metric === 'reps') return t('Most reps {0}', fmtNum(p.best))
  return t('Best e1RM {0}', fmtWeight(Math.round(p.best), unit))
}

/** Why it is listed: "No new best in 4 sessions since 12 Nov". */
export const plateauWhy = p => p.since
  ? tn('No new best in {0} session since {1}', 'No new best in {0} sessions since {1}', p.after, fmtDate(p.since))
  : t('{0} weeks without progress', p.weeks)

/** The recent sessions as a small line: the dashed line is the best, the dot marks where it was set. */
export function PlateauSpark({ p }) {
  const pts = p.series || []
  if (pts.length < 2) return null
  const W = 88, H = 30, pad = 4
  const ys = pts.map(q => q.y), lo = Math.min(...ys), hi = Math.max(...ys)
  const span = hi - lo || Math.abs(hi) * 0.1 || 1
  // A flat run sits in the middle, not on the floor, so it still reads as a line.
  const mid = hi === lo ? (H / 2) : null
  const x = i => pad + (i * (W - 2 * pad)) / (pts.length - 1)
  const y = v => (mid ?? (H - pad - ((v - lo) / span) * (H - 2 * pad)))
  const line = pts.map((q, i) => `${x(i).toFixed(1)},${y(q.y).toFixed(1)}`).join(' ')
  const b = Math.min(Math.max(p.bestAt ?? 0, 0), pts.length - 1)
  return <svg className="plat-spark" viewBox={`0 0 ${W} ${H}`} width={W} height={H} role="img" aria-label={t('Your recent sessions, the dot marks your best')}>
    <line className="plat-spark-best" x1={pad} x2={W - pad} y1={y(pts[b].y)} y2={y(pts[b].y)} />
    <polyline className="plat-spark-line" points={line} />
    <circle className="plat-spark-dot" cx={x(b)} cy={y(pts[b].y)} r="3.2" />
  </svg>
}

/** One stalled lift: what, why, the best, a small trend, the next step and its actions. `open` adds the history button. */
export function PlateauRow({ S, p, open = false, onAction }) {
  const update = useStore(s => s.update)
  const coach = useCoachOn(S)
  const name = nameOf(p.exId)
  const deload = () => update(s => { addDeload(s, plusWeeks(weekKey(todayISO(), weekStartOf(s)), 1)) })
  const snooze = () => update(s => { snoozePlateau(s, p) })
  const ask = () => {
    const replace = !!onAction && onSheetEntry() // from a sheet: the Coach takes its history entry
    onAction?.()
    nav('/coach', { ...(replace ? { replace: true } : {}), state: { draft: t('My {0} has not improved for {1} weeks. What should I change?', name, p.weeks) } })
  }
  return <div className="plat-row" data-plateau={p.exId}>
    <div className="plat-top">
      <div className="plat-head">
        <b className="plat-name">{name}</b>
        <div className="plat-why">{plateauWhy(p)}</div>
        <div className="plat-best">{plateauBest(p, S.unit)}<span className="plat-weeks">{t('{0} weeks without progress', p.weeks)}</span></div>
      </div>
      <PlateauSpark p={p} />
    </div>
    <div className="plat-next">
      <span className="plat-next-k">{t('Next step')}</span>
      <span className="plat-next-v">{plateauHint(p)}</span>
      {plateauOthers(p).map(x => <span key={x} className="plat-or">{t('Or: {0}', x)}</span>)}
    </div>
    <div className="plat-acts">
      {p.suggestion.kind === 'deload' && <Button size="sm" variant="tinted" onClick={deload}>{t('Make next week a deload')}</Button>}
      {open && <Button size="sm" variant="ghost" onClick={() => exerciseHistorySheet(p.exId)}>{t('Open')}</Button>}
      {coach && <Button size="sm" variant="tinted" icon="sparkles" onClick={ask}>{t('Ask the Coach')}</Button>}
      <Button size="sm" variant="ghost" onClick={snooze} aria-label={t('Hide {0} until it improves', name)}>{t('Hide until it improves')}</Button>
    </div>
  </div>
}

export default function PlateauCard({ S }) {
  const list = useActive(S)
  if (!list.length && !S?.workouts?.length) return null
  return <div className="card" data-plateaus>
    <h2>{t('Plateaus')}</h2>
    <p className="plat-intro">{t('A plateau is a lift whose best has not gone up for 3 weeks or more.')}</p>
    {list.length
      ? <div className="plat-list">{list.slice(0, 5).map(p => <PlateauRow key={p.exId} S={S} p={p} open />)}</div>
      : <p className="plat-none" data-plateaus-none>{t('Nothing has stalled. Nice.')}</p>}
    {list.slice(0, 5).some(p => p.metric === 'e1rm') && <p className="plat-foot">{t('e1RM: your estimated best single rep, worked out from your best set.')}</p>}
  </div>
}

/** Inside a lift's history sheet: its plateau, if it has one that is not snoozed. */
export function PlateauForExercise({ exId, close }) {
  // The stored profile, not the sheet's per-exercise unit view: the snooze keeps the stored score.
  const S = useStore(s => s.S)
  const p = useActive(S).find(x => x.exId === exId)
  if (!p) return null
  return <div className="card" data-plateau-ex style={{ marginTop: 12 }}>
    <h2>{t('Plateau')}</h2>
    <PlateauRow S={S} p={p} onAction={close} />
    {p.metric === 'e1rm' && <p className="plat-foot">{t('e1RM: your estimated best single rep, worked out from your best set.')}</p>}
  </div>
}

/** Home: one calm line for the longest stall; taps through to that lift. */
export function PlateauHomeLine({ S }) {
  const p = useActive(S)[0]
  if (!p) return null
  return <button type="button" className="wsets-home small" data-plateau-home onClick={() => exerciseHistorySheet(p.exId)}>
    <Icon name="figureStrength" />
    <span>{t('{0} has stalled for {1} weeks', nameOf(p.exId), p.weeks)}</span>
    <Icon name="chevronRight" className="chev" />
  </button>
}

// Plateaus (lib/plateau.js): lifts that have not improved for 3+ weeks, each with concrete fixes,
// an "Ask the Coach" way in where the Coach is on, and a per-lift snooze until the lift improves.
// The Stats card, one row inside a lift's history sheet, and a one-line note on Home.
import { useMemo } from 'react'
import { useStore } from '../store/useStore.js'
import { t } from '../lib/i18n.js'
import { EXIDX } from '../lib/exercises.ts'
import { activePlateaus, snoozePlateau } from '../lib/plateau.js'
import { addDeload, plusWeeks } from '../lib/deload-cycle.js'
import { weekKey, weekStartOf, todayISO, exerciseNameText } from '../lib/format.ts'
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

/** One stalled lift: what, how long, the fixes, and its actions. `open` adds the history button. */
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
  return <div data-plateau={p.exId} style={{ marginBottom: 10 }}>
    <div className="row between"><b>{name}</b><span className="muted small">{t('{0} weeks without progress', p.weeks)}</span></div>
    <div className="muted small">{plateauHint(p)}</div>
    {plateauOthers(p).map(x => <div key={x} className="muted small">{t('Or: {0}', x)}</div>)}
    <div className="row" style={{ gap: 8, marginTop: 4, flexWrap: 'wrap' }}>
      {open && <Button size="sm" variant="ghost" onClick={() => exerciseHistorySheet(p.exId)}>{t('Open')}</Button>}
      {p.suggestion.kind === 'deload' && <Button size="sm" variant="tinted" onClick={deload}>{t('Make next week a deload')}</Button>}
      {coach && <Button size="sm" variant="tinted" icon="sparkles" onClick={ask}>{t('Ask the Coach')}</Button>}
      <Button size="sm" variant="ghost" onClick={snooze} aria-label={t('Hide {0} until it improves', name)}>{t('Hide until it improves')}</Button>
    </div>
  </div>
}

export default function PlateauCard({ S }) {
  const list = useActive(S)
  if (!list.length) return null
  return <div className="card" data-plateaus>
    <h2>{t('Plateaus')}</h2>
    {list.slice(0, 5).map(p => <PlateauRow key={p.exId} S={S} p={p} open />)}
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

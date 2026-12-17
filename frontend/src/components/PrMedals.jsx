import { useMemo } from 'react'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { t, tn } from '../lib/i18n.js'
import { EXIDX, isAssisted } from '../lib/exercises.ts'
import { exerciseNameText, fmtDate, fmtNum, fmtVol, fmtWeight } from '../lib/format.ts'
import { formulaOf } from '../lib/onerm.ts'
import { lifetimeVolume } from '../lib/history.ts'
import { streakInfo } from '../lib/streak.ts'
import { prTimeline, prCountsByLift, recordDeltaText, kindLabel } from '../lib/pr-timeline.js'
import { medalsOf, medalTally } from '../lib/medals.js'
import { Button } from './ui.jsx'
import Icon from './Icon.jsx'
import './PrMedals.css'

// The PR timeline and the medals grid (lib/pr-timeline.js, lib/medals.js), as sheets opened from
// Stats and from the new-record banner (lib/pr-medals-open.js). Lazy, with their own CSS.

const liftName = (exId, n) => (EXIDX[exId] ? exerciseNameText(EXIDX[exId]) : n || String(exId))
const setText = (w, r, unit) => (w > 0 ? fmtWeight(w, unit) + ' × ' + fmtNum(r) : tn('{0} rep', '{0} reps', r))
const tierName = tier => ({ bronze: t('Bronze'), silver: t('Silver'), gold: t('Gold') }[tier] || t('Locked'))

/** A medal, drawn flat: a disc in the tier's metal, a thin inner ring and the kind's mark. */
export function MedalGlyph({ tier, kind }) {
  return <svg className={'prm-glyph prm-' + (tier || 'locked')} viewBox="0 0 48 48" aria-hidden="true" focusable="false">
    <circle className="prm-disc" cx="24" cy="24" r="21" />
    <circle className="prm-ring" cx="24" cy="24" r="16.5" />
    <g className="prm-mark">
      {kind === 'lift' && <path d="M13 24h22M15.5 19v10M18.5 17v14M29.5 17v14M32.5 19v10" />}
      {kind === 'workouts' && <path d="M16.5 24.5l5 5 10-11" />}
      {kind === 'streak' && <path d="M15 28l5-5 4 4 9-9M27 18h6v6" />}
      {kind === 'volume' && <path d="M16 32V26M22 32V20M28 32V23M34 32V16" />}
    </g>
  </svg>
}

function PrTimeline({ close }) {
  const S = useStore(s => s.S)
  const formula = formulaOf(S)
  const items = useMemo(() => prTimeline(S, { formula }), [S, formula])
  return <div className="prm">
    <h3>{t('Personal records')}</h3>
    <div className="muted small prm-sub">{tn('{0} record', '{0} records', items.length)}</div>
    <div className="row prm-links"><Button size="sm" variant="ghost" icon="medal" onClick={() => { close(); medalsSheet() }}>{t('Medals')}</Button></div>
    {!items.length
      ? <div className="empty"><div className="ico"><Icon name="trophy" /></div>{t('No records yet. Beat a set you have done before and it shows up here.')}</div>
      : <ol className="prm-list">{items.map(it => {
        const assisted = isAssisted(it.exId)
        return <li key={it.key} className="prm-item">
          <div className="prm-when small muted">{fmtDate(it.d, true, true)}</div>
          <div className="prm-what"><span className="prm-name">{liftName(it.exId, it.n)}</span><span className="prm-set">{setText(it.w, it.r, S.unit)}</span></div>
          <ul className="prm-kinds">{it.kinds.map(k => {
            const delta = recordDeltaText(k, { unit: S.unit, assisted })
            return <li key={k.kind}><Icon name="trophy" />{kindLabel(k.kind, assisted)}{delta && <span className="prm-delta">{delta}</span>}</li>
          })}</ul>
        </li>
      })}</ol>}
  </div>
}

const progressText = (m, unit) => {
  if (m.next == null) return null
  if (m.kind === 'workouts') return t('{0} of {1} workouts', fmtNum(m.value), fmtNum(m.next))
  if (m.kind === 'streak') return t('{0} of {1} weeks', fmtNum(m.value), fmtNum(m.next))
  if (m.kind === 'volume') return t('{0} of {1}', fmtVol(m.value, unit), fmtVol(m.next, unit))
  return t('{0} of {1} records', fmtNum(m.value), fmtNum(m.next))
}
const medalTitle = m => (m.kind === 'workouts' ? t('Workouts logged') : m.kind === 'streak' ? t('Best week streak') : m.kind === 'volume' ? t('Total volume') : null)

function Medals({ close }) {
  const S = useStore(s => s.S)
  const formula = formulaOf(S)
  const list = useMemo(() => {
    const items = prTimeline(S, { formula })
    return medalsOf({ workouts: (S.workouts || []).length, bestStreak: streakInfo(S).best, volume: lifetimeVolume(S), unit: S.unit, liftPrs: prCountsByLift(items) })
  }, [S, formula])
  const tally = medalTally(list)
  const group = g => list.filter(m => m.group === g)
  const cell = m => {
    const title = medalTitle(m) || liftName(m.exId)
    const prog = progressText(m, S.unit)
    const frac = m.next ? Math.min(1, m.value / m.next) : 1
    return <li key={m.id} className={'prm-medal' + (m.tier ? '' : ' locked')}>
      <MedalGlyph tier={m.tier} kind={m.kind} />
      <div className="prm-mt">{title}</div>
      <div className="prm-tier small">{tierName(m.tier)}</div>
      {prog && <div className="prm-prog" role="img" aria-label={prog}><span style={{ width: Math.round(frac * 100) + '%' }} /></div>}
      {prog && <div className="small muted prm-pt">{prog}</div>}
    </li>
  }
  const lifts = group('lift')
  return <div className="prm">
    <h3>{t('Medals')}</h3>
    <div className="muted small prm-sub">{t('{0} gold, {1} silver, {2} bronze', tally.gold, tally.silver, tally.bronze)}</div>
    <div className="row prm-links"><Button size="sm" variant="ghost" icon="trophy" onClick={() => { close(); prTimelineSheet() }}>{t('All records')}</Button></div>
    <h4 className="prm-h">{t('Milestones')}</h4>
    <ul className="prm-grid">{group('milestone').map(cell)}</ul>
    <h4 className="prm-h">{t('Lifts')}</h4>
    {lifts.length ? <ul className="prm-grid">{lifts.map(cell)}</ul>
      : <div className="small muted">{t('Set a record on a lift to start its medal.')}</div>}
    <p className="small dim prm-note">{t('A lift earns bronze at 3 records, silver at 10 and gold at 25.')}</p>
  </div>
}

export const prTimelineSheet = () => useUI.getState().openSheet(close => <PrTimeline close={close} />)
export const medalsSheet = () => useUI.getState().openSheet(close => <Medals close={close} />)

// The Set type sheet: tap a set's number and pick what kind of set it is. The letters carry the
// colours the set number then wears (Workout.css). The picking itself is the caller's (the rows'
// handlers live in ExerciseBlock); this only lays the sheet out. The set menu's older rows (copy,
// note, video, tag, tempo, rest after, effort) ride along under More.
import { t } from '../lib/i18n.js'
import { menuSheet } from '../sheets.jsx'
import { isFailureSet, isDropSet, isRestPauseSet, isClusterSet, isWarmupRow } from '../lib/workout-model.ts'
import { setKindOf } from '../lib/set-kind.js'
import '../views/Workout.css'

const lead = (cls, letter) => <span className={'setk setk-' + cls}>{letter}</span>

/** `onKind(kind, wasOn)` applies a kind (or takes it away when it was on); `more` is a list of menu items. */
export function setTypeSheet({ row, title, subtitle, canFailure = true, canWarm = true, canShape = true, canRest = canShape, onKind, more = [], onRemove, removeDisabled }) {
  const kind = setKindOf(row)
  const warm = isWarmupRow(row)
  const pick = (k, on) => () => onKind(k, on)
  const main = warm
    ? [{ lead: lead('warmup', t('W')), label: t('Warm-up'), on: true, onClick: pick('warmup', true) }]
    : [
      canWarm && { lead: lead('warmup', t('W')), label: t('Warm-up'), on: false, onClick: pick('warmup', false) },
      canFailure && { lead: lead('failure', t('F')), label: t('Failure'), on: isFailureSet(row), onClick: pick('failure', isFailureSet(row)) },
      canShape && { lead: lead('dropset', t('D')), label: t('Drop set'), on: isDropSet(row), onClick: pick('dropset', isDropSet(row)) },
    ]
  const shapes = canRest && !warm ? [
    { icon: 'bolt', label: t('Rest-pause'), on: isRestPauseSet(row) && !isClusterSet(row), onClick: pick('restpause', isRestPauseSet(row) && !isClusterSet(row)) },
    { icon: 'bolt', label: t('Cluster'), on: isClusterSet(row), onClick: pick('cluster', isClusterSet(row)) },
  ] : []
  menuSheet({
    title: t('Set type'),
    subtitle: [title, subtitle].filter(Boolean).join(' · ') || undefined,
    sections: [
      { items: [...main, kind !== 'normal' && { icon: 'xmark', label: t('Normal set'), onClick: pick('normal', true) }] },
      { more: [{ items: [...shapes, ...more] }] },
      { items: [onRemove && { icon: 'trash', label: t('Remove set'), danger: true, disabled: removeDisabled, onClick: onRemove }] },
    ],
  })
}

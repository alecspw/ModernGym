import { useStore } from '../store/useStore.js'
import { t } from '../lib/i18n.js'
import { durationText } from '../lib/duration.js'
import { quickRestsOf, addQuickRest, removeQuickRest, quickLabel, QUICK_MAX, QUICK_DEFAULT, QUICK_MIN_SEC } from '../lib/rest-quick.js'
import { durationSheet } from './DurationWheel.jsx'
import { Button } from './ui.jsx'
import Icon from './Icon.jsx'

// Settings → Workout → Quick rest times: the chips shown on the rest timer's "Time left" sheet.
// Loaded on demand from views/Settings.jsx.
export function RestQuickSheet({ close }) {
  const raw = useStore(s => s.S.restQuick)
  const update = useStore(s => s.update)
  const list = quickRestsOf(raw)
  const save = next => update(s => { s.restQuick = next })
  const add = () => durationSheet({
    title: t('Add a quick rest time'), value: 150, min: QUICK_MIN_SEC,
    onDone: v => save(addQuickRest(useStore.getState().S.restQuick, v)),
  })
  return <div>
    <div className="row between" style={{ marginBottom: 2 }}>
      <h3 style={{ margin: 0 }}>{t('Quick rest times')}</h3>
      <Button size="sm" variant="ghost" onClick={close}>{t('Done')}</Button>
    </div>
    <p className="muted small" style={{ marginTop: 0 }}>{t('Tap the rest timer’s clock during a workout, then a time, to set the rest at once. An exercise’s own rest still decides how each rest starts.')}</p>
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, margin: '12px 0' }}>
      {list.map(v => <button key={v} type="button" className="chip nocap" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
        aria-label={t('Remove {0}', durationText(v))} onClick={() => save(removeQuickRest(raw, v))}>
        {quickLabel(v)}<Icon name="xmark" />
      </button>)}
      {!list.length && <span className="muted small">{t('No quick times. The rest timer shows only the wheel.')}</span>}
    </div>
    <div className="row" style={{ gap: 8 }}>
      <Button size="sm" icon="plus" disabled={list.length >= QUICK_MAX} onClick={add}>{t('Add a time')}</Button>
      <Button size="sm" variant="ghost" onClick={() => save(QUICK_DEFAULT.slice())}>{t('Reset')}</Button>
    </div>
    <div style={{ height: 8 }} />
  </div>
}

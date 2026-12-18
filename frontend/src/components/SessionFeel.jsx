// "How did it feel?" on the finish summary: five colours from Easy to All out (lib/session-feel.js).
import { t } from '../lib/i18n.js'
import { useStore } from '../store/useStore.js'
import { FEELS, feelOf, pickFeel } from '../lib/session-feel.js'

export default function SessionFeel({ w }) {
  const cur = feelOf(w)
  const label = { 1: t('Easy'), 2: t('Moderate'), 3: t('Hard'), 4: t('Very hard'), 5: t('All out') }
  const pick = v => useStore.getState().update(s => pickFeel(s.workouts.find(x => x.id === w.id), v))
  return <div className="feel" data-fin-feel role="radiogroup" aria-label={t('How did it feel?')}>
    <h4 className="sec">{t('How did it feel?')}</h4>
    <div className="feel-row">
      {FEELS.map(f => <button key={f.v} type="button" role="radio" aria-checked={cur === f.v}
        className={'feel-b' + (cur === f.v ? ' on' : '')} style={{ '--feel': f.color }} onClick={() => pick(f.v)}>
        <span className="feel-dot" aria-hidden="true" />{label[f.v]}
      </button>)}
    </div>
  </div>
}

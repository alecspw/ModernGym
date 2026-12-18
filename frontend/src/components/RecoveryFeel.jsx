import { useStore } from '../store/useStore.js'
import { t } from '../lib/i18n.js'
import { haptic } from '../lib/haptics.js'
import { addFeel, resetFeel, isPersonal, factorOf } from '../lib/recovery-learn.js'

// "How does it feel?" under a muscle in Stats → Status (upstream #1857, lib/recovery-learn.js):
// three answers that teach the model this muscle's own recovery speed, and a reset to the default.
export default function RecoveryFeel({ slug, opts }) {
  const S = useStore(s => s.S)
  const update = useStore(s => s.update)
  const own = isPersonal(S, slug)
  const f = factorOf(S, slug)
  const say = feel => {
    update(s => { addFeel(s, slug, feel, Date.now(), opts) })
    haptic('light')
  }
  return <div className="rec-feel" data-rec-feel={slug}>
    <div className="small muted">{t('How does it feel right now?')}</div>
    <div className="rec-feel-row" role="group" aria-label={t('How does it feel right now?')}>
      <button type="button" className="chip" onClick={() => say('tired')}>{t('Still tired')}</button>
      <button type="button" className="chip" onClick={() => say('recovering')}>{t('Recovering')}</button>
      <button type="button" className="chip" onClick={() => say('ready')}>{t('Ready')}</button>
    </div>
    {own && <div className="small dim rec-feel-own">
      {f < 0.95 ? t('Learned: this muscle recovers faster than average.') : f > 1.05 ? t('Learned: this muscle recovers slower than average.') : t('Learned: this muscle recovers about as fast as average.')}
      {' '}<button type="button" className="linklike" onClick={() => update(s => { resetFeel(s, slug) })}>{t('Reset')}</button>
    </div>}
  </div>
}

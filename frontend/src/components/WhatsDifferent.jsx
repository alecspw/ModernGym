// The AGPL notice of modification, in the app and offline: a short static summary of
// docs/MODERNGYM.md. Brand and upstream names are passed to t() as {0}/{1}, never inside the key.
import { useUI } from '../store/useUI.js'
import { t } from '../lib/i18n.js'
import { BRAND, UPSTREAM, UPSTREAM_URL, SOURCE_URL } from '../lib/brand.js'

export const differences = () => [
  t('3D movement figure for every catalogue exercise, with a Movement and Muscles switch'),
  t('Liquid Glass navigation layer and refined light and dark themes'),
  t('Lyfta CSV import: workouts, sets, set types, timed sets and cardio'),
  t('Rep-range breakdown, Muscle Balance radar and estimated-1RM goals'),
  t('Heart rate on the workout summary, adaptive rest and a fatigue warning'),
  t('“Why this weight?” sheet, monthly report cards and form checks'),
  t('Siri shortcut: “Log my last set again” (iOS 17+)'),
  t('Removed: seasonal and holiday themes')
]

function Body() {
  return <div>
    <h3>{t('What’s different from {0}', UPSTREAM)}</h3>
    <p className="muted" style={{ lineHeight: 1.5 }}>
      {t('{0} is a modified version of {1} by Duarte Santos, licensed under AGPL-3.0-or-later.', BRAND, UPSTREAM)}{' '}
      <a href={UPSTREAM_URL} target="_blank" rel="noopener">{UPSTREAM}</a>. {t('Source:')} <a href={SOURCE_URL} target="_blank" rel="noopener">{SOURCE_URL.replace('https://', '')}</a>
    </p>
    <ul style={{ lineHeight: 1.5, paddingLeft: 18 }}>{differences().map(d => <li key={d}>{d}</li>)}</ul>
  </div>
}

export const openWhatsDifferent = () => useUI.getState().openSheet(() => <Body />)

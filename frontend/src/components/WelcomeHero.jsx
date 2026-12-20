import { t } from '../lib/i18n.js'
import Icon from './Icon.jsx'
import BrandLogo from './BrandLogo.jsx'
import LanguageChip from './LanguageChip.jsx'

// The top half of the welcome screen (views/Login.jsx, views/MobileOnboarding.jsx): the logo on a
// soft glow, the headline, one line of what the app is, and three short reasons to stay.
export default function WelcomeHero() {
  const rows = [
    ['chartLine', t('Plans that progress for you')],
    ['figureStrength', t('Every exercise shown in 3D')],
    ['lock', t('No ads, no tracking. Your data stays yours.')],
  ]
  return <>
  {/* #1037: the language before anything else, in the corner where it stays out of the way. */}
  <LanguageChip />
  <div className="wl-hero">
    {/* The official lockup (assets/logo), not an icon from the app's set. */}
    <h1 className="ob-brand"><BrandLogo size={36} /></h1>
    <p className="ob-tag">{t('Your training log. Your data.')}</p>
    <p className="wl-sub">{t('Plan, log and track every workout.')}</p>
    <ul className="wl-feats">
      {rows.map(([icon, label], i) => <li key={icon} style={{ '--i': i }}><span className="wl-ico"><Icon name={icon} /></span>{label}</li>)}
    </ul>
  </div>
  </>
}

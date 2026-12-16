import { Children, useId, useState } from 'react'
import { t } from '../lib/i18n.js'
import Icon from './Icon.jsx'
import './Onboarding.css'

// The sign-in ways that are not the one big button, folded away so the welcome screen has a
// single obvious action. Every one of them stays one tap further (views/Login.jsx, MobileOnboarding.jsx).
export default function OtherWays({ children }) {
  const [open, setOpen] = useState(false)
  const id = useId()
  if (!Children.toArray(children).length) return null
  return <div className="ob-more">
    <button type="button" className="ob-more-btn" aria-expanded={open} aria-controls={id} onClick={() => setOpen(o => !o)}>
      {t('Other ways to sign in')}<Icon name="chevronDown" />
    </button>
    {open && <div id={id} className="ob-more-list">{children}</div>}
  </div>
}

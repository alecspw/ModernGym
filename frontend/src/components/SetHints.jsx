// The quiet lines before the next open set: how close it is to a record, its share of the best
// e1RM and today's PR chance. One line shows; when there are more, that line is a button and a tap
// shows the rest, so a set row never carries three lines of hints (unslop 2026-12-17).
import { useState } from 'react'
import Icon from './Icon.jsx'
import { t } from '../lib/i18n.js'
import { recordHintParts } from '../lib/set-records.js'
import { usePrChance } from './PrChance.jsx'

export default function SetHints({ hint, S, exId }) {
  const [open, setOpen] = useState(false)
  const pr = usePrChance(S, exId)
  const lines = recordHintParts(hint).map(text => ({ icon: 'chartLine', text }))
  if (pr != null) lines.push({ icon: 'trophy', text: t('PR chance today: about {0}%', pr), pr: true })
  if (!lines.length) return null
  const line = (l, i) => <span key={i} className="setrec-hint-l" {...(l.pr ? { 'data-pr-chance': '' } : {})}><Icon name={l.icon} /><span>{l.text}</span></span>
  if (lines.length === 1) return <div className="setrec-hint">{line(lines[0], 0)}</div>
  return <div className={'setrec-hint more' + (open ? ' open' : '')}>
    <button type="button" className="setrec-hint-b" aria-expanded={open} onClick={() => setOpen(o => !o)}>
      {line(lines[0], 0)}<span className="setrec-hint-n" aria-hidden="true">{open ? '' : '+' + (lines.length - 1)}</span>
      <span className="vh">{open ? t('Show less') : t('Show more')}</span>
    </button>
    {open && lines.slice(1).map(line)}
  </div>
}

// Sets or volume split by rep range as one stacked bar (lib/rep-zones.ts). Shared by the finish
// summary and Stats' Rep ranges card. One accent hue, the lighter the higher the reps.
import { StackBar } from './StatBars.jsx'
import { ZONES } from '../lib/rep-zones.ts'
import { t } from '../lib/i18n.js'
import { fmtNum } from '../lib/format.ts'

const LABEL = { strength: () => t('Strength') + ' · 1–5', hypertrophy: () => t('Hypertrophy') + ' · 6–12', endurance: () => t('Endurance') + ' · 13+' }
const OPACITY = { strength: 1, hypertrophy: 0.6, endurance: 0.35 }

/** `amounts` {strength, hypertrophy, endurance}, `total` their sum; `fmt` writes one amount. */
export default function RepZones({ amounts, total, ariaLabel, fmt = fmtNum }) {
  if (!(total > 0)) return null
  const parts = ZONES.map(z => ({ key: z.id, label: LABEL[z.id](), n: amounts[z.id], share: amounts[z.id] / total, color: 'var(--acc)', opacity: OPACITY[z.id] }))
  return <StackBar parts={parts} ariaLabel={ariaLabel} fmtValue={p => (p.n ? fmt(p.n) + ' · ' + Math.round(p.share * 100) + '%' : '–')} />
}

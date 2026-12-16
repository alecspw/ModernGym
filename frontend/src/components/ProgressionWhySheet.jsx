import { t } from '../lib/i18n.js'
import { useUI } from '../store/useUI.js'
import { fmtWeight } from '../lib/format.ts'
import { Section, Row, Button } from './ui.jsx'

/* "Why this weight?": opened from the progression line of an exercise on the workout screen.
   lib/progression-explain.js works the numbers out; this file only draws them. */

/** `explained` is explainPlan's result; `onSettings` opens the exercise's progression settings. */
export function progressionWhySheet({ explained, unit, onSettings }) {
  useUI.getState().openSheet(close => <ProgressionWhy explained={explained} unit={unit}
    onSettings={onSettings ? () => { close(); onSettings() } : null} close={close} />)
}

export function ProgressionWhy({ explained: e, unit, onSettings, close }) {
  const { why, last, goal, aim, rule, ifHit, ifMiss } = e
  return <>
    <h3>{t('Why this weight?')}</h3>
    <div className="muted small" style={{ marginBottom: 12 }}>{t(...why)}</div>
    {last.length > 0 && <Section title={t('Last time')} footer={goal > 0 ? t('Target: {0} reps', goal) : undefined}>
      {last.map((s, i) => <Row key={i} icon={s.hit ? 'checkCircle' : 'xmark'} iconTint={s.hit ? 'var(--green)' : 'var(--red)'}
        title={`${fmtWeight(s.w, unit)} × ${s.r}`} value={s.hit ? t('Target hit') : t('Missed')} />)}
    </Section>}
    <Section title={t('Rule')}>
      <Row icon="lightbulb" iconTint="var(--yellow)" title={t(rule.label)}
        subtitle={[t('Step: {0} {1}', rule.inc, unit), rule.range && t('Reps: {0} to {1}', rule.range[0], rule.range[1])].filter(Boolean).join(' · ')} />
    </Section>
    {ifHit && <Section>
      <Row icon="arrowUp" iconTint="var(--green)" title={t('If every set hits {0}', aim || goal || '')} subtitle={t(...ifHit)} />
      {ifMiss && <Row icon="arrowDown" iconTint="var(--orange)" title={t('If you miss')} subtitle={t(...ifMiss)} />}
    </Section>}
    {onSettings && <Button variant="primary" onClick={onSettings}>{t('Progression settings')}</Button>}
    <div style={{ height: 8 }} />
    <Button variant="ghost" className="dim" onClick={close}>{t('Close')}</Button>
  </>
}

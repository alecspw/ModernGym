import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../../store/useStore.js'
import { t } from '../../lib/i18n-core.ts'
import { MONDAY, SUNDAY, SATURDAY } from '../../lib/format.ts'
import { newProfile } from '../../lib/equipment.js'
import { PRESETS, presetOf, applyPreset } from '../../lib/modules.js'
import { presetCopy } from '../../lib/modules-copy.js'
import { starterPlanOptions, AWAY_PLANS } from '../../lib/starter.js'
import { loadStarterPlan, importFromApp, starterPlanName } from '../../sheets.jsx'
import './FirstRun.css'

// Same names as the starter plan sheet (sheets.jsx), so the existing translations apply.
const PLAN_NAME = () => ({ ppl: t('Push / Pull / Legs'), 'upper-lower': t('Upper / Lower'), 'full-body': t('Full Body'), '5x5': t('5×5') })

// First-run setup (HANDOFF 1d.4): shown once on an empty profile, App.jsx decides when.
// Skip and Start both set S.firstRunDone, which syncs, so it never comes back.
const HOME_KIT = ['dumbbell', 'barbell', 'kettlebell', 'bench', 'pull-up bar', 'resistance band']
const KIT_NAME = () => ({
  dumbbell: t('Dumbbells'), barbell: t('Barbell'), kettlebell: t('Kettlebell'), bench: t('Bench'),
  'pull-up bar': t('Pull-up bar'), 'resistance band': t('Bands'),
})

// 'skip' lets the tour offer stay quiet; true (finished or import) still gets the 1-minute tour question.
const finish = (v = true) => useStore.getState().update(s => { s.firstRunDone = v })

export default function FirstRun() {
  const nav = useNavigate()
  const S = useStore(s => s.S)
  const update = useStore(s => s.update)
  const [step, setStep] = useState(0)
  const [where, setWhere] = useState('gym')
  const [kit, setKit] = useState(() => new Set(['dumbbell', 'bench']))
  const headRef = useRef(null)
  useEffect(() => { headRef.current?.focus() }, [step])

  const pickUnit = u => { if ((S.unit || 'kg') !== u) useStore.getState().setUnit(u) }
  const toggle = k => setKit(s => { const n = new Set(s); n.has(k) ? n.delete(k) : n.add(k); return n })
  // A commercial gym is "everything", the default: no profile. Home and bodyweight make one.
  const saveWhere = () => {
    if (where === 'gym') return null
    const p = newProfile(where === 'home' ? t('Home') : t('Bodyweight'))
    p.equipment = where === 'home' ? [...kit] : []
    update(s => { s.equipProfiles = [...(s.equipProfiles || []), p]; s.activeEquipId = p.id })
    return p
  }
  const profile = useRef(null)
  const next = () => {
    if (step === 1 && !profile.current) profile.current = saveWhere()
    setStep(step + 1)
  }
  const done = (v = true) => { finish(v); nav('/home') }
  const choosePlan = id => { loadStarterPlan(id, profile.current); setStep(3) }
  const importOther = () => {
    finish()
    const f = document.createElement('input')
    f.type = 'file'; f.accept = '.csv,.xml,.json,text/csv,text/xml,application/json'
    f.onchange = () => { if (f.files[0]) importFromApp(f.files[0]) }
    f.click()
  }
  const preset = presetOf(S)
  const back = step > 0 && step !== 3 ? <button type="button" className="fr-btn" onClick={() => setStep(step - 1)}>{t('Back')}</button> : <span />

  return <div className="fr" role="dialog" aria-modal="true" aria-labelledby="fr-h">
    <div className="fr-card">
      <div className="fr-top">
        <span className="fr-step">{t('Step {0} of {1}', step + 1, 4)}</span>
        <button type="button" className="fr-btn" onClick={() => done('skip')}>{t('Skip')}</button>
      </div>
      {step === 0 && <>
        <h2 id="fr-h" ref={headRef} tabIndex={-1}>{t('Units and week')}</h2>
        <div className="fr-lbl" id="fr-u">{t('Weight')}</div>
        <div className="fr-row" role="radiogroup" aria-labelledby="fr-u">
          {['kg', 'lb'].map(u => <button key={u} type="button" role="radio" aria-checked={(S.unit || 'kg') === u} className="fr-opt" onClick={() => pickUnit(u)}>{u}</button>)}
        </div>
        <div className="fr-lbl" id="fr-w">{t('Week starts on')}</div>
        <div className="fr-row" role="radiogroup" aria-labelledby="fr-w">
          {[[MONDAY, t('Monday')], [SUNDAY, t('Sunday')], [SATURDAY, t('Saturday')]].map(([v, n]) =>
            <button key={v} type="button" role="radio" aria-checked={(S.weekStart ?? MONDAY) === v} className="fr-opt" onClick={() => update(s => { s.weekStart = v })}>{n}</button>)}
        </div>
      </>}
      {step === 1 && <>
        <h2 id="fr-h" ref={headRef} tabIndex={-1}>{t('Where do you train?')}</h2>
        <div className="fr-col" role="radiogroup" aria-labelledby="fr-h">
          {[['gym', t('Commercial gym')], ['home', t('Home gym')], ['bw', t('Bodyweight only')]].map(([id, n]) =>
            <button key={id} type="button" role="radio" aria-checked={where === id} className="fr-opt fr-wide" onClick={() => setWhere(id)}>
              <b>{n}</b></button>)}
        </div>
        {where === 'home' && <div className="fr-row fr-wrap" role="group">
          {HOME_KIT.map(k => <button key={k} type="button" aria-pressed={kit.has(k)} className="fr-opt" onClick={() => toggle(k)}>{KIT_NAME()[k]}</button>)}
        </div>}
      </>}
      {step === 2 && <>
        <h2 id="fr-h" ref={headRef} tabIndex={-1}>{t('Pick a starter plan')}</h2>
        <div className="fr-col">
          {starterPlanOptions().filter(o => !AWAY_PLANS.includes(o.id)).map(({ id, days }) =>
            <button key={id} type="button" className="fr-opt fr-wide" data-plan={id} onClick={() => choosePlan(id)}>
              <b>{PLAN_NAME()[id] || id}</b><span>{t('{0} days per week', days)}</span></button>)}
          <button type="button" className="fr-opt fr-wide" data-act="import" onClick={importOther}><b>{t('Import from another app')}</b><span>{t('Strong, Hevy, Lyfta and more')}</span></button>
          <button type="button" className="fr-opt fr-wide" data-act="own" onClick={() => setStep(3)}><b>{t('I’ll build my own')}</b></button>
        </div>
      </>}
      {step === 3 && <>
        <h2 id="fr-h" ref={headRef} tabIndex={-1}>{t('How much app do you want?')}</h2>
        <div className="fr-col" role="radiogroup" aria-labelledby="fr-h">
          {PRESETS.map(p => <button key={p.id} type="button" role="radio" aria-checked={preset === p.id} className="fr-opt fr-wide" data-preset={p.id}
            onClick={() => { if (p.id !== preset) update(s => applyPreset(s, p.id)) }}>
            <b>{presetCopy()[p.id][0]}</b><span>{presetCopy()[p.id][1]}</span></button>)}
        </div>
        <p className="fr-foot">{t('Change it anytime in Settings → Modules.')}</p>
      </>}
      <div className="fr-top fr-nav">
        {back}
        {step < 2 && <button type="button" className="fr-btn fr-go" onClick={next}>{t('Next')}</button>}
        {step === 3 && <button type="button" className="fr-btn fr-go" onClick={() => done()}>{t('Start training')}</button>}
      </div>
    </div>
  </div>
}

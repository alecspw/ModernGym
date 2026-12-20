import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../../store/useStore.js'
import { t } from '../../lib/i18n-core.ts'
import { MONDAY, SUNDAY, SATURDAY } from '../../lib/format.ts'
import { newProfile } from '../../lib/equipment.js'
import { starterPlanOptions, AWAY_PLANS } from '../../lib/starter.js'
import { loadStarterPlan, importFromApp } from '../../sheets.jsx'
import '../Onboarding.css'
import './FirstRun.css'

// Same names as the starter plan sheet (sheets.jsx), so the existing translations apply.
const PLAN_NAME = () => ({ ppl: t('Push / Pull / Legs'), 'upper-lower': t('Upper / Lower'), 'full-body': t('Full Body'), '5x5': t('5×5') })

// First-run setup (HANDOFF 1d.4): shown once on an empty profile, App.jsx decides when. Two steps,
// both skippable: the basics, then a plan. Choosing a plan (or "build my own") and Skip both set
// S.firstRunDone, which syncs, so it never comes back. The app-size preset stays at Standard and
// lives in Settings → Modules.

// Units and week start the user's region most likely wants; the buttons still change them.
const LB_REGIONS = ['US', 'LR', 'MM']
export function localeDefaults(tag = (typeof navigator !== 'undefined' && navigator.language) || 'en') {
  let region = '', first = MONDAY
  try {
    const loc = new Intl.Locale(tag)
    region = loc.region || ''
    const fd = (loc.getWeekInfo ? loc.getWeekInfo() : loc.weekInfo)?.firstDay
    if (fd === 7) first = SUNDAY; else if (fd === 6) first = SATURDAY
  } catch { /* an unknown tag keeps kg and Monday */ }
  return { unit: LB_REGIONS.includes(region) ? 'lb' : 'kg', weekStart: first }
}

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
  // An empty, never-set-up profile: start from what the region uses instead of asking. A unit
  // someone chose (setUnit stamps unitSet) or a week start off the default stays as it is.
  useEffect(() => {
    const d = localeDefaults()
    if (!S.unitSet && (S.unit || 'kg') !== d.unit) useStore.getState().setUnit(d.unit)
    if ((S.weekStart ?? MONDAY) === MONDAY && d.weekStart !== MONDAY) update(s => { s.weekStart = d.weekStart })
  }, [])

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
    if (!profile.current) profile.current = saveWhere()
    setStep(1)
  }
  const done = (v = true) => { finish(v); nav('/home') }
  const choosePlan = id => { loadStarterPlan(id, profile.current); done() }
  const importOther = () => {
    finish()
    const f = document.createElement('input')
    f.type = 'file'; f.accept = '.csv,.xml,.json,text/csv,text/xml,application/json'
    f.onchange = () => { if (f.files[0]) importFromApp(f.files[0]) }
    f.click()
  }

  return <div className="fr" role="dialog" aria-modal="true" aria-labelledby="fr-h">
    <div className="fr-card">
      <div className="fr-top">
        <span className="fr-dots" role="img" aria-label={t('Step {0} of {1}', step + 1, 2)}>
          {[0, 1].map(i => <i key={i} className={i === step ? 'on' : ''} />)}
        </span>
        <button type="button" className="fr-btn" onClick={() => done('skip')}>{t('Skip')}</button>
      </div>
      {step === 0 && <>
        <h2 id="fr-h" ref={headRef} tabIndex={-1}>{t('Your basics')}</h2>
        {/* Units already picked on the unit screen (views/UnitSetup.jsx) are not asked twice. */}
        {!S.unitSet && <>
          <div className="fr-lbl" id="fr-u">{t('Weight')}</div>
          <div className="fr-row" role="radiogroup" aria-labelledby="fr-u">
            {['kg', 'lb'].map(u => <button key={u} type="button" role="radio" aria-checked={(S.unit || 'kg') === u} className="fr-opt" onClick={() => pickUnit(u)}>{u}</button>)}
          </div>
        </>}
        <div className="fr-lbl" id="fr-w">{t('Week starts on')}</div>
        <div className="fr-row" role="radiogroup" aria-labelledby="fr-w">
          {[[MONDAY, t('Monday')], [SUNDAY, t('Sunday')], [SATURDAY, t('Saturday')]].map(([v, n]) =>
            <button key={v} type="button" role="radio" aria-checked={(S.weekStart ?? MONDAY) === v} className="fr-opt" onClick={() => update(s => { s.weekStart = v })}>{n}</button>)}
        </div>
        <div className="fr-lbl" id="fr-t">{t('Where do you train?')}</div>
        <div className="fr-row fr-wrap" role="radiogroup" aria-labelledby="fr-t">
          {[['gym', t('Commercial gym')], ['home', t('Home gym')], ['bw', t('Bodyweight only')]].map(([id, n]) =>
            <button key={id} type="button" role="radio" aria-checked={where === id} className="fr-opt" onClick={() => setWhere(id)}>{n}</button>)}
        </div>
        {where === 'home' && <div className="fr-row fr-wrap" role="group">
          {HOME_KIT.map(k => <button key={k} type="button" aria-pressed={kit.has(k)} className="fr-opt" onClick={() => toggle(k)}>{KIT_NAME()[k]}</button>)}
        </div>}
        <div className="fr-nav"><button type="button" className="fr-btn fr-go" onClick={next}>{t('Next')}</button></div>
      </>}
      {step === 1 && <>
        <h2 id="fr-h" ref={headRef} tabIndex={-1}>{t('Pick a plan')}</h2>
        <div className="fr-col">
          {starterPlanOptions().filter(o => !AWAY_PLANS.includes(o.id)).map(({ id, days }) =>
            <button key={id} type="button" className="fr-opt fr-wide" data-plan={id} onClick={() => choosePlan(id)}>
              <b>{PLAN_NAME()[id] || id}</b><span>{t('{0} days per week', days)}</span></button>)}
          <button type="button" className="fr-opt fr-wide" data-act="import" onClick={importOther}><b>{t('Import from another app')}</b><span>{t('Strong, Hevy, Lyfta and more')}</span></button>
          <button type="button" className="fr-opt fr-wide" data-act="own" onClick={() => done()}><b>{t('I’ll build my own')}</b></button>
        </div>
        <div className="fr-nav"><button type="button" className="fr-btn" onClick={() => setStep(0)}>{t('Back')}</button></div>
      </>}
    </div>
  </div>
}

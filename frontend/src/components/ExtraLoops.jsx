// More loops (#2157, lib/loops.js): Plan's editor and Home's "next up" rows.
import { useState } from 'react'
import { DAYS, DAYN, weekOrder, weekStartOf, uid, fmtDate, todayISO } from '../lib/format.ts'
import { t } from '../lib/i18n.js'
import { said } from '../lib/a11y-name.js'
import { glyphOf } from '../lib/glyphs.js'
import { menuSheet, confirmSheet } from '../sheets.jsx'
import { rawLoops, loopsNextUp, addLoop, editLoop, removeLoop, MAX_LOOPS } from '../lib/loops.js'
import Icon from './Icon.jsx'
import { Button, Row, Section } from './ui.jsx'

const NAME_MAX = 40

function LoopEditor({ S, loop, update, onClose }) {
  const routineOf = id => S.routines.find(r => r.id === id)
  const ids = loop.ids.filter(routineOf)
  const set = patch => update(s => editLoop(s, loop.id, patch))
  const add = () => menuSheet({
    title: t('Add to this loop'),
    items: S.routines.filter(r => !ids.includes(r.id)).map(r => ({ icon: glyphOf(r.emoji), label: r.name, onClick: () => set({ ids: [...ids, r.id] }) })),
  })
  const toggleDay = d => set({ days: loop.days.includes(d) ? loop.days.filter(x => x !== d) : [...loop.days, d] })
  const remove = () => confirmSheet({
    title: t('Delete this loop?'), message: t('Your routines stay. Only the loop goes.'), danger: true, confirmText: t('Delete'),
    onConfirm: () => { update(s => removeLoop(s, loop.id)); onClose() },
  })
  return <div className="loop-edit">
    <label className="small dim" htmlFor={'loop-name-' + loop.id}>{t('Name')}</label>
    <input id={'loop-name-' + loop.id} className="input" type="text" maxLength={NAME_MAX} value={loop.name}
      placeholder={t('For example Conditioning')} onChange={e => set({ name: e.target.value })} />
    <div className="small dim loop-lbl">{t('Routines, in order')}</div>
    {ids.length ? <div className="list">
      {ids.map((id, i) => <div key={id} className="item">
        <span className={'plan-order' + (i === loop.at % ids.length ? ' next' : '')}>{i + 1}</span>
        <div className="grow" style={{ minWidth: 0 }}><div className="tt">{routineOf(id).name}</div></div>
        <button className="plan-minus" aria-label={t('Remove {0}', said(routineOf(id).name))} title={t('Remove')}
          onClick={() => set({ ids: ids.filter(x => x !== id) })}><Icon name="minus" /></button>
      </div>)}
    </div> : <div className="small dim">{t('No routines in this loop yet.')}</div>}
    <div style={{ marginTop: 8 }}>
      <Button size="sm" variant="tinted" icon="plus" disabled={ids.length >= S.routines.length} onClick={add}>{t('Add routine')}</Button>
    </div>
    <div className="small dim loop-lbl">{t('Days it runs')}</div>
    <div className="chips loop-days" role="group" aria-label={t('Days it runs')}>
      {weekOrder(weekStartOf(S)).map(d => <button key={d} type="button" aria-pressed={loop.days.includes(d)} aria-label={t(DAYN[d])}
        className={'chip nocap' + (loop.days.includes(d) ? ' on' : '')} onClick={() => toggleDay(d)}>{t(DAYS[d])}</button>)}
    </div>
    <p className="sect-f">{loop.days.length ? t('On these days the next routine joins the day’s plan.') : t('No days picked: Home shows what is next, and you start it when you like.')}</p>
    <div className="row between" style={{ marginTop: 6 }}>
      <Button size="sm" variant="danger" icon="trash" onClick={remove}>{t('Delete loop')}</Button>
      <Button size="sm" variant="tinted" onClick={onClose}>{t('Done')}</Button>
    </div>
  </div>
}

const daysWord = (S, days) => days.length === 7 ? t('Every day') : days.length ? weekOrder(weekStartOf(S)).filter(d => days.includes(d)).map(d => t(DAYS[d])).join(' ') : t('Any day')

/** Plan, Schedule: the loops beside the main plan, with an editor for each. */
export function ExtraLoopsPlan({ S, update }) {
  const [open, setOpen] = useState(null)
  const loops = rawLoops(S)
  const routineName = id => S.routines.find(r => r.id === id)?.name
  const add = () => {
    const id = uid()
    update(s => { addLoop(s, id, '') })
    setOpen(id)
  }
  return <Section className="plan-loops" title={t('More loops')} footer={t('A second loop runs beside your plan and moves on by itself, for example conditioning or a skill.')}>
    {loops.map(l => {
      if (open === l.id) return <LoopEditor key={l.id} S={S} loop={l} update={update} onClose={() => setOpen(null)} />
      const ids = l.ids.filter(routineName)
      const next = ids.length ? routineName(l.ids[l.at % l.ids.length]) || routineName(ids[0]) : null
      return <Row key={l.id} icon="repeat" iconTint="var(--teal)" title={l.name || t('Untitled loop')} accessory="chevron"
        subtitle={next ? t('Next: {0}', next) + ' · ' + daysWord(S, l.days) : t('No routines in this loop yet.')} onClick={() => setOpen(l.id)} />
    })}
    {loops.length < MAX_LOOPS && S.routines.length > 0 && <Row icon="plus" iconTint="var(--green)" title={t('Add a loop')} onClick={add} />}
  </Section>
}

/** Home: what is next in each loop, one tap to start it. */
export function ExtraLoopsHome({ S, onStart }) {
  const up = loopsNextUp(S, todayISO())
  if (!up.length) return null
  const today = todayISO()
  return <div className="home-loops">
    {up.map(({ loop, id, on, doneToday }) => {
      const r = S.routines.find(x => x.id === id)
      const when = on === today ? t('Today') : on ? fmtDate(on, true) : doneToday ? t('Done today') : t('Any day')
      return <div key={loop.id} className="row between home-loop">
        <span className="lrow-i" style={{ '--tint': 'var(--teal)' }}><Icon name={glyphOf(r?.emoji)} /></span>
        <div className="grow" style={{ minWidth: 0 }}>
          <div className="small dim">{loop.name || t('Untitled loop')}</div>
          <div className="tt">{t('Next: {0}', r?.name || '')} <span className="small dim">· {when}</span></div>
        </div>
        <Button size="sm" variant="tinted" icon="play" aria-label={t('Start {0}', said(r?.name || ''))} onClick={() => onStart(id)}>{t('Start')}</Button>
      </div>
    })}
  </div>
}

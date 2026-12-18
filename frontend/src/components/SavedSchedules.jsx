import { useRef, useState } from 'react'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { t } from '../lib/i18n.js'
import { Button, Row, Section } from './ui.jsx'
import { confirmSheet, menuSheet } from '../sheets.jsx'
import { useSheetKeyboard } from '../lib/use-sheet-keyboard.js'
import { haptic } from '../lib/haptics.js'
import {
  templatesOf, currentTemplate, saveTemplate, loadTemplate, renameTemplate, duplicateTemplate, deleteTemplate, TEMPLATE_NAME_MAX,
} from '../lib/week-templates.js'

// Saved schedules on the Plan screen (upstream #1388, lib/week-templates.js): "Save as schedule"
// keeps the week or the loop under a name, and a tap loads one back. Loading over a schedule that
// is in no template first offers to keep it, so a layout is never lost by loading another.

function NameSheet({ title, initial = '', confirm, onSave, close }) {
  const ref = useRef(null)
  const onFocus = useSheetKeyboard(ref)
  const [name, setName] = useState(initial)
  const ok = name.trim().length > 0
  const save = () => { if (ok) { onSave(name.trim()); close() } }
  return <>
    <h3>{title}</h3>
    <input ref={ref} className="input" type="text" autoFocus maxLength={TEMPLATE_NAME_MAX} value={name}
      placeholder={t('Heavy week, Light week…')} aria-label={t('Name')}
      onFocus={onFocus} onChange={e => setName(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') save() }} />
    <div style={{ height: 18 }} />
    <Button variant="primary" disabled={!ok} onClick={save}>{confirm}</Button>
  </>
}
const nameSheet = props => useUI.getState().openSheet(close => <NameSheet {...props} close={close} />)

export default function SavedSchedules() {
  const S = useStore(s => s.S)
  const update = useStore(s => s.update)
  const list = templatesOf(S)
  const current = currentTemplate(S)
  const hasSomething = Object.values(S.week || {}).some(d => [].concat(d || []).length) || (S.rotation?.sequence || []).length > 0

  const saveAs = then => nameSheet({
    title: t('Save as schedule'), confirm: t('Save'),
    onSave: name => { update(s => { saveTemplate(s, name) }); haptic('success'); then?.() },
  })
  const load = tpl => {
    const go = () => { update(s => { loadTemplate(s, tpl.id) }); haptic('medium') }
    if (current || !hasSomething) { go(); return }
    confirmSheet({
      title: t('Load “{0}”?', tpl.name),
      message: t('Your current schedule isn’t saved. Keep it as a schedule first, or replace it.'),
      confirmText: t('Replace it'),
      danger: true,
      onConfirm: go,
      cancelText: t('Save it first'),
      onCancel: () => saveAs(go),
    })
  }
  const options = tpl => menuSheet({
    title: tpl.name,
    items: [
      { icon: 'download', label: t('Load'), onClick: () => load(tpl) },
      { icon: 'pencil', label: t('Rename'), onClick: () => nameSheet({ title: t('Rename'), initial: tpl.name, confirm: t('Save'), onSave: n => update(s => { renameTemplate(s, tpl.id, n) }) }) },
      { icon: 'copy', label: t('Duplicate'), onClick: () => update(s => { duplicateTemplate(s, tpl.id, t('{0} copy', tpl.name)) }) },
      { icon: 'trash', label: t('Delete'), danger: true, onClick: () => update(s => { deleteTemplate(s, tpl.id) }) },
    ],
  })

  return <Section title={t('Saved schedules')} className="saved-sched" tour="plan-saved-schedules"
    footer={list.length ? t('Tap one to load, rename or delete it.') : t('Keep this week as a schedule, then switch between layouts in one tap.')}>
    {list.map(tpl => {
      const on = current?.id === tpl.id
      return <Row key={tpl.id} icon={tpl.mode === 'rotation' ? 'repeat' : 'calendar'} iconTint={on ? 'var(--acc)' : 'var(--gray)'}
        title={tpl.name} subtitle={on ? t('In use') : tpl.mode === 'rotation' ? t('Rotation') : t('Fixed Week')}
        accessory="chevron" onClick={() => options(tpl)} />
    })}
    {hasSomething && !current && <Row icon="plus" iconTint="var(--acc)" title={t('Save as schedule')} onClick={() => saveAs()} />}
  </Section>
}

// "Add to calendar" for a routine (upstream #2141): the routine as an .ics file the calendar app
// imports, repeating the way the plan has it (lib/routine-ics.js). One way only. Loaded lazily from
// the routine's actions and the Plan menu, so none of it is in the startup bundle.
import { useState } from 'react'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { t } from '../lib/i18n.js'
import { todayISO, exerciseNameText } from '../lib/format.ts'
import { exOr } from '../lib/exercises.ts'
import { exLine } from '../lib/history.ts'
import { effectiveRoutineIds } from '../lib/history/day-plan.ts'
import { MOBILE, shareExport } from '../lib/mobile.js'
import { routineSchedule, averageMinutes, routineDescription, buildRoutineIcs, icsFileName, DEFAULT_MINUTES } from '../lib/routine-ics.js'
import { Segmented, Button } from './ui.jsx'

const plain = s => String(s || '').replace(/[\u2066-\u2069\u200e\u200f]/g, '')

/** The .ics text for a routine as the plan has it today (exported for the test). */
export function routineIcs(S, routine, time) {
  const today = todayISO()
  const events = routineSchedule(S, routine.id, today, iso => effectiveRoutineIds(S, iso, today))
  const minutes = averageMinutes(S.workouts, routine.id) || DEFAULT_MINUTES
  const description = routineDescription(routine, id => plain(exerciseNameText(exOr(id))), e => plain(exLine(e, S.unit || 'kg')))
  return buildRoutineIcs({ name: routine.name, description, events, time, minutes, uidBase: routine.id })
}

async function save(ics, name, toast) {
  if (MOBILE) { try { await shareExport(ics, name) } catch (e) { /* share sheet dismissed */ } return }
  const blob = new Blob([ics], { type: 'text/calendar' })
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); URL.revokeObjectURL(a.href)
  toast?.(t('Calendar file saved. Open it to add the routine to your calendar.'))
}

function CalendarExport({ routine, close }) {
  const S = useStore(s => s.S)
  const [when, setWhen] = useState('day')
  const [time, setTime] = useState('18:00')
  const minutes = averageMinutes(S.workouts, routine.id)
  const go = () => {
    const ics = routineIcs(S, routine, when === 'time' ? time : null)
    close()
    save(ics, icsFileName(routine.name), useUI.getState().toast)
  }
  return <div>
    <h3 style={{ marginBottom: 6 }}>{t('Add to calendar')}</h3>
    <div className="muted small" style={{ marginBottom: 14, lineHeight: 1.5 }}>
      {t('“{0}” goes into your calendar, repeating the way your plan has it. Changes in the calendar stay there.', routine.name)}
    </div>
    <Segmented options={[{ value: 'day', label: t('All day') }, { value: 'time', label: t('At a time') }]} value={when} onChange={setWhen} />
    {when === 'time' && <div style={{ marginTop: 12 }}>
      <input type="time" className="timef" aria-label={t('Start time')} value={time} onChange={e => setTime(e.target.value || '18:00')} />
      <div className="muted small" style={{ marginTop: 6 }}>
        {minutes ? t('{0} min, the average of your recent workouts of this routine.', minutes) : t('{0} min. It will follow your workouts once you have done this routine.', DEFAULT_MINUTES)}
      </div>
    </div>}
    <div style={{ height: 16 }} />
    <button className="btn primary" onClick={go}>{t('Add to calendar')}</button>
    <div style={{ height: 8 }} />
    <Button variant="ghost" className="dim" onClick={close}>{t('Cancel')}</Button>
  </div>
}

export const calendarExportSheet = routine => useUI.getState().openSheet(close => <CalendarExport routine={routine} close={close} />)

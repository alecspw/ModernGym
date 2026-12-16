import { useEffect, useMemo, useState } from 'react'
import { useUI } from '../store/useUI.js'
import { t, tn } from '../lib/i18n.js'
import { routinesFromHistory, addRoutinesFromHistory } from '../lib/routines-from-history.js'
import { useStore } from '../store/useStore.js'
import { Button } from './ui.jsx'

/** Import summary add-on: tick the workout titles to turn into routines. `onPick` gets the chosen ones. */
export default function RoutinesFromHistory({ workouts, existing, onPick }) {
  const list = useMemo(() => routinesFromHistory(workouts, existing), [workouts, existing])
  const [off, setOff] = useState(() => new Set(list.filter(r => r.exists).map(r => r.name)))
  useEffect(() => { onPick(list.filter(r => !off.has(r.name))) }, [list, off]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!list.length) return null
  const flip = n => setOff(o => { const x = new Set(o); x.has(n) ? x.delete(n) : x.add(n); return x })
  return <>
    <h4 className="sec">{t('Create routines from these workouts ({0})', list.length)}</h4>
    <div style={{ marginBottom: 12 }}>
      {list.map(r => <label key={r.name} style={{ display: 'flex', gap: 10, alignItems: 'center', minHeight: 44 }}>
        <input type="checkbox" checked={!off.has(r.name)} onChange={() => flip(r.name)} />
        <span style={{ flex: 1 }}>{r.name}</span>
        <span className="small dim">{r.exists ? t('Replaces your routine') + ' · ' : ''}{tn('{0} exercise', '{0} exercises', r.ex.length)}</span>
      </label>)}
    </div>
  </>
}

/** Settings → Bring data in: routines rebuilt from the workouts already in the log, any source. */
export function routinesFromHistorySheet() {
  const { openSheet, toast } = useUI.getState()
  openSheet(close => <FromLog close={close} toast={toast} />)
}

function FromLog({ close, toast }) {
  const st = useStore(x => x.S)
  const [picks, setPicks] = useState([])
  const go = () => {
    let n = 0
    useStore.getState().update(s => { n = addRoutinesFromHistory(s, picks) })
    close(); toast(tn('{0} routine imported', '{0} routines imported', n))
  }
  return <>
    <RoutinesFromHistory workouts={st.workouts} existing={st.routines} onPick={setPicks} />
    <Button variant="primary" onClick={go} disabled={!picks.length}>{t('Import')}</Button>
  </>
}

// "Reorder exercises" from the workout's ⋯ menu (#1957): the session's exercises as a list, each
// with a six-dot handle, held and dragged the way every other list in the app is
// (lib/use-list-reorder.js). A superset is one row and moves as a unit. The move itself is the
// caller's (Workout's moveUnitTo, through moveActiveWorkoutUnitTo); this keeps the list in step.
import { useState } from 'react'
import { t } from '../lib/i18n.js'
import { useUI } from '../store/useUI.js'
import { useListReorder } from '../lib/use-list-reorder.js'
import Icon from './Icon.jsx'
import { Button } from './ui.jsx'
import '../views/Workout.css'

/** `units`: [{ key, name }] in workout order. `onMove(from, to)`: `to` is the index after the move. */
export function ReorderSheet({ units, onMove, close }) {
  const [rows, setRows] = useState(units)
  const move = (from, to) => {
    setRows(r => { const n = r.slice(); n.splice(to, 0, n.splice(from, 1)[0]); return n })
    onMove(from, to)
  }
  const r = useListReorder(rows.length, move)
  return <>
    <h3>{t('Reorder exercises')}</h3>
    <div className="wk-reorder" ref={r.listRef}>
      {rows.map((u, i) => <div key={u.key} className="wk-reorder-row" data-reorder-row data-reorder-key={u.key}
        style={r.rowStyle(i)} {...r.press(i)}>
        <button type="button" className="wk-grip" aria-label={t('Move {0}', u.name)} title={t('Drag to reorder')} {...r.handle(i)}><Icon name="grip" /></button>
        <span className="wk-reorder-n">{u.name}</span>
      </div>)}
    </div>
    <Button variant="primary" onClick={close}>{t('Done')}</Button>
  </>
}

export const reorderSheet = props => useUI.getState().openSheet(close => <ReorderSheet {...props} close={close} />)

import { useMemo } from 'react'
import { useStore } from '../store/useStore.js'
import { t } from '../lib/i18n.js'
import { fmtDate } from '../lib/format.ts'
import { setLabel } from '../lib/history.ts'
import { speedUnitOf } from '../lib/speed.js'
import { isOn } from '../lib/modules.js'
import { formVideosFor } from '../lib/set-videos.js'
import { setNotesFor } from '../lib/set-notes.js'
import { openSavedVideo } from './SetVideo.jsx'
import Icon from './Icon.jsx'

// "Form checks" in the exercise details: the latest three set videos and three set notes of one
// exercise. Nothing at all while it has neither (videos only count while that module is on).
export default function FormChecks({ exId }) {
  const S = useStore(s => s.S)
  const videos = useMemo(() => (isOn(S, 'videos') ? formVideosFor(S, exId).slice(0, 3) : []), [S.workouts, S.modules, exId])
  const notes = useMemo(() => setNotesFor(S, exId, 3), [S.workouts, exId])
  if (!videos.length && !notes.length) return null
  const label = row => setLabel(exId, row, undefined, speedUnitOf(S))
  return <div className="fv-section">
    <h4 className="sec">{t('Form checks')}</h4>
    {videos.length > 0 && <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
      {videos.map(it => <li key={it.key}>
        <button type="button" className="row" data-swipe-ignore aria-label={fmtDate(it.d, true, true) + ', ' + label(it.row)} onClick={() => openSavedVideo(it, exId)}>
          <Icon name="play" /><span>{fmtDate(it.d)}</span> <span className="dim small">{label(it.row)}</span>
        </button>
      </li>)}
    </ul>}
    {notes.length > 0 && <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
      {notes.map((n, i) => <li key={i} className="small" style={{ margin: '4px 0' }}>
        <span className="dim">{fmtDate(n.date)} · {label(n.row)}</span><br />{n.note}
      </li>)}
    </ul>}
  </div>
}

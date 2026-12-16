import { useEffect, useMemo, useState } from 'react'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { isCustomEx, figureOf } from '../lib/exercises.ts'
import { musclesOf, levelsOf, rankOf } from '../lib/muscles.ts'
import { figureSpecFor } from '../lib/figure3d/spec.js'
import { t } from '../lib/i18n.js'
import { isOn } from '../lib/modules.js'
import { sessionGymView } from '../lib/gym-inventory.ts'
import { exView } from '../lib/ex-unit.js'
import { loadKindFor, baseWeightFor, inventoryFor, rowLoad } from '../lib/plates.ts'
import Media from './Media.jsx'
import BodyMap from './BodyMap.jsx'
import Icon from './Icon.jsx'
import { Segmented } from './ui.jsx'
import ExerciseFigure3D from './ExerciseFigure3D.jsx'
import { tempoOf } from '../lib/tempo.js'

// The exercise's body map, one face at a time, turning between front and back: tap or swipe the
// body, or use the button (the keyboard and a screen reader get the button). The target muscles
// are shaded dark and the supporting ones light, from the same weights the rest of the app uses.
export function TurningBodyMap({ ex }) {
  const [side, setSide] = useState('front')
  const body = useStore(s => figureOf(s.S))
  const load = musclesOf(ex)
  const levels = levelsOf(load)
  const hits = rankOf(load).worked
  const flip = () => setSide(side === 'front' ? 'back' : 'front')
  const [from, setFrom] = useState(null)
  const up = e => {
    if (from == null) return
    const dx = Math.abs(e.clientX - from); setFrom(null)
    if (dx <= 6 || dx >= 40) flip()
  }
  const face = (v, label) => (
    <div className={'fig-face' + (v === 'back' ? ' b' : '')} aria-hidden={side !== v ? 'true' : undefined}>
      <BodyMap view={v} levels={levels} body={body} hits={side === v ? hits : undefined} />
      <span className="fig-side">{label}</span>
    </div>
  )
  return <div className="fig-flip" onPointerDown={e => setFrom(e.clientX)} onPointerUp={up} onPointerCancel={() => setFrom(null)}>
    <div className="fig-card" data-side={side}>
      {face('front', t('Front'))}
      {face('back', t('Rear'))}
    </div>
    <button type="button" className="fig-turn" onPointerUp={e => e.stopPropagation()} onClick={flip}
      aria-label={side === 'front' ? t('Turn to the back') : t('Turn to the front')}>
      <Icon name="repeat" />
    </button>
  </div>
}

// The per-side plates for the next set of this exercise in the live workout, heaviest first, as
// the Workout view loads them (this gym's plates, the exercise's own unit); null with no live
// session, no bar or the Plates module off, and the figure keeps its decorative plates.
function livePlates(live, id) {
  if (!id || !live?.active?.entries?.some(e => e?.id === id) || !isOn(live, 'plates')) return null
  const S = exView(sessionGymView(live), id)
  const kind = loadKindFor(S, id)
  const sets = S.active.entries.find(e => e?.id === id)?.sets || []
  const set = sets.find(x => !x.done) || sets[sets.length - 1]
  const r = set && rowLoad(kind, set.w ?? set.sides?.L?.w ?? set.sides?.R?.w, baseWeightFor(S, id), inventoryFor(S))
  return kind === 'pairs' && r ? r.plates : null
}

// Movement (3D figure) | Muscles (body map) in one fixed box, crossfaded. Both stay mounted, so
// going back is instant and the figure keeps its angle. An exercise with no figure (your own, or
// one the classifier does not know) keeps its picture, as does a device without WebGL.
// The figure's size in the detail sheet: compact by default (it leaves room for the rest of the sheet),
// the expand button grows it; the choice is remembered per device.
const BIG_KEY = 'gym_ex_fig_big'
const readBig = () => { try { return localStorage.getItem(BIG_KEY) === '1' } catch { return false } }

// peek: just the moving figure (the long-press quick look), without the Movement | Muscles switch or resize.
export default function ExerciseViews({ ex, peek = false, ...media }) {
  const id = !ex || ex.missing || isCustomEx(ex) ? null : ex.id
  const [got, setGot] = useState({ id: null, spec: undefined })
  const [failed, setFailed] = useState(false)
  const live = useStore(s => s.S)
  const plates = useMemo(() => livePlates(live, id), [live, id])
  // in a live workout the figure lifts at the tempo of this exercise's next set
  const tempo = useMemo(() => { const e = id && live?.active?.entries?.find(x => x?.id === id); return e ? tempoOf(e.target, e.sets?.find(x => !x.done)) : null }, [live, id])
  const view = useUI(s => s.exView)
  const [big, setBig] = useState(readBig)
  const flipBig = () => setBig(b => { try { localStorage.setItem(BIG_KEY, b ? '0' : '1') } catch { /* private mode */ } return !b })
  const setView = useUI(s => s.setExView)
  useEffect(() => {
    let dead = false
    if (id) figureSpecFor(id).then(spec => { if (!dead) setGot({ id, spec }) }).catch(() => { if (!dead) setGot({ id, spec: null }) })
    return () => { dead = true }
  }, [id])
  const spec = got.id === id ? got.spec : null
  if (!spec || failed) return <Media ex={ex} {...media} />
  if (peek) return <div className="fig-stage peek-stage">
    <ExerciseFigure3D pattern={spec.pattern} params={spec.params} load={plates} tempo={tempo} onError={() => setFailed(true)} />
  </div>
  return <div className={'figbox' + (!big && view === 'move' ? ' compact' : '')}>
    <Segmented className="fig-seg" value={view} onChange={setView}
      options={[{ value: 'move', label: t('Movement') }, { value: 'muscles', label: t('Muscles') }]} />
    <div className="fig-stage">
      <div className={'fig-layer' + (view === 'move' ? ' on' : '')} aria-hidden={view !== 'move' ? 'true' : undefined} inert={view !== 'move'}>
        <ExerciseFigure3D pattern={spec.pattern} params={spec.params} load={plates} tempo={tempo} active={view === 'move'} onError={() => setFailed(true)} />
        <button type="button" className="fig-size" aria-expanded={big} aria-label={big ? t('Show less') : t('Expand')} onClick={flipBig}>
          <Icon name={big ? 'minimize' : 'expand'} />
        </button>
      </div>
      <div className={'fig-layer' + (view === 'muscles' ? ' on' : '')} aria-hidden={view !== 'muscles' ? 'true' : undefined} inert={view !== 'muscles'}>
        <TurningBodyMap ex={ex} />
      </div>
    </div>
  </div>
}

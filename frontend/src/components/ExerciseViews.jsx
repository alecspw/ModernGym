import { useEffect, useMemo, useState } from 'react'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { isCustomEx, figureOf, mediaSourceOf } from '../lib/exercises.ts'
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
import './ExerciseViews.css'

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

// Demo (the animation) | 3D (figure) | Muscles (body map) in one fixed box, crossfaded. All stay mounted, so
// going back is instant and the figure keeps its angle. No figure (your own exercise, one the classifier
// does not know, a device without WebGL) hides 3D; your own exercise with no media is Muscles only.
// The figure's size in the detail sheet: compact by default (it leaves room for the rest of the sheet),
// the expand button grows it; the choice is remembered per device.
const BIG_KEY = 'gym_ex_fig_big'
const readBig = () => { try { return localStorage.getItem(BIG_KEY) === '1' } catch { return false } }

// peek: just the moving figure (the long-press quick look), without the switch or resize.
// floating: the switch rides over the picture as a small glass capsule instead of a bar above it,
// for screens where every line counts (the workout); the stage is shorter there too.
export default function ExerciseViews({ ex, peek = false, floating = false, ...media }) {
  const id = !ex || ex.missing || isCustomEx(ex) ? null : ex.id
  const [got, setGot] = useState({ id: null, spec: undefined })
  const [failed, setFailed] = useState(false)
  const live = useStore(s => s.S)
  // The worked muscles glow on the figure, as the Muscles tab shades them (Settings → Muscle glow on the 3D figure).
  const muscles = useMemo(() => (live?.muscleGlow === false || !ex ? null : musclesOf(ex)), [ex, live?.muscleGlow])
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
  // A stretch glows blue: where you should feel it pull, not a muscle working.
  const glowTone = spec && (spec.pattern === 'stretch_static' || ex?.cat === 'stretching') ? 'stretch' : 'work'
  const has3d = !!spec && !failed
  if (peek) return has3d
    ? <div className="fig-stage peek-stage">
      <ExerciseFigure3D pattern={spec.pattern} params={spec.params} load={plates} tempo={tempo} muscles={muscles} glowTone={glowTone} onError={() => setFailed(true)} />
    </div>
    : <Media ex={ex} {...media} />
  if (ex?.missing) return <Media ex={ex} {...media} />
  // A catalogue exercise always has its animation; your own has one only with media, a link or a borrowed picture.
  const hasDemo = !isCustomEx(ex) || !!(ex.media || ex.url || mediaSourceOf(ex))
  const opts = [hasDemo && { value: 'demo', label: t('Demo') }, has3d && { value: '3d', label: t('3D') }, { value: 'muscles', label: t('Muscles') }].filter(Boolean)
  const shown = opts.some(o => o.value === view) ? view : opts[0].value
  const seg = opts.length > 1 && <Segmented className={'fig-seg' + (floating ? ' fig-seg-float' : '')} value={shown} onChange={setView} options={opts} />
  return <div className={'figbox' + (floating ? ' floating' : '') + (!big && shown === '3d' ? ' compact' : '')} data-shown={shown}>
    {!floating && seg}
    <div className="fig-stage">
      {floating && seg}
      {hasDemo && <div className={'fig-layer fig-demo' + (shown === 'demo' ? ' on' : '')} aria-hidden={shown !== 'demo' ? 'true' : undefined} inert={shown !== 'demo'}>
        <Media ex={ex} {...media} />
      </div>}
      {has3d && <div className={'fig-layer' + (shown === '3d' ? ' on' : '')} aria-hidden={shown !== '3d' ? 'true' : undefined} inert={shown !== '3d'}>
        <ExerciseFigure3D pattern={spec.pattern} params={spec.params} load={plates} tempo={tempo} muscles={muscles} glowTone={glowTone} active={shown === '3d'} onError={() => setFailed(true)} />
        <button type="button" className="fig-size" aria-expanded={big} aria-label={big ? t('Show less') : t('Expand')} onClick={flipBig}>
          <Icon name={big ? 'minimize' : 'expand'} />
        </button>
      </div>}
      <div className={'fig-layer' + (shown === 'muscles' ? ' on' : '')} aria-hidden={shown !== 'muscles' ? 'true' : undefined} inert={shown !== 'muscles'}>
        <TurningBodyMap ex={ex} />
      </div>
    </div>
  </div>
}

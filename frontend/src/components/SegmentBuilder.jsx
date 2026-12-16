// The blocks of a treadmill run (lib/circuit.js mode 'segments'): a preset to start from, then each
// block's kind, length (or just run), speed and incline. Shown in the group's settings sheet; it
// only edits the config it is given and hands the cleaned one back.
import { t } from '../lib/i18n.js'
import { cleanCircuit, defaultCircuit, SEG_KINDS, SEG_MAX } from '../lib/circuit.js'
import { segName } from '../lib/circuit-copy.js'
import { speedUnitOf, speedLabel, toSpeed, fromSpeed } from '../lib/speed.js'
import { INCLINE_MAX, INCLINE_STEP } from '../lib/incline.js'
import { Stepper, Button } from './ui.jsx'
import './SegmentBuilder.css'

const PRESETS = [['easy', 'Easy run'], ['runwalk', 'Run and walk'], ['hills', 'Hill intervals'], ['open', 'Just run']]

export default function SegmentBuilder({ cfg, onChange, S }) {
  const unit = speedUnitOf(S)
  const segs = cfg?.segs || []
  const set = next => onChange(cleanCircuit({ mode: 'segments', segs: next }))
  const edit = (i, patch) => set(segs.map((x, j) => (j === i ? { ...x, ...patch } : x)))
  return <div className="sb">
    <div className="sb-presets" role="group" aria-label={t('Treadmill run')}>
      {PRESETS.map(([id, name]) => <button key={id} type="button" className="sb-chip" onClick={() => onChange(defaultCircuit('treadmill', id))}>{t(name)}</button>)}
    </div>
    <ol className="sb-list">
      {segs.map((x, i) => {
        const nm = `${i + 1}. ${segName(x.k)}`
        return <li key={i} className="sb-seg">
          <div className="sb-head">
            <select className="input sb-kind" value={x.k} aria-label={nm} onChange={e => edit(i, { k: e.target.value })}>
              {SEG_KINDS.map(k => <option key={k} value={k}>{segName(k)}</option>)}
            </select>
            <button type="button" className="sb-open" aria-pressed={x.sec == null} onClick={() => edit(i, { sec: x.sec == null ? 600 : null })}>{t('Just run')}</button>
            <button type="button" className="iconbtn sb-del" aria-label={`${t('Remove')} ${nm}`} disabled={segs.length < 2} onClick={() => set(segs.filter((_, j) => j !== i))}>×</button>
          </div>
          <div className="sb-nums">
            {x.sec != null && <Stepper value={Math.round(x.sec / 6) / 10} step={0.5} min={0.5} max={120} unit="min" ariaLabel={`${nm} ${t('Duration')}`} onChange={v => edit(i, { sec: Math.round(v * 60) })} />}
            <Stepper value={toSpeed(x.speed, unit)} step={0.5} min={toSpeed(0.5, unit)} max={toSpeed(30, unit)} unit={speedLabel(unit)} ariaLabel={`${nm} ${t('Speed')}`} onChange={v => edit(i, { speed: fromSpeed(v, unit) })} />
            <Stepper value={x.incline} step={INCLINE_STEP} min={0} max={INCLINE_MAX} unit="%" ariaLabel={`${nm} ${t('Incline')}`} onChange={v => edit(i, { incline: v })} />
          </div>
        </li>
      })}
    </ol>
    <Button variant="tinted" icon="plus" disabled={segs.length >= SEG_MAX}
      onClick={() => { const last = segs.at(-1); set([...segs, { k: last?.k === 'run' ? 'walk' : 'run', sec: 300, speed: last?.speed ?? 9, incline: last?.incline ?? 0 }]) }}>{t('Add segment')}</Button>
  </div>
}

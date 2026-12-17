// An exercise's detail sheet (sheets.jsx exerciseDetailSheet). Its own chunk (lib/lazy-sheets.js).
import { useState } from 'react'
import { useStore } from './store/useStore.js'
import { exView } from './lib/ex-unit.js'
import { isAssisted, isCustomEx } from './lib/exercises.ts'
import { fmtDate, fmtWeight } from './lib/format.ts'
import { lastEntryFor, bestWeightFor, setLabel, defaultConfig, modeOf } from './lib/history.ts'
import { t, instrFor, instrTranslated, descFor, exerciseNameFor, exerciseNameClass, getLang, useLang } from './lib/i18n.js'
import OwnExerciseMedia from './components/OwnExerciseMedia.jsx'
import { FormVideosSection } from './components/SetVideo.jsx'
import ExerciseAliasesEditor from './components/ExerciseAliases.jsx'
import Icon from './components/Icon.jsx'
import CommunityBits from './components/CommunityBits.jsx'
import { useNfcSupported, nfcExerciseSheet } from './components/Nfc.jsx'
import { Button } from './components/ui.jsx'
import ExerciseViews from './components/ExerciseViews.jsx'
import FormChecks from './components/FormChecks.jsx'
import { mergePreview } from './lib/exercise-merge.js'
import { StrengthLevelBlock } from './components/StrengthLevel.jsx'
import { isBellEx, dbLoadFor, withDbLoad, currentDbLoad, canHaveStack } from './lib/dumbbells.ts'
import { speedUnitOf } from './lib/speed.js'
import { youtubeSearchUrl } from './lib/youtube.js'
import { openExternal } from './components/CustomMedia.jsx'
import { GymSplitRow, ExUnitRow, BarWeightEditor, DbLoadPicker, StackEditor, OneRM, detailTags, FavButton, duplicateExercise, exerciseHistorySheet, addToRoutineSheet, customExSheet, deleteCustomEx, mergeExerciseFlow } from './sheets.jsx'

const S = () => useStore.getState().S
const update = (...a) => useStore.getState().update(...a)

export default function ExerciseDetail({ ex, close }) {
  useLang() // the description and steps arrive in their own chunk the first time a sheet asks
  // The best and last time in the exercise's own weight unit (#657).
  const st = exView(useStore(s => s.S), ex.id)
  const last = lastEntryFor(st, ex.id)
  const best = bestWeightFor(st, ex.id, currentDbLoad(st, ex.id))
  const nfcOK = useNfcSupported()
  // Merge into… is offered for your own exercise, or a catalogue one with something logged or
  // planned to move.
  const canMerge = !ex.missing && (isCustomEx(ex) || (() => { const p = mergePreview(st, ex.id, null); return p.workouts + p.routines > 0 })())
  const [showOther, setShowOther] = useState(false)
  return <>
    <div className="row between" style={{ gap: 8, alignItems: 'flex-start' }}>
      <h3 className={'exdetail-name ' + exerciseNameClass(ex)}>{exerciseNameFor(ex)}</h3>
      <FavButton id={ex.id} />
    </div>
    <ExerciseViews ex={ex} />
    <FormChecks exId={ex.id} />
    <div className="row" style={{ gap: 6, flexWrap: 'wrap', margin: '10px 0' }}>
      {detailTags(ex).map(tg => {
        if (tg.other) {
          if (!showOther) {
            return <button key={tg.key} type="button" className="tag" onClick={() => setShowOther(true)}>{tg.label}</button>
          }
          return [
            ...tg.other.map((m, i) => <span key={tg.key + '-o-' + i} className="tag dim">{m.label} {m.pct}</span>),
            <button key={tg.key + '-close'} type="button" className="tag" onClick={() => setShowOther(false)} aria-label={t('Close')}>×</button>,
          ]
        }
        return <span key={tg.key} className={'tag' + (tg.acc ? ' acc' : '')}>{tg.icon && <Icon name={tg.icon} />}{tg.label}</span>
      })}
    </div>
    <ExerciseAliasesEditor key={ex.id} ex={ex} />
    {/* Your own photo or video on a built-in exercise (#259, #534): shown instead of the animation
        or beside it, private to your account (components/OwnExerciseMedia.jsx). */}
    <OwnExerciseMedia ex={ex} />
    {descFor(ex) && <div className="exnote">{descFor(ex)}</div>}
    {/* One line of text that wraps as a sentence: as a flex row, the last session became a
        separate column beside "Best: 105 kg" once it wrapped (design review 1.4.5). */}
    {best > 0 && <div className="small ex-best"><Icon name="trophy" style={{ fontSize: 14, color: 'var(--gold-ink)' }} />{t('Best:')} <b className="accent" style={{ whiteSpace: 'nowrap' }}>{fmtWeight(best, st.unit)}</b>{last ? <span className="muted">{` · ${t('last')} ${fmtDate(last.d)}: ${last.sets.map(s => setLabel(ex.id, s, last.target, speedUnitOf(st))).join(', ')}`}</span> : ''}</div>}
    <Button variant="primary" icon="plus" style={{ margin: '10px 0 4px' }} onClick={() => addToRoutineSheet(ex)}>{t('Add to my plan')}</Button>
    {last && <Button icon="history" style={{ marginTop: 4 }} onClick={() => exerciseHistorySheet(ex.id)}>{t('History')}</Button>}
    <FormVideosSection exId={ex.id} />
    {/* A sticker on the machine that jumps to this exercise in a workout (components/Nfc.jsx). */}
    {nfcOK && !ex.missing && <Button icon="nfc" style={{ marginTop: 4 }} onClick={() => nfcExerciseSheet(ex)}>{t('Write NFC sticker for this exercise')}</Button>}
    {/* Edit is an ordinary button with the others; Delete waits at the very end, apart (P6). */}
    {isCustomEx(ex) && <Button icon="pencil" style={{ marginTop: 8 }} onClick={() => { close(); customExSheet(ex) }}>{t('Edit')}</Button>}
    {/* The same exercise on another machine or at another gym, with a history of its own
        (lib/exercise-copy.ts): it opens in the edit form, ready for its own name. */}
    {!ex.missing && <Button icon="copy" style={{ marginTop: isCustomEx(ex) ? 4 : 8 }} onClick={() => { close(); duplicateExercise(ex) }}>
      {isCustomEx(ex) ? t('Duplicate') : t('Make a custom copy')}</Button>}
    {modeOf({ id: ex.id }) === 'reps' && <>
      <div data-tour="ex-unit"><h4 className="sec">{t('Weight unit')}</h4>
      <ExUnitRow ex={ex} /></div>
      <GymSplitRow ex={ex} />
      <h4 className="sec">{t('Plate loading')}</h4>
      <BarWeightEditor ex={ex} extra={t('You still log the total weight. This only feeds the plate line under each set.')} />
      {canHaveStack(ex) && <><h4 className="sec">{t('Weight stack')}</h4><StackEditor ex={ex} /></>}
    </>}
    {/* The exercise's own default meaning of its weight (S.dbLoad), stamped like the loading
        above. A routine can still pick its own on the exercise's settings. */}
    {isBellEx(ex) && <>
      <h4 className="sec">{t('Weight means')}</h4>
      <DbLoadPicker ex={ex} value={dbLoadFor(st, ex.id)}
        onChange={v => update(s => { s.dbLoad = withDbLoad(s.dbLoad, ex.id, v) })} />
    </>}
    {/* Beginner to Elite for the main lifts, from the best estimated 1RM against body weight
        (lib/strength-level.js). Hidden without a weigh-in. */}
    <StrengthLevelBlock exId={ex.id} />
    {/* This calculator needs a load and repetitions. A library card has no routine slot, so
        use the catalogue's default mode. An assistance machine records help, not load (#232). */}
    {modeOf(defaultConfig(ex.id)) === 'reps' && !isAssisted(ex) && <OneRM ex={ex} />}
    {instrFor(ex).length > 0 &&<><h4 className="sec">{t('How to')}{getLang() !== 'en' && !instrTranslated(ex) && <span className="dim" style={{ textTransform: 'none', letterSpacing: 0 }}> · {t('instructions in English')}</span>}</h4><ol className="steps-list">{instrFor(ex).map((s, i) => <li key={i}>{s}</li>)}</ol></>}
    {/* A YouTube search for the exercise, opened after the tap and only then (lib/youtube.js). A
        video link of the exercise's own stays first, in the media above. */}
    {youtubeSearchUrl(ex) && <Button variant="ghost" icon="play" style={{ marginTop: 6 }} onClick={() => openExternal(youtubeSearchUrl(ex))}>{t('Watch on YouTube')}</Button>}
    {/* The community library: where a copy came from, and tips from people on this server. */}
    <CommunityBits ex={ex} />
    {/* The catalogue is community-edited (catalogue/README.md): a wrong muscle, a clumsy step or a
        missing translation is one tap from an issue that already names the exercise. */}
    {!isCustomEx(ex) && !ex.missing && <a className="small dim exfix-link" target="_blank" rel="noopener"
      href={'https://github.com/alecspw/ModernGym/issues/new?template=exercise.yml&exercise=' + encodeURIComponent(ex.id + ', ' + ex.n)}>
      <Icon name="pencil" /> {t('Suggest a fix for this exercise')}</a>}
    {/* The end of the sheet: what makes this exercise go away. Merge into… (#656,
        lib/exercise-merge.js) moves its history and plans onto another and then deletes or hides
        it, so it sits here with Delete, above it, rather than between History and the settings
        (1.4.5 features pass). Delete stays the last row, red and on its own (P6). Both ask. */}
    {canMerge && <div className="sect-b ex-del">
      <button type="button" className="lrow tap" onClick={() => mergeExerciseFlow(ex, close)}>
        <Icon name="merge" className="ex-del-i ex-merge-i" /><span className="lrow-m"><span className="lrow-t">{t('Merge into…')}</span></span>
      </button>
    </div>}
    {isCustomEx(ex) && <div className="sect-b ex-del">
      <button type="button" className="lrow tap danger" onClick={() => deleteCustomEx(ex, close)}>
        <Icon name="trash" className="ex-del-i" /><span className="lrow-m"><span className="lrow-t">{t('Delete exercise')}</span></span>
      </button>
    </div>}
  </>
}

// The import summary's review step: each file name that did not match the library, with its three
// closest library exercises as one-tap choices, a library search, "Create as my own" (the default)
// and a merge into one of your own exercises. It only edits the summary's picks
// (lib/import-choices.js); Import remembers them as other names, so a re-import lands the same way.
import { EXIDX } from '../lib/exercises.ts'
import { t, tn } from '../lib/i18n.js'
import { exerciseNameText } from '../lib/format.ts'

const label = id => (EXIDX[id] ? exerciseNameText(EXIDX[id]) : '')

/** items: lib/import-review.js reviewItems. Same onMenu / onLibrary as ImportChoices. */
export default function ImportReview({ items, choices, setChoices, onMenu, onLibrary }) {
  const pick = (n, id) => setChoices(c => ({ ...c, picks: new Map(c.picks).set(n.key, { name: n.name, id }) }))
  return <div className="imp-review">
    <h4 className="sec">{t('Check the names that didn’t match')}</h4>
    {items.map(n => {
      const sel = choices.picks.has(n.key) ? choices.picks.get(n.key).id : null
      const chosen = sel && sel !== 'auto' ? sel : null
      const shown = [...new Set([...n.candidates, ...(chosen ? [chosen] : [])])]
      const chip = (on, text, fn, key, cls = '') => <button key={key} type="button" className={'chip' + cls + (on ? ' on' : '')} aria-pressed={on} onClick={fn}>{text}</button>
      return <div key={n.key} className="imp-review-row">
        <div className="row between">
          <span className="tt capitalize">{n.name}</span>
          <span className="small dim">{tn('{0} set', '{0} sets', n.sets)}</span>
        </div>
        <div className="chips fit">
          {shown.map(id => chip(chosen === id, label(id) || id, () => pick(n, id), id, ' capitalize'))}
          {chip(!chosen, t('Create as my own'), () => pick(n, null), 'own')}
          <button type="button" className="chip" onClick={() => onLibrary(ex => pick(n, ex.id))}>{t('Pick from the library')}</button>
          {n.own.length > 0 && <button type="button" className="chip" onClick={() => onMenu({
            title: n.name, titleClass: 'capitalize',
            items: n.own.map(id => ({ icon: 'person', label: label(id), onClick: () => pick(n, id) })),
          })}>{t('Merge into one of my exercises')}</button>}
        </div>
      </div>
    })}
  </div>
}

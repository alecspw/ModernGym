import '../analytics-cards.css'

// A few columns on one scale, each a button: tap or Left/Right focus one and the line above says
// what it is, in words (the same words a screen reader gets). One measure, one axis, no dual scale.
// items: [{ key, label (under the column, '' to skip), value, text (the readout), tone?: 'muted' | 'now' }]
// `sel` / `onSel` are the caller's, so a card can show the pick elsewhere; the last item is the default, or the tallest with peak.
export default function ColumnBars({ items, sel, onSel, height = 110, ariaLabel, peak = false }) {
  const max = Math.max(0, ...items.map(i => i.value))
  const cur = items.find(i => i.key === sel) || (peak ? items.find(i => i.value === max) : null) || items[items.length - 1]
  return <div className="cbars" role="group" aria-label={ariaLabel}>
    <div className="cbars-read" role="status" aria-live="polite">{cur?.text}</div>
    <div className="cbars-plot" style={{ '--h': height + 'px' }}>
      {items.map(i => <button key={i.key} type="button" aria-pressed={cur?.key === i.key} aria-label={i.text}
        className={'cbars-col' + (i.tone ? ' ' + i.tone : '') + (!(i.value > 0) ? ' zero' : '') + (cur?.key === i.key ? ' sel' : '')}
        onClick={() => onSel(i.key)} onFocus={() => onSel(i.key)}>
        <span style={{ height: max > 0 ? Math.max(0, i.value / max * 100) + '%' : 0 }} />
      </button>)}
    </div>
    {items.some(i => i.label) && <div className="cbars-x" aria-hidden="true">{items.map(i => <span key={i.key}>{i.label}</span>)}</div>}
  </div>
}

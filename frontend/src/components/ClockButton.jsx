import Icon from './Icon.jsx'
import { t } from '../lib/i18n.js'
import { openClockSheet } from './ClockSheet.jsx'

// The stopwatch and timer, one tap from the Home and workout headers.
export default function ClockButton() {
  return <button className="iconbtn" aria-label={t('Stopwatch and timer')} title={t('Stopwatch and timer')} onClick={openClockSheet}><Icon name="stopwatch" /></button>
}

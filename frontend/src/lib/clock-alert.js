// The countdown's end while the phone is locked: a local notification of its own (id apart from the
// rest alert's), booked when the timer starts and cancelled on pause or reset. Web: nothing to book.
import { MOBILE } from './mobile.js'
import { t } from './i18n.js'

export const CLOCK_NOTIF_ID = 4243

const plugin = async () => {
  if (!MOBILE) return null
  try { return (await import('@capacitor/local-notifications')).LocalNotifications } catch { return null }
}

export async function scheduleClockEnd(at, now = Date.now()) {
  if (!(at > now)) return false
  const LN = await plugin()
  if (!LN) return false
  try {
    await LN.schedule({ notifications: [{ id: CLOCK_NOTIF_ID, title: t('Timer done'), body: t('Your countdown has ended.'), schedule: { at: new Date(at), allowWhileIdle: true } }] })
    return true
  } catch { return false }
}

export async function cancelClockEnd() {
  const LN = await plugin()
  if (!LN) return
  try { await LN.cancel({ notifications: [{ id: CLOCK_NOTIF_ID }] }) } catch { /* nothing booked */ }
}

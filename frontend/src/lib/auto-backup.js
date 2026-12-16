// Scheduled backups: when one is due, what it is called, which old copies go. Pure; the file
// writing is lib/mobile.js writeAutoBackup, the schedule runs from store/useStore.js.
export const BACKUP_INTERVALS = ['off', 'daily', 'weekly', 'monthly']
export const DEFAULT_BACKUP_EVERY = 'weekly'
const DAY = 86400000
const EVERY_MS = { daily: DAY, weekly: 7 * DAY, monthly: 30 * DAY }

// Same prefix as the manual export (Settings): the importer reads the content, not the name.
export const BACKUP_NAME = /^(?:opengym|moderngym)-backup-\d{4}-\d{2}-\d{2}(-[2-9])?\.json$/

export const backupEvery = S => (BACKUP_INTERVALS.includes(S?.backupEvery) ? S.backupEvery : DEFAULT_BACKUP_EVERY)

/** `last`: ms of this device's last backup (device-local, never in S), or null. */
export function backupDue(S, now = Date.now(), last = null) {
  const gap = EVERY_MS[backupEvery(S)]
  if (!gap) return false
  // An empty profile has nothing to lose; a clock set back never makes a backup due.
  if (!S?.workouts?.length && !S?.routines?.length) return false
  return last == null || now - last >= gap
}

const pad = n => String(n).padStart(2, '0')
export function backupName(now = new Date()) {
  const d = new Date(now)
  return `moderngym-backup-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}.json`
}

/** Our dated copies, newest first. Both the old opengym- and the new moderngym- prefix are read; the
 *  date (and a same-day suffix) decides the order, not the prefix. */
export const backupsNewestFirst = names =>
  names.filter(n => BACKUP_NAME.test(n || '')).sort((a, b) => b.slice(b.indexOf('-backup-')).localeCompare(a.slice(a.indexOf('-backup-')), 'en'))

/** The names to delete: ours beyond the newest `keep` (dates sort as text); anything else stays. */
export function pruneList(names, keep = 8) {
  return backupsNewestFirst(names).slice(keep)
}

// Runs the backup schedule (lib/auto-backup.js): on the phones a copy goes to Documents/openGym
// when one is due; on the web, which cannot write files, a toast offers the download. Never
// blocks, never throws: a failure just means the next launch tries again.
import { MOBILE, onAppActive, writeAutoBackup } from './mobile.js'
import { backupDue } from './auto-backup.js'
import { DEMO } from './demo.js'
import { t } from './i18n.js'
import { todayISO } from './format.ts'

// Device-local on purpose: S syncs, and a copy made on one device says nothing about another.
const KEY = 'gym_last_backup_at'
const NUDGED = 'gym_backup_nudged_at'
const read = k => { try { return Number(localStorage.getItem(k)) || null } catch (e) { return null } }
export const lastBackupAt = () => read(KEY)
export const markBackedUp = (now = Date.now()) => { try { localStorage.setItem(KEY, String(now)) } catch (e) { /* private mode */ } }

export function downloadBackup(S) {
  const blob = new Blob([JSON.stringify(S, null, 2)], { type: 'application/json' })
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'opengym-backup-' + todayISO() + '.json'; a.click(); URL.revokeObjectURL(a.href)
  markBackedUp()
}

/** Phone: write now and record it. Resolves to whether the copy landed. */
export async function backupNow(S) {
  const ok = await writeAutoBackup(S).catch(() => false)
  if (ok) markBackedUp()
  return !!ok
}

export function runBackupIfDue(getS, now = Date.now()) {
  const S = getS()
  if (DEMO || !backupDue(S, now, lastBackupAt())) return
  if (MOBILE) { backupNow(S); return }
  if (now - (read(NUDGED) || 0) < 86400000) return   // asked today already
  try { localStorage.setItem(NUDGED, String(now)) } catch (e) { /* private mode */ }
  // lazy: a static import closes the cycle useStore -> backup-schedule -> useUI -> useStore
  import('../store/useUI.js').then(({ useUI }) => useUI.getState().toast(t('Time for a backup of your data.'), { action: t('Download backup'), onAction: () => downloadBackup(getS()) })).catch(() => {})
}

export function initBackupSchedule(getS) {
  const run = () => setTimeout(() => runBackupIfDue(getS), 8000)   // after the first screen, not during it
  run()
  onAppActive(run)
}

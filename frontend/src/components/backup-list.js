// Settings → Data & backup → Show backups: the dated copies in Documents/openGym, each restored
// through the same read and confirm as Import backup (a replace is never silent).
import { t } from '../lib/i18n.js'
import { useUI } from '../store/useUI.js'
import { listAutoBackups, readAutoBackup } from '../lib/mobile.js'
import { confirmBackupImport } from './backup-restore.js'
import { menuSheet } from '../sheets.jsx'

const day = n => n.replace(/^.*?(\d{4}-\d{2}-\d{2}).*$/, '$1')

export async function showBackups() {
  const names = await listAutoBackups()
  const toast = m => useUI.getState().toast(m)
  if (!names.length) { toast(t('No backups saved on this phone yet.')); return }
  menuSheet({
    title: t('Backups on this phone'),
    items: names.map(n => ({
      icon: 'download', label: day(n),
      onClick: async () => {
        try {
          const { readBackupFile, backupImportError } = await import('../lib/backup-media.js')
          let read
          try { read = await readBackupFile(await readAutoBackup(n)) } catch (e) { toast(backupImportError(e)); return }
          await confirmBackupImport(read)
        } catch (e) { toast(t('Could not read this backup.')) }
      },
    })),
  })
}

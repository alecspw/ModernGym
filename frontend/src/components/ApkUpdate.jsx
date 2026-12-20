// The sideloaded APK's in-app update: fetch the release's SHA-256, download the APK with a
// progress sheet, and hand it to the installer only when the checksum matches (lib/update.js).
// Shared by Settings > About's update row and the "new version available" popup
// (components/UpdatePrompt.jsx), so both install the same way.
import { forwardRef, useState } from 'react'
import { useUI } from '../store/useUI.js'
import { t } from '../lib/i18n.js'
import { downloadAndInstall, fetchChecksum } from '../lib/update.js'

// Download progress sheet: receives a ref callback that exposes a (received, total) setter, so
// the caller can push byte counts in without re-rendering whatever opened it.
export const DownloadProgress = forwardRef(function DownloadProgress(_, ref) {
  const [pct, setPct] = useState(0)
  const [text, setText] = useState(t('Starting download…'))
  if (ref) ref(function update(received, total) {
    if (total > 0) {
      const p = Math.min(100, Math.round((received / total) * 100))
      setPct(p)
      setText(t('{0} %', p))
    } else {
      setText(t('{0} MB', (received / 1_000_000).toFixed(1)))
    }
  })
  return (
    <div style={{ textAlign: 'center', padding: '8px 0' }}>
      <h3>{t('Downloading update…')}</h3>
      <div style={{ margin: '16px 0', height: 6, borderRadius: 3, background: 'var(--fill-3)', overflow: 'hidden' }}>
        <div style={{ height: '100%', width: pct + '%', background: 'var(--acc)', borderRadius: 3, transition: 'width .2s' }} />
      </div>
      <div className="muted small">{text}</div>
    </div>
  )
})

/**
 * Downloads and installs `info` (checkForUpdate's answer) behind a locked progress sheet.
 * Throws when there is no checksum to verify against or the download or install fails; the sheet
 * is closed either way.
 */
export async function installApkUpdate(info, { openSheet = useUI.getState().openSheet } = {}) {
  let closeProgress = null
  let setProgress = null
  openSheet(close => {
    closeProgress = close
    return <DownloadProgress ref={fn => { setProgress = fn }} />
  }, { locked: true })
  try {
    // The release always publishes the checksum next to the APK. Without it the file is not
    // installed: a sideloaded binary is exactly the thing that should be verified.
    let expectedHash = null
    try { expectedHash = await fetchChecksum(info.hashUrl, info.hashApiUrl, info.sumsUrl, info.sumsApiUrl, info.apkName) } catch { /* reported below */ }
    if (!/^[0-9a-f]{64}$/i.test(expectedHash || '')) throw new Error(t('Checksum not available, so not installing'))
    await downloadAndInstall(info.apkUrl, expectedHash, (received, total) => { setProgress?.(received, total) }, info.apkApiUrl)
  } finally {
    closeProgress?.()
  }
}

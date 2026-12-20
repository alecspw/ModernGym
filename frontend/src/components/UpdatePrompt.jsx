// The "new version available" popup. Loaded lazily from components/WhatsNew.jsx, so startup only
// carries the import call. Asks GitHub at most once a day (the answer is kept in localStorage),
// on start and when the app comes back to the front; the logic is in lib/update-prompt.js.
//   sideloaded APK: Update starts the same download as Settings → About (components/ApkUpdate.jsx):
//                   progress sheet, SHA-256 check, then the installer. If that can't start or
//                   fails, it says why and opens About, where the update row can be tried again
//   web:            Update reloads when the server already serves a newer build, else opens
//                   the release page (the server owner installs updates there)
//   Play, App Store, F-Droid, Offline: never shown, those builds are updated for you
import { useUI } from '../store/useUI.js'
import { useStore } from '../store/useStore.js'
import { t } from '../lib/i18n.js'
import { DEMO } from '../lib/demo.js'
import { dueForCheck, shouldShow, updateAction, notesExcerpt, readCache, writeCache, readDismissed, dismissVersion, parseVersion } from '../lib/update-prompt.js'
import Icon from './Icon.jsx'
import { Button } from './ui.jsx'

export function UpdatePromptSheet({ version, notes, onUpdate, onLater }) {
  return <>
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
      <span className="lrow-i" style={{ background: 'var(--green)' }}><Icon name="download" /></span>
      <div className="grow">
        <h3 style={{ margin: 0 }}>{t('Version {0} is available', version)}</h3>
        <div className="sub" style={{ color: 'var(--text2)' }}>{t('You have v{0}', parseVersion(__APP_VERSION__) || __APP_VERSION__)}</div>
      </div>
    </div>
    {notes.length > 0 && <>
      <div className="sub" style={{ margin: '4px 0 6px', fontWeight: 600 }}>{t('What’s new')}</div>
      <div className="list menu-list">
        {notes.map((n, i) => <div key={i} className="item menu-item" style={{ cursor: 'default' }}>
          <div className="grow"><div className="tt" style={{ whiteSpace: 'normal' }}>{n}</div></div>
        </div>)}
      </div>
    </>}
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 14 }}>
      <Button variant="primary" onClick={onUpdate}>{t('Update')}</Button>
      <Button variant="plain" onClick={onLater}>{t('Later')}</Button>
    </div>
  </>
}

const open = url => { try { window.open(url, '_blank', 'noopener') } catch { /* no window */ } }

/** Web: reload if the server already has a newer build waiting in the service worker. */
async function webUpdate(pageUrl) {
  try {
    const reg = await navigator.serviceWorker?.getRegistration?.()
    if (reg) {
      await reg.update()
      if (reg.waiting || reg.installing) { location.reload(); return }
    }
  } catch { /* no worker: the release page */ }
  open(pageUrl)
}

/** Sideloaded APK: download, verify and install right away; About if that can't be done. */
export async function apkUpdate(goAbout) {
  try {
    const { checkForUpdate } = await import('../lib/update.js')
    const info = await checkForUpdate()
    if (!info?.apkUrl) { goAbout?.(); return }
    const { installApkUpdate } = await import('./ApkUpdate.jsx')
    await installApkUpdate(info)
  } catch (e) {
    try { useUI.getState().toast?.(t('Update failed: {0}', e?.message || '')) } catch { /* no toast */ }
    goAbout?.()
  }
}

let showing = false
/** Shows the sheet for a looked-up release, if this build and these settings want it. */
export function showIfWanted(entry, { channel, goAbout, S = useStore.getState().S } = {}) {
  if (showing || !entry || S?.active) return false
  if (!shouldShow({ enabled: S?.updatePopup !== false, demo: DEMO, channel, current: __APP_VERSION__, latest: entry.version, dismissed: readDismissed() })) return false
  const version = parseVersion(entry.version)
  showing = true
  useUI.getState().openSheet(close => {
    const done = () => { showing = false; close() }
    return <UpdatePromptSheet version={version} notes={notesExcerpt(entry.notes)}
      onLater={() => { dismissVersion(version); done() }}
      onUpdate={() => {
        done()
        if (updateAction(channel) === 'apk') apkUpdate(goAbout)
        else webUpdate(entry.pageUrl)
      }} />
  })
  return true
}

/** One look: from the day's cache, or GitHub when a day has passed. Silent on any failure. */
export async function lookForUpdate({ goAbout, now = Date.now() } = {}) {
  if (DEMO || import.meta.env?.MODE === 'test' && !globalThis.__UPDATE_PROMPT_TEST__) return
  try {
    const S = useStore.getState().S
    if (S?.updatePopup === false) return
    const { getChannel } = await import('../lib/channel.js')
    const channel = await getChannel()
    if (!shouldShow({ channel, current: '0.0.0', latest: '0.0.1' })) return // a store build: never asks
    let entry = readCache()
    if (dueForCheck(entry?.at, now)) {
      const { checkForUpdate, resetUpdateCheck } = await import('../lib/update.js')
      resetUpdateCheck()
      const info = await checkForUpdate()
      entry = { at: now, version: info.latestVersion, notes: info.notes || '', pageUrl: info.pageUrl }
      writeCache(entry)
    }
    showIfWanted(entry, { channel, goAbout })
  } catch { /* offline or rate limited: the next look */ }
}

let watching = false
/** The look on start, and again each time the app comes back to the front. */
export function startUpdatePrompt(goAbout) {
  lookForUpdate({ goAbout })
  if (watching) return
  watching = true
  const back = () => { if (document.visibilityState !== 'hidden') lookForUpdate({ goAbout }) }
  try { document.addEventListener('visibilitychange', back) } catch { /* no document */ }
}
export const _resetForTests = () => { showing = false; watching = false }

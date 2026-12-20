// The "new version available" popup (components/UpdatePrompt.jsx): the pure part. Which builds
// may show it, when to ask GitHub again, whether a version was already waved off, and the short
// "what's new" taken from the release notes. No fetch, no DOM: the storage is passed in.

export const DAY_MS = 24 * 60 * 60 * 1000
export const CACHE_KEY = 'gym_update_prompt_check'
export const DISMISSED_KEY = 'gym_update_prompt_dismissed'

// Stores update these builds themselves (lib/channel.js); openGym Offline can't reach GitHub.
const NO_PROMPT = new Set(['play', 'appstore', 'fdroid', 'offline'])

/** "moderngym-v1.4.4", "v1.4.4", "1.4.4+build" → "1.4.4"; anything else → null. */
export function parseVersion(tag) {
  const m = String(tag ?? '').trim().replace(/^moderngym-/i, '').replace(/^v/i, '').split('+')[0].match(/^(\d+)(?:\.(\d+))?(?:\.(\d+))?$/)
  return m ? [m[1], m[2] || '0', m[3] || '0'].map(Number).join('.') : null
}

/** 1 if a is newer than b, -1 if older, 0 if the same; numeric, so 1.10.0 > 1.9.9. */
export function compareVersions(a, b) {
  const pa = (parseVersion(a) || '0.0.0').split('.').map(Number)
  const pb = (parseVersion(b) || '0.0.0').split('.').map(Number)
  for (let i = 0; i < 3; i++) if (pa[i] !== pb[i]) return pa[i] > pb[i] ? 1 : -1
  return 0
}

/** Whether a day has passed since the last look (or there never was one, or the clock went back). */
export function dueForCheck(lastAt, now = Date.now()) {
  return !Number.isFinite(lastAt) || now - lastAt >= DAY_MS || now < lastAt
}

/** Whether this build, with these settings, shows the popup for `latest`. */
export function shouldShow({ enabled = true, demo = false, channel, current, latest, dismissed } = {}) {
  if (!enabled || demo || NO_PROMPT.has(channel) || !channel) return false
  const v = parseVersion(latest)
  if (!v || compareVersions(v, current) <= 0) return false
  return parseVersion(dismissed) !== v
}

/** What "Update" does: the sideloaded APK installs it, the web opens the release page. */
export const updateAction = channel => (channel === 'sideload' ? 'apk' : 'web')

/** The first few bullet lines of a release's Markdown notes, as plain text. */
export function notesExcerpt(body, max = 4) {
  const out = []
  for (const raw of String(body ?? '').split(/\r?\n/)) {
    const m = raw.match(/^\s*(?:[-*+•]|\d+[.)])\s+(.*)$/)
    if (!m) continue
    const text = m[1]
      .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
      .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/<[^>]+>/g, '')
      .replace(/[*_`~]+/g, '')
      .replace(/\s+/g, ' ')
      .trim()
    if (!text) continue
    out.push(text.length > 140 ? text.slice(0, 139).trimEnd() + '…' : text)
    if (out.length >= max) break
  }
  return out
}

const read = (store, k) => { try { return store?.getItem(k) ?? null } catch { return null } }
const write = (store, k, v) => { try { store?.setItem(k, v) } catch { /* asked again next time */ } }
export const storage = () => (typeof localStorage !== 'undefined' ? localStorage : null)

/** The last look: { at, version, notes, apkUrl, pageUrl } or null. */
export function readCache(store = storage()) {
  try { const c = JSON.parse(read(store, CACHE_KEY) || 'null'); return c && typeof c === 'object' ? c : null } catch { return null }
}
export const writeCache = (entry, store = storage()) => write(store, CACHE_KEY, JSON.stringify(entry))
export const readDismissed = (store = storage()) => read(store, DISMISSED_KEY)
export const dismissVersion = (version, store = storage()) => write(store, DISMISSED_KEY, parseVersion(version) || '')

import { describe, expect, it } from 'vitest'
import { parseVersion, compareVersions, dueForCheck, shouldShow, updateAction, notesExcerpt, readCache, writeCache, dismissVersion, readDismissed, DAY_MS } from './update-prompt.js'

const mem = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) } }

describe('update prompt helpers', () => {
  it('parses release tags', () => {
    expect(parseVersion('moderngym-v1.4.4')).toBe('1.4.4')
    expect(parseVersion('v2.0')).toBe('2.0.0')
    expect(parseVersion('1.5.0+2026-12-01')).toBe('1.5.0')
    expect(parseVersion('nightly')).toBe(null)
    expect(parseVersion(undefined)).toBe(null)
  })
  it('compares numerically', () => {
    expect(compareVersions('moderngym-v1.10.0', '1.9.9')).toBe(1)
    expect(compareVersions('1.4.4', 'moderngym-v1.4.4')).toBe(0)
    expect(compareVersions('1.4.3', '1.4.4')).toBe(-1)
  })
  it('asks at most once a day', () => {
    const now = 10 * DAY_MS
    expect(dueForCheck(undefined, now)).toBe(true)
    expect(dueForCheck(now - DAY_MS + 1, now)).toBe(false)
    expect(dueForCheck(now - DAY_MS, now)).toBe(true)
    expect(dueForCheck(now + 5000, now)).toBe(true) // the clock went back
  })
  it('shows only newer, undismissed versions on builds that update themselves', () => {
    const base = { channel: 'sideload', current: '1.4.4', latest: 'moderngym-v1.4.5' }
    expect(shouldShow(base)).toBe(true)
    expect(shouldShow({ ...base, channel: 'web' })).toBe(true)
    for (const channel of ['play', 'appstore', 'fdroid', 'offline']) expect(shouldShow({ ...base, channel })).toBe(false)
    expect(shouldShow({ ...base, enabled: false })).toBe(false)
    expect(shouldShow({ ...base, demo: true })).toBe(false)
    expect(shouldShow({ ...base, latest: '1.4.4' })).toBe(false)
    expect(shouldShow({ ...base, dismissed: '1.4.5' })).toBe(false)
    expect(shouldShow({ ...base, latest: '1.4.6', dismissed: '1.4.5' })).toBe(true)
  })
  it('picks the update action per build', () => {
    expect(updateAction('sideload')).toBe('apk')
    expect(updateAction('web')).toBe('web')
  })
  it('turns release notes into a few plain lines', () => {
    const body = '## ModernGym 1.4.5\n\nIntro text\n- **Faster** start [#12](https://x/y)\n* `Fix` for sync\n1. Third\n- Fourth\n- Fifth'
    expect(notesExcerpt(body)).toEqual(['Faster start #12', 'Fix for sync', 'Third', 'Fourth'])
    expect(notesExcerpt('')).toEqual([])
    expect(notesExcerpt('- ' + 'a'.repeat(200))[0]).toHaveLength(140)
  })
  it('keeps the cache and the dismissed version', () => {
    const s = mem()
    expect(readCache(s)).toBe(null)
    writeCache({ at: 1, version: '1.5.0' }, s)
    expect(readCache(s)).toEqual({ at: 1, version: '1.5.0' })
    dismissVersion('moderngym-v1.5.0', s)
    expect(readDismissed(s)).toBe('1.5.0')
    s.setItem('gym_update_prompt_check', '{oops')
    expect(readCache(s)).toBe(null)
  })
})

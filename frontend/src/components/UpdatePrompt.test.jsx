// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
let host = null
const render = el => {
  host = document.createElement('div'); document.body.appendChild(host)
  const root = createRoot(host)
  act(() => root.render(el))
  return { unmount: () => { act(() => root.unmount()); host.remove() } }
}
const byText = txt => [...host.querySelectorAll('*')].find(e => e.children.length === 0 && (txt instanceof RegExp ? txt.test(e.textContent) : e.textContent === txt))
const screen = { getByText: txt => { const e = byText(txt); if (!e) throw new Error('no ' + txt); return e } }
const fireEvent = { click: el => act(() => { el.closest('button').click() }) }

const mocks = vi.hoisted(() => ({ channel: 'sideload', info: null, fetches: 0, sheet: null, S: {}, installs: [], installFails: null, toasts: [] }))
vi.mock('./ApkUpdate.jsx', () => ({
  installApkUpdate: async info => { mocks.installs.push(info); if (mocks.installFails) throw new Error(mocks.installFails) },
}))
vi.mock('../lib/demo.js', () => ({ DEMO: false }))
vi.mock('../lib/channel.js', () => ({ getChannel: async () => mocks.channel }))
vi.mock('../lib/update.js', () => ({
  resetUpdateCheck: () => {},
  checkForUpdate: async () => { mocks.fetches++; if (!mocks.info) throw new Error('offline'); return mocks.info },
}))
vi.mock('../store/useStore.js', () => ({ useStore: { getState: () => ({ S: mocks.S }) } }))
vi.mock('../store/useUI.js', () => ({ useUI: { getState: () => ({ openSheet: fn => { mocks.sheet = fn }, toast: m => mocks.toasts.push(m) }) } }))
globalThis.__APP_VERSION__ = '1.4.4'
globalThis.__UPDATE_PROMPT_TEST__ = true

const { lookForUpdate, apkUpdate, _resetForTests } = await import('./UpdatePrompt.jsx')
const NOTES = '## What changed\n- Smoother ropes\n- Better sign in\n'

beforeEach(() => {
  localStorage.clear()
  _resetForTests()
  mocks.channel = 'sideload'; mocks.fetches = 0; mocks.sheet = null; mocks.S = {}
  mocks.installs = []; mocks.installFails = null; mocks.toasts = []
  mocks.info = { latestVersion: '1.4.5', notes: NOTES, pageUrl: 'https://github.com/alecspw/ModernGym/releases/tag/moderngym-v1.4.5' }
})

describe('update popup', () => {
  it('shows version and notes; Update on the APK starts the verified download right away', async () => {
    const go = vi.fn()
    mocks.info = { ...mocks.info, apkUrl: 'https://example.test/a.apk', hashUrl: 'https://example.test/a.apk.sha256' }
    await lookForUpdate({ goAbout: go, now: 1e12 })
    const close = vi.fn()
    render(mocks.sheet(close))
    expect(screen.getByText(/1\.4\.5/)).toBeTruthy()
    expect(screen.getByText('Smoother ropes')).toBeTruthy()
    fireEvent.click(screen.getByText('Update'))
    expect(close).toHaveBeenCalled()
    await vi.waitFor(() => expect(mocks.installs).toHaveLength(1))
    expect(mocks.installs[0].apkUrl).toBe('https://example.test/a.apk')
    expect(go).not.toHaveBeenCalled()
  })

  it('a failed download says so and opens About', async () => {
    const go = vi.fn()
    mocks.info = { ...mocks.info, apkUrl: 'https://example.test/a.apk' }
    mocks.installFails = 'Checksum not available, so not installing'
    await apkUpdate(go)
    expect(mocks.toasts[0]).toMatch(/Checksum not available/)
    expect(go).toHaveBeenCalled()
  })

  it('a release with no APK of this kind opens About', async () => {
    const go = vi.fn()
    await apkUpdate(go)
    expect(mocks.installs).toHaveLength(0)
    expect(go).toHaveBeenCalled()
  })

  it('Later hides that version, a newer one shows again', async () => {
    await lookForUpdate({ now: 1e12 })
    const { unmount } = render(mocks.sheet(() => {}))
    fireEvent.click(screen.getByText('Later'))
    unmount()
    mocks.sheet = null
    await lookForUpdate({ now: 1e12 + 1000 })
    expect(mocks.sheet).toBe(null)
    mocks.info = { ...mocks.info, latestVersion: '1.4.6' }
    await lookForUpdate({ now: 1e12 + 2 * 86400000 })
    expect(mocks.sheet).not.toBe(null)
  })

  it('asks GitHub at most once a day', async () => {
    mocks.info.latestVersion = '1.4.4'
    await lookForUpdate({ now: 1e12 })
    await lookForUpdate({ now: 1e12 + 3600000 })
    expect(mocks.fetches).toBe(1)
    await lookForUpdate({ now: 1e12 + 86400000 })
    expect(mocks.fetches).toBe(2)
  })

  it.each(['play', 'appstore', 'fdroid', 'offline'])('%s: never asks', async ch => {
    mocks.channel = ch
    await lookForUpdate({ now: 1e12 })
    expect(mocks.fetches).toBe(0)
    expect(mocks.sheet).toBe(null)
  })

  it('off in Settings, offline, or during a workout: nothing', async () => {
    mocks.S = { updatePopup: false }
    await lookForUpdate({ now: 1e12 })
    expect(mocks.fetches).toBe(0)
    mocks.S = {}; mocks.info = null
    await expect(lookForUpdate({ now: 1e12 })).resolves.toBeUndefined()
    expect(mocks.sheet).toBe(null)
    mocks.info = { latestVersion: '1.4.5', notes: '' }
    mocks.S = { active: { id: 'x' } }
    await lookForUpdate({ now: 1e12 })
    expect(mocks.sheet).toBe(null)
  })
})

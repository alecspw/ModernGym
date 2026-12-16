// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App, { prefetchViews } from './App.jsx'
import { DEF, useStore } from './store/useStore.js'

// Shell calls setKnownBands on every render, so its call count is the render count.
vi.mock('./lib/bands.js', async importOriginal => ({ ...(await importOriginal()), setKnownBands: vi.fn() }))
vi.mock('./lib/api.js', async importOriginal => ({ ...(await importOriginal()), api: vi.fn(() => Promise.resolve({})), beacon: vi.fn() }))
vi.mock('./views/Admin.jsx', () => { (globalThis.__loaded ||= []).push('Admin'); return { default: () => null } })
vi.mock('./views/CoachChat.jsx', () => { (globalThis.__loaded ||= []).push('CoachChat'); return { default: () => null } })
vi.mock('./views/Trainer.jsx', () => { (globalThis.__loaded ||= []).push('Trainer'); return { default: () => null } })
import { setKnownBands } from './lib/bands.js'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

let host, root, originalS
beforeEach(() => {
  originalS = useStore.getState().S
  localStorage.setItem('gym_guest', '1')
  host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host)
})
afterEach(() => {
  act(() => root.unmount()); host.remove()
  useStore.setState({ S: originalS, user: null })
  localStorage.removeItem('gym_guest')
})

describe('App subscriptions', () => {
  it('does not re-render on a sync flag change', async () => {
    useStore.setState({ S: JSON.parse(JSON.stringify(DEF)) })
    window.location.hash = '#/home'
    await act(async () => { root.render(<App />) })
    await act(async () => { await new Promise(r => setTimeout(r, 50)) })
    const before = setKnownBands.mock.calls.length
    await act(async () => { useStore.setState(s => ({ sync: { ...s.sync, busy: !s.sync?.busy } })) })
    expect(setKnownBands.mock.calls.length).toBe(before)
  })
})

describe('prefetch gating', () => {
  const loaded = async (S, user) => {
    vi.resetModules()
    globalThis.__loaded = []
    const { useStore: store } = await import('./store/useStore.js')
    store.setState({ S, user })
    const { prefetchViews: prefetch } = await import('./App.jsx')
    const orig = globalThis.requestIdleCallback
    globalThis.requestIdleCallback = f => f()
    try { prefetch() } finally { globalThis.requestIdleCallback = orig }
    await new Promise(r => setTimeout(r, 50))
    return globalThis.__loaded
  }
  const withModules = (coach, S = DEF) => ({ ...JSON.parse(JSON.stringify(S)), modules: { coach } })
  it('skips Admin, Coach and Trainer for a plain user with the Coach off', async () => {
    const l = await loaded(withModules(false), { id: 'u' })
    expect(l).toEqual(expect.not.arrayContaining(['Admin', 'CoachChat', 'Trainer']))
  })
  it('fetches Admin for an admin and Coach when it is on, never Trainer', async () => {
    const l = await loaded(withModules(true), { id: 'u', admin: true })
    expect(l).toEqual(expect.arrayContaining(['Admin', 'CoachChat']))
    expect(l).not.toContain('Trainer')
  })
})

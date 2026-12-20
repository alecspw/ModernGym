// @vitest-environment happy-dom
// Home's one look per start (components/WhatsNew.jsx): What's new after an update, else the
// update popup (components/UpdatePrompt.jsx), never during a workout.
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ start: null, openSheet: null }))
vi.mock('../lib/demo.js', () => ({ DEMO: false }))
vi.mock('./UpdatePrompt.jsx', () => ({ startUpdatePrompt: (...a) => mocks.start(...a) }))
vi.mock('../store/useUI.js', () => ({ useUI: { getState: () => ({ openSheet: mocks.openSheet }) } }))
globalThis.__APP_VERSION__ = '1.4.6'

const { lookOnStart, _resetLookForTests } = await import('./WhatsNew.jsx')
const seen = { workouts: [] }
const tick = () => new Promise(r => setTimeout(r, 0))

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('gym_seen_version', '1.4.6')
  _resetLookForTests()
  mocks.start = vi.fn()
  mocks.openSheet = vi.fn()
})

describe('the look on start', () => {
  it('starts the update popup check, handing it the way to About', async () => {
    const go = vi.fn()
    await lookOnStart(seen, go)
    await tick()
    expect(mocks.start).toHaveBeenCalledWith(go)
  })

  it('after an update the sheet comes first, and no update popup on top of it', async () => {
    localStorage.setItem('gym_seen_version', '1.4.5')
    await lookOnStart(seen, () => {})
    await tick()
    expect(mocks.openSheet).toHaveBeenCalledTimes(1)
    expect(mocks.start).not.toHaveBeenCalled()
  })

  it('during a workout: nothing at all', async () => {
    localStorage.setItem('gym_seen_version', '1.4.5')
    await lookOnStart({ workouts: [], active: { id: 'a' } }, () => {})
    await tick()
    expect(mocks.openSheet).not.toHaveBeenCalled()
    expect(mocks.start).not.toHaveBeenCalled()
  })
})

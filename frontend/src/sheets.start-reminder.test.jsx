// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { beforeEach, describe, expect, it } from 'vitest'
import { useStore } from './store/useStore.js'
import { useUI } from './store/useUI.js'
import { startFlow } from './sheets.jsx'

// The reminder when a workout starts (upstream #2114): off by default; on, the centred dialog
// with the user's words, and "Started" or "Skip" both carry on into the session.

const render = sheet => {
  const host = document.createElement('div'); document.body.appendChild(host)
  const root = createRoot(host)
  act(() => root.render(sheet.render(() => useUI.getState().closeSheet?.(sheet.id) ?? useUI.setState(s => ({ sheets: s.sheets.filter(x => x !== sheet) })))))
  return host
}

describe('start reminder', () => {
  beforeEach(() => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true
    useUI.setState({ sheets: [], toasts: [] })
    useStore.setState(s => ({ S: { ...s.S, active: null, routines: [], workouts: [], bodyweight: [], weighIn: false, startReminder: false, startReminderText: '' } }))
  })

  it('off (the default): the session begins at once', () => {
    act(() => startFlow([]))
    expect(useUI.getState().sheets).toHaveLength(0)
    expect(useStore.getState().S.active).not.toBeNull()
  })

  it.each(['Started', 'Skip'])('on: the dialog shows the text and "%s" carries on', label => {
    useStore.setState(s => ({ S: { ...s.S, startReminder: true, startReminderText: 'Start your COROS' } }))
    act(() => startFlow([]))
    const [sheet] = useUI.getState().sheets
    expect(sheet.kind).toBe('center')
    expect(sheet.locked).toBe(true)
    expect(useStore.getState().S.active).toBeNull()
    const host = render(sheet)
    expect(host.textContent).toContain('Start your COROS')
    const btn = [...host.querySelectorAll('button')].find(b => b.textContent === label)
    act(() => btn.click())
    expect(useStore.getState().S.active).not.toBeNull()
  })

  it('comes after the weigh-in', () => {
    useStore.setState(s => ({ S: { ...s.S, weighIn: true, startReminder: true, startReminderText: 'Watch' } }))
    act(() => startFlow([]))
    const sheets = useUI.getState().sheets
    expect(sheets).toHaveLength(1)
    expect(sheets[0].kind).not.toBe('center')   // the weigh-in first
  })
})

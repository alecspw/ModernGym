import { describe, it, expect, vi } from 'vitest'
import { startReminderText, withStartReminder, START_REMINDER_MAX } from './start-reminder.js'

describe('start reminder', () => {
  it('is off by default and without words', () => {
    expect(startReminderText({})).toBe(null)
    expect(startReminderText({ startReminderText: 'Watch' })).toBe(null)
    expect(startReminderText({ startReminder: true, startReminderText: '   ' })).toBe(null)
  })
  it('trims and caps the text', () => {
    expect(startReminderText({ startReminder: true, startReminderText: '  Start your watch ' })).toBe('Start your watch')
    expect(startReminderText({ startReminder: true, startReminderText: 'x'.repeat(200) })).toHaveLength(START_REMINDER_MAX)
  })
  it('goes straight on when off', () => {
    const go = vi.fn(), show = vi.fn()
    withStartReminder({}, go, show)
    expect(go).toHaveBeenCalledTimes(1)
    expect(show).not.toHaveBeenCalled()
  })
  it('shows first when on and carries on once', () => {
    const go = vi.fn()
    let done
    withStartReminder({ startReminder: true, startReminderText: 'Watch' }, go, (text, d) => { expect(text).toBe('Watch'); done = d })
    expect(go).not.toHaveBeenCalled()
    done(); done()
    expect(go).toHaveBeenCalledTimes(1)
  })
})

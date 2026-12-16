import { beforeEach, describe, expect, it, vi } from 'vitest'
const LN = vi.hoisted(() => ({ schedule: vi.fn(async () => {}), cancel: vi.fn(async () => {}) }))
vi.mock('./mobile.js', () => ({ MOBILE: true }))
vi.mock('@capacitor/local-notifications', () => ({ LocalNotifications: LN }))
import { scheduleClockEnd, cancelClockEnd, CLOCK_NOTIF_ID } from './clock-alert.js'

describe('clock-alert', () => {
  beforeEach(() => vi.clearAllMocks())
  it('books the end under its own id and cancels it', async () => {
    expect(await scheduleClockEnd(5000, 1000)).toBe(true)
    expect(LN.schedule.mock.calls[0][0].notifications[0].id).toBe(CLOCK_NOTIF_ID)
    expect(CLOCK_NOTIF_ID).not.toBe(42)
    await cancelClockEnd()
    expect(LN.cancel).toHaveBeenCalledWith({ notifications: [{ id: CLOCK_NOTIF_ID }] })
  })
  it('books nothing for a past end', async () => {
    expect(await scheduleClockEnd(500, 1000)).toBe(false)
    expect(LN.schedule).not.toHaveBeenCalled()
  })
})

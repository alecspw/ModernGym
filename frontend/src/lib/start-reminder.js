// The reminder when a workout starts (upstream #2114): "Start your watch", in the user's own
// words. Settings → Workout, off by default (`S.startReminder`, the text in `S.startReminderText`).
// It shows after the weigh-in, before the session begins; both its buttons carry on.

export const START_REMINDER_MAX = 80

/** The reminder to show, or null when it is off or has no words. */
export function startReminderText(S) {
  if (S?.startReminder !== true) return null
  const text = String(S.startReminderText ?? '').trim().slice(0, START_REMINDER_MAX)
  return text || null
}

/**
 * Runs `go` straight away, or after `show(text, done)` when the reminder is on. `done` is the
 * same for both buttons, and runs `go` once however often it is called.
 */
export function withStartReminder(S, go, show) {
  const text = startReminderText(S)
  if (!text) return go()
  let ran = false
  show(text, () => { if (!ran) { ran = true; go() } })
}

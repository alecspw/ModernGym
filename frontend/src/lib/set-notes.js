// A short note on one set (set menu → Note): "grip slipped", "a little twinge", "felt easy". It
// rides on the set row as `note` (on a per-side set the row, not a side; on a timed per-side pair
// the L row, where the menu opens), is kept when the workout is saved, and shows as a small line
// under the row in the workout and after the set in History. It goes into the CSV export
// (`set_note`), MCP get_workout (`sets[].note`) and, like a workout's own note, the Coach's full
// workouts (api/coach/core/payload.js cleanWorkout); never into share cards or the PDF's numbers.
export const SET_NOTE_MAX = 140

/** The set's note, trimmed, or '' when it has none. */
export const setNoteOf = s => (s && typeof s.note === 'string' ? s.note.trim() : '')

/** `row` with `text` as its note (cut to SET_NOTE_MAX), or without one when `text` is blank. */
export function withSetNote(row, text) {
  const note = String(text ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, SET_NOTE_MAX)
  const { note: _old, ...rest } = row || {}
  return note ? { ...rest, note } : rest
}

/** The newest `n` noted sets of `exId`, newest first: [{ date, w, r, note, row }]. Warm-ups count. */
export function setNotesFor(S, exId, n = 3) {
  const out = []
  const ws = [...(S?.workouts || [])].sort((a, b) => String(b?.d || '').localeCompare(String(a?.d || '')) || (Number(b?.start) || 0) - (Number(a?.start) || 0))
  for (const w of ws) {
    for (const e of [...(w?.entries || [])].reverse()) {
      if (e?.id !== exId) continue
      for (const row of [...(e.sets || [])].reverse()) {
        const note = setNoteOf(row)
        if (note) out.push({ date: w.d || '', w: row.w, r: row.r, note, row })
      }
    }
    if (out.length >= n) break
  }
  return out.slice(0, n)
}

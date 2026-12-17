// "Start history from" (#1385): S.historyStart is an ISO day. Workouts logged before it stay in
// storage, sync and backups untouched; they just stop counting toward records and leave the
// History list. Absent or invalid means everything counts, as it always has.
const ISO = /^\d{4}-\d{2}-\d{2}$/
export const historyStartOf = S => (ISO.test(S?.historyStart || '') ? S.historyStart : '')
export const onOrAfterStart = (start, d) => !start || (typeof d === 'string' && d >= start)

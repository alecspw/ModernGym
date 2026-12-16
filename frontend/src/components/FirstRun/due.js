/** Whether the profile is empty enough for the first-run setup: nothing logged, planned or running. */
export const firstRunDue = S => !!S && !S.firstRunDone && !S.active && !(S.workouts || []).length && !(S.routines || []).length

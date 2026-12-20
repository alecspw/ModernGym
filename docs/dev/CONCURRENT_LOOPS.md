# Concurrent, dated rotation loops (#2157): design note

Not built. This note records what it would take, after the multi-week fixed schedule (#2161,
`frontend/src/lib/week-cycle.js`) landed.

## What the issue asks for

Several named loops (for example strength in the morning, mobility at noon, cardio in the
evening), each with a start date, an optional end date, its own reminder time, all placed on the
calendar and allowed to overlap on one day.

## Why it is large

- **The rotation today is a queue, not a calendar.** `S.rotation` plus the live pass `S.queue`
  (`lib/queue.ts`, mirrored in `api/queue.js` and the Rust twin `api/rust/queue-rs`) move on
  when a session is trained, not when a date passes. A dated loop is a different model: day `k`
  after the start is `sequence[k % len]`, whether or not you trained. Both models would have to
  live side by side, and the queue code is triplicated on purpose with parity tests.
- **One reminder time.** Reminders (`lib/mobile.js`) are built per date from
  `effectiveRoutineIds` with a single time. Per-loop times mean a reminder per (date, loop).
- **Home's Today** shows one day plan; it would need a section per loop, each with its own Start.
- **Sync**: a new per-key map (`S.loops = { [id]: Loop }`) added to `PER_KEY` in
  `lib/sync-merge.ts` and to `api/sync-stamps.js` plus its Rust twin (fixtures re-recorded).

## Smallest version that would work

1. `S.loops = { [id]: { id, name, sequence: (rid|'rest')[], start: iso, end?: iso, time?: 'HH:MM' } }`,
   per-key synced. Pure helper `loopRoutinesOn(S, iso)` returning `{ loopId, ids }[]` by date
   arithmetic only (no progress state), with unit tests.
2. `effectiveRoutineIds` appends each dated loop's routines after the weekday's (override still
   wins); the calendar export emits `FREQ=DAILY;INTERVAL=len` per position, as the rotation does.
3. Reminders: one notification per loop per date at the loop's time, falling back to the global
   reminder time.
4. A "Loops" list under Plan, Schedule, with an editor reusing the rotation sequence editor.

Estimate: a few days of work plus native reminder testing on both phones. The existing undated
rotation would stay exactly as it is.

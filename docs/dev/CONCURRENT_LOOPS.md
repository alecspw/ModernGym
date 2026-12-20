# More loops beside the plan (#2157)

Built in a first, small form: extra training loops that run beside the plan (fixed week or
rotation), each moving on by itself. For example an upper/lower rotation plus a conditioning loop
on Tuesday and Friday, or a handstand skill loop you start whenever you like.

## Model

`S.loops` (`frontend/src/lib/loops.js`), absent on every older profile:

```
S.loops = [{ id, name, ids: string[], days: number[], at: number, lastOn?: iso, lastId?: string }]
```

- `ids`: the loop's routines in order; `at`: the one up next.
- `days`: weekdays it runs on (0 = Sunday). Empty means no fixed day.
- A loop is a queue like the main rotation, not a calendar: what is next stays next until you
  train it. A finished workout (not a past one logged afterwards) moves every loop it trained on
  (`advanceLoops`, called in `sheets.jsx` next to `refillAfter`): past the routine up next, or past
  the loop's routine it did train when trained out of order. `lastOn`/`lastId` keep today's
  trained routine on today's plan after the pointer moved.
- At most 4 loops. A deleted routine stays in the stored list (as in the saved rotation, so Undo
  works); `loopsOf` skips it.

## Where it shows

- `effectiveRoutineIds` (`lib/history/day-plan.ts`) appends each loop's routine on its days after
  the fixed week's or rotation's own, without repeats. A date's own pick (`dayPlan`,
  `dayPlanIds`, rest) still wins. Later dates read as if each loop day before them gets trained.
  Through it, the week strip, the calendar, the reminders and the week's tally see loop days.
- Plan, Schedule: a "More loops" section (`components/ExtraLoops.jsx`) in both modes. Add a loop,
  name it, add and remove routines, pick its days, delete it.
- Home: under the week strip, one row per loop with its next routine, when it is planned
  (Today, a date, or Any day) and its own Start.

## Sync

`loops` is not in `OWN_MERGE` or `PER_KEY` of `lib/sync-merge.ts`, so it is stamped and merged as
one setting: the newer edit of the whole list wins. No merge rule changed, so `api/sync-stamps.js`
and its Rust twin are untouched. `api/tokens.js` puts `loops` in the `plans` category.

## Not built (from the original ask)

- Dated loops (start and end dates, day `k` after start is `sequence[k % len]` whether trained or
  not).
- A reminder time per loop: reminders use the single reminder time for every routine of the day.
- Rest days inside an extra loop, and reordering by drag (remove and add again instead).
- A per-loop merge: two devices editing different loops offline keep only the later list.
- The api's queue/reminder copy (`api/queue.js`) does not know the extra loops, so server-sent
  reminders do not name them.

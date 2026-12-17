# What's different from openGym

Updated: 2026-12-17

ModernGym is a modified version of [openGym](https://github.com/DuarteSantos8/openGym), © 2026 Duarte Santos, licensed under AGPL-3.0-or-later. This file is the notice of modification required by section 5a of the AGPL. The fork is maintained at <https://github.com/alecspw/ModernGym>.

- [Design](#design)
- [Exercises and the 3D figure](#exercises-and-the-3d-figure)
- [Training](#training)
- [Progress and stats](#progress-and-stats)
- [Phone and watch](#phone-and-watch)
- [Data, sign-in and backups](#data-sign-in-and-backups)
- [Speed](#speed)
- [From openGym's open pull requests and issues](#from-opengyms-open-pull-requests-and-issues)
- [Removed](#removed)

## Design

- **Redesigned app:** a calmer layout with a floating tab bar, a simpler Home, and a workout screen built around a set table. Light and dark themes.
- **Liquid Glass navigation layer:** a floating glass tab bar, header capsules and a rest-timer capsule, following Apple's guidelines: glass only on controls, never on content. In Chromium the edges bend what is behind them (lensing), a highlight follows the pointer or the phone's tilt, and the tab bar shrinks while you scroll. The glass turns opaque with Reduce Transparency or Increase Contrast, and stays still with Reduce Motion.
- **Modern theme:** pure black, outlined cards, pill buttons, big set numbers and a blue accent. Pick it in Settings, Theme.
- **Motion throughout:** screens and sheets ease in, set rows rise, ticks pop, the tab bar's selection slides. All of it stops with Reduce Motion.
- **A cleaner workout screen:** one line of context above the sets (tap for the full plan and last time), one message at a time at the bottom, and a big rest ring with the next set's weight and reps.
- **A quieter Home, Settings in four groups** (Training, App, Account, Advanced), Library rows with proper names and a clear Add button, and a mobility suggestion on rest days.
- **Plainer words:** shorter labels, monochrome icons, no exclamation marks.

## Exercises and the 3D figure

- **3D movement figure** for every catalogue exercise: a cartoon mannequin you can drag to rotate, its movements checked one by one against the catalogue animations.
  - Real equipment: lever machines whose arms swing with the rep, weight stacks that lift with the cable, rings and bands that hang from a bar, post or your feet, and the real plates for your next set on the bar.
  - Hands that grip, hook a bar or lie flat on the floor, with overhand, neutral and underhand grips.
  - Light physics and real shadows: the head bobs, rings and kettlebells swing, stacks settle.
  - In a workout the figure moves at the exercise's tempo, such as 3-1-1-0.
  - Long-press an exercise for a quick look. In the exercise sheet the figure starts compact and expands.
  - It lowers its own quality on slower phones and stops drawing when off-screen.
- **Demo, 3D and Muscles in one switch**, in the exercise sheet, the exercise settings and the workout screen.
- **A rounder body map:** each muscle is shaded as a form, with an outline and more contrast.
- **Form checks:** your latest set videos and notes beside the figure.

## Training

- **Undo** for deletes and for a workout you started by mistake.
- **Machine settings per exercise:** seat height, pin, handle and a note, saved per gym and shown during the workout.
- **Warm-up before a workout:** a 5 to 8 minute mobility routine built from the day's muscles, with a hold timer and spoken cues. It is never logged as training.
- **Treadmill and indoor running:** segments with their own speed and incline, a live screen with pace and heart-rate zones, spoken cues, and a finish screen with distance, splits and records (fastest 1 km or 1 mi, 5 km, 10 km, longest run, best pace).
- **Holds such as dead hangs and planks:** a big circular hold timer with a count-in, and cues at 10 s, 5 s and 3-2-1 that lower your music in the phone apps (also with the phone locked). Hold records and a hold-time chart.
- **Stopwatch and timer** from the workout and Home headers, with laps, presets and an end notification.
- **Adaptive rest**, opt-in.
- **"Why this weight?" sheet** that explains the target for the next set.
- **Fatigue warning** before a session.
- **Routine search** in Plan and when you start a workout.
- **A coach that knows your data:** readiness, stalled lifts, fatigue, runs, holds and rep ranges, summarised and gated by the existing consent switches.

## Progress and stats

- **Readiness score** on Home: push, normal or go easy, from sleep, resting heart rate, HRV, muscle fatigue and your check-in, each against your own baseline.
- **Plateau detector:** flags lifts with no progress for 3 weeks and suggests a deload, a rep-range change or a variation.
- **Predictions:** each lift's estimated 1RM trend with a likely range, goal dates shown as ranges ("likely in 3 to 5 weeks"), body-weight, run and hold forecasts, and a "PR chance today" hint. Forecasts stay hidden when there is too little recent data, and the methods were backtested on synthetic histories.
- **Estimated-1RM goals** with a projected date.
- **Deeper Stats:** training load (this week against your usual month, weekly volume or hard sets, deload weeks marked), period and training-block comparison, and consistency (calendar, weekday and time of day). Charts have a table view, keyboard navigation and CSV export.
- **Rep-range breakdown** on the workout summary and as a Stats card.
- **Muscle Balance radar** with a previous-period overlay.
- **Monthly report cards:** rep ranges, balance, and a comparison with last month.
- **Records:** running and hold records cards, a weekly cardio-goal streak.
- **Heart rate** and heart-rate zones on the workout summary.
- **Steps during gym sessions** from Apple Health or Health Connect, without the time spent on cardio.

## Phone and watch

- **Treadmill on the lock screen:** the current segment, pace and the next segment in the Live Activity and the Android notification.
- **Readiness and plateau widgets** for the iPhone and Android home screen.
- **Tap haptics** in the phone apps: light taps on set ticks and switches, stronger ones on finishing and records.
- **Siri shortcut** "Log my last set again" (iOS 16+).

## Data, sign-in and backups

- **Simpler sign-in and first run:** one sign-in screen (passkey, create a profile or guest) and a short setup.
- **Lyfta CSV import:** workouts, sets, set types, timed sets and cardio.
- **Lyfta routine import:** rebuilds your Lyfta workouts as routines (exercise order, sets and typical rep range), also available from Settings for any imported history.
- **Automatic backups:** daily, weekly or monthly, with a backup list to restore from. On the web, a reminder with a one-tap download.
- **Bring a set-aside copy back:** after "Keep profile as is", the device's copy can be added to your profile, with a preview of what comes back. Newer edits and deletions stay as they are.

## Speed

The startup download went from about 906 kB to 831 kB (gzip). With 1,000 workouts at 4x CPU slowdown, ticking a set takes about 100 ms (was 256 ms), opening Stats about 180 ms (was about 1.85 s) and a Library search keystroke about 90 ms. A size budget and an interaction speed test run in CI.

## From openGym's open pull requests and issues

- **Pull requests not yet merged upstream:** assistance machines and band resistance read correctly in the summary, per-side weights kept, warm-up rests by load, history filters, burst entry for rest-pause, Strava upload, HIIT intervals on the watch, a sync icon in the header and a desktop sidebar.
- **Sign-in hardening:** a steadier sign-in rate limit, single sign-on linking under strict cookies, and a capped audit log for failed invites and sign-ups.
- **Bug fixes from open issues:**
  - Shared routine links from a phone paired with your server point at your server, not opengym.ch.
  - A changed rest time can be saved back to the routine from the workout summary.
  - Going from 12 to 13 reps no longer triggers a deload suggestion.
  - After a heavier-than-planned session with missed reps, "Next time" returns to the planned weight.
  - Auto-start picks the right side after a side switch in a superset, and the lock-screen card shows the side you are holding.
  - V-squat machines are no longer listed as hack squats.
  - Round 3: finish summary, history, timed holds, typo check and dumbbell progression (15 issues).

## Removed

- The seasonal and holiday themes (Halloween, Christmas, the advent calendar and the holiday app icons).

## Status

The native iOS and watch parts are compiled by CI but have not been tested on devices. The web app is the better-exercised path.

## License and media

The code stays under AGPL-3.0-or-later. The exercise media remain Gym visual's and are limited as described in [NOTICE.md](../NOTICE.md). The App Store exception in that file does not extend to this fork.

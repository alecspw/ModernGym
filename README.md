# ModernGym

![ModernGym](assets/moderngym-banner.png)

A self-hosted training log that plans your next lift and reads your progress back to you. ModernGym is a modified fork of [openGym](https://github.com/DuarteSantos8/openGym) by Duarte Santos.

**Latest release: [ModernGym 1.0](https://github.com/alecspw/ModernGym/releases/tag/moderngym-v1.0.0)** (iPhone install files attached; see [CHANGELOG.md](CHANGELOG.md)).

<table>
<tr>
<td><picture><source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/home-dark.png"><img src="assets/screenshots/home-light.png" alt="Home" width="180"></picture></td>
<td><picture><source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/plan-routines-dark.png"><img src="assets/screenshots/plan-routines-light.png" alt="Plan" width="180"></picture></td>
<td><picture><source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/workout-dark.png"><img src="assets/screenshots/workout-light.png" alt="Workout" width="180"></picture></td>
<td><picture><source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/stats-dark.png"><img src="assets/screenshots/stats-light.png" alt="Stats" width="180"></picture></td>
</tr>
<tr>
<td><picture><source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/exercise-3d-dark.png"><img src="assets/screenshots/exercise-3d-light.png" alt="Exercise, 3D figure" width="180"></picture></td>
<td><picture><source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/exercise-muscles-dark.png"><img src="assets/screenshots/exercise-muscles-light.png" alt="Exercise, muscles" width="180"></picture></td>
<td><picture><source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/settings-dark.png"><img src="assets/screenshots/settings-light.png" alt="Settings" width="180"></picture></td>
<td><img src="assets/screenshots/welcome.png" alt="Sign in" width="180"></td>
</tr>
</table>

Screenshots follow your light or dark setting on GitHub. The demo data is made up.

## What's new in ModernGym

- **Redesigned app:** a calmer layout with a floating tab bar, a simpler Home, and a workout screen built around a set table. Light and dark themes.
- **Simpler sign-in and first run:** one sign-in screen (passkey, create a profile or guest) and a short setup.
- **Undo** for deletes and for a workout you started by mistake.
- **Machine settings per exercise:** seat height, pin, handle and a note, saved per gym and shown during the workout.
- **Warm-up before a workout:** a 5 to 8 minute mobility routine built from the day's muscles, with a hold timer and spoken cues. It is never logged as training.
- **Treadmill on the lock screen:** the current segment, pace and the next segment in the Live Activity and the Android notification.
- **Readiness and plateau widgets** for the iPhone and Android home screen.
- **A coach that knows your data:** readiness, stalled lifts, fatigue, runs, holds and rep ranges, summarised and gated by the existing consent switches.

- **3D movement figure** for every catalogue exercise: a cartoon mannequin you can drag to rotate, its movements checked one by one against the catalogue animations.
  - Real equipment: lever machines whose arms swing with the rep, weight stacks that lift with the cable, rings and bands that hang from a bar, post or your feet, and the real plates for your next set on the bar.
  - Hands that grip, hook a bar or lie flat on the floor, with overhand, neutral and underhand grips.
  - Light physics and real shadows: the head bobs, rings and kettlebells swing, stacks settle.
  - In a workout the figure moves at the exercise's tempo, such as 3-1-1-0.
  - Long-press an exercise for a quick look. In the exercise sheet the figure starts compact and expands.
  - It lowers its own quality on slower phones and stops drawing when off-screen.
  - A Movement | Muscles switch flips to the body map, which turns between front and back.
- **Liquid Glass navigation layer**: a floating glass tab bar, header capsules and a rest-timer capsule. The glass turns opaque with Reduce Transparency or Increase Contrast. The light and dark themes are refined.
- **Lyfta CSV import**: workouts, sets, set types, timed sets and cardio.
- **Rep-range breakdown** on the workout summary and as a Stats card.
- **Muscle Balance radar** with a previous-period overlay.
- **Heart rate** on the workout summary.
- **Adaptive rest**, opt-in.
- **"Why this weight?" sheet** that explains the target for the next set.
- **Estimated-1RM goals** with a projected date.
- **Fatigue warning** before a session.
- **Monthly report cards**: rep ranges, balance, and a comparison with last month.
- **Form checks**: your latest set videos and notes beside the figure.
- **Siri shortcut** "Log my last set again" (iOS 16+).
- **Fixes and features from openGym pull requests** not yet merged upstream: assistance machines and band resistance read correctly in the summary, per-side weights kept, warm-up rests by load, history filters, burst entry for rest-pause, Strava upload, HIIT intervals on the watch, a sync icon in the header and a desktop sidebar (both in glass).
- **Bug fixes from open openGym issues:**
  - Shared routine links from a phone paired with your server point at your server, not opengym.ch.
  - A changed rest time can be saved back to the routine from the workout summary.
  - Going from 12 to 13 reps no longer triggers a deload suggestion.
  - After a heavier-than-planned session with missed reps, "Next time" returns to the planned weight.
  - Auto-start picks the right side after a side switch in a superset, and the lock-screen card shows the side you are holding.
  - V-squat machines are no longer listed as hack squats.

- **Treadmill and indoor running:** segments with their own speed and incline, a live screen with pace and heart-rate zones, spoken cues, and a finish screen with distance, splits and records (fastest 1 km or 1 mi, 5 km, 10 km, longest run, best pace).
- **Holds such as dead hangs and planks:** a big circular hold timer with a count-in, and cues at 10 s, 5 s and 3-2-1 that lower your music in the phone apps (also with the phone locked). Hold records and a hold-time chart.
- **Stopwatch and timer** from the workout and Home headers, with laps, presets and an end notification.
- **Steps during gym sessions** from Apple Health or Health Connect, without the time spent on cardio.
- **Records and stats:** running and hold records cards, a weekly cardio-goal streak, heart-rate zones on the workout summary.
- **Readiness score** on Home: push, normal or go easy, from sleep, resting heart rate, HRV, muscle fatigue and your check-in, each against your own baseline.
- **Plateau detector:** flags lifts with no progress for 3 weeks and suggests a deload, a rep-range change or a variation.
- **Predictions:** each lift's estimated 1RM trend with a likely range, goal dates shown as ranges ("likely in 3 to 5 weeks"), body-weight, run and hold forecasts, and a "PR chance today" hint. Forecasts stay hidden when there is too little recent data, and the methods were backtested on synthetic histories.
- **Deeper Stats:** training load (this week against your usual month, weekly volume or hard sets, deload weeks marked), period and training-block comparison, and consistency (calendar, weekday and time of day). Charts have a table view, keyboard navigation and CSV export.
- **Tap haptics** in the phone apps: light taps on set ticks and switches, stronger ones on finishing and records.
- **Lyfta routine import:** rebuilds your Lyfta workouts as routines (exercise order, sets and typical rep range), also available from Settings for any imported history.
- **Automatic backups:** daily, weekly or monthly, with a backup list to restore from. On the web, a reminder with a one-tap download.
- **Faster:** the startup download went from about 906 kB to 833 kB (gzip). With 1,000 workouts at 4x CPU slowdown, ticking a set takes about 100 ms (was 256 ms), opening Stats about 180 ms (was about 1.85 s) and a Library search keystroke about 90 ms. A size budget and an interaction speed test run in CI.
- **A cleaner workout screen:** one line of context above the sets (tap for the full plan and last time), one message at a time at the bottom, and a big rest ring with the next set's weight and reps.
- **A quieter Home, Settings in four groups** (Training, App, Account, Advanced), Library rows with proper names and a clear Add button, and a mobility suggestion on rest days.
- **Routine search** in Plan and when you start a workout.
- **Bring a set-aside copy back:** after "Keep profile as is", the device's copy can be added to your profile, with a preview of what comes back. Newer edits and deletions stay as they are.
- **Sign-in hardening from openGym:** a steadier sign-in rate limit, single sign-on linking under strict cookies, and a capped audit log for failed invites and sign-ups.
- **Fixes from openGym issues, round 3:** finish summary, history, timed holds, typo check and dumbbell progression (15 issues).
- **Removed:** the seasonal and holiday themes.

The full list is in [docs/MODERNGYM.md](docs/MODERNGYM.md).

### Coming next

- Drop sets with their own weight and reps for each drop.
- Rest presets (strength, hypertrophy, conditioning), a longer default rest for compound lifts, and an optional warning before rest ends.
- A fixed-weight warm-up row, profile-wide defaults for dumbbell weights and plate loading, and a review screen after a Lyfta import.
- A Rust version of the server. The first step, a Rust front door that already answers two read-only requests and matches the Node server exactly, is built and tested; it will ship as an optional Docker image. The AI coach stays in Node.

### Status

The native iOS and watch parts are compiled by CI but have not been tested on devices yet. The web app is the better-exercised path.

## What it does

ModernGym keeps your data in a folder you control. There is no account on someone else's server, no subscription, no ads and no telemetry. It installs on the home screen, signs in with passkeys, works offline and syncs between phone and laptop.

- **Planning:** a routine per weekday or a rotation, over more than 5,600 exercises with demos, searchable by muscle and filterable by your equipment. Starter plans, supersets, warm-up and drop sets, timed and cardio exercises, planned deloads.
- **Training:** guided sessions with pre-filled weights, a rest timer, live PR detection, plate math per gym, and swipe gestures to copy or delete a set.
- **Progress:** progression rules (linear, Greyskull LP, double and triple progression), estimated 1RM curves, a muscle map of volume and recovery, body-weight and progress-photo tracking.
- **Data:** passkey sign-in, field-by-field sync, imports from FitNotes, Strong, Hevy, Lyfta, Anneal and Apple Health, and JSON or CSV export.
- **Phone and wrist:** iPhone, iPad and Android apps, an Apple Watch app, widgets and a Live Activity.
- **Optional, off by default:** an AI coach with your own provider key, an MCP server, and webhooks. See [docs/MODULES.md](docs/MODULES.md), [docs/AI_COACH.md](docs/AI_COACH.md) and [docs/INTEGRATIONS.md](docs/INTEGRATIONS.md).

## Quick start

You need [Docker](https://docs.docker.com/get-docker/) with Compose.

```bash
git clone https://github.com/alecspw/ModernGym
cd ModernGym
cp .env.example .env
docker compose up -d --build
```

Open <http://localhost:8080>, tap **Create profile**, and you're in. Building locally means you don't need Node on the host. Passkeys on your phone need HTTPS on a domain; the [self-hosting guide](docs/SELF_HOSTING.md) covers Cloudflare Tunnel, Caddy, Traefik, nginx, a LAN, a Mac with Tailscale and Kubernetes.

The prebuilt images in `docker-compose.yml` are published by upstream openGym, not by this fork, so build from source to get the ModernGym changes.

## Optional: Rust front door (preview)

`api/rust/Dockerfile` builds an api image whose entrypoint is `mg-api`, a small Rust server that starts `node server.js` on loopback and sits in front of it. Today it answers two read-only routes itself, proxies everything else to Node unchanged, and writes nothing, so your data stays exactly as Node keeps it. To try it:

```bash
docker compose -f docker-compose.yml -f docker-compose.rs.yml up -d --build
```

To switch back, run `docker compose up -d --build` without the second file. Nothing in `data/` changes either way.

## Running on iPhone

- **As a web app (PWA):** open your server in Safari, tap Share, then Add to Home Screen. This needs no Apple developer account.
- **Sideload the native app:** build it in Xcode and install it on your own device, or use AltStore Classic (not AltStore PAL) to install and refresh the build. A free Apple ID works with a 7-day signing limit. See [docs/APP_STORES.md](docs/APP_STORES.md) for the build steps.
- **App Store and Google Play:** not possible for this fork. The store exception in [NOTICE.md](NOTICE.md) covers only builds published by the upstream copyright holder, not forks.

## Install on iPhone (from Windows)

No Mac needed. Open the repo's Actions tab, then iOS, then the latest run, and download the `ModernGym-ipa` artifact. It holds `ModernGym-full.ipa` (app, Apple Watch app and widgets) and `ModernGym-phone-only.ipa` (the app alone). Try the full one first, and follow [docs/INSTALL-IPHONE.md](docs/INSTALL-IPHONE.md) to install it with AltStore Classic. In AltStore you can also add the source `https://raw.githubusercontent.com/alecspw/ModernGym/moderngym/altstore/source.json` and install from there.

## Development

```bash
# Frontend dev server (hot reload), proxies /api to :3000
cd frontend && npm install && npm run dev

# Tests (Node 22)
cd frontend && npm test
cd frontend && npm run typecheck
cd api && npm test
cd mcp && npm test

# Build
cd frontend && npm run build
```

[CLAUDE.md](CLAUDE.md) lists the CI checks and the architecture.

## Contributing

Open issues and pull requests at [alecspw/ModernGym](https://github.com/alecspw/ModernGym). Changes that belong in the upstream app are better sent to [openGym](https://github.com/DuarteSantos8/openGym).

## Credits and license

ModernGym is built on [openGym](https://github.com/DuarteSantos8/openGym) by Duarte Santos, and is licensed under the GNU AGPL v3.0 or later (see [LICENSE](LICENSE)). The changes are listed in [docs/MODERNGYM.md](docs/MODERNGYM.md).

The exercise stills and animations are licensed by Gym visual and are not covered by the AGPL. They are limited to non-commercial use, kept unmodified at 180 px with the notice in [NOTICE.md](NOTICE.md), and must not be reused elsewhere or fed to any AI system. Other third-party notices are in the same file.

Source code, as AGPL section 13 requires: <https://github.com/alecspw/ModernGym>.

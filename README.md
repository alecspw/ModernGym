<div align="center">

![ModernGym](assets/moderngym-banner.png)

**A self-hosted training log that plans your next lift and reads your progress back to you.**<br>
Your data stays in a folder you control: no account elsewhere, no subscription, no ads, no telemetry.

[![Latest release](https://img.shields.io/github/v/release/alecspw/ModernGym?label=release&color=a3e635)](https://github.com/alecspw/ModernGym/releases/latest)
[![License: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-blue)](LICENSE)
[![Self-hosted with Docker](https://img.shields.io/badge/self--hosted-Docker-2496ED?logo=docker&logoColor=white)](#self-host-with-docker)
![Platforms](https://img.shields.io/badge/platforms-web%20%C2%B7%20iPhone%20%C2%B7%20Android%20%C2%B7%20watch-555)

[Get started](#get-started) · [Install on iPhone](docs/INSTALL-IPHONE.md) · [What's new](docs/MODERNGYM.md) · [Documentation](docs/README.md) · [Changelog](CHANGELOG.md)

</div>

<table>
<tr>
<td align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/home-dark.png"><img src="assets/screenshots/home-light.png" alt="Home" width="180"></picture><br><sub>Home</sub></td>
<td align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/workout-dark.png"><img src="assets/screenshots/workout-light.png" alt="Workout" width="180"></picture><br><sub>Workout</sub></td>
<td align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/stats-dark.png"><img src="assets/screenshots/stats-light.png" alt="Stats" width="180"></picture><br><sub>Stats</sub></td>
<td align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/goals-dark.png"><img src="assets/screenshots/goals-light.png" alt="Lift goals" width="180"></picture><br><sub>Lift goals</sub></td>
</tr>
<tr>
<td align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/stats-charts-dark.png"><img src="assets/screenshots/stats-charts-light.png" alt="Training load chart" width="180"></picture><br><sub>Charts</sub></td>
<td align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/plan-routines-dark.png"><img src="assets/screenshots/plan-routines-light.png" alt="Plan" width="180"></picture><br><sub>Plan</sub></td>
<td align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/medals-dark.png"><img src="assets/screenshots/medals-light.png" alt="Medals" width="180"></picture><br><sub>Medals</sub></td>
<td align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/library-dark.png"><img src="assets/screenshots/library-light.png" alt="Exercises by body part" width="180"></picture><br><sub>Exercises</sub></td>
</tr>
<tr>
<td align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/hr-chart-dark.png"><img src="assets/screenshots/hr-chart-light.png" alt="Workout detail with heart-rate chart" width="180"></picture><br><sub>Heart rate</sub></td>
<td align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/schedules-dark.png"><img src="assets/screenshots/schedules-light.png" alt="Saved schedules" width="180"></picture><br><sub>Saved schedules</sub></td>
</tr>
<tr>
<td align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/exercise-3d-dark.png"><img src="assets/screenshots/exercise-3d-light.png" alt="Exercise, 3D figure" width="180"></picture><br><sub>3D figure</sub></td>
<td align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/exercise-muscles-dark.png"><img src="assets/screenshots/exercise-muscles-light.png" alt="Exercise, muscles" width="180"></picture><br><sub>Muscles</sub></td>
<td align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/settings-dark.png"><img src="assets/screenshots/settings-light.png" alt="Settings" width="180"></picture><br><sub>Settings</sub></td>
<td align="center"><img src="assets/screenshots/welcome.png" alt="Sign in" width="180"><br><sub>Sign in</sub></td>
</tr>
</table>

<sub>Screenshots follow your light or dark setting on GitHub. The demo data is made up.</sub>

ModernGym is a modified fork of [openGym](https://github.com/DuarteSantos8/openGym) by Duarte Santos.

## Highlights

- **Modern, the default look:** a clean, card-based iOS style in light and dark that follows your phone. Soft cards, big numbers, pill buttons, smooth curved charts and Liquid Glass on the tab bar and headers, all in the openGym green. Classic light and dark stay one tap away.
- **Feels native:** every tap answers with a haptic tick, screens and charts animate in, buttons spring under your finger, and badges and records make the phone buzz. Reduce Motion and the Vibrate switch are respected.
- **Lift goals with a plan:** set a target and a date, and see whether you are ahead of or behind the plan, what is left and the weekly pace that still gets you there.
- **3D movement figure** for every one of the 5,600+ exercises, with real equipment, grips and the plates for your next set on the bar.
- **Plans your next lift:** progression rules, "Why this weight?", adaptive rest, a fatigue warning and a readiness score from sleep, heart rate and your check-in.
- **Reads your progress back:** estimated 1RM trends with likely ranges, a plateau detector, muscle balance, training load, records, medals and monthly report cards.
- **On your wrist:** an Apple Watch app in the same look, with a tap on every press, plus Wear OS and Garmin.
- **Beyond lifting:** treadmill runs with segments, holds such as planks and dead hangs, a stopwatch and timer.
- **Brings your history:** imports from Lyfta, Strong, Hevy, FitNotes, Anneal and Apple Health, with automatic backups.

The full list of what ModernGym adds to openGym is in [docs/MODERNGYM.md](docs/MODERNGYM.md).

## What it does

| | |
|---|---|
| **Planning** | A routine per weekday or a rotation, searchable by muscle and filterable by your equipment. Starter plans, supersets, warm-up and drop sets, timed and cardio exercises, planned deloads. |
| **Training** | Guided sessions with pre-filled weights, a rest timer, live PR detection, plate math per gym, machine settings per exercise and undo. |
| **Progress** | Linear, Greyskull LP, double and triple progression, estimated 1RM curves, a muscle map of volume and recovery, body weight and progress photos. |
| **Data** | Passkey sign-in, field-by-field sync between devices, JSON and CSV export, works offline. |
| **Phone and wrist** | iPhone, iPad and Android apps, Apple Watch and Wear OS, widgets and a Live Activity. |
| **Optional** | Off by default: an [AI coach](docs/AI_COACH.md) with your own provider key that can review your plan or a single routine and propose changes you accept one by one, an [MCP server](mcp/README.md) and [webhooks](docs/INTEGRATIONS.md). See [modules](docs/MODULES.md). |

## Get started

### Self-host with Docker

You need [Docker](https://docs.docker.com/get-docker/) with Compose.

```bash
git clone https://github.com/alecspw/ModernGym
cd ModernGym
cp .env.example .env
docker compose up -d --build
```

Open <http://localhost:8080>, tap **Create profile**, and you're in. Building locally means you don't need Node on the host. Passkeys on your phone need HTTPS on a domain; the [self-hosting guide](docs/SELF_HOSTING.md) covers Cloudflare Tunnel, Caddy, Traefik, nginx, a LAN, a Mac with Tailscale and Kubernetes.

> [!NOTE]
> The prebuilt images in `docker-compose.yml` are published by upstream openGym, not by this fork. Build from source to get the ModernGym changes.

<details>
<summary>Optional: the Rust front door (preview)</summary>

`api/rust/Dockerfile` builds an api image whose entrypoint is `mg-api`, a small Rust server that starts `node server.js` on loopback and sits in front of it. Today it answers a few read-only routes itself (`GET /api/data/rev`, `GET /api/push/public-key` and, with `MCP` on, the four OAuth discovery documents under `/.well-known/`), proxies everything else to Node unchanged, and writes nothing, so your data stays exactly as Node keeps it.

```bash
docker compose -f docker-compose.yml -f docker-compose.rs.yml up -d --build
```

To switch back, run `docker compose up -d --build` without the second file. Nothing in `data/` changes either way.

</details>

### iPhone

- **From Windows, no Mac needed:** download `ModernGym-phone-only.ipa` from the [latest release](https://github.com/alecspw/ModernGym/releases/latest) and follow [docs/INSTALL-IPHONE.md](docs/INSTALL-IPHONE.md). Sideloadly is the recommended way (tested on Windows 11). AltStore Classic and SideStore (which refreshes on the phone, no PC after setup) also work, with the source `https://raw.githubusercontent.com/alecspw/ModernGym/moderngym/altstore/source.json`.
- **As a web app:** open your server in Safari, tap Share, then Add to Home Screen. No Apple developer account needed.
- **Build it yourself:** in Xcode, on your own device. A free Apple ID works with a 7-day signing limit. See [docs/APP_STORES.md](docs/APP_STORES.md).

The App Store and Google Play are not possible for this fork: the store exception in [NOTICE.md](NOTICE.md) covers only builds published by the upstream copyright holder.

### Android and watches

- **Android:** download the signed `ModernGym-<version>.apk` from the [latest release](https://github.com/alecspw/ModernGym/releases/latest) and open it on your phone (allow installs from your browser when asked).
- **Apple Watch:** comes with `ModernGym-full.ipa`. After installing, open the iPhone **Watch** app and tap **Install** next to ModernGym.

ModernGym has its own app ids (`com.alecspw.moderngym`), so it installs beside openGym. Coming from ModernGym 1.2 or older? Move your data with a backup, as [the install guide](docs/INSTALL-IPHONE.md#coming-from-moderngym-12-or-older) shows.

See [docs/MOBILE.md](docs/MOBILE.md) for the Android app, [docs/WEAR_OS.md](docs/WEAR_OS.md) for Wear OS and [docs/GARMIN.md](docs/GARMIN.md) for Garmin.

## Documentation

Every guide is indexed in [docs/README.md](docs/README.md). The ones most people need:

| Guide | For |
|---|---|
| [Self-hosting](docs/SELF_HOSTING.md) | Running an instance: HTTPS and passkeys, users, backups, updates |
| [Install on iPhone](docs/INSTALL-IPHONE.md) | Sideloading the app from Windows |
| [Importing data](docs/DATA_IMPORTS.md) | Coming from Lyfta, Strong, Hevy, FitNotes or Apple Health |
| [FAQ](docs/FAQ.md) | Quick answers: cost, where your data goes, AI, exercise media |
| [Architecture](docs/ARCHITECTURE.md) | How the app, server, phones and watches fit together |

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

<details>
<summary>Repository layout</summary>

| Folder | What is in it |
|---|---|
| [`frontend/`](frontend) | The React 19 + Vite app, and the Capacitor shells for iPhone (with the watch app and widgets) and Android (with Wear OS) |
| [`api/`](api) | The server: plain `node:http`, with the optional AI coach and a Rust front door preview |
| [`catalogue/`](catalogue) | The exercise database and its licensed 180 px media |
| [`mcp/`](mcp) | The optional MCP server for AI assistants |
| [`web/`](web) | The web image: build, media and nginx |
| [`scripts/`](scripts) | Build, CI and release helpers ([scripts/README.md](scripts/README.md)) |
| [`docs/`](docs) | Guides ([index](docs/README.md)) and design notes in [`docs/dev/`](docs/dev) |
| [`helm/`](helm), [`kubernetes/`](kubernetes), [`contrib/`](contrib) | Other ways to deploy: Helm, plain Kubernetes, NixOS |
| [`watch-zepp/`](watch-zepp) | The Amazfit (Zepp OS) watch app |
| [`website/`](website) | The upstream project site |

</details>

**Releasing:** write the `## vX.Y.Z` section of [CHANGELOG.md](CHANGELOG.md), then run the **Release** workflow in Actions with that version. It sets the version everywhere, tags `moderngym-vX.Y.Z`, creates the release from the changelog, builds and signs the APK, builds both IPAs, attaches them and adds the version to the AltStore/SideStore source.

[CONTRIBUTING.md](CONTRIBUTING.md) covers the guidelines and the checks CI runs; [CLAUDE.md](CLAUDE.md) has the same map for Claude Code sessions.

## New in 1.3.0

- The Modern look: cards, large titles and soft glass in the openGym green, smooth animations and haptics everywhere.
- The Apple Watch app in the Modern look, with double tap to mark a set done.
- After a workout: a one-line takeaway, how it felt, heart-rate recovery, and a heart-rate chart on past workouts.
- Bar speed with the phone on the bar, sets-and-effort-only logging, and spoken tempo cues.
- Saved schedules, and new 5/3/1 and GZCL starter plans.
- Rest taken against planned, your own muscle list for weekly sets, and recovery that learns your speed.
- ModernGym's own app ids and a signed Android APK. Moving from an earlier version: export a backup in the old app and import it in the new one.

## New in 1.2.0

- Personal records: a timeline of every record, medals for records and milestones, and a banner the moment a set beats your best.
- A guided plan builder: answer a few questions, review the week, create it in one tap.
- Lift goals with progress, gain since you set them and whether you are on pace.
- Plateau alerts with a fix to try, a question for the Coach, and a way to hide one until the lift moves again.
- The exercise list grouped by body part, quick rest times on the rest timer, folding warm-up rows.
- Hold an exercise or a routine for a preview with its actions.
- Default dumbbell and plate sets, and a review step before an import is saved.
- A new icon, a faster start and an accessibility pass.

## Coming next

- A Rust version of the server. The first step, the front door above, is built and tested; the AI coach stays in Node.
- Sharper exercise images on the web.

> [!IMPORTANT]
> The native iOS and watch parts are compiled by CI but have not been tested on devices yet. The web app is the better-exercised path.

## Contributing

Open issues and pull requests at [alecspw/ModernGym](https://github.com/alecspw/ModernGym). Changes that belong in the upstream app are better sent to [openGym](https://github.com/DuarteSantos8/openGym).

## Credits and license

ModernGym is built on [openGym](https://github.com/DuarteSantos8/openGym) by Duarte Santos, and is licensed under the GNU AGPL v3.0 or later (see [LICENSE](LICENSE)). The changes are listed in [docs/MODERNGYM.md](docs/MODERNGYM.md).

The exercise stills and animations are licensed by Gym visual and are not covered by the AGPL. They are limited to non-commercial use, kept unmodified at 180 px with the notice in [NOTICE.md](NOTICE.md), and must not be reused elsewhere or fed to any AI system. Other third-party notices are in the same file.

Source code, as AGPL section 13 requires: <https://github.com/alecspw/ModernGym>.

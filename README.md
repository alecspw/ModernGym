<div align="center">

![ModernGym](assets/moderngym-banner.png)

### A self-hosted training log that plans your next lift and shows you how far you have come.

Your data lives in a folder you control. No outside account, no subscription, no ads, no telemetry.

[![Latest release](https://img.shields.io/github/v/release/alecspw/ModernGym?label=release&color=a3e635)](https://github.com/alecspw/ModernGym/releases/latest)
[![License: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-blue)](LICENSE)
[![Platforms](https://img.shields.io/badge/platforms-web%20%C2%B7%20iPhone%20%C2%B7%20Android%20%C2%B7%20watch-555)](#install)
[![Self-hosted with Docker](https://img.shields.io/badge/self--hosted-Docker-2496ED?logo=docker&logoColor=white)](#self-host-with-docker)

**[Download for Android](https://github.com/alecspw/ModernGym/releases/latest)** &nbsp;·&nbsp;
**[Install on iPhone](docs/INSTALL-IPHONE.md)** &nbsp;·&nbsp;
**[Self-host](#self-host-with-docker)**

[What's new](CHANGELOG.md) · [What ModernGym changes](docs/MODERNGYM.md) · [Documentation](docs/README.md)

</div>

<br>

<table align="center">
<tr>
<td align="center"><img src="assets/screenshots/workout-flow-dark.png" alt="Workout screen: the current exercise open, the rest folded below" width="190"><br><sub>Workout</sub></td>
<td align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/home-dark.png"><img src="assets/screenshots/home-light.png" alt="Home" width="190"></picture><br><sub>Home</sub></td>
<td align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/exercise-3d-dark.png"><img src="assets/screenshots/exercise-3d-light.png" alt="3D movement figure" width="190"></picture><br><sub>3D figure</sub></td>
<td align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/plan-routines-dark.png"><img src="assets/screenshots/plan-routines-light.png" alt="Weekly plan" width="190"></picture><br><sub>Plan</sub></td>
<td align="center"><img src="assets/screenshots/exercise-filters-dark.png" alt="Exercise filters with counts" width="190"><br><sub>Exercise filters</sub></td>
</tr>
</table>

<p align="center"><sub>Screenshots follow your light or dark setting on GitHub. The demo data is made up.</sub></p>

## What it is

ModernGym is a gym tracker you run yourself. It plans each session, fills in the weights for your next sets, times your rest and turns your history into charts, records and goals. It runs in the browser, as an app on iPhone and Android, and on your watch, and it works offline. Two small containers and a `data` folder are all a server needs.

ModernGym is a fork of [openGym](https://github.com/DuarteSantos8/openGym) by Duarte Santos, with a new look, a reworked workout screen and a 3D movement figure for every exercise.

## Highlights

What ModernGym adds over openGym, in short. The full list is in [docs/MODERNGYM.md](docs/MODERNGYM.md).

- **A 3D figure for every exercise.** A mannequin you can rotate shows how each of the 5,600+ exercises moves, with real equipment, grips and the plates for your next set on the bar. In a workout it moves at the exercise's tempo.
- **The Modern theme.** Large titles, soft cards and glass controls in the openGym green, with its own Light, Dark and Automatic setting. Dark is a black page with graphite cards.
- **A calmer workout screen.** Rest runs right under the set you finished, last time's sets sit above the table, and Fill copies them in one tap.
- **Rep and hold ranges** such as 3 x 5-8 or 3 x 30-45 s, with or without automatic progression.
- **Formatted notes** with bold, italic, strikethrough, lists and links, pinned or for this workout only.
- **Motion and haptics** across the app, all of it off with Reduce Motion.
- **Its own app ids**, so it installs next to openGym instead of replacing it.

## Features

<details open>
<summary><b>Training</b></summary>

- Routines per weekday or as a rotation, saved schedules and starter plans, including 5/3/1 and GZCL.
- Progression rules: linear, Greyskull LP, double and triple progression, with a "Why this weight?" explanation.
- Supersets, warm-up and drop sets, timed holds, treadmill runs with segments, planned deloads.
- Adaptive rest (opt-in), a fatigue warning and a readiness score from sleep, heart rate and your check-in.
- Machine settings per exercise and per gym, plate math for your own plates, undo for deletes.
- A start-of-workout reminder with your own wording, and routines you can add to your calendar.

</details>

<details>
<summary><b>Progress</b></summary>

- Estimated 1RM trends with likely ranges, a plateau detector with a fix to try, and lift goals that show whether you are ahead of or behind plan.
- Training load, weekly volume and hard sets, period comparison, consistency by weekday and time of day.
- A timeline of personal records, medals and a banner the moment a set beats your best.
- After each workout: a one-line takeaway, how it felt, and heart-rate recovery when your watch recorded it.
- Body weight, measurements and progress photos. Charts have a table view and CSV export.

</details>

<details>
<summary><b>Workout screen</b></summary>

- Three tiles at the top: Tonnage, Rest and Duration. Tap Rest to change it for the whole session.
- The rest timer opens under the set you just finished, with +30s and Skip rest.
- Hold a set's number to mark it as warm-up, add a drop set or delete it. Hold an exercise's name to create a superset, replace it, add a note or see how to do it.
- Swipe an exercise's header for Note, Remove or Replace.
- Leave the workout and it waits as a small card above the tab bar with the rest countdown.

</details>

<details>
<summary><b>Apps and watch</b></summary>

- iPhone and Android apps that work on their own or synced to your server, plus an installable web app.
- An Apple Watch app in the Modern look. On watchOS 11 and later a double tap of your fingers marks the set done.
- Wear OS and Garmin watch apps, widgets and a Live Activity.

</details>

<details>
<summary><b>Self-hosting</b></summary>

- Two containers (`api` and `web`) and a `data` folder of plain JSON files.
- Passkey sign-in, optional passwords, invites and guest mode.
- Field-by-field sync between devices, so the newest edit of each setting wins.
- Guides for Cloudflare Tunnel, Caddy, Traefik, nginx, a LAN, a Mac with Tailscale, Kubernetes and Helm.

</details>

<details>
<summary><b>Privacy</b></summary>

- No telemetry, no ads and no third-party account. Your data stays on your server or your phone.
- JSON and CSV export, automatic backups, and imports from other apps' exports and Apple Health ([guide](docs/DATA_IMPORTS.md)).
- Optional extras are off by default: an [AI coach](docs/AI_COACH.md) with your own provider key, an [MCP server](mcp/README.md) and [webhooks](docs/INTEGRATIONS.md). See [modules](docs/MODULES.md).

</details>

## Install

### Phone apps

Every release carries the Android APK and two iPhone builds. Get them from the [latest release](https://github.com/alecspw/ModernGym/releases/latest).

| Platform | File | How |
|---|---|---|
| **Android** | `ModernGym-<version>.apk` | Open it on your phone and allow installs from your browser when asked. |
| **iPhone** | `ModernGym-phone-only.ipa` | Sideload it, from Windows too, as [docs/INSTALL-IPHONE.md](docs/INSTALL-IPHONE.md) shows. |
| **iPhone + Apple Watch** | `ModernGym-full.ipa` | Same as above, then open the iPhone Watch app and tap Install next to ModernGym. |

**AltStore and SideStore** can install and update ModernGym from this source:

```
https://raw.githubusercontent.com/alecspw/ModernGym/moderngym/altstore/source.json
```

You can also add your server to the Home Screen from Safari as a web app, or build the app yourself in Xcode ([docs/APP_STORES.md](docs/APP_STORES.md)). The App Store and Google Play are not possible for this fork: the store exception in [NOTICE.md](NOTICE.md) covers only builds published by the upstream author.

> [!NOTE]
> Coming from ModernGym 1.2 or older? 1.3 and later install as a new app. Export a backup in the old app (Settings, Data & backup) and import it in the new one, or simply sign in if you sync with a server.

See [docs/MOBILE.md](docs/MOBILE.md), [docs/WEAR_OS.md](docs/WEAR_OS.md) and [docs/GARMIN.md](docs/GARMIN.md) for more.

### Self-host with Docker

You need [Docker](https://docs.docker.com/get-docker/) with Compose.

```bash
git clone https://github.com/alecspw/ModernGym
cd ModernGym
cp .env.example .env
docker compose up -d --build
```

Open <http://localhost:8080>, tap **Create profile**, and you're in. Check it with `curl http://localhost:8080/api/health`.

Passkeys on your phone need HTTPS on a domain. The [self-hosting guide](docs/SELF_HOSTING.md) covers HTTPS, users, backups and updates.

> [!IMPORTANT]
> The prebuilt images in `docker-compose.yml` are published by upstream openGym, not by this fork. Build from source with `--build`, as above, to get the ModernGym changes.

<details>
<summary>Optional: the Rust front door (preview)</summary>

`api/rust/Dockerfile` builds an api image whose entrypoint is `mg-api`, a small Rust server that starts `node server.js` on loopback and sits in front of it. It answers a few read-only routes itself, proxies everything else to Node unchanged, and writes nothing.

```bash
docker compose -f docker-compose.yml -f docker-compose.rs.yml up -d --build
```

To switch back, run `docker compose up -d --build` without the second file. Nothing in `data/` changes either way.

</details>

## Screenshots

<table>
<tr>
<td align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/goals-dark.png"><img src="assets/screenshots/goals-light.png" alt="Lift goals" width="200"></picture><br><sub>Lift goals</sub></td>
<td align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/hr-chart-dark.png"><img src="assets/screenshots/hr-chart-light.png" alt="Past workout with heart-rate chart" width="200"></picture><br><sub>Heart rate after a workout</sub></td>
<td align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/stats-charts-dark.png"><img src="assets/screenshots/stats-charts-light.png" alt="Stats overview: workouts, total lifted and the week streak" width="200"></picture><br><sub>Stats</sub></td>
</tr>
<tr>
<td align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/home-dark.png"><img src="assets/screenshots/home-light.png" alt="Home" width="200"></picture><br><sub>Home</sub></td>
<td align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/plan-routines-dark.png"><img src="assets/screenshots/plan-routines-light.png" alt="Plan" width="200"></picture><br><sub>Plan</sub></td>
<td align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/exercise-3d-dark.png"><img src="assets/screenshots/exercise-3d-light.png" alt="3D figure" width="200"></picture><br><sub>3D figure</sub></td>
</tr>
</table>

## Documentation

Every guide is indexed in [docs/README.md](docs/README.md). The ones most people need:

| Guide | For |
|---|---|
| [Self-hosting](docs/SELF_HOSTING.md) | Running a server: HTTPS and passkeys, users, backups, updates |
| [Install on iPhone](docs/INSTALL-IPHONE.md) | Sideloading the app, from Windows too |
| [Importing data](docs/DATA_IMPORTS.md) | Bringing your history over |
| [FAQ](docs/FAQ.md) | Cost, where your data goes, AI, exercise media |
| [Architecture](docs/ARCHITECTURE.md) | How the app, server, phones and watches fit together |

<details>
<summary><b>Development</b></summary>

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

| Folder | What is in it |
|---|---|
| [`frontend/`](frontend) | The React app and the Capacitor shells for iPhone (with the watch app and widgets) and Android (with Wear OS) |
| [`api/`](api) | The server: plain `node:http`, with the optional AI coach and the Rust front door preview |
| [`catalogue/`](catalogue) | The exercise database and its separately licensed media |
| [`mcp/`](mcp) | The optional MCP server |
| [`web/`](web) | The web image: build and nginx |
| [`scripts/`](scripts) | Build, CI and release helpers |
| [`docs/`](docs) | Guides and design notes |
| [`helm/`](helm), [`kubernetes/`](kubernetes), [`contrib/`](contrib) | Other ways to deploy |

**Releasing:** write the `## vX.Y.Z` section of [CHANGELOG.md](CHANGELOG.md), then run the **Release** workflow in Actions with that version. It tags `moderngym-vX.Y.Z`, builds and signs the APK, builds both IPAs, attaches them and updates the AltStore source.

See [CONTRIBUTING.md](CONTRIBUTING.md) for guidelines and the checks CI runs.

</details>

> [!IMPORTANT]
> The native iOS and watch parts are compiled by CI but have had little testing on real devices. The web app is the better-exercised path.

## Contributing

Issues and pull requests are welcome at [alecspw/ModernGym](https://github.com/alecspw/ModernGym). Changes that belong in the original app are better sent to [openGym](https://github.com/DuarteSantos8/openGym).

## Credits

ModernGym is a modified fork of [openGym](https://github.com/DuarteSantos8/openGym), © 2026 Duarte Santos. Almost everything that makes the app work, from the progression engine to sync and self-hosting, comes from openGym and its author. What this fork changes is listed in [docs/MODERNGYM.md](docs/MODERNGYM.md). Other third-party notices are in [NOTICE.md](NOTICE.md).

## License

ModernGym, like openGym, is licensed under the [GNU AGPL v3.0 or later](LICENSE). If you run a modified version for others, you must offer them its source. This fork's source: <https://github.com/alecspw/ModernGym>.

The exercise stills and animations in `catalogue/` are **not** covered by the AGPL. They are licensed separately for non-commercial use only, must stay unmodified at the sizes allowed, and must not be reused elsewhere or fed to any AI system. See [NOTICE.md](NOTICE.md) for the terms.

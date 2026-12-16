# Install ModernGym on an iPhone from Windows (AltStore / SideStore)

ModernGym is not on the App Store. GitHub Actions builds an unsigned `.ipa`; AltStore (or SideStore)
signs it on your PC with your own Apple ID and puts it on the phone. No Mac needed. Nothing here has
been tested on a real device by the authors: treat the Apple-side limits below as "as far as we know".

## 1. Get the .ipa

1. Repo > **Actions** > **iOS** > latest green run of the `device-archive` job (or start one:
   *Run workflow*, branch `moderngym`).
2. Download the artifact **ModernGym-ipa** and unzip it. Two files:
   - `ModernGym-full.ipa`: app + Apple Watch app + widgets / Live Activity extensions.
   - `ModernGym-phone-only.ipa`: the same app with the Watch app removed.
   Try the full one first; use phone-only if it fails (section 5).

## 2. One-time setup on Windows

1. Install **iTunes** and **iCloud for Windows** from Apple's website (apple.com/itunes, and the iCloud
   installer), **not** the Microsoft Store versions: AltServer does not work with the Store ones.
2. Install **AltServer** for Windows from altstore.io and start it (it lives in the system tray).
   SideStore is an alternative; its own docs (sidestore.io) differ in the pairing step.
3. Connect the iPhone by USB, unlock it, tap **Trust**. In iTunes tick *Sync with this iPhone over Wi-Fi*.
4. Tray icon > **Install AltStore** > your iPhone > sign in with your Apple ID (a throwaway one is fine).
5. On the phone: **Settings > General > VPN & Device Management** > trust your Apple ID.
   On iOS 16+ also enable **Settings > Privacy & Security > Developer Mode** and restart.

## 3. Install ModernGym

Copy the `.ipa` to the phone (AirDrop is not available from Windows: use iCloud Drive, a cloud folder or
email), open AltStore > **My Apps** > **+** > pick the file. AltStore signs and installs it.

## 4. Keeping it alive

Free Apple IDs sign for **7 days**. Keep AltServer running on the PC (same Wi-Fi as the phone, or USB):
AltStore refreshes apps in the background, or tap **Refresh All** in *My Apps*. If it lapses the app
stops opening; refreshing (or reinstalling) restores it. Your data stays on the phone.

## 5. Apple Watch

Open the iPhone **Watch** app > scroll to **Available Apps** > **Install** next to ModernGym. It only
appears if the full `.ipa` installed with its Watch app.

If the full `.ipa` fails to install (typical errors: "unable to install", "maximum app IDs", entitlement
or provisioning errors), install **`ModernGym-phone-only.ipa`**. You lose the Watch app only.

## 6. Free vs paid Apple ID

- **Free:** max 3 sideloaded apps active, 10 new app IDs per rolling 7 days. The full build uses several
  IDs (app, Watch app, Watch extension, widgets) so reinstalling a few times can hit the 10-ID limit:
  wait a week or use phone-only. App Groups (the shared storage phone/widgets/Watch use) generally
  cannot be provisioned for free accounts and AltStore rewrites bundle IDs, so **expect widgets,
  Live Activities and phone-to-watch data sharing to be unreliable or missing** on a free ID; the
  core phone app should work. If the Watch app opens but shows no workout, this is the likely cause.
- **Paid ($99/yr Developer Program):** apps last a year, App Groups work, so the full build should
  behave like the real app. Still re-signed with a different bundle ID than the original.

Not covered: the phone-only build still contains the widget extensions (each takes an app ID); if even
that fails on a free ID, tell us and we will add a variant without extensions.

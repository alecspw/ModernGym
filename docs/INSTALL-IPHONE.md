# Install ModernGym on an iPhone from Windows (AltStore Classic)

ModernGym is not on the App Store. AltStore Classic signs it on your PC with your own Apple ID and
puts it on the phone. No Mac needed. Not tested on a real device by the authors: treat the Apple-side
limits below as "as far as we know".

**Not possible in the EU, Japan or Brazil via AltStore PAL.** PAL only carries notarized apps, which
needs a paid Apple developer account. Use AltStore Classic (below); it works in those countries too.

## 1. One-time setup on Windows

1. Install **iTunes** (the Microsoft Store version is fine; iCloud is no longer required).
2. Download **AltServer** from altstore.io. Unzip `AltInstaller.zip`, run `Setup.exe`, then start
   AltServer as administrator and allow it on private networks. It lives in the system tray.
3. Connect the iPhone by USB, unlock it, tap **Trust**. In iTunes sign in, select the phone and tick
   *Sync with this iPhone over Wi-Fi*.
4. Tray icon > **Install AltStore** > your iPhone > sign in with your Apple ID (a throwaway one is fine).
5. On the phone: **Settings > General > VPN & Device Management** > trust your Apple ID.
   On iOS 16+ also enable **Settings > Privacy & Security > Developer Mode** and restart.

## 2. Install ModernGym

1. In AltStore open **Sources** > **+** and add:
   `https://raw.githubusercontent.com/alecspw/ModernGym/moderngym/altstore/source.json`
2. Open ModernGym in that source and tap **Free** (or Install).

Fallback: download `ModernGym-full.ipa` from the GitHub release (or the `ModernGym-ipa` artifact of the
iOS workflow), get it onto the phone (iCloud Drive, a cloud folder or email), then in AltStore open
**My Apps** > **+** and pick the file.

## 3. Keeping it alive

Free Apple IDs sign for **7 days** and allow **3 active sideloaded apps** (AltStore itself counts).
Keep AltServer running on the PC (same Wi-Fi as the phone, or USB): AltStore refreshes in the
background, or tap **Refresh All** in *My Apps*. If it lapses the app stops opening; refreshing
restores it. Your data stays on the phone.

## 4. Free vs paid Apple ID

- **Free:** max 10 new app IDs per rolling 7 days. The full build uses several (app, Watch app, widgets),
  so repeated reinstalls can hit the limit: wait a week or use the phone-only build. App Groups
  (shared storage for phone, widgets and Watch) generally cannot be provisioned for free accounts, so
  **expect widgets, Live Activities and phone-to-watch data to be unreliable or missing**. The core
  phone app should work.
- **Paid ($99/yr):** apps last a year and App Groups work, so the full build should behave like the real app.

## 5. Phone only and Apple Watch

If the full `.ipa` fails to install (errors like "maximum app IDs" or entitlement errors), use
`ModernGym-phone-only.ipa` from the iOS workflow artifact via **My Apps** > **+**. You lose the Watch
app only; it is not in the AltStore source.

Apple Watch: with the full build, open the iPhone **Watch** app > **Available Apps** > **Install**
next to ModernGym.

# Install ModernGym on an iPhone from Windows

ModernGym is not on the App Store or TestFlight (the exercise media licence does not allow it, see
NOTICE.md). You sign the app on your PC with your own Apple ID and put it on the phone. No Mac needed.

**Recommended: Sideloadly** (Part A). It was tested end to end on Windows 11 Home.
**Alternatives: AltStore Classic** (Part B), or **SideStore** (Part C) to refresh on the phone without a PC.

## Which file to download

Go to https://github.com/alecspw/ModernGym/releases/latest and download:

- `ModernGym-phone-only.ipa`: **use this one with a free Apple ID.**
- `ModernGym-full.ipa`: also has the Apple Watch app and extensions. It can hit Apple's app-ID limits
  or crash AltStore on a free account.

## Part A. Sideloadly (recommended)

### A1. Install Apple's website versions of iTunes and iCloud

Sideloadly needs the versions from Apple's website, not the Microsoft Store ones.

1. Open **Settings > Apps > Installed apps**. Uninstall iTunes and iCloud if they came from the Store.
2. Apple's support page now only links the Store iCloud, so download iCloud 7.21 directly:
   https://secure-appldnld.apple.com/windows/061-91601-20200323-974a39d0-41fc-4761-b571-318b7d9205ed/iCloudSetup.exe
3. Run it. If it installs, skip to step 7.
4. If it says **"Your computer is missing Media features"** or **"Media Feature Pack"**, this happens
   even on normal Windows 11 Home, where that pack does not exist. Install 7-Zip, then right-click
   `iCloudSetup.exe` > **7-Zip > Extract to "iCloudSetup\"**.
5. Install these from the extracted folder, in this order (double-click each):
   1. `AppleApplicationSupport.msi`
   2. `AppleApplicationSupport64.msi`
   3. `Bonjour64.msi`
6. Open **Command Prompt as administrator** and run (use your real path):
   ```
   msiexec /i "C:\Users\YOU\Downloads\iCloudSetup\iCloud64.msi" IGNORE_MEDIAFEATUREPACK=1
   ```
   If it complains about the Store app, add `IGNORE_STORE_APP=1` to the end.
   Why this works: `iCloud64.msi` only blocks with the Media features message when its launch
   condition `Installed OR MS_MEDIAFEATUREPACK_INSTALLED OR IGNORE_MEDIAFEATUREPACK` is false, so
   setting `IGNORE_MEDIAFEATUREPACK=1` lets it through. iCloud itself works without the pack.
   In PowerShell, run it from the extracted folder with `msiexec /i .\iCloud64.msi IGNORE_MEDIAFEATUREPACK=1`.
   Skip `iCloud.msi`, `Bonjour.msi`, `AppleSoftwareUpdate.msi` and `SetupAdmin.exe`.
7. Check that **Apple Mobile Device Support** is installed (Installed apps list). If not, download
   https://www.apple.com/itunes/download/win64, extract `iTunes64Setup.exe` with 7-Zip, and run only
   `AppleMobileDeviceSupport64.msi` (plus `AppleApplicationSupport64.msi` if it is missing).
8. Restart the PC.

### A2. Install the app

1. Download and install Sideloadly from https://sideloadly.io.
2. Plug in the iPhone, unlock it, tap **Trust**.
3. Drag the `.ipa` into Sideloadly, enter your Apple ID, click **Start**. Enter the password if asked.
4. On the iPhone: **Settings > General > VPN & Device Management**, tap your Apple ID under
   *Developer App*, tap **Trust**. This needs internet, and a wrong date or time breaks it.
5. On iOS 16 and later: **Settings > Privacy & Security > Developer Mode**, turn it on, restart, then
   tap **Turn On**. If Developer Mode is missing, it appears after a sideloaded app is installed.
6. Open ModernGym.

## Part B. AltStore Classic (alternative)

1. Install iTunes and iCloud from Apple's website as in A1, then download **AltServer** from
   altstore.io. Run `Setup.exe`, start AltServer as administrator, allow Private networks.
2. Plug in the iPhone, trust the PC. Tray icon > **Install AltStore** > your iPhone > Apple ID.
3. Trust your Apple ID and enable Developer Mode on the phone (A2 steps 4 and 5).
4. In AltStore open **Sources** > **+** and add:
   `https://raw.githubusercontent.com/alecspw/ModernGym/moderngym/altstore/source.json`
5. Open ModernGym in that source and tap **Free**. Or open **My Apps** > **+** and pick a downloaded `.ipa`.

AltStore PAL (EU, Japan, Brazil) does not work: it needs notarized apps. Use Classic.

## Part C. SideStore (refreshes on the phone)

SideStore is a fork of AltStore that re-signs apps on the iPhone itself, so after the first setup
the 7-day refresh needs no PC. It reads the same source as AltStore.

1. Set SideStore up with its own guide at https://docs.sidestore.io (it needs a PC once, to make a
   pairing file, and a VPN app on the phone that SideStore uses to talk to itself).
2. In SideStore open **Sources** > **+** and add:
   `https://raw.githubusercontent.com/alecspw/ModernGym/moderngym/altstore/source.json`
3. Open ModernGym in that source and install it. Use **Refresh All** in SideStore before the 7 days
   are up; it works on Wi-Fi or mobile data with the VPN app on.

## Keeping it working (free Apple ID)

- The signature lasts **7 days**. Re-sign before it ends: Sideloadly can auto-refresh over Wi-Fi, or plug
  in and click **Start** again. In AltStore, keep AltServer running and tap **Refresh All**. In SideStore, tap **Refresh All** on the phone.
- Your data stays on the phone. Re-signing does not erase it.
- Max 3 sideloaded apps at once (AltStore or SideStore counts as one).
- Widgets, Live Activities, Apple Health and Watch data sharing may not work on a free account.
- A paid developer account ($99/yr) lasts a year and supports all of these.

## Coming from ModernGym 1.2 or older

From 1.3, ModernGym has its own app ids (`com.alecspw.moderngym`, the watch `com.alecspw.moderngym.watchkitapp`) instead of openGym's. So it can sit beside openGym on the same iPhone, but the iPhone sees it as a new app: installing it does not replace the old ModernGym, and your workouts stay in the old one until you move them.

1. In the old ModernGym: **Settings > Back up > Export with photos & videos (.zip)** (or **Export backup (JSON)**). If you sign in to a server, your data syncs and you can skip this.
2. Install the new IPA with Sideloadly as above.
3. In the new ModernGym: **Settings > Bring data in > Import backup** and pick the file.
4. Check your history is there, then delete the old ModernGym.

The same goes for Android: the APK is now `com.alecspw.moderngym`, a separate app from older ModernGym and openGym builds.

## Apple Watch

The Watch app only comes with `ModernGym-full.ipa`. After installing it, open the iPhone **Watch** app, scroll to **Available Apps** and tap **Install** next to ModernGym. On a free Apple ID the Watch app may not get workout data from the phone.

## Windows blockers

- SmartScreen: click **More info > Run anyway**.
- Right-click the program > **Run as administrator**.
- Firewall: allow the program on **Private** networks.
- Antivirus: allow Sideloadly and AltServer.
- Smart App Control has no per-app allow. Turn it off in Windows Security if it blocks the installers.

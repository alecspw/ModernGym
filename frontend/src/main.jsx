import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.jsx'
import { MOBILE } from './lib/mobile.js'
import { useStore } from './store/useStore.js'
import { startMediaSync } from './lib/media-sync.js'
import { startNativeKeyboard } from './lib/native-keyboard.js'
import { registerDailyFormSource } from './lib/daily-form.js'
// The Coach rules the rest of the app shares stay in the main stylesheet, in the place they
// always had (before index.css). The Coach-only and admin styles load with their screens (App.jsx).

import './coach-base.css'
import './index.css'
// Settings → Look & Home → Desktop layout (Beta): every rule there waits for html.desktop-layout.
import './desktop.css'
import './motion.css'
import { hideBoot, handOverFromLaunchScreen } from './lib/boot.js'
import { guardFocusZoom } from './lib/viewport-zoom.js'
import { initBuildCaps } from './lib/channel.js'
import { startNetLog } from './lib/net-log.js'
import { applyDisplay } from './lib/display-prefs.js'
import { applyLayout } from './lib/desktop-layout.ts'

// App.jsx restores per-route scroll itself; the browser's own attempt races it.
// A script that dies before the app draws would otherwise leave the boot logo lifting forever.
window.addEventListener('error', hideBoot, { once: true })
handOverFromLaunchScreen()

if ('scrollRestoration' in history) history.scrollRestoration = 'manual'

// The web build lets people pinch to zoom; on iOS a focused small field must not zoom the page.
if (!MOBILE) guardFocusZoom()

// Settings → Look & Home → Motion and Text size, before anything draws.
applyDisplay()
// Desktop layout (Beta), off unless switched on on this device: before anything draws, too.
applyLayout()

// Liquid Glass refraction (index.css :root[data-refract], lib/liquid-glass.js): only Chromium can run
// an SVG filter in backdrop-filter, and only Chromium has userAgentData.
if (navigator.userAgentData) document.documentElement.dataset.refract = ''
// The glass's lensing, moving light and minimizing tab bar: after the first paint, off the startup bundle.
const lgStart = () => import('./lib/liquid-glass.js').then(m => m.startLiquidGlass()).catch(() => {})
if (typeof requestIdleCallback === 'function') requestIdleCallback(lgStart, { timeout: 1500 })
else setTimeout(lgStart, 400)

// Settings → About → Network log (lib/net-log.js): from the very first request on.
if (MOBILE) startNetLog()

const render = () => createRoot(document.getElementById('root')).render(
  <StrictMode><App /></StrictMode>
)
// The phone app first asks which build it is (lib/build-caps.js): openGym Offline must never show
// a sync button, not even for a frame. The answer is a few milliseconds; a shell that never
// answers still gets its app after a moment.
if (MOBILE) Promise.race([initBuildCaps().catch(() => {}), new Promise(r => setTimeout(r, 700))]).then(render)
else render()

// The photos and videos of custom exercises, in every build (the phone and the demo included):
// uploads of what the server lacks, the local clean-up, and the plan's files kept offline.
startMediaSync(useStore)

// Android 15 does not resize the page for the soft keyboard; the app says how much it covers and
// this keeps the focused field above it. Idle everywhere else.
startNativeKeyboard()
// The daily-form check-in feeds the automatic deload suggestion (lib/deload-cycle.js).
registerDailyFormSource()

// Not in the mobile build: the native shell already serves everything from disk.
if (!MOBILE && 'serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').catch(() => {})
  // The plan's exercise media, kept by the worker for a workout opened without a network (#281).
  // It only fetches ahead while the page runs as the installed app; a tab keeps what it has shown.
  import('./lib/media-prefetch.js').then(m => m.startMediaPrefetch(useStore)).catch(() => {})
}

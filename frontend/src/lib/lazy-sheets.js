import { lazyView } from '../components/LazyView.jsx'

/**
 * Sheet bodies kept out of the startup bundle (scripts/check-startup-budget.mjs): each is its own
 * chunk, fetched with the lazy screens once the app is idle after the start (App.jsx
 * prefetchViews), so a sheet opened later renders at once, in the same frame. Only a tap in the
 * first moments can see the sheet empty for a frame. The service worker keeps every chunk, so
 * this also holds offline.
 *
 * `loadSheets()` fetches them all now: the idle prefetch, and test-setup.js so that a test which
 * renders a sheet synchronously finds it there.
 */
const loaders = []
export const lazySheet = load => lazyView(load, loaders)
export const loadSheets = () => Promise.all(loaders.map(f => f()))

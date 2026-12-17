// The PR timeline, the medals and the new-record banner load on first use, so none of them adds
// to what the app downloads at startup (scripts/check-startup-budget.mjs).
export const openPrTimeline = () => import('../components/PrMedals.jsx').then(m => m.prTimelineSheet())
export const openMedals = () => import('../components/PrMedals.jsx').then(m => m.medalsSheet())
/** `{ name, unit, assisted, entry, base, formula, row }`: the banner works out what the set beat. */
export const showPrBanner = info => import('../components/PrBanner.jsx').then(m => m.showPrBanner(info)).catch(() => {})

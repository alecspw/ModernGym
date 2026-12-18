// Visual regression shots (ModernGym list #23): the demo production build (VITE_DEMO=1, `vite
// preview`) with the clock frozen, so the seeded history and every "3 days ago" read the same on
// every run, and motion reduced. The main screens in light and dark go to `outDir` as PNGs;
// scripts/visual-compare.mjs compares them with the last accepted run.
// Usage: node scripts/visual-shots.mjs [baseUrl] [outDir]   (needs `playwright` resolvable)
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright'

const base = process.argv[2] || 'http://localhost:4173'
const out = process.argv[3] || 'visual-shots'
const NOW = new Date('2026-06-10T09:30:00')
const SCREENS = [
  ['home', '#/home'],
  ['plan', '#/plan'],
  ['stats', '#/stats'],
  ['library', '#/library'],
  ['settings', '#/settings'],
  ['history', '#/history'],
]
mkdirSync(out, { recursive: true })

const b = await chromium.launch()
for (const scheme of ['light', 'dark']) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, colorScheme: scheme, reducedMotion: 'reduce', locale: 'en-GB', timezoneId: 'Europe/London' })
  const p = await ctx.newPage()
  await p.clock.setFixedTime(NOW)
  await p.goto(`${base}/`)
  await p.waitForTimeout(4000)
  // Toasts, the caret and scrollbars change from run to run and say nothing about the design.
  const calm = '#toast,.toast{display:none!important} *{caret-color:transparent!important} ::-webkit-scrollbar{display:none}'
  for (const [name, hash] of SCREENS) {
    await p.evaluate(h => { location.hash = h }, hash)
    await p.waitForTimeout(1800)
    await p.addStyleTag({ content: calm })
    await p.evaluate(() => window.scrollTo(0, 0))
    await p.waitForTimeout(300)
    await p.screenshot({ path: join(out, `${name}-${scheme}.png`) })
  }
  // One sheet over a screen: the last workout's detail, chart and set list.
  await p.evaluate(() => { location.hash = '#/history' })
  await p.waitForTimeout(1500)
  await p.locator('.item, .row').filter({ hasText: /Day/ }).first().click().catch(() => {})
  await p.waitForTimeout(1500)
  await p.addStyleTag({ content: calm })
  await p.screenshot({ path: join(out, `workout-detail-${scheme}.png`) })
  await ctx.close()
}
await b.close()
console.log(`Saved ${SCREENS.length * 2 + 2} screenshots to ${out}`)

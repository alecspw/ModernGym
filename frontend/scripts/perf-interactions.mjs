// CI interaction perf check: drives the demo production build (VITE_DEMO=1, `vite preview`)
// under a 4x CPU slowdown and times three taps until two frames have painted: the set tick
// in a workout, opening Stats, one Library search keystroke. Median of RUNS, fails above budget.
// Usage: node scripts/perf-interactions.mjs [baseUrl]   (needs `playwright` resolvable)
import { appendFileSync } from 'node:fs'
import { chromium } from 'playwright'

const base = process.argv[2] || 'http://localhost:4173'
const RUNS = +process.env.PERF_RUNS || 5
// ms at 4x; about 2.5x the CI medians (tick ~97, stats ~160, library ~93). The first tap of a run is a cold ~1.5 s outlier, which the median ignores.
const BUDGET = { tick: +process.env.BUDGET_TICK || 250, stats: +process.env.BUDGET_STATS || 400, lib: +process.env.BUDGET_LIB || 250 }
const med = (a) => a.slice().sort((x, y) => x - y)[a.length >> 1]
const res = { tick: [], stats: [], lib: [] }

const b = await chromium.launch()
for (let r = 0; r < RUNS; r++) {
  const p = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage()
  await p.goto(`${base}/`)
  await p.waitForTimeout(4000)
  await (await p.context().newCDPSession(p)).send('Emulation.setCPUThrottlingRate', { rate: 4 })
  const t = async (fn) => {
    await p.evaluate(() => { window.__t = performance.now() })
    await fn()
    return p.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(() => ok(performance.now() - window.__t)))))
  }
  // Always pick from the list: the hero's Start button is gone when today's workout is already
  // done (it depends on the clock's time zone), and the nav tab is also called Start.
  await p.getByRole('button', { name: 'Choose a different workout' }).first().click()
  // Inside the sheet: on some days Home's own card behind it also reads Push Day.
  await p.locator('#modal-root').getByText('Push Day', { exact: true }).first().click()
  // Then the preview sheet (weigh-in logged today) or the weigh-in prompt, in either order and
  // slowly at 4x: keep tapping whichever is showing until the workout's first set is there.
  for (let k = 0; k < 30 && !(await p.locator('[aria-label="Set 1 done"]').count()); k++) {
    for (const name of [/^Start Push Day/, 'Start without weighing in']) {
      const btn = p.getByRole('button', { name }).first()
      if (await btn.isVisible().catch(() => false)) await btn.click({ timeout: 2000 }).catch(() => {})
    }
    await p.waitForTimeout(500)
  }
  await p.waitForTimeout(2500)
  for (let i = 1; i <= 4; i++) {
    res.tick.push(await t(() => p.locator(`[aria-label="Set ${i} done"]`).dispatchEvent('click', {}, { timeout: 8000 }).catch(async (e) => { console.log(await p.evaluate(() => location.hash + ' ' + document.body.innerText.slice(0, 600))); throw e })))
    await p.waitForTimeout(400)
  }
  await p.evaluate(() => { location.hash = '#/home' })
  await p.waitForTimeout(1500)
  res.stats.push(await t(() => p.getByRole('button', { name: 'Stats', exact: true }).click()))
  await p.evaluate(() => { location.hash = '#/library' })
  await p.waitForTimeout(2500)
  await p.locator('input.input').first().click()
  for (const ch of 'squat') {
    res.lib.push(await t(() => p.keyboard.press(ch)))
    await p.waitForTimeout(250)
  }
  await p.context().close()
}
await b.close()

let bad = 0
const rows = Object.keys(BUDGET).map((k) => {
  const m = Math.round(med(res[k]))
  const ok = m <= BUDGET[k]
  if (!ok) bad++
  return `| ${k} | ${m} | ${BUDGET[k]} | ${ok ? 'ok' : 'OVER'} |`
})
const table = `### Interaction perf (4x CPU, median of ${RUNS} runs, ms)\n\n| interaction | median | budget | |\n|---|---|---|---|\n${rows.join('\n')}\n`
console.log(table, JSON.stringify(res))
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, table)
process.exit(bad ? 1 : 0)

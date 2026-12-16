// CI interaction perf check: drives the demo production build (VITE_DEMO=1, `vite preview`)
// under a 4x CPU slowdown and times three taps until two frames have painted: the set tick
// in a workout, opening Stats, one Library search keystroke. Median of RUNS, fails above budget.
// Usage: node scripts/perf-interactions.mjs [baseUrl]   (needs `playwright` resolvable)
import { appendFileSync } from 'node:fs'
import { chromium } from 'playwright'

const base = process.argv[2] || 'http://localhost:4173'
const RUNS = +process.env.PERF_RUNS || 5
// ms at 4x; about 2.5x the local medians (tick ~160, stats ~280, library ~140) for noisy runners.
const BUDGET = { tick: +process.env.BUDGET_TICK || 400, stats: +process.env.BUDGET_STATS || 700, lib: +process.env.BUDGET_LIB || 350 }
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
  // Today's workout can already be done in the seeded profile (it depends on the clock's
  // time zone): then pick one from the list instead.
  const start = p.getByRole('button', { name: 'Start', exact: true }).first()
  if (await start.isVisible({ timeout: 3000 }).catch(() => false)) await start.click()
  else {
    await p.getByRole('button', { name: 'Choose a different workout' }).first().click()
    console.log('DBG1', await p.evaluate(() => [...document.querySelectorAll('button,[role=dialog]')].map((x) => (x.innerText || x.ariaLabel || x.role).slice(0, 30)).join('|')))
    await p.getByText('Push Day').first().click()
    console.log('DBG2', await p.evaluate(() => location.hash + [...document.querySelectorAll('button')].map((x) => (x.innerText || x.ariaLabel || '').slice(0, 30)).join('|')))
    // With a weigh-in already logged today the preview sheet opens instead.
    await p.getByRole('button', { name: /^Start Push Day/ }).click({ timeout: 3000 }).catch(() => {})
  }
  // The weigh-in prompt only shows in some states; skip it when absent.
  await p.getByRole('button', { name: 'Start without weighing in' }).click({ timeout: 3000 }).catch(() => {})
  await p.waitForTimeout(2500)
  for (let i = 1; i <= 4; i++) {
    res.tick.push(await t(() => p.locator(`[aria-label="Set ${i} done"]`).click({ timeout: 8000 }).catch(async (e) => { console.log(await p.evaluate(() => location.hash + ' ' + document.body.innerText.slice(0, 600))); throw e })))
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

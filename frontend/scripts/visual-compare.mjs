// Compares this run's screenshots (scripts/visual-shots.mjs) with the last accepted ones, pixel
// by pixel (pixelmatch, installed in CI only). A screen whose changed pixels pass THRESHOLD of
// the image fails; its diff image goes to `diffDir` for the uploaded artifact. A screen with no
// baseline yet is new and passes. Writes a table to the job summary when there is one.
// Usage: node scripts/visual-compare.mjs <baselineDir> <currentDir> <diffDir>
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync, appendFileSync } from 'node:fs'
import { join } from 'node:path'
import { PNG } from 'pngjs'
import pixelmatch from 'pixelmatch'

const [baseDir, curDir, diffDir] = process.argv.slice(2)
const THRESHOLD = +process.env.VISUAL_THRESHOLD || 0.002   // 0.2 % of the pixels
mkdirSync(diffDir, { recursive: true })

const rows = []
let bad = 0
for (const f of readdirSync(curDir).filter(x => x.endsWith('.png')).sort()) {
  const cur = PNG.sync.read(readFileSync(join(curDir, f)))
  const was = join(baseDir, f)
  if (!existsSync(was)) { rows.push(`| ${f} | new | |`); continue }
  const old = PNG.sync.read(readFileSync(was))
  if (old.width !== cur.width || old.height !== cur.height) {
    bad++; rows.push(`| ${f} | size changed | FAIL |`); continue
  }
  const diff = new PNG({ width: cur.width, height: cur.height })
  const n = pixelmatch(old.data, cur.data, diff.data, cur.width, cur.height, { threshold: 0.1 })
  const share = n / (cur.width * cur.height)
  const fail = share > THRESHOLD
  if (n > 0) writeFileSync(join(diffDir, f), PNG.sync.write(diff))
  if (fail) bad++
  rows.push(`| ${f} | ${(share * 100).toFixed(3)} % | ${fail ? 'FAIL' : 'ok'} |`)
}
const table = `### Visual check (fail above ${(THRESHOLD * 100).toFixed(1)} % changed)\n\n| screen | changed | |\n|---|---|---|\n${rows.join('\n')}\n`
console.log(table)
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, table)
if (bad) {
  console.error(`${bad} screen(s) changed. If the change is intended, run the Visual workflow by hand with "accept" on.`)
  process.exit(1)
}

#!/usr/bin/env node
/* What the phone or browser downloads before Home can show: the entry script, its modulepreloads
 * and the stylesheets named in dist/index.html, gzipped one by one and added up. The budget keeps
 * the startup path from growing back. The routines
 * library's catalogue copy (library-data) must never be in that set: it is only needed on demand.
 *
 * Usage: node scripts/check-startup-budget.mjs [dist dir]   (exit code 1 when over budget) */
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'

// Ratchet: 832 kB (831.1 kB after upstream PRs #1875, #2119 and #2127 added per-side recovery scoring, the linear rep-range fix and the settle-only viewport guard; 831 kB before; 824.6 kB after the share-as-image card went lazy, ~6 kB kept as room for analytics and typography; 836 kB before, 834.1 kB after the UX round added the summary line, bottom-message queue, rest card and Home/Settings/Library polish; 834.1 kB after the UX round added the summary line, bottom-message queue, rest card and Home/Settings/Library polish; 832.8 kB after Workout went lazy; 886.6 kB after exercise matching left import-csv; 906.3 kB before).
export const BUDGET_GZIP = 832 * 1000

/** The startup files named in index.html, relative to dist (no leading slash). */
export function startupFiles(html) {
  const refs = []
  for (const m of html.matchAll(/<script\b[^>]*\bsrc="([^"]+)"[^>]*>/g)) refs.push(m[1])
  for (const m of html.matchAll(/<link\b[^>]*>/g)) {
    const tag = m[0]
    if (/\brel="(modulepreload|stylesheet)"/.test(tag)) refs.push(/\bhref="([^"]+)"/.exec(tag)?.[1])
  }
  return [...new Set(refs.filter(Boolean).map(r => r.replace(/^\//, '').split('?')[0]))]
}

export function checkStartup(dist, budget = BUDGET_GZIP) {
  const index = join(dist, 'index.html')
  if (!existsSync(index)) return { problems: [`${dist}: no index.html (build first)`] }
  const files = startupFiles(readFileSync(index, 'utf8'))
  const problems = []
  let total = 0
  const sizes = {}
  for (const f of files) {
    const path = join(dist, f)
    if (!existsSync(path)) { problems.push(`${f}: named in index.html but missing`); continue }
    const body = readFileSync(path)
    const gz = gzipSync(body, { level: 9 }).length
    sizes[f] = gz
    total += gz
    if (/library-data/.test(f) || /library-data/.test(body.toString('latin1'))) {
      problems.push(`${f}: contains library-data (the routines catalogue copy must stay out of startup)`)
    }
    const map = join(dist, f + '.map')
    if (existsSync(map) && /library-data/.test(readFileSync(map, 'utf8'))) {
      problems.push(`${f}.map: lists library-data as a source`)
    }
  }
  if (total > budget) problems.push(`startup is ${total} bytes gzip, over the budget of ${budget}`)
  return { problems, total, sizes }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dist = resolve(process.argv[2] || join(dirname(fileURLToPath(import.meta.url)), '..', 'dist'))
  const { problems, total } = checkStartup(dist)
  if (problems.length) {
    for (const p of problems) console.error('✗ ' + p)
    process.exit(1)
  }
  console.log(`✓ ${dist}: startup is ${total} bytes gzip (budget ${BUDGET_GZIP})`)
}

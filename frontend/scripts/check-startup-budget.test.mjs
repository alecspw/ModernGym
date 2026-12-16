/* check-startup-budget.mjs: the startup set is read from index.html, and a library-data chunk or an
 * over-budget set fails. Fixtures only, so it runs in milliseconds. */
import { describe, expect, it } from 'vitest'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { checkStartup, startupFiles } from './check-startup-budget.mjs'

const html = `<!doctype html><html><head>
<link rel="stylesheet" crossorigin href="/assets/index-a.css">
<link rel="modulepreload" crossorigin href="/assets/vendor-b.js">
<link rel="icon" href="/favicon.svg">
<script type="module" crossorigin src="/assets/index-c.js"></script>
</head><body></body></html>`

function dist(files) {
  const d = mkdtempSync(join(tmpdir(), 'og-startup-'))
  mkdirSync(join(d, 'assets'))
  writeFileSync(join(d, 'index.html'), html)
  for (const [name, body] of Object.entries(files)) writeFileSync(join(d, name), body)
  return d
}

describe('startupFiles', () => {
  it('takes the entry script, modulepreloads and stylesheets, not icons', () => {
    expect(startupFiles(html).sort()).toEqual(['assets/index-a.css', 'assets/vendor-b.js', 'assets/index-c.js'].sort())
  })
})

describe('checkStartup', () => {
  it('adds up the gzip size of the startup files and passes under budget', () => {
    const d = dist({ 'assets/index-a.css': 'a{}', 'assets/vendor-b.js': 'x'.repeat(5000), 'assets/index-c.js': 'y' })
    try {
      const r = checkStartup(d, 10_000)
      expect(r.problems).toEqual([])
      expect(r.total).toBe(Object.values(r.sizes).reduce((a, b) => a + b, 0))
    } finally { rmSync(d, { recursive: true, force: true }) }
  })
  it('fails over budget', () => {
    const d = dist({ 'assets/index-a.css': 'a{}', 'assets/vendor-b.js': 'x', 'assets/index-c.js': 'y' })
    try {
      expect(checkStartup(d, 1).problems.join()).toMatch(/over the budget/)
    } finally { rmSync(d, { recursive: true, force: true }) }
  })
  it('fails when a startup chunk carries the routines catalogue (library-data)', () => {
    const d = dist({ 'assets/index-a.css': 'a{}', 'assets/vendor-b.js': 'x', 'assets/index-c.js': 'export const EXERCISES = "library-data"' })
    try {
      expect(checkStartup(d).problems.join()).toMatch(/contains library-data/)
    } finally { rmSync(d, { recursive: true, force: true }) }
  })
  it('says so when index.html is missing', () => {
    const d = mkdtempSync(join(tmpdir(), 'og-startup-'))
    try {
      expect(checkStartup(d).problems[0]).toMatch(/no index\.html/)
    } finally { rmSync(d, { recursive: true, force: true }) }
  })
})

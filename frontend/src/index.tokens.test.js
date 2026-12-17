// The page-rhythm tokens (redesign P1): page edge 20, sections 32 apart, rows at least 56; cards on a
// page of cards 16 apart (unslop 2026-12-17), so Home's cards read as one list.
import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

const css = readFileSync(new URL('./index.css', import.meta.url), 'utf8')

it('defines --pad, --sect-gap and --row-min and uses them', () => {
  expect(css).toMatch(/--pad:20px/)
  expect(css).toMatch(/--sect-gap:32px/)
  expect(css).toMatch(/--row-min:56px/)
  expect(css).toMatch(/\.lrow\{[^}]*min-height:var\(--row-min\)/)
  expect(css).toMatch(/\.arr>\.card,\.arr>\.stats-recent\{margin-bottom:16px\}/)
})

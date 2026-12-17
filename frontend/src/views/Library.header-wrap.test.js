import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

// Full QA 146: with the Community button (LIBRARY=on) the Library header held three buttons in a row
// that could not wrap: at 360 px "By muscle" broke in two and Ladders ran off the screen. Since the
// unslop pass (2026-12-17) those live in the header's ⋯ menu, so nothing in the header can wrap.
describe('the Library header buttons', () => {
  const jsx = readFileSync(resolve(process.cwd(), 'src/views/Library.jsx'), 'utf8')
  it('sit in the ⋯ menu, not in a row of pills under the title', () => {
    expect(jsx).not.toContain('lib-hdr-btns')
    expect(jsx).toMatch(/className="iconbtn lib-more"/)
    for (const label of ["t('By muscle')", "t('Ladders')", "t('Community')"]) expect(jsx).toContain(label)
  })
})

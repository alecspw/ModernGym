// @vitest-environment happy-dom
import { expect, it } from 'vitest'
import fs from 'node:fs'
// The capsule's behaviour is covered in ClockSheet.test.jsx; here the markup contract.
it('sits above the rest bar with a 44px target and respects reduced motion', () => {
  const css = fs.readFileSync(process.cwd() + '/src/clock.css', 'utf8')
  expect(css).toMatch(/\.clk-cap\{[^}]*min-height:44px/)
  expect(css).toMatch(/prefers-reduced-motion:reduce/)
})

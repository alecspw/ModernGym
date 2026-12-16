// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest'
import { createRoot } from 'react-dom/client'
import { act } from 'react'

const reveal = vi.fn()
vi.mock('../lib/use-sheet-keyboard.js', () => ({ revealChip: (...a) => reveal(...a) }))
vi.mock('../lib/exercise-chips.js', () => ({
  exerciseChips: () => [{ key: 'a', n: 1, unit: [0], state: 'todo', current: true, fill: 0 }],
}))
vi.mock('../lib/exercises.ts', () => ({ exOr: () => ({}) }))
vi.mock('../lib/format.ts', () => ({ exerciseNameText: () => 'Bench' }))
vi.mock('../lib/i18n.js', () => ({ t: s => s }))
vi.mock('./Icon.jsx', () => ({ default: () => null }))

import WorkoutChips from './WorkoutChips.jsx'

describe('WorkoutChips', () => {
  it('reveals the current chip after mount', async () => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true
    const host = document.createElement('div')
    await act(async () => { createRoot(host).render(<WorkoutChips entries={[{ id: 'x' }]} cur={0} onPick={() => {}} />) })
    await new Promise(r => requestAnimationFrame(() => r()))
    expect(reveal).toHaveBeenCalledTimes(1)
    expect(reveal.mock.calls[0][1].getAttribute('aria-current')).toBe('step')
  })
})

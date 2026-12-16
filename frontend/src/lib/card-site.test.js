import { describe, expect, it, vi } from 'vitest'
vi.mock('./mobile.js', () => ({ MOBILE: false }))
vi.mock('./demo.js', () => ({ DEMO: false }))
const { cardSite } = await import('./card-draw.js')

describe('card footer site (#2087)', () => {
  it('is the own server host, and never opengym.ch', () => {
    vi.stubGlobal('location', new URL('https://gym.example.org/'))
    expect(cardSite()).toBe('gym.example.org')
    vi.stubGlobal('location', new URL('https://opengym.ch/'))
    expect(cardSite()).toBe('')
  })
})

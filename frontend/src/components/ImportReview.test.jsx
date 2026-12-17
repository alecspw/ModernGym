// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, it } from 'vitest'
import ImportReview from './ImportReview.jsx'
import { freshChoices } from './ImportChoices.jsx'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
let root, host
afterEach(() => { act(() => root.unmount()); host.remove() })

it('picks a candidate, defaults to creating your own, and offers a merge for your exercises', () => {
  host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host)
  let choices = freshChoices()
  const items = [{ key: 'zorblax', name: 'Zorblax', sets: 2, candidates: ['0043'], own: ['me1'] }]
  const menus = []
  const draw = () => act(() => root.render(<ImportReview items={items} choices={choices}
    setChoices={f => { choices = f(choices); draw() }} onMenu={o => menus.push(o)} onLibrary={() => {}} />))
  draw()
  const chips = () => [...host.querySelectorAll('.chip')]
  expect(chips().find(c => c.textContent === 'Create as my own').getAttribute('aria-pressed')).toBe('true')
  act(() => chips().find(c => c.textContent === 'Barbell Full Squat').click())
  expect(choices.picks.get('zorblax')).toEqual({ name: 'Zorblax', id: '0043' })
  expect(chips().find(c => c.textContent === 'Barbell Full Squat').getAttribute('aria-pressed')).toBe('true')
  act(() => chips().find(c => c.textContent === 'Merge into one of my exercises').click())
  expect(menus[0].items).toHaveLength(1)
})

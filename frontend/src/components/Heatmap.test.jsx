// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import Heatmap from './Heatmap.jsx'
import { isoOf } from '../lib/format.ts'
import { workoutDay } from '../lib/history.ts'

let root, host
globalThis.IS_REACT_ACT_ENVIRONMENT = true
afterEach(() => { act(() => root?.unmount()); host?.remove(); root = null; host = null })

it('changes shading and legend by metric while retaining day actions and history', () => {
  const now = new Date(), workouts = [1, 2, 3, 4].map((n, i) => {
    const d = new Date(now); d.setDate(d.getDate() - n)
    return { d: isoOf(d), start: +d, end: +d + n * 60000, vol: (4 - i) * 100 }
  })
  const S = { workouts, unit: 'kg' }, before = structuredClone(S), onDay = vi.fn(), onMetricChange = vi.fn()
  host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host)
  act(() => root.render(<Heatmap S={S} onDay={onDay} onMetricChange={onMetricChange} />))
  const first = () => [...host.querySelectorAll('.hm-c[title]')].find(e => e.title.startsWith(workouts[0].d))
  expect(first().classList.contains('l1')).toBe(true)
  act(() => [...host.querySelectorAll('button')].find(e => e.textContent === 'Volume').click())
  expect(first().classList.contains('l4')).toBe(true); expect(host.textContent).toContain('More volume')
  expect(onMetricChange).toHaveBeenCalledWith('vol')
  act(() => first().click()); expect(onDay).toHaveBeenCalledWith(workouts[0].d)
  expect(S).toEqual(before)
})

it('fills a day that only holds a logged activity (#1942)', () => {
  const d = new Date(); d.setDate(d.getDate() - 2)
  const day = isoOf(d)
  const S = { workouts: [], unit: 'kg', activities: { a1: { d: day, sport: 'run', min: 30, src: 'manual', _ts: 1 } } }
  host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host)
  act(() => root.render(<Heatmap S={S} />))
  const cell = [...host.querySelectorAll('.hm-c[title]')].find(e => e.title.startsWith(day))
  expect(cell.className).not.toContain('l0')
  expect(cell.title).toContain('Run')
})

it('uses the local session day and canonical completed volume', () => {
  const start = new Date(); start.setDate(start.getDate() - 1); start.setHours(8, 0, 0, 0)
  const day = isoOf(start)
  const workout = {
    d: 'not-a-day', start: +start, end: +start + 15 * 60000, vol: 999,
    entries: [{ sets: [
      { w: 100, r: 10, done: true, phase: 'warmup' },
      { w: 14, r: 16, done: true, sides: {
        L: { w: 14, r: 10, done: true }, R: { w: 12.5, r: 6, done: true },
      } },
    ] }],
  }
  expect(workoutDay(workout)).toBe(day)
  host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host)
  act(() => root.render(<Heatmap S={{ workouts: [workout], unit: 'lb' }} />))
  const cell = () => [...host.querySelectorAll('.hm-c[title]')].find(e => e.title.startsWith(day))
  expect(cell().title).toContain('15 min · 215 lb')
  act(() => [...host.querySelectorAll('button')].find(e => e.textContent === 'Volume').click())
  expect(cell().classList.contains('l4')).toBe(true)
})

it('keeps a valid saved day ahead of a mismatched timestamp', () => {
  const timestamp = new Date(); timestamp.setDate(timestamp.getDate() - 2)
  const savedDay = isoOf(new Date(timestamp)); timestamp.setDate(timestamp.getDate() - 1)
  expect(workoutDay({ d: savedDay, start: +timestamp })).toBe(savedDay)
})

it('leaves malformed history out of the activity map', () => {
  host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host)
  act(() => root.render(<Heatmap S={{ workouts: [{ d: 'not-a-day', start: NaN, end: NaN, vol: 100 }], unit: 'kg' }} />))
  expect(host.querySelectorAll('.hm-grid .hm-c:not(.l0)')).toHaveLength(0)
})

it('honors a saved volume preference on the next render', () => {
  host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host)
  act(() => root.render(<Heatmap S={{ workouts: [], unit: 'kg', heatmapMetric: 'vol' }} />))
  expect(host.textContent).toContain('More volume')
  expect([...host.querySelectorAll('button')].find(e => e.textContent === 'Volume').getAttribute('aria-pressed')).toBe('true')
})

const baseS = { workouts: [], unit: 'kg' }
const render = weekStart => {
  if (!host) { host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host) }
  act(() => root.render(<Heatmap S={{ ...baseS, weekStart }} onDay={() => {}} />))
}
const dayLabels = () => [...host.querySelectorAll('.hm-days span')].map(s => s.textContent)
const lastColumn = () => {
  const cols = host.querySelectorAll('.hm-grid .hm-col')
  return [...cols[cols.length - 1].querySelectorAll('.hm-c')]
}

describe('Heatmap — week start', () => {
  it('rows read Mon/Wed/Fri for a Monday-first week (default)', () => {
    render(undefined)
    expect(dayLabels()).toEqual(['Mon', '', 'Wed', '', 'Fri', '', ''])
  })

  it('shifts the same three labels down a row for a Sunday-first week', () => {
    render(0)
    expect(dayLabels()).toEqual(['', 'Mon', '', 'Wed', '', 'Fri', ''])
  })

  it('the current (rightmost) column starts on the chosen week-start day and includes today', () => {
    render(1)
    let cells = lastColumn()
    expect(new Date(cells[0].title.slice(0, 10) + 'T12:00:00').getDay()).toBe(1)
    expect(cells.map(c => c.title.slice(0, 10))).toContain(isoOf(new Date()))

    render(0)
    cells = lastColumn()
    expect(new Date(cells[0].title.slice(0, 10) + 'T12:00:00').getDay()).toBe(0)
    expect(cells.map(c => c.title.slice(0, 10))).toContain(isoOf(new Date()))
  })
})

it.each([0, 1])('retains week start %i when switching the activity metric', weekStart => {
  render(weekStart)
  const firstDay = lastColumn()[0].title.slice(0, 10)
  const labels = dayLabels()
  act(() => [...host.querySelectorAll('button')].find(e => e.textContent === 'Volume').click())
  expect(lastColumn()[0].title.slice(0, 10)).toBe(firstDay)
  expect(new Date(firstDay + 'T12:00:00').getDay()).toBe(weekStart)
  expect(dayLabels()).toEqual(labels)
  expect(host.textContent).toContain('More volume')
})

// #949: the progress-photo gallery draws photo counts per day with the same chart, no Time/Volume switch.
it('draws given counts per day, with the caller legend and no metric switch', () => {
  const now = new Date()
  const day = n => { const d = new Date(now); d.setDate(d.getDate() - n); return isoOf(d) }
  const counts = { [day(1)]: 1, [day(2)]: 4, [day(3)]: 0 }
  const onDay = vi.fn()
  host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host)
  act(() => root.render(<Heatmap S={{ workouts: [{ d: day(5), start: 1, end: 60001 }], dayNotes: {} }} counts={counts} onDay={onDay}
    legend={['Fewer', 'More']} countLabel={n => n + ' photos'} />))
  expect(host.querySelector('.seg')).toBeNull()
  expect(host.querySelector('.hm-legend').textContent).toContain('Fewer')
  const cell = d => [...host.querySelectorAll('.hm-c[title]')].find(e => e.title.startsWith(d))
  expect(cell(day(2)).title).toBe(day(2) + ' · 4 photos')
  expect(cell(day(2)).classList.contains('l4')).toBe(true)
  expect(cell(day(3)).classList.contains('l0')).toBe(true)
  expect(cell(day(5)).classList.contains('l0')).toBe(true)     // a workout is not a photo
  act(() => cell(day(1)).click()); expect(onDay).toHaveBeenCalledWith(day(1))
})

it('gives every day a grid cell with a spoken date and summary, and the legend its thresholds', () => {
  const d = new Date(); d.setDate(d.getDate() - 2)
  const day = isoOf(d)
  const S = { workouts: [{ d: day, start: +d, end: +d + 30 * 60000, vol: 500 }], unit: 'kg' }
  host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host)
  act(() => root.render(<Heatmap S={S} onDay={() => {}} />))
  expect(host.querySelector('.hm-grid').getAttribute('role')).toBe('grid')
  const cells = [...host.querySelectorAll('.hm-c[role="gridcell"]')]
  expect(cells.length).toBe(53 * 7)
  expect(cells.every(c => c.getAttribute('aria-label'))).toBe(true)
  const hit = cells.find(c => c.title.startsWith(day))
  expect(hit.getAttribute('aria-label')).toContain('1 workout')
  expect(hit.tabIndex).toBe(-1)   // one tab stop for the whole grid, on today
  expect(cells.find(c => c.getAttribute('aria-label').endsWith('No workout'))).toBeTruthy()
  expect(host.querySelector('.hm-legend').title).toMatch(/^Shades step up at /)
})

it('is one tab stop; arrows move between days, Home and End jump, Enter opens the day', () => {
  const d = new Date(); d.setDate(d.getDate() - 1)
  const day = isoOf(d)
  const S = { workouts: [{ d: day, start: +d, end: +d + 30 * 60000, vol: 500 }], unit: 'kg' }
  const onDay = vi.fn()
  host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host)
  act(() => root.render(<Heatmap S={S} onDay={onDay} />))
  const stops = () => [...host.querySelectorAll('.hm-c[role="gridcell"]')].filter(c => c.tabIndex === 0)
  expect(stops().length).toBe(1)
  expect(stops()[0].dataset.d).toBe(isoOf(new Date()))
  const key = (el, k) => act(() => { el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true })) })
  key(stops()[0], 'ArrowUp')   // a day back (rows are weekdays)
  expect(stops().length).toBe(1)
  expect(stops()[0].dataset.d).toBe(day)
  expect(document.activeElement).toBe(stops()[0])
  key(stops()[0], 'Enter'); expect(onDay).toHaveBeenCalledWith(day)
  key(stops()[0], 'ArrowLeft')   // a week back
  const w = new Date(day + 'T12:00:00'); w.setDate(w.getDate() - 7)
  expect(stops()[0].dataset.d).toBe(isoOf(w))
  key(stops()[0], 'End'); expect(stops()[0].dataset.d).toBe(isoOf(new Date()))
  key(stops()[0], 'ArrowRight'); key(stops()[0], 'ArrowDown')   // never past today
  expect(stops()[0].dataset.d).toBe(isoOf(new Date()))
  key(stops()[0], 'Home')
  expect(stops()[0].dataset.d < isoOf(new Date(Date.now() - 360 * 864e5))).toBe(true)
  key(stops()[0], 'ArrowUp'); key(stops()[0], 'ArrowLeft')   // never before the first day
  expect(stops().length).toBe(1)
})

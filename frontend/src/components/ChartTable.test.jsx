// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, it, vi } from 'vitest'
import ChartTable, { chartCsv } from './ChartTable.jsx'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
let root, host
afterEach(() => { act(() => root?.unmount()); host?.remove() })

const rows = [
  { date: '2026-01-01', value: 80, note: 'a, "b"' },
  { date: '2026-02-01', value: 81.234, lo: 79.5, hi: 83, forecast: true },
]

it('writes the rows as CSV with plain numbers, quoting and only the columns it needs', () => {
  expect(chartCsv(rows, 'kg')).toBe('Date,Value (kg),Low,High,Forecast,Note\r\n2026-01-01,80,,,,"a, ""b"""\r\n2026-02-01,81.23,79.5,83,yes,\r\n')
  expect(chartCsv([{ date: '2026-01-01', value: 3, series: 'Set 1' }])).toBe('Series,Date,Value\r\nSet 1,2026-01-01,3\r\n')
})

it('shows a labelled table and copies the CSV', async () => {
  const writeText = vi.fn().mockResolvedValue()
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
  host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host)
  act(() => root.render(<ChartTable pts={rows.map(r => ({ iso: r.date, v: r.value, note: r.note, lo: r.lo, hi: r.hi, f: r.forecast }))} unit="kg" name="Body weight" />))
  expect(host.querySelector('[role="region"]').getAttribute('aria-label')).toBe('Body weight')
  expect(host.querySelectorAll('tbody tr').length).toBe(2)
  expect(host.querySelectorAll('th[scope="col"]').length).toBe(3)
  await act(async () => { host.querySelector('button').click() })
  expect(writeText).toHaveBeenCalledWith(chartCsv(rows.map(r => ({ ...r, forecast: !!r.forecast })), 'kg'))
  expect(host.querySelector('button').textContent).toBe('Copied')
})

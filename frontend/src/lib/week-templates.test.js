import { describe, it, expect } from 'vitest'
import { templatesOf, saveTemplate, loadTemplate, renameTemplate, duplicateTemplate, deleteTemplate, isCurrent, currentTemplate } from './week-templates.js'
import { scheduleModeOf, sequenceOf } from './rotation.js'

const base = () => ({
  routines: [{ id: 'a', name: 'Push', ex: [] }, { id: 'b', name: 'Pull', ex: [] }, { id: 'c', name: 'Legs', ex: [] }],
  week: { 1: ['a'], 3: ['b'], 5: ['c'] },
  scheduleMode: 'week',
})

describe('saved schedules', () => {
  it('saves the week, and knows when the schedule is that one', () => {
    const s = base()
    const id = saveTemplate(s, '  Heavy week ')
    expect(templatesOf(s)).toHaveLength(1)
    expect(templatesOf(s)[0]).toMatchObject({ id, name: 'Heavy week', mode: 'week' })
    expect(currentTemplate(s).id).toBe(id)
    s.week = { 2: ['a'] }
    expect(currentTemplate(s)).toBeNull()
    expect(saveTemplate(s, '   ')).toBeNull()
  })

  it('loads a week back, leaving out routines deleted since', () => {
    const s = base()
    const heavy = saveTemplate(s, 'Heavy')
    s.week = { 0: ['b'] }
    saveTemplate(s, 'Light')
    s.routines = s.routines.filter(r => r.id !== 'c')
    loadTemplate(s, heavy)
    expect(s.week[1]).toEqual(['a'])
    expect(s.week[3]).toEqual(['b'])
    expect(s.week[5]).toEqual([])
    expect(s.week[0]).toEqual([])
    expect(scheduleModeOf(s)).toBe('week')
  })

  it('keeps a rotation and loads it as the loop', () => {
    const s = base()
    const ppl = saveTemplate(Object.assign(s, {}), 'x')
    deleteTemplate(s, ppl)
    s.weekTemplates = [{ id: 'r1', name: 'PPL', mode: 'rotation', week: {}, sequence: ['a', 'b', 'c'] }]
    loadTemplate(s, 'r1')
    expect(scheduleModeOf(s)).toBe('rotation')
    expect(sequenceOf(s)).toEqual(['a', 'b', 'c'])
    expect(isCurrent(s, templatesOf(s)[0])).toBe(true)
  })

  it('renames, duplicates and deletes', () => {
    const s = base()
    const id = saveTemplate(s, 'Heavy')
    renameTemplate(s, id, 'Heavy block')
    const copy = duplicateTemplate(s, id, 'Heavy block copy')
    expect(templatesOf(s).map(x => x.name)).toEqual(['Heavy block', 'Heavy block copy'])
    expect(templatesOf(s)[1].week).not.toBe(templatesOf(s)[0].week)
    deleteTemplate(s, id)
    expect(templatesOf(s).map(x => x.id)).toEqual([copy])
  })
})

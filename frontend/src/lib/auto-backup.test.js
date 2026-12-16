import { describe, it, expect } from 'vitest'
import { backupDue, backupName, pruneList, backupEvery } from './auto-backup.js'

const S = { workouts: [{}], routines: [] }
const DAY = 86400000
describe('auto-backup', () => {
  it('is weekly by default and due with no backup yet', () => {
    expect(backupEvery(S)).toBe('weekly')
    expect(backupDue(S, 1e12, null)).toBe(true)
    expect(backupDue(S, 1e12, 1e12 - 6 * DAY)).toBe(false)
    expect(backupDue(S, 1e12, 1e12 - 7 * DAY)).toBe(true)
  })
  it('follows the interval and is never due when off or empty', () => {
    expect(backupDue({ ...S, backupEvery: 'daily' }, 1e12, 1e12 - DAY)).toBe(true)
    expect(backupDue({ ...S, backupEvery: 'monthly' }, 1e12, 1e12 - 29 * DAY)).toBe(false)
    expect(backupDue({ ...S, backupEvery: 'off' }, 1e12, null)).toBe(false)
    expect(backupDue({}, 1e12, null)).toBe(false)
    expect(backupDue(S, 1e12, 1e12 + DAY)).toBe(false)
  })
  it('names by local date', () => {
    expect(backupName(new Date(2026, 0, 5))).toBe('moderngym-backup-2026-01-05.json')
  })
  it('prunes only our names beyond the newest keep', () => {
    const names = Array.from({ length: 10 }, (_, i) => `moderngym-backup-2026-01-${String(i + 1).padStart(2, '0')}.json`)
    expect(pruneList([...names, 'notes.txt'])).toEqual(['moderngym-backup-2026-01-02.json', 'moderngym-backup-2026-01-01.json'])
    expect(pruneList(names, 20)).toEqual([])
  })
  it('reads old opengym- copies beside new moderngym- ones and orders them by date, not prefix', () => {
    const names = ['opengym-backup-2026-01-03.json', 'moderngym-backup-2026-01-04.json', 'opengym-backup-2026-01-01.json', 'moderngym-backup-2026-01-02.json']
    expect(pruneList(names, 2)).toEqual(['moderngym-backup-2026-01-02.json', 'opengym-backup-2026-01-01.json'])
  })
})

describe('restore round trip', () => {
  it('a written backup reads back as the same state through the importer', async () => {
    const { readBackupFile } = await import('./backup-media.js')
    const state = { workouts: [], routines: [], autoBackup: true, backupEvery: 'daily' }
    const file = new File([JSON.stringify(state)], backupName(new Date(2026, 0, 5)), { type: 'application/json' })
    const read = await readBackupFile(file)
    expect(read.state).toEqual(state)
    expect(read.files).toEqual([])
  })
})

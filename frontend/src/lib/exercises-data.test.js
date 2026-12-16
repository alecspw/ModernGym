import { describe, it, expect } from 'vitest'
import { EXDB } from './exercises-data.js'

describe('EXDB expansion', () => {
  it('restores mg/img/gif on every row, and keeps optional fields as written', () => {
    const e = EXDB.find(r => r.id === '0001')
    expect(e).toMatchObject({ id: '0001', n: '3/4 sit-up', bp: 'waist', mg: 'hip flexors', img: '0001.webp', gif: '0001.mp4' })
    for (const r of EXDB) {
      expect(r.mg).toBe(r.sm[0] || '')
      expect(r.img).toBe(r.id + '.webp')
      expect(r.gif).toBe(r.id + '.mp4')
    }
    expect(EXDB.some(r => r.hd === 1)).toBe(true)
    expect(EXDB.some(r => r.fv || r.mv)).toBe(true)
  })
})

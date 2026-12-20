import { describe, expect, it } from 'vitest'
import { parseWhen, dateOrderOf, parseWorkoutCSV } from './import-csv.js'

// #2188: a spreadsheet export with dd/mm/yy dates came through as "Nothing to import".
describe('numeric dates with short years and either order', () => {
  it('reads dd/mm/yy and dd/mm/yyyy, day first when nothing says otherwise', () => {
    expect(parseWhen('07/03/24')).toMatchObject({ d: '2024-03-07' })
    expect(parseWhen('25/12/23')).toMatchObject({ d: '2023-12-25' })
    expect(parseWhen('25.12.2023')).toMatchObject({ d: '2023-12-25' })
    expect(parseWhen('25-12-23 18:30')).toMatchObject({ d: '2023-12-25', t: expect.any(Number) })
    expect(parseWhen('31/02/24')).toBeNull()
  })

  it('takes a two-digit year in the future as last century', () => {
    expect(parseWhen('01/01/99')).toMatchObject({ d: '1999-01-01' })
  })

  it('reads month first only when the file says so', () => {
    expect(parseWhen('03/04/24', 'mdy')).toMatchObject({ d: '2024-03-04' })
    expect(parseWhen('03/04/24', 'dmy')).toMatchObject({ d: '2024-04-03' })
    expect(parseWhen('03/25/24', 'dmy')).toMatchObject({ d: '2024-03-25' })
  })

  it('works out the order from the whole file', () => {
    expect(dateOrderOf(['03/04/24', '03/25/24'])).toBe('mdy')
    expect(dateOrderOf(['03/04/24', '25/03/24'])).toBe('dmy')
    expect(dateOrderOf(['03/04/24'])).toBe('dmy')
    expect(dateOrderOf(['2024-03-04', ''])).toBe('dmy')
  })

  it('imports a dd/mm/yy file, and a mm/dd/yy one by its unambiguous rows', () => {
    const head = 'Date,Exercise,Weight,Reps'
    const dmy = parseWorkoutCSV([head, '03/04/24,Bench Press,60,5', '20/04/24,Bench Press,62.5,5'].join('\n'), { unit: 'kg' })
    expect(dmy.workouts.map(w => w.d)).toEqual(['2024-04-03', '2024-04-20'])
    const mdy = parseWorkoutCSV([head, '03/04/24,Bench Press,60,5', '04/20/24,Bench Press,62.5,5'].join('\n'), { unit: 'kg' })
    expect(mdy.workouts.map(w => w.d)).toEqual(['2024-03-04', '2024-04-20'])
  })
})

import { describe, expect, it } from 'vitest'
import { parseWorkoutCSV, mergeImport } from './import-csv.js'

// Synthetic rows in Lyfta's export shape: one row per set, Duration is the whole workout,
// Time the set's own clock time, Date the local start (no zone).
const H = 'Title,Date,Duration,Exercise,Superset id,Weight,Reps,Distance,Time,Set Type'
const LYFTA = [
  H,
  'Push day,2026-03-02 06:04:47,00:40:24,Dumbbell Bench Press,,22.500,8,,,WARMUP_SET',
  'Push day,2026-03-02 06:04:47,00:40:24,Dumbbell Bench Press,,25.000,8,,,TOP_SET',
  'Push day,2026-03-02 06:04:47,00:40:24,Dumbbell Bench Press,,25.000,6,,,FAILURE_SET',
  'Push day,2026-03-02 06:04:47,00:40:24,Dumbbell Bench Press,,20.000,10,,,DROP_SET',
  'Push day,2026-03-02 06:04:47,00:40:24,Pull-up,,0.000,9,,,NORMAL_SET',
  'Push day,2026-03-02 06:04:47,00:40:24,Front Plank,,,,,00:01:15,NORMAL_SET',
  'Push day,2026-03-02 06:04:47,00:40:24,Walking on Incline Treadmill,,,,3,31:00,NORMAL_SET',
  'Push day,2026-03-02 06:04:47,00:40:24,Triceps Pushdown,1,30.000,12,,,NORMAL_SET',
  'Push day,2026-03-02 06:04:47,00:40:24,Lever Lateral Raise,1,10.000,12,,,NORMAL_SET',
].join('\n')

describe('a Lyfta export', () => {
  const parsed = parseWorkoutCSV(LYFTA, { unit: 'kg' })
  const [w] = parsed.workouts
  const sets = n => w.entries[n].sets

  it('is detected by its header and read as one workout', () => {
    expect(parsed.source).toBe('Lyfta')
    expect(parsed.workouts).toHaveLength(1)
    expect(w.name).toBe('Push day')
  })

  it('keeps the local start and ends at start + Duration', () => {
    const d = new Date(w.start)
    expect([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes()]).toEqual([2026, 2, 2, 6, 4])
    expect((w.end - w.start) / 60000).toBeCloseTo(40.4, 0)
  })

  it('maps set types: warm-up, normal/top, failure, and a drop folded into its set', () => {
    const bench = sets(0)
    expect(bench).toHaveLength(3)
    expect(bench[0]).toMatchObject({ w: 22.5, r: 8, phase: 'warmup' })
    expect(bench[1]).toMatchObject({ w: 25, r: 8 })
    expect(bench[1].failure).toBeUndefined()
    expect(bench[2]).toMatchObject({ w: 25, r: 6, failure: true, type: 'dropset', drops: [{ w: 20, r: 10 }] })
  })

  it('reads a zero weight as bodyweight, a plank as seconds, a walk as cardio in km', () => {
    expect(sets(1)).toEqual([{ w: 0, r: 9, done: true }])
    expect(sets(2)).toEqual([{ sec: 75, w: 0, done: true }])
    expect(sets(3)[0]).toMatchObject({ min: 31, speed: 5.8 })
  })

  it('groups rows sharing a Superset id', () => {
    expect(w.entries[4].sg).toBeTruthy()
    expect(w.entries[4].sg).toBe(w.entries[5].sg)
    expect(w.entries[0].sg).toBeFalsy()
  })

  it('does not import twice', () => {
    const S = { workouts: [], customEx: [], exWeights: {} }
    mergeImport(S, parseWorkoutCSV(LYFTA, { unit: 'kg' }))
    const again = mergeImport(S, parseWorkoutCSV(LYFTA, { unit: 'kg' }))
    expect(S.workouts).toHaveLength(1)
    expect(again.added ?? 0).toBe(0)
  })

  it('skips a hostile row without losing the rest', () => {
    const bad = [H,
      'X,not a date,00:10:00,Bench Press,,50,5,,,NORMAL_SET',
      'X,2026-03-03 07:00:00,00:10:00,,,50,5,,,NORMAL_SET',
      'X,2026-03-03 07:00:00,00:10:00,Bench Press,,-50,5,,,NORMAL_SET',
      'X,2026-03-03 07:00:00,00:10:00,Bench Press,,99999,5,,,NORMAL_SET',
      'X,2026-03-03 07:00:00,00:10:00,Bench Press,,50,5,,,NORMAL_SET'].join('\n')
    const p = parseWorkoutCSV(bad, { unit: 'kg' })
    expect(p.skipped).toBe(4)
    expect(p.workouts[0].entries[0].sets).toHaveLength(1)
  })
})

describe('Lyfta names without equipment', () => {
  it.each([
    ['Cable One Arm Biceps Curl', '2656'],
    ['One Arm Bent-over Row', '0292'],
    ['Seated Lateral Raise', '0396'],
    ['Straight Back Seated Row', '0239'],
  ])('%s resolves to the catalogue entry %s', (name, id) => {
    const csv = [H, `Pull day,2026-03-04 07:00:00,00:30:00,${name},,20.000,10,,,NORMAL_SET`].join('\n')
    const [w] = parseWorkoutCSV(csv, { unit: 'kg' }).workouts
    expect(w.entries[0].id).toBe(id)
  })
})

describe('a Lyfta export recorded in lb', () => {
  const rows = [H, 'Leg day,2026-03-04 07:00:00,00:30:00,Barbell Squat,,225.000,5,,,NORMAL_SET'].join('\n')
  it('is taken as the profile unit when nothing says otherwise', () => {
    const p = parseWorkoutCSV(rows, { unit: 'kg' })
    expect(p.workouts[0].entries[0].sets[0].w).toBe(225)
    expect(p.fileUnit).toBe('')
  })
  it('converts to the profile unit once the file is said to be in lb', () => {
    const kg = parseWorkoutCSV(rows, { unit: 'kg', srcUnit: 'lb' })
    expect(kg.fileUnit).toBe('lb')
    expect(kg.converted).toBe(true)
    expect(kg.workouts[0].entries[0].sets[0].w).toBeCloseTo(102.06, 2)
    expect(parseWorkoutCSV(rows, { unit: 'lb', srcUnit: 'lb' }).workouts[0].entries[0].sets[0].w).toBe(225)
  })
  it('converts a kg file to lb the same way, and any file reads in the unit picked on the review', () => {
    expect(parseWorkoutCSV(rows, { unit: 'lb', srcUnit: 'kg' }).workouts[0].entries[0].sets[0].w).toBeCloseTo(496.04, 2)
    const strong = 'Date,Workout Name,Exercise Name,Set Order,Weight,Reps\n2026-03-04 07:00:00,Leg,Squat (Barbell),1,225,5'
    expect(parseWorkoutCSV(strong, { unit: 'kg', srcUnit: 'lb' }).workouts[0].entries[0].sets[0].w).toBeCloseTo(102.06, 2)
    expect(parseWorkoutCSV(strong, { unit: 'kg' }).workouts[0].entries[0].sets[0].w).toBe(225)
  })
})

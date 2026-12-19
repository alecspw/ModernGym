// A small line drawing for a piece of equipment, beside its name on the filter chips (#2143), so kit
// whose name you don't know can be told apart at a glance. 24 px grid, stroke only, currentColor.
// Values without a drawing get none; the name alone stays as before.

const BAR = 'M2 12h20'
const SHAPES = {
  barbell: [BAR, 'M5 7v10', 'M8 8v8', 'M19 7v10', 'M16 8v8'],
  'olympic barbell': [BAR, 'M4 6v12', 'M7 6v12', 'M20 6v12', 'M17 6v12'],
  'ez barbell': ['M2 12h4l2-2 2 4 2-4 2 4 2-2h6', 'M4 8v8', 'M20 8v8'],
  'trap bar': ['M7 8h10l3 4-3 4H7l-3-4z', 'M2 12h2', 'M20 12h2', 'M10 10v4', 'M14 10v4'],
  dumbbell: ['M7 12h10', 'M4 9v6', 'M7 7v10', 'M17 7v10', 'M20 9v6'],
  kettlebell: ['M9 8a3 3 0 0 1 6 0', 'M8.5 8h7', 'M12 9a6 6 0 1 1 0 12a6 6 0 1 1 0-12z'],
  cable: ['M5 3v18', 'M5 4h9', 'M14 4v10', 'M11 14h6', 'M14 14v3', 'M3 21h4'],
  rope: ['M12 3v6', 'M12 9c-2 3-3 6-4 11', 'M12 9c2 3 3 6 4 11', 'M7 20h2', 'M15 20h2'],
  band: ['M4 12c0-4 4-6 8-6s8 2 8 6-4 6-8 6-8-2-8-6z', 'M7 12c0-2 2-3 5-3s5 1 5 3-2 3-5 3-5-1-5-3z'],
  'resistance band': ['M3 6h3', 'M3 18h3', 'M18 6h3', 'M18 18h3', 'M6 6c4 3 8 3 12 0', 'M6 18c4-3 8-3 12 0'],
  'body weight': ['M12 6a2 2 0 1 0 0-4a2 2 0 1 0 0 4z', 'M12 7v7', 'M6 10l6-2 6 2', 'M12 14l-4 7', 'M12 14l4 7'],
  weighted: ['M12 5a2 2 0 1 0 0-4a2 2 0 1 0 0 4z', 'M12 6v6', 'M7 9h10', 'M12 12l-3 7', 'M12 12l3 7', 'M8 13h8v4H8z'],
  assisted: ['M12 5a2 2 0 1 0 0-4a2 2 0 1 0 0 4z', 'M12 6v8', 'M12 14l-3 5', 'M12 14l3 5', 'M7 21h10', 'M12 19v2'],
  'leverage machine': ['M4 21V5', 'M4 5h6', 'M10 5l8 9', 'M16 12l4 0', 'M4 15h6v6', 'M2 21h10'],
  'smith machine': ['M5 3v18', 'M19 3v18', 'M3 11h18', 'M7 9v4', 'M17 9v4', 'M3 21h4', 'M17 21h4'],
  'sled machine': ['M3 20l14-14', 'M15 4l4 4', 'M6 21h12', 'M9 13l4 4'],
  'weight plate': ['M12 3a9 9 0 1 1 0 18a9 9 0 1 1 0-18z', 'M12 10a2 2 0 1 1 0 4a2 2 0 1 1 0-4z'],
  'medicine ball': ['M12 3a9 9 0 1 1 0 18a9 9 0 1 1 0-18z', 'M3 12h18', 'M12 3c-3 3-3 15 0 18', 'M12 3c3 3 3 15 0 18'],
  'stability ball': ['M12 2a9 9 0 1 1 0 18a9 9 0 1 1 0-18z', 'M5 7c4 2 10 2 14 0', 'M8 22h8'],
  'bosu ball': ['M3 16a9 9 0 0 1 18 0z', 'M3 18h18'],
  'wheel roller': ['M12 7a5 5 0 1 1 0 10a5 5 0 1 1 0-10z', 'M3 12h4', 'M17 12h4'],
  roller: ['M4 8h16v8H4z', 'M8 8v8', 'M12 8v8', 'M16 8v8'],
  'massage ball': ['M12 6a6 6 0 1 1 0 12a6 6 0 1 1 0-12z', 'M9 10h.01', 'M14 9h.01', 'M12 13h.01', 'M15 14h.01', 'M9 15h.01'],
  'suspension trainer': ['M12 2v4', 'M12 6l-5 12', 'M12 6l5 12', 'M5 18h4', 'M15 18h4'],
  landmine: ['M3 20h4', 'M5 20l14-12', 'M17 6v5', 'M20 7v5'],
  sandbag: ['M5 9h14l1 10H4z', 'M9 9V7a3 3 0 0 1 6 0v2'],
  hammer: ['M6 4h8v5H6z', 'M10 9v12'],
  tire: ['M12 3a9 9 0 1 1 0 18a9 9 0 1 1 0-18z', 'M12 8a4 4 0 1 1 0 8a4 4 0 1 1 0-8z'],
  'stationary bike': ['M7 15a3 3 0 1 1 0 6', 'M5 21h14', 'M9 18l3-9h4', 'M11 9h-3', 'M16 9l1 9'],
  'elliptical machine': ['M4 20h16', 'M7 20l3-6h4l3 6', 'M10 14l2-10', 'M12 4h3'],
  'stepmill machine': ['M3 20h4v-4h4v-4h4V8h4v12z'],
  'upper body ergometer': ['M8 21h8', 'M12 21V11', 'M12 11a3 3 0 1 1 0-6a3 3 0 1 1 0 6z', 'M9 8H6', 'M15 8h3'],
  'skierg machine': ['M8 3h8v4H8z', 'M10 7l-3 12', 'M14 7l3 12', 'M5 21h14'],
  clubbell: ['M11 21h2', 'M12 21v-8', 'M12 13c-3-2-3-9 0-11c3 2 3 9 0 11z'],
  macebell: ['M12 21V9', 'M12 3a3 3 0 1 1 0 6a3 3 0 1 1 0-6z'],
  bench: ['M3 11h18', 'M6 11v7', 'M18 11v7', 'M3 14h18'],
  'adjustable bench': ['M3 15h9l7-7', 'M6 15v5', 'M14 13v7', 'M3 20h14'],
  'pull-up bar': ['M2 5h20', 'M5 5v4', 'M19 5v4', 'M9 5v3', 'M15 5v3'],
}

export const hasEquipIcon = eq => Object.prototype.hasOwnProperty.call(SHAPES, eq)

export default function EquipIcon({ eq, size = 16 }) {
  const d = SHAPES[eq]
  if (!d) return null
  return (
    <svg className="eqi" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      {d.map((p, i) => <path key={i} d={p} />)}
    </svg>
  )
}

// Fallback list used while index.json (from the classifier) is absent.
export const DEMO = [
  { id: '0025', name: 'barbell bench press', equipment: 'barbell', target: 'pectorals', secondaryMuscles: ['triceps', 'front delts'], pattern: 'bench_press', params: { equipment: 'barbell', position: 'lying', incline: 'flat' } },
  { id: '5516', name: 'lever hack squat', equipment: 'leverage machine', target: 'quads', secondaryMuscles: ['glutes', 'hamstrings', 'adductors'], pattern: 'squat', params: { equipment: 'leverage machine', position: 'standing' } },
  { id: '0292', name: 'dumbbell one arm bent-over row', equipment: 'dumbbell', target: 'upper back', secondaryMuscles: ['biceps', 'forearms'], pattern: 'bent_over_row', params: { equipment: 'dumbbell', position: 'standing', unilateral: true } },
  { id: '0294', name: 'dumbbell biceps curl', equipment: 'dumbbell', target: 'biceps', secondaryMuscles: ['forearms'], pattern: 'biceps_curl', params: { equipment: 'dumbbell', position: 'standing' } },
  { id: '0770', name: 'smith squat', equipment: 'smith machine', target: 'quads', secondaryMuscles: ['glutes', 'hamstrings', 'calves'], pattern: 'squat', params: { equipment: 'smith machine', position: 'standing' } },
  { id: 'demo-dl', name: 'barbell deadlift', equipment: 'barbell', target: 'glutes', secondaryMuscles: ['hamstrings', 'lower back'], pattern: 'deadlift', params: { equipment: 'barbell' } },
  { id: 'demo-pu', name: 'pull-up', equipment: 'body weight', target: 'lats', secondaryMuscles: ['biceps', 'forearms'], pattern: 'pull_up', params: { equipment: 'body weight', position: 'hanging' } },
  { id: 'demo-ohp', name: 'dumbbell shoulder press', equipment: 'dumbbell', target: 'front delts', secondaryMuscles: ['triceps', 'side delts'], pattern: 'overhead_press', params: { equipment: 'dumbbell', position: 'seated' } },
  { id: 'demo-pl', name: 'push-up', equipment: 'body weight', target: 'pectorals', secondaryMuscles: ['triceps', 'core'], pattern: 'push_up', params: { equipment: 'body weight', position: 'prone' } },
  { id: 'demo-cr', name: 'crunch', equipment: 'body weight', target: 'abs', secondaryMuscles: ['obliques'], pattern: 'crunch', params: { equipment: 'body weight', position: 'lying' } },
  { id: 'demo-lp', name: 'leg press', equipment: 'sled machine', target: 'quads', secondaryMuscles: ['glutes'], pattern: 'leg_press', params: { equipment: 'sled machine', position: 'seated' } },
];

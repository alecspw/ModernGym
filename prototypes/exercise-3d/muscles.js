// Catalogue muscle name -> mannequin region keys (see REG in rig.js). [] = known but not drawn.
const S = {
  pectorals: ['pectorals'], pecs: ['pectorals'], chest: ['pectorals'], 'upper chest': ['pectorals'], 'lower chest': ['pectorals'],
  'front delts': ['frontDelts'], 'anterior deltoid': ['frontDelts'], 'anterior deltoids': ['frontDelts'],
  'side delts': ['sideDelts'], 'lateral deltoid': ['sideDelts'], 'lateral deltoids': ['sideDelts'],
  'rear delts': ['rearDelts'], 'posterior deltoid': ['rearDelts'], 'posterior deltoids': ['rearDelts'],
  delts: ['frontDelts', 'sideDelts', 'rearDelts'], deltoids: ['frontDelts', 'sideDelts', 'rearDelts'],
  shoulders: ['frontDelts', 'sideDelts', 'rearDelts'], 'rotator cuff': ['rearDelts'],
  biceps: ['biceps'], brachialis: ['biceps'],
  triceps: ['triceps'],
  forearms: ['forearms'], 'grip muscles': ['forearms'], 'wrist flexors': ['forearms'], 'wrist extensors': ['forearms'], wrists: ['forearms'],
  hands: ['hands'],
  lats: ['lats'], 'latissimus dorsi': ['lats'], back: ['lats', 'rhomboids', 'lowerBack'],
  'upper back': ['trapezius', 'rhomboids', 'rearDelts'],
  trapezius: ['trapezius'], traps: ['trapezius'],
  rhomboids: ['rhomboids'], 'serratus anterior': ['serratus'],
  'lower back': ['lowerBack'], 'spinal erectors': ['lowerBack'], spine: ['lowerBack'],
  core: ['abs', 'obliques'], abs: ['abs'], abdominals: ['abs'], 'lower abs': ['abs'],
  obliques: ['obliques'],
  glutes: ['glutes'], 'hip flexors': ['hipFlexors'],
  quads: ['quads'], quadriceps: ['quads'],
  hamstrings: ['hamstrings'],
  adductors: ['adductors'], 'inner thighs': ['adductors'], groin: ['adductors'], abductors: ['abductors'],
  calves: ['calves'], soleus: ['calves'], shins: ['shins'],
  feet: ['feet'], ankles: ['feet'], 'ankle stabilizers': ['feet'],
  neck: ['neck'], 'levator scapulae': ['neck', 'trapezius'], sternocleidomastoid: ['neck'],
  'cardiovascular system': [],
};

const warned = new Set();
// Returns region keys, or null (and warns once) when the name is unmapped.
export function mapMuscle(name) {
  const k = String(name).toLowerCase().replace(/[_-]/g, ' ').replace(/\s+/g, ' ').trim();
  const r = S[k];
  if (!r && !warned.has(k)) { warned.add(k); console.warn('[muscles] unmapped muscle name:', name); }
  return r || null;
}

// target (strong) wins over secondary (light) when regions overlap.
export function buildHighlight(target, secondary) {
  const hl = {};
  for (const n of secondary || []) (mapMuscle(n) || []).forEach((r) => { hl[r] = 'secondary'; });
  for (const n of [].concat(target || [])) (mapMuscle(n) || []).forEach((r) => { hl[r] = 'target'; });
  return hl;
}

// The Coach's face: the exercise figure's toon mannequin (lib/figure3d/rig.js COL), head and
// shoulders in its greys with the dark outline, on the accent green. Flat SVG, so the chat header
// needs no 3D at all. Decorative: the header's "Coach" title names it.
export default function CoachMascot() {
  return <svg className="coach-mascot" viewBox="0 0 40 40" aria-hidden="true">
    <path d="M7 41c0-8 5.6-12.4 13-12.4S33 33 33 41z" fill="#8e9197" stroke="#1b1d22" strokeWidth="1.6" />
    <rect x="17.2" y="22" width="5.6" height="7" rx="2.4" fill="#8e9197" stroke="#1b1d22" strokeWidth="1.6" />
    <ellipse cx="20" cy="15.4" rx="7.4" ry="8.2" fill="#8e9197" stroke="#1b1d22" strokeWidth="1.6" />
    <ellipse cx="17.4" cy="12.2" rx="2.6" ry="1.8" fill="#adb0b7" opacity=".7" />
  </svg>
}

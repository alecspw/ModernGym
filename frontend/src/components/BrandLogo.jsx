// The ModernGym logo: the dumbbell (five rounded rects on the tile's 64 grid, the same shapes as
// frontend/resources/icon.svg, which draws every app icon), the tile that holds it, and the lockup.
// Brand colours, not the accent: the accent is the user's, the logo is not. Never mirrored in RTL.

const BELL = [[9, 24, 6, 16, 2.5], [16, 18, 8, 28, 3], [24, 29, 16, 6, 2], [40, 18, 8, 28, 3], [49, 24, 6, 16, 2.5]]
const bell = BELL.map(([x, y, width, height, rx]) => <rect key={x} x={x} y={y} width={width} height={height} rx={rx} />)

/** The dumbbell alone, `height` px high (width follows, 46:28), in one colour (brand green unless
 * `color` says otherwise). */
export function BrandMark({ height = 24, color = '#a3e635', className, style }) {
  return (
    <svg className={className} viewBox="9 18 46 28" width={height * 46 / 28} height={height}
      fill={color} aria-hidden="true" focusable="false" style={{ flex: 'none', ...style }}>
      {bell}
    </svg>
  )
}

// The tile: a rounded square in brand green, lit from the top, holding a bold dumbbell. Used by the
// lockup on the welcome and setup screens. Ids are fixed: only one lockup is on screen at a time.
export function BrandTile({ size = 40, className = '' }) {
  return (
    <svg className={('brand-tile ' + className).trim()} viewBox="0 0 64 64" width={size} height={size} aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="bt-g" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#d9f99d" />
          <stop offset=".45" stopColor="#a3e635" />
          <stop offset="1" stopColor="#65a30d" />
        </linearGradient>
        <linearGradient id="bt-s" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity=".55" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="15" fill="url(#bt-g)" />
      <path d="M15 1h34a14 14 0 0 1 14 14v6H1v-6A14 14 0 0 1 15 1z" fill="url(#bt-s)" opacity=".5" />
      <g fill="#10160a">{bell}</g>
      <rect x=".5" y=".5" width="63" height="63" rx="14.5" fill="none" stroke="#fff" strokeOpacity=".18" />
    </svg>
  )
}

/**
 * The lockup at `size` px type: the tile, then "modern" plus "Gym" in brand green. "modern"
 * follows the theme (index.css .brand-lockup).
 */
export default function BrandLogo({ size = 34, as: Tag = 'span', className = '', style }) {
  return (
    <Tag className={('brand-lockup ' + className).trim()} dir="ltr" style={{ fontSize: size, ...style }}>
      <BrandTile className="brand-lockup-tile" />
      <span className="brand-lockup-open">modern</span><span className="brand-lockup-gym">Gym</span>
    </Tag>
  )
}

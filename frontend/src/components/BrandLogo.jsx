// The openGym logo, as in assets/logo: the mark (five plain rectangles on a 352×174 grid, square
// corners, brand green) and the lockup (mark, then "open" plus "Gym" in brand green). Brand colours,
// not the accent: the accent is the user's, the logo is not. Never mirrored in RTL.

const RECTS = [[80, 242, 352, 28], [80, 199, 36, 114], [131, 169, 47, 174], [334, 169, 47, 174], [396, 199, 36, 114]]

/** The mark alone, `height` px high (width follows, 352:174). `color` only for a one-colour use. */
export function BrandMark({ height = 24, color = '#a3e635', className, style }) {
  return (
    <svg className={className} viewBox="80 169 352 174" width={height * 352 / 174} height={height}
      fill={color} aria-hidden="true" focusable="false" style={{ flex: 'none', ...style }}>
      {RECTS.map(([x, y, w, h]) => <rect key={x + '-' + y} x={x} y={y} width={w} height={h} />)}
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
      <g fill="#10160a">
        <rect x="9" y="24" width="6" height="16" rx="2.5" />
        <rect x="16" y="18" width="8" height="28" rx="3" />
        <rect x="24" y="29" width="16" height="6" rx="2" />
        <rect x="40" y="18" width="8" height="28" rx="3" />
        <rect x="49" y="24" width="6" height="16" rx="2.5" />
      </g>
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

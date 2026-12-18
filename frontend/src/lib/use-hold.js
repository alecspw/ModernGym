// Press and hold (about half a second) without moving: `fn` runs once, and the click the release
// would send is swallowed. A move past a few pixels is a scroll or a swipe and lets it go.
import { useRef } from 'react'

export const HOLD_MS = 450
const SLOP = 8

export function useHold(fn) {
  const st = useRef(null)
  const fnRef = useRef(fn)
  fnRef.current = fn
  const clear = () => { if (st.current) clearTimeout(st.current.timer); st.current = null }
  if (!fn) return {}
  return {
    onPointerDown: e => {
      if (e.button != null && e.button !== 0) return
      clear()
      const s = { x: e.clientX, y: e.clientY, fired: false }
      s.timer = setTimeout(() => { s.fired = true; fnRef.current?.() }, HOLD_MS)
      st.current = s
    },
    onPointerMove: e => {
      const s = st.current
      if (s && !s.fired && Math.hypot(e.clientX - s.x, e.clientY - s.y) > SLOP) clear()
    },
    onPointerUp: () => { if (st.current && !st.current.fired) clear() },
    onPointerCancel: clear,
    onClickCapture: e => { if (st.current?.fired) { e.preventDefault(); e.stopPropagation(); st.current = null } },
    onContextMenu: e => { if (st.current) e.preventDefault() },
  }
}

// A number that counts to its new value instead of jumping (volume, sets): an ease-out over
// about half a second from the value it showed before. Shows the value at once under Reduce
// Motion, in tests, and on the first paint when `from` is not given.
import { useEffect, useRef, useState } from 'react'

const still = () => import.meta.env?.MODE === 'test'
  || (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)

export function useCountUp(value, { ms = 550, from } = {}) {
  const target = Number(value) || 0
  const [shown, setShown] = useState(from != null && !still() ? Number(from) : target)
  const cur = useRef(shown)
  useEffect(() => {
    if (still() || typeof requestAnimationFrame !== 'function') { cur.current = target; setShown(target); return }
    const a = cur.current, t0 = performance.now()
    if (a === target) return
    let raf
    const step = now => {
      const k = Math.min(1, (now - t0) / ms), e = 1 - (1 - k) ** 3
      cur.current = a + (target - a) * e
      setShown(cur.current)
      if (k < 1) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [target, ms])
  return shown
}

/** `fmt` turns the number shown into text; whole numbers are rounded while it moves. */
export default function CountUp({ value, fmt = String, from, ms }) {
  const n = useCountUp(value, { from, ms })
  const target = Number(value) || 0
  return <>{fmt(n === target ? target : Number.isInteger(target) ? Math.round(n) : Math.round(n * 10) / 10)}</>
}

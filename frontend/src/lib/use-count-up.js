import { useLayoutEffect, useRef } from 'react'

/** Counts the text of `ref` up to `value` once per value. React still renders the final string, so tests and screen readers read the real number. */
export function useCountUp(ref, value, format, ms = 600) {
  const done = useRef(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el || !Number.isFinite(value) || done.current === value) return
    done.current = value
    if (import.meta.env.MODE === 'test' || (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches)) return
    const final = format(value)
    el.textContent = format(0)
    let id, t0
    const tick = now => {
      t0 ??= now
      const p = Math.min(1, (now - t0) / ms)
      el.textContent = p < 1 ? format(value * (1 - (1 - p) ** 3)) : final
      if (p < 1) id = requestAnimationFrame(tick)
    }
    id = requestAnimationFrame(tick)
    return () => { cancelAnimationFrame(id); el.textContent = final }
  }, [ref, value, format, ms])
}

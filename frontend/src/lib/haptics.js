// Tap haptics (feature queue 000.d). Alerts stay in lib/sound.js (vibrate, alertBuzz).
import { MOBILE } from './mobile.js'
let on = true
export function setHaptics(v) { on = v !== false }
const WEB = { selection: 5, light: 8, medium: 16, success: [12, 60, 18], warning: [24, 60, 24] }
let plugin = null // a promise of the module, loaded once, app only
let nativeFn = null // test seam
export function _setNative(fn) { nativeFn = fn }
const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
export const hapticsSupported = () => MOBILE || (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function')
let lastAt = -1e9 // when the last haptic fired, so the tap layer below never doubles a handler's own
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now())

// Every tap answers with a tick: one delegated listener on the document, in the bubble phase, so a
// control's own haptic('medium' | 'success') in its onClick fires first and this one stands down.
const TAP = 'button,[role="button"],[role="tab"],[role="radio"],[role="checkbox"],[role="menuitem"],a[href],.tap,.lrow.tap,.chip,summary'
export function tapKind(el) {
  if (el.matches('.chk,.btn.primary,.start')) return 'medium'
  if (el.matches('[role="tab"],[role="radio"],.seg button,.chip,.wchip')) return 'selection'
  return 'light'
}
export function installTapHaptics(root = typeof document !== 'undefined' ? document : null) {
  if (!root) return () => {}
  const onClick = e => {
    const el = e.target?.closest?.(TAP)
    if (!el || el.disabled || el.getAttribute('aria-disabled') === 'true') return
    if (el.closest('.sw')) return // a switch buzzes itself (ui.jsx)
    if (now() - lastAt < 80) return
    haptic(tapKind(el))
  }
  root.addEventListener('click', onClick)
  return () => root.removeEventListener('click', onClick)
}

export function haptic(kind = 'light') {
  if (!on || reduced()) return
  lastAt = now()
  if (nativeFn) return void nativeFn(kind)
  if (MOBILE) {
    plugin ||= import('@capacitor/haptics').catch(() => null)
    plugin.then(m => {
      if (!m) return
      const { Haptics, ImpactStyle, NotificationType } = m
      // A choice changing (a tab, a segment, a chip): the iPhone's selection tick, the lightest one.
      if (kind === 'selection') return Haptics.selectionChanged().catch(() => Haptics.impact({ style: ImpactStyle.Light }))
      if (kind === 'success' || kind === 'warning') return Haptics.notification({ type: kind === 'success' ? NotificationType.Success : NotificationType.Warning })
      return Haptics.impact({ style: kind === 'medium' ? ImpactStyle.Medium : ImpactStyle.Light })
    }).catch(() => {})
    return
  }
  try { navigator.vibrate && navigator.vibrate(WEB[kind] ?? WEB.light) } catch { /* no buzzer */ }
}

// A record or a medal: felt in a pocket. Not a motion, so Reduce Motion does not mute it; the
// app's own haptics switch still does. The success tap, then two firm pulses on the phones.
export function celebrate() {
  if (!on) return
  lastAt = now()
  if (nativeFn) return void nativeFn('celebrate')
  if (MOBILE) {
    plugin ||= import('@capacitor/haptics').catch(() => null)
    plugin.then(m => {
      if (!m) return
      const { Haptics, ImpactStyle, NotificationType } = m
      Haptics.notification({ type: NotificationType.Success }).catch(() => {})
      setTimeout(() => Haptics.impact({ style: ImpactStyle.Heavy }).catch(() => {}), 180)
      setTimeout(() => Haptics.impact({ style: ImpactStyle.Heavy }).catch(() => {}), 330)
    }).catch(() => {})
    return
  }
  try { navigator.vibrate && navigator.vibrate(WEB.success) } catch { /* no buzzer */ }
}

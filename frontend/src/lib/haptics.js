// Tap haptics (feature queue 000.d). Alerts stay in lib/sound.js (vibrate, alertBuzz).
import { MOBILE } from './mobile.js'
let on = true
export function setHaptics(v) { on = v !== false }
const WEB = { light: 8, medium: 16, success: [12, 60, 18], warning: [24, 60, 24] }
let plugin = null // a promise of the module, loaded once, app only
let nativeFn = null // test seam
export function _setNative(fn) { nativeFn = fn }
const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
export const hapticsSupported = () => MOBILE || (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function')
export function haptic(kind = 'light') {
  if (!on || reduced()) return
  if (nativeFn) return void nativeFn(kind)
  if (MOBILE) {
    plugin ||= import('@capacitor/haptics').catch(() => null)
    plugin.then(m => {
      if (!m) return
      const { Haptics, ImpactStyle, NotificationType } = m
      if (kind === 'success' || kind === 'warning') return Haptics.notification({ type: kind === 'success' ? NotificationType.Success : NotificationType.Warning })
      return Haptics.impact({ style: kind === 'medium' ? ImpactStyle.Medium : ImpactStyle.Light })
    }).catch(() => {})
    return
  }
  try { navigator.vibrate && navigator.vibrate(WEB[kind] ?? WEB.light) } catch { /* no buzzer */ }
}

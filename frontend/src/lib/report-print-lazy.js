// report-print.js stays out of the startup bundle. Printing needs the tap's user activation (the web
// path prints from a hidden iframe, print-doc.js printInFrame, which browsers can refuse once the
// gesture has gone stale), so sheets call warmPrint() on mount: by the time of the tap the module is
// here and withPrint() runs the print synchronously inside the gesture. It only awaits on a very early tap.
let mod
let loading
export const warmPrint = () => (loading ||= import('./report-print.js').then(m => (mod = m)))
export function withPrint(fn) {
  if (mod) return fn(mod)
  return warmPrint().then(fn)
}

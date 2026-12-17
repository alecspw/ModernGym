// Kept apart from lib/context-preview.js, which sits on the startup path: only the lazy screens
// with their own hold (Plan, RoutineEdit) need this.
// A right-click opens the preview too. A finger's long press also fires contextmenu on some
// phones, and there the row's own hold already decides, so only a mouse or a pen counts.
let lastPointer = 'mouse'
export const rightClick = fn => ({
  onPointerDownCapture: e => { lastPointer = e.pointerType || 'mouse' },
  onContextMenu: e => { if (lastPointer === 'touch') return; e.preventDefault(); fn() },
})

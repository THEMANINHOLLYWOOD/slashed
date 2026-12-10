// Wrapped — where a sheet opens: inside the slash menu's panel (menu.js `dock`), the way every page of the menu
// does, with what was there fading out and the sheet fading in. Nothing pops up over the screen on its own.
// Without a menu to take it (no provider yet), a sheet falls back to #sheet-root as it always did.

let host = null;

/** The menu says it can take sheets: `fn({ kicker, label, wide, onBack })` gives `{ root, leave() }` or null. */
export function setDock(fn) { host = fn; }

/** A place in the menu for a sheet, or null. `onBack` runs when the menu leaves it (Back, the slash, Escape). */
export function dock(o) {
  try { return host ? host(o) : null; } catch (_) { return null; }
}

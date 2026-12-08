// Slashed — each vendor's own mark beside its name.
//
// Wherever the reel or the overview lists vendors by name (the reel's top five and a month's, its stats, the overview's
// month, the pictures an answer draws), the vendor's real logo stands in front of the name: one colour, the colour of
// the words beside it (the ink, or the silver on the row that is lit), so it sits in the page as its type does.
//
// The logos are Simple Icons' (https://simpleicons.org, CC0), copied as plain SVG paths into assets/logos/, one file per
// vendor; data.js records which (`logo`: the Simple Icons slug). Each is used as a mask over the current colour, so
// nothing in the file is drawn as it is. A vendor Simple Icons does not have (or has only as a wordmark too thin to read
// at this size: see data.js) gets a monogram in the same place and colour: its initial in a fine ring. No logo is ever
// drawn here.
//
// Never in a share piece or a party: those never name a vendor at all (sharepic.js, share.js, party.js, together.js).
//
//   logo(m)   →  the HTML for vendor `m` ({ logo, name, short }), or '' for nothing

import { esc } from './util.js';

const BASE = new URL('../assets/logos/', import.meta.url).href;

/** The mark for vendor `m`: its logo, or its monogram. */
export function logo(m) {
  if (!m || !(m.name || m.short)) return '';
  if (m.logo) return `<span class="logo" style="--logo:url('${BASE}${encodeURIComponent(m.logo)}.svg')" aria-hidden="true"></span>`;
  const first = String(m.short || m.name).trim().charAt(0).toUpperCase();
  return `<span class="logo initial" aria-hidden="true"><b>${esc(first)}</b></span>`;
}

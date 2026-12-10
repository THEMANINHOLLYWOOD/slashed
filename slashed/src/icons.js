// Wrapped — icons: one set everywhere, Tabler Icons (tabler.io/icons, MIT, notice below), copied in so nothing is
// fetched. Upright line icons on a 24 grid with round ends and round corners, each one stroked path, so the whole
// app is drawn in one hand and one line weight. The names on the left are the ones the app asks for; the comment
// on each line is the Tabler icon it is.
//
//   ic('train-simple')            an <svg> string, 1em square, in the text's colour
//   ic('x', { w: 'regular' })     a heavier line, for where it is drawn small
//   ic('play', { w: 'fill' })     filled
//   ic('play', { cls: 'x' })      with a class on the <svg>
//
// To add one: take its paths from the same set (outline, 24 grid) and join their `d`s; nothing else is needed.
//
// Tabler Icons:
//   MIT License
//
//   Copyright (c) 2020-2026 Paweł Kuna
//
//   Permission is hereby granted, free of charge, to any person obtaining a copy
//   of this software and associated documentation files (the "Software"), to deal
//   in the Software without restriction, including without limitation the rights
//   to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
//   copies of the Software, and to permit persons to whom the Software is
//   furnished to do so, subject to the following conditions:
//
//   The above copyright notice and this permission notice shall be included in all
//   copies or substantial portions of the Software.
//
//   THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
//   IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
//   FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
//   AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
//   LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
//   OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
//   SOFTWARE.

const P = {
  'caret-left':              'M15 6l-6 6l6 6',   // chevron-left
  'caret-right':             'M9 6l6 6l-6 6',   // chevron-right
  'caret-down':              'M6 9l6 6l6 -6',   // chevron-down
  'x':                       'M18 6l-12 12M6 6l12 12',   // x
  'plus':                    'M12 5l0 14M5 12l14 0',   // plus
  'check':                   'M5 12l5 5l10 -10',   // check
  'arrow-left':              'M5 12l14 0M5 12l6 6M5 12l6 -6',   // arrow-left
  'arrow-up':                'M12 5l0 14M18 11l-6 -6M6 11l6 -6',   // arrow-up
  'arrow-right':             'M5 12l14 0M13 18l6 -6M13 6l6 6',   // arrow-right
  'arrow-counter-clockwise': 'M19.95 11a8 8 0 1 0 -.5 4m.5 5v-5h-5',   // rotate
  'export':                  'M8 9h-1a2 2 0 0 0 -2 2v8a2 2 0 0 0 2 2h10a2 2 0 0 0 2 -2v-8a2 2 0 0 0 -2 -2h-1M12 14v-11M9 6l3 -3l3 3',   // share-2
  'download-simple':         'M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2 -2v-2M7 11l5 5l5 -5M12 4l0 12',   // download
  'virtual-reality':         'M3 8v8.5a2.5 2.5 0 0 0 2.5 2.5h1.06a3 3 0 0 0 2.34 -1.13l1.54 -1.92a2 2 0 0 1 3.12 0l1.54 1.92a3 3 0 0 0 2.34 1.13h1.06a2.5 2.5 0 0 0 2.5 -2.5v-8.5a2 2 0 0 0 -2 -2h-14a2 2 0 0 0 -2 2M7 12a1 1 0 1 0 2 0a1 1 0 1 0 -2 0M15 12a1 1 0 1 0 2 0a1 1 0 1 0 -2 0',   // cardboards
  'users-three':             'M10 13a2 2 0 1 0 4 0a2 2 0 0 0 -4 0M8 21v-1a2 2 0 0 1 2 -2h4a2 2 0 0 1 2 2v1M15 5a2 2 0 1 0 4 0a2 2 0 0 0 -4 0M17 10h2a2 2 0 0 1 2 2v1M5 5a2 2 0 1 0 4 0a2 2 0 0 0 -4 0M3 13v-1a2 2 0 0 1 2 -2h2',   // users-group
  'train-simple':            'M21 13c0 -3.87 -3.37 -7 -10 -7h-8M3 15h16a2 2 0 0 0 2 -2M3 6v5h17.5M3 11v4M8 11v-5M13 11v-4.5M3 19h18',   // train
  'paper-plane-tilt':        'M10 14l11 -11M21 3l-6.5 18a.55 .55 0 0 1 -1 0l-3.5 -7l-7 -3.5a.55 .55 0 0 1 0 -1l18 -6.5',   // send
  'film-strip':              'M4 6a2 2 0 0 1 2 -2h12a2 2 0 0 1 2 2v12a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2l0 -12M8 4l0 16M16 4l0 16M4 8l4 0M4 16l4 0M4 12l16 0M16 8l4 0M16 16l4 0',   // movie
  'home':                    'M5 12l-2 0l9 -9l9 9l-2 0M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2 -2v-7M9 21v-6a2 2 0 0 1 2 -2h2a2 2 0 0 1 2 2v6',   // home
  'book':                    'M3 19a9 9 0 0 1 9 0a9 9 0 0 1 9 0M3 6a9 9 0 0 1 9 0a9 9 0 0 1 9 0M3 6l0 13M12 6l0 13M21 6l0 13',   // book
  'users':                   'M5 7a4 4 0 1 0 8 0a4 4 0 1 0 -8 0M3 21v-2a4 4 0 0 1 4 -4h4a4 4 0 0 1 4 4v2M16 3.13a4 4 0 0 1 0 7.75M21 21v-2a4 4 0 0 0 -3 -3.85',   // users
  'squares-four':            'M4 5a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v4a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1l0 -4M14 5a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v4a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1l0 -4M4 15a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v4a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1l0 -4M14 15a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v4a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1l0 -4',   // layout-grid
  'airplane-tilt':           'M14.5 6.5l3 -2.9a2.05 2.05 0 0 1 2.9 2.9l-2.9 3l2.5 7.5l-2.5 2.55l-3.5 -6.55l-3 3v3l-2 2l-1.5 -4.5l-4.5 -1.5l2 -2h3l3 -3l-6.5 -3.5l2.5 -2.5l7.5 2.5',   // plane-tilt
  'person-simple-walk':      'M11 5a2 2 0 1 0 4 0a2 2 0 1 0 -4 0M7 21l3 -4M16 21l-2 -4l-3 -3l1 -6M6 12l2 -3l4 -1l3 3l3 1',   // walk
  'balloon':                 'M14 8a2 2 0 0 0 -2 -2M6 8a6 6 0 1 1 12 0c0 4.97 -2.686 9 -6 9s-6 -4.03 -6 -9M12 17v1a2 2 0 0 1 -2 2h-3a2 2 0 0 0 -2 2',   // balloon
  'hot-air-balloon':         'M9 21v-3h6v3a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1M9 18c-2.347 -2.169 -5 -5.226 -5 -8a8 8 0 1 1 16 0c0 2.774 -2.653 5.831 -5 8M5.5 14h13M10 14c-1.69 -4.712 -.924 -8.197 0 -11.602M14 14c1.469 -3.867 1.19 -7.735 0 -11.602',   // air-balloon
  'jeep':                    'M5 17a2 2 0 1 0 4 0a2 2 0 0 0 -4 0M16 17a2 2 0 1 0 4 0a2 2 0 0 0 -4 0M5 9l2 -4h7.438a2 2 0 0 1 1.94 1.515l.622 2.485h3a2 2 0 0 1 2 2v3M10 9v-4M2 7v4M22.001 14.001a4.992 4.992 0 0 0 -4.001 -2.001a4.992 4.992 0 0 0 -4 2h-3a4.998 4.998 0 0 0 -8.003 .003M5 12v-3h13',   // car-suv
  'scooter':                 'M16 17a2 2 0 1 0 4 0a2 2 0 1 0 -4 0M4 17a2 2 0 1 0 4 0a2 2 0 1 0 -4 0M8 17h5a6 6 0 0 1 5 -5v-5a2 2 0 0 0 -2 -2h-1',   // scooter
  'skateboard':              'M5 15a2 2 0 1 0 4 0a2 2 0 1 0 -4 0M15 15a2 2 0 1 0 4 0a2 2 0 1 0 -4 0M3 9a2 1 0 0 0 2 1h14a2 1 0 0 0 2 -1',   // skateboard
  'cable-car':               'M4 5l16 -2M12 4v10M6.894 8h10.306c2.45 3 2.45 9 -.2 12h-10.106c-2.544 -3 -2.544 -9 0 -12M5 14h14',   // aerial-lift
  'steering-wheel':          'M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0M10 12a2 2 0 1 0 4 0a2 2 0 1 0 -4 0M12 14l0 7M10 12l-6.75 -2M14 12l6.75 -2',   // steering-wheel
  'play':                    'M7 4v16l13 -8l-13 -8',   // player-play
  'camera':                  'M5 7h1a2 2 0 0 0 2 -2a1 1 0 0 1 1 -1h6a1 1 0 0 1 1 1a2 2 0 0 0 2 2h1a2 2 0 0 1 2 2v9a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-9a2 2 0 0 1 2 -2M9 13a3 3 0 1 0 6 0a3 3 0 0 0 -6 0',   // camera
  'crosshair':               'M11.5 12a.5 .5 0 1 0 1 0a.5 .5 0 1 0 -1 0M5 12a7 7 0 1 0 14 0a7 7 0 1 0 -14 0M12 3l0 2M3 12l2 0M12 19l0 2M19 12l2 0',   // focus-2
  'play:fill':               'M6 4v16a1 1 0 0 0 1.524 .852l13 -8a1 1 0 0 0 0 -1.704l-13 -8a1 1 0 0 0 -1.524 .852z',   // player-play (filled)
};
const FILLED = new Set(['play:fill']);

// Line weights on the 24 grid: the set's own 2 where an icon is drawn small, a lighter 1.5 everywhere else.
const WEIGHT = { '': 1.5, regular: 2 };

/** One icon as an <svg> string. The path carries its own stroke and fill, so a stylesheet on the <svg> leaves it be. */
export function ic(name, { w = '', cls = '' } = {}) {
  const key = w === 'fill' && P[`${name}:fill`] ? `${name}:fill` : name, d = P[key];
  if (!d) return '';
  const look = FILLED.has(key)
    ? 'fill:currentColor;stroke:none'
    : `fill:none;stroke:currentColor;stroke-width:${WEIGHT[w] || WEIGHT['']};stroke-linecap:round;stroke-linejoin:round`;
  return `<svg viewBox="0 0 24 24" width="1em" height="1em"${cls ? ` class="${cls}"` : ''} aria-hidden="true" focusable="false"><path style="${look}" d="${d}"/></svg>`;
}

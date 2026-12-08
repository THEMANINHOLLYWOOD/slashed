// Slashed — what other people on Slash send you while you are anywhere on the site.
//
// Someone asks you into a party; someone answers a line you sent. Nothing pops up over the year for it: each one
// is kept, the slash in the corner wears a small +1 for it, and it is answered from inside the slash menu, at the
// head of the panel (Join, or put it away). See `inbox` in menu.js. While you are in a party the +1 and the row wait
// (menu.css), and they are there again when you come out.
//
// The people are the stand-ins from crowd.js: until there is a real room to join, every invite here is made up
// on this device. Nothing is sent anywhere.
//
//   nudges({ menu, join, open })   menu: the slash menu (menu.js)   join(from): they said yes to an invite
//                                  open(from): they opened a message (optional; without it a message is only read)
//
// Remove the one statement that imports it in main.js and nobody asks.

import { crowd } from './crowd.js';

const KEEP = 10 * 60 * 1000;     // an invite still unanswered after ten minutes is let go (they will have moved on)
const MAX = 4;                   // the newest few; an older one gives way

let box = [], seq = 0;

export function nudges({ menu, join = null, open = null } = {}) {
  if (!menu || !menu.inbox) return;
  const post = () => menu.inbox(box.map((x) => ({ id: x.id, name: x.from.name, text: x.text, act: x.act, fn: x.fn, drop: () => drop(x.id) })));
  const drop = (id) => { box = box.filter((x) => x.id !== id); post(); };
  const add = (item) => {
    // One from the same person about the same thing is the newer one, not a second.
    box = [item, ...box.filter((x) => !(x.kind === item.kind && x.from.id === item.from.id))].slice(0, MAX);
    post();
  };
  crowd.on('invite', ({ from }) => {
    const id = ++seq;
    add({ id, kind: 'invite', from, t: Date.now(), text: 'wants you in a party', act: 'Join', fn: () => { drop(id); if (join) join(from); } });
  });
  crowd.on('message', ({ from, text }) => {
    const id = ++seq;
    add({ id, kind: 'message', from, t: Date.now(), text, act: open ? 'Open' : '', fn: open ? () => { drop(id); open(from); } : null });
  });
  crowd.on('change', () => {
    const now = Date.now(), n = box.length;
    box = box.filter((x) => x.kind !== 'invite' || now - x.t < KEEP);
    if (box.length !== n) post();
  });
}

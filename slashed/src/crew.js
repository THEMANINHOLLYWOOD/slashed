// Slashed — the party, in one place (together.js). (Its small pill, how many are here with Invite and Leave, is kept
// hidden: all of that is in the slash menu.) The Party page in the slash menu (menu.js `enter`): who is here and where, the groups the party
// has split into (start one, join one, go back), friends (ask, say yes; who of them is on Slashed now, with Join and
// Bring), who you see (everyone, your group, your friends, no one) and what every party you were in did.
//
// Nothing here talks to the network itself: it asks the party (together.js) and draws what the party says.

import { SEE, WORLD, inkCss, MAX, seedOfId } from './together.js';
import { esc } from './util.js';

const first = (n) => String(n || '').split(' ')[0];
const ago = (t) => {
  const s = Math.max(0, (Date.now() - t) / 1000);
  if (s < 90) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  const d = new Date(t);
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
};

export class Crew {
  /** `T`: the party (together.js). `M`: the slash menu. */
  constructor(T, M) {
    this.T = T; this.M = M;
    this.open = false;
    this.pill();
    T.panel = this;
  }

  // ---------------------------------------------------------------- the pill

  pill() {
    const P = this.el = document.createElement('div');
    P.className = 'cr-pill';
    P.hidden = true;
    P.innerHTML = `<button type="button" class="cr-n" aria-label="Open the party"><i class="cr-dot"></i><span></span></button>`
      + `<button type="button" class="cr-inv">Invite</button><button type="button" class="cr-out" aria-label="Leave the party">Leave</button>`;
    document.body.appendChild(P);
    this.$n = P.querySelector('.cr-n span');
    P.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      e.stopPropagation();
      if (b.classList.contains('cr-n')) this.page();
      else if (b.classList.contains('cr-inv')) this.T.invite();
      else if (b.classList.contains('cr-out')) this.leave(b);
    });
    for (const ev of ['pointerdown', 'pointerup']) P.addEventListener(ev, (e) => e.stopPropagation());
  }

  /** Leave: one tap asks, the second goes (so a stray tap never drops you out of a party). */
  leave(b) {
    if (b.classList.contains('sure')) { this.T.leave(); b.classList.remove('sure'); b.textContent = 'Leave'; return; }
    b.classList.add('sure'); b.textContent = 'Tap to leave';
    clearTimeout(this.sureT);
    this.sureT = setTimeout(() => { b.classList.remove('sure'); b.textContent = 'Leave'; }, 2600);
  }

  /** Each half second (together.js tick): the pill says how many are here, and hides with no party. */
  tick() {
    const T = this.T, on = !!(T.on && T.s) && !T.off;
    // (The pill no longer stands on screen: the party, Invite and Leave all live in the slash menu.)
    if (!this.el.hidden) this.el.hidden = true;
    if (!on) return;
    const n = T.s.people.length, g = T.group(), mates = g ? T.s.people.filter((p) => (p.g || '') === g).length : 0;
    const text = `${n} here${g ? ` · ${mates} in group` : ''}${T.see === 'none' ? ' · hidden' : ''}`;
    if (this.$n.textContent !== text) this.$n.textContent = text;
    const me = T.person(T.id);
    if (me) this.el.style.setProperty('--c', inkCss(me.ink));
    // (the Party page keeps up while it is open)
    if (this.open && this.M.pane === this.pane) {
      const sig = this.sig();
      if (sig !== this.drawn) this.draw();
    }
  }

  // ---------------------------------------------------------------- the page

  sig() {
    const T = this.T, S = T.s;
    if (!S) return 'off';
    const P = T.presence;
    return `${T.see}|${T.group()}|${S.people.map((p) => `${p.id}${p.name}${p.w}${p.g}${p.at ? p.at.i : ''}${T.isFriend(p.id) ? 'f' : ''}${T.asked(p.id) ? 'a' : ''}${T.pending(p.id) ? 'p' : ''}`).join()}|${P ? P.people.map((p) => p.id).join() : ''}`;
  }

  /** The Party page, inside the slash menu. */
  page() {
    const M = this.M, T = this.T;
    if (!T.on) T.start();
    const el = this.pageEl = document.createElement('div');
    el.className = 'mn-pg cr-pg';
    el.addEventListener('click', (e) => this.click(e));
    this.pane = { el, kicker: 'Party', label: 'Your party', refresh: () => this.draw(), onLeave: () => { this.open = false; } };
    this.open = true;
    this.draw();
    M.enter(this.pane);
  }

  draw() {
    const T = this.T, el = this.pageEl;
    if (!el) return;
    if (!T.on || !T.s) { el.innerHTML = '<p class="mn-pg-w">You left the party.</p><div class="cr-acts"><button type="button" class="cr-big" data-a="start">Start a party</button></div>'; this.drawn = 'off'; return; }
    this.drawn = this.sig();
    const S = T.s, me = T.id, myG = T.group();
    const row = (p) => {
      const you = p.id === me, fr = !p.bot && !you;
      const where = p.w ? (WORLD[p.w] ? WORLD[p.w].at : '') : 'On the overview';
      const at = p.w === 'ride' && p.at && p.at.i >= 0 ? ` · stop ${p.at.i + 1}` : '';
      let f = '';
      if (fr) {
        if (T.isFriend(p.id)) f = '<em class="cr-f on">Friends</em>';
        else if (T.asked(p.id)) f = `<button type="button" class="cr-s gold" data-a="friend" data-id="${esc(p.id)}">Say yes</button>`;
        else if (T.pending(p.id)) f = '<em class="cr-f">Asked</em>';
        else f = `<button type="button" class="cr-s" data-a="friend" data-id="${esc(p.id)}">Add friend</button>`;
      }
      const go = !you && p.w && p.w !== T.w && !p.bot ? `<button type="button" class="cr-s" data-a="to" data-id="${esc(p.id)}">Go to</button>` : '';
      return `<li style="--c:${inkCss(p.ink)}"><i class="mn-pp-d"></i><span class="cr-who"><b>${esc(you ? 'You' : p.name)}</b>${p.bot ? '<em>bot</em>' : ''}<small>${esc(where + at)}</small></span>${go}${f}</li>`;
    };
    const groups = T.groups();
    const gs = groups.filter((G) => G.people.length || !G.g).map((G) => {
      const mine = G.g === myG;
      const act = mine ? (G.g ? '<button type="button" class="cr-s" data-a="ungroup">Leave group</button>' : '<em class="cr-f on">You’re here</em>')
        : `<button type="button" class="cr-s" data-a="join" data-g="${esc(G.g)}">Join</button>`;
      return `<div class="cr-g${mine ? ' mine' : ''}"><p class="cr-gh"><b>${esc(T.groupName(G.g))}</b><small>${G.people.length}</small>${act}</p><ul class="cr-list">${G.people.slice().sort((a, b) => a.n - b.n).map(row).join('')}</ul></div>`;
    }).join('');
    const see = Object.entries(SEE).map(([k, v]) => `<button type="button" class="cr-seg${T.see === k ? ' on' : ''}" data-a="see" data-v="${k}"${T.see === k ? ' aria-pressed="true"' : ''}>${esc(v)}</button>`).join('');
    // Friends: who of them is on Slashed now (presence.js), with Join and Bring; the rest, by name.
    const P = T.presence, live = new Map((P ? P.people : []).map((p) => [seedOfId(p.id), p]));
    const inParty = new Set(S.people.map((p) => seedOfId(p.id)));
    const fl = T.friends().slice(0, 30).map((f) => {
      const on = live.get(f.s), here = inParty.has(f.s);
      const acts = here ? '<em class="cr-f on">In your party</em>' : on ? `<button type="button" class="cr-s" data-a="pjoin" data-id="${esc(on.id)}">Join</button><button type="button" class="cr-s gold" data-a="bring" data-id="${esc(on.id)}">Bring</button>` : '<em class="cr-f">Not on now</em>';
      return `<li><i class="mn-pp-d${on ? ' live' : ''}"></i><span class="cr-who"><b>${esc(f.name)}</b><small>${on ? 'On Slashed now' : `Friends since ${esc(ago(f.at))}`}</small></span>${acts}</li>`;
    }).join('');
    const H = T.history().slice(0, 6).map((r, k) => {
      const lines = r.log.slice(-14).reverse().map((e) => `<li><small>${esc(new Date(e.t).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }))}</small> ${esc(e.x)}</li>`).join('');
      const live2 = r.name === S.name;
      return `<details class="cr-h"${k === 0 && live2 ? ' open' : ''}><summary><b>${live2 ? 'This party' : esc(ago(r.to))}</b><small>${esc(r.people.slice(0, 5).join(', '))}${r.people.length > 5 ? ` +${r.people.length - 5}` : ''}</small></summary><ul>${lines || '<li>Nothing yet.</li>'}</ul></details>`;
    }).join('');
    el.innerHTML = `
      <p class="mn-pg-w">${S.people.length} of ${MAX} here${myG ? ` · you’re in ${esc(T.groupName(myG).toLowerCase())}` : ''}</p>
      <div class="cr-acts"><button type="button" class="cr-big gold" data-a="invite">Invite</button><button type="button" class="cr-big" data-a="newgroup">${myG ? 'Start another group' : 'Start a group'}</button><button type="button" class="cr-big out" data-a="leave">Leave party</button></div>
      <p class="mn-pty-k">Who you see in Story and Spatial</p>
      <div class="cr-segs" role="group" aria-label="Who you see">${see}</div>
      <p class="mn-pty-k">Groups</p>
      ${gs}
      <p class="mn-pty-k">Friends</p>
      ${fl ? `<ul class="cr-list">${fl}</ul>` : '<p class="cr-empty">Tap Add friend beside someone in the party. They say yes from here too.</p>'}
      <p class="mn-pty-k">What your parties did</p>
      ${H || '<p class="cr-empty">Games, goals and who came show here, on every phone in the party.</p>'}`;
  }

  click(e) {
    const b = e.target.closest('button[data-a]');
    if (!b) return;
    const T = this.T, a = b.dataset.a, id = b.dataset.id;
    if (a === 'invite') return T.invite();
    if (a === 'leave') { if (b.classList.contains('sure')) { T.leave(); this.draw(); return; } b.classList.add('sure'); b.textContent = 'Tap again to leave'; return; }
    if (a === 'start') { T.start(); this.draw(); return; }
    if (a === 'newgroup') { T.regroup('make'); return; }
    if (a === 'join') { T.regroup(b.dataset.g ? 'join' : 'leave', b.dataset.g || ''); return; }
    if (a === 'ungroup') { T.regroup('leave'); return; }
    if (a === 'see') { T.see = b.dataset.v; this.draw(); return; }
    if (a === 'friend') { T.befriend(id); this.draw(); return; }
    if (a === 'to') { this.M.hide(); T.toPerson(id); return; }
    if (a === 'pjoin') { this.M.hide(); T.joinPerson(id); return; }
    if (a === 'bring') { T.bringPerson(id); b.textContent = 'Asked'; b.disabled = true; }
  }
}

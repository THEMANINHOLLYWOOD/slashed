// Wrapped — the party, in one place (together.js). (Its small pill, how many are here with Invite and Leave, is kept
// hidden: all of that is in the slash menu.) The Party page in the slash menu (menu.js `enter`): who is here and where, the groups the party
// has split into (start one, join one, go back), friends (ask, say yes; who of them is on Wrapped now, with Join and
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
    if (!T.on || !T.s) { el.innerHTML = '<div class="cr-acts"><button type="button" class="cr-big gold" data-a="start">Start a party</button></div>'; this.drawn = 'off'; return; }
    const first = this.drawn == null || this.drawn === 'off';
    this.drawn = this.sig();
    el.classList.toggle('cr-first', first);
    const S = T.s, me = T.id, myG = T.group();
    // Everyone in the party: a tap on someone takes you to them. Nothing else on the row but a quiet Add friend.
    const row = (p, i) => {
      const you = p.id === me, other = !p.bot && !you;
      const where = p.w ? (WORLD[p.w] ? WORLD[p.w].at : '') : 'On the overview';
      const at = p.w === 'ride' && p.at && p.at.i >= 0 ? ` · stop ${p.at.i + 1}` : '';
      let f = '';
      if (other) {
        if (T.isFriend(p.id)) f = '<em class="cr-f on">Friend</em>';
        else if (T.asked(p.id)) f = `<button type="button" class="cr-q gold" data-a="friend" data-id="${esc(p.id)}">Say yes</button>`;
        else if (!T.pending(p.id)) f = `<button type="button" class="cr-q" data-a="friend" data-id="${esc(p.id)}" aria-label="Add ${esc(p.name)} as a friend">Add friend</button>`;
      }
      const go = other && !!p.w;
      return `<li style="--c:${inkCss(p.ink)};--i:${i}"><button type="button" class="cr-row"${go ? ` data-a="to" data-id="${esc(p.id)}"` : ' disabled'}><i class="mn-pp-d"></i><span class="cr-who"><b>${esc(you ? 'You' : p.name)}</b><small>${esc(where + at)}${p.bot ? ' · bot' : ''}</small></span></button>${f}</li>`;
    };
    const ppl = S.people.slice().sort((a, b) => (a.id === me ? -1 : b.id === me ? 1 : a.n - b.n));
    // Everyone else on Wrapped now: a tap brings them in, no question asked of them; Join goes to them instead.
    const P = T.presence, inParty = new Set(S.people.map((p) => p.id));
    const out = (P ? P.people : []).filter((p) => !inParty.has(p.id)).slice(0, 12);
    const live = out.map((p, i) => `<li style="--c:${inkCss(p.ink)};--i:${ppl.length + i}"><button type="button" class="cr-row" data-a="bring" data-id="${esc(p.id)}" aria-label="Bring ${esc(p.name)} in"><i class="mn-pp-d live"></i><span class="cr-who"><b>${esc(p.name)}</b><small>On Wrapped now</small></span><span class="cr-in">Bring in</span></button><button type="button" class="cr-q" data-a="pjoin" data-id="${esc(p.id)}" aria-label="Join ${esc(p.name)}’s party">Join</button></li>`).join('');
    // Groups only once there is more than one; then each is a quiet line you can join.
    const groups = T.groups().filter((G) => G.people.length && G.g);
    const gs = groups.map((G) => `<button type="button" class="cr-line${G.g === myG ? ' on' : ''}" data-a="${G.g === myG ? 'ungroup' : 'join'}" data-g="${esc(G.g)}"><span>${esc(T.groupName(G.g))} · ${G.people.length}</span><em>${G.g === myG ? 'Leave' : 'Join'}</em></button>`).join('');
    const seeK = Object.keys(SEE), seeNow = SEE[T.see] || SEE[seeK[0]];
    const H = T.history().slice(0, 6).map((r) => {
      const lines = r.log.slice(-14).reverse().map((e) => `<li><small>${esc(new Date(e.t).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }))}</small> ${esc(e.x)}</li>`).join('');
      return `<details class="cr-h"><summary><b>${r.name === S.name ? 'This party' : esc(ago(r.to))}</b><small>${esc(r.people.slice(0, 5).join(', '))}${r.people.length > 5 ? ` +${r.people.length - 5}` : ''}</small></summary><ul>${lines}</ul></details>`;
    }).join('');
    el.innerHTML = `
      <div class="cr-top"><p class="cr-count"><b>${S.people.length}</b> here</p><button type="button" class="cr-inv" data-a="invite">Invite</button></div>
      <ul class="cr-list">${ppl.map(row).join('')}</ul>
      ${live ? `<p class="mn-pty-k cr-k">On Wrapped now</p><ul class="cr-list">${live}</ul>` : ''}
      <div class="cr-quiet">
        ${T.roomFor() ? '<button type="button" class="cr-line" data-a="bot"><span>Add a bot</span></button>' : ''}
        ${T.everyone().map((x, i) => `<button type="button" class="cr-line" data-a="all" data-i="${i}"><span>${esc(x.label)}</span></button>`).join('')}
        <button type="button" class="cr-line" data-a="see"><span>Who you see</span><em>${esc(seeNow)}</em></button>
        ${gs}
        <button type="button" class="cr-line" data-a="newgroup"><span>${myG ? 'Start another group' : 'Start a group'}</span></button>
        ${H ? `<details class="cr-more"><summary class="cr-line"><span>What your parties did</span></summary>${H}</details>` : ''}
        <button type="button" class="cr-line out" data-a="leave"><span>Leave party</span></button>
      </div>`;
  }

  click(e) {
    const b = e.target.closest('button[data-a]');
    if (!b) return;
    const T = this.T, a = b.dataset.a, id = b.dataset.id;
    if (a === 'invite') return T.invite();
    if (a === 'leave') { if (b.classList.contains('sure')) { T.leave(); this.draw(); return; } b.classList.add('sure'); b.firstElementChild.textContent = 'Tap again to leave'; return; }
    if (a === 'start') { T.start(); this.draw(); return; }
    if (a === 'bot') { T.addBot(); this.draw(); return; }
    if (a === 'all') { const x = T.everyone()[Number(b.dataset.i)]; if (x) { this.M.hide(); x.fn(); } return; }
    if (a === 'newgroup') { T.regroup('make'); return; }
    if (a === 'join') { T.regroup(b.dataset.g ? 'join' : 'leave', b.dataset.g || ''); return; }
    if (a === 'ungroup') { T.regroup('leave'); return; }
    if (a === 'see') { const k = Object.keys(SEE); T.see = k[(k.indexOf(T.see) + 1) % k.length]; this.draw(); return; }
    if (a === 'friend') { T.befriend(id); this.draw(); return; }
    if (a === 'to') { this.M.hide(); T.toPerson(id); return; }
    if (a === 'pjoin') { this.M.hide(); T.joinPerson(id); return; }
    if (a === 'bring') { T.bringPerson(id); b.classList.add('asked'); const t = b.querySelector('.cr-in'); if (t) t.textContent = 'Bringing'; b.disabled = true; }
  }
}

// Slashed — the one control: a slash in the top-right corner.
//
// Everything that used to sit in the corners (Share, the way out, the deep dive's pill) lives behind it, so the
// screen shows the year and nothing else. Tap it and it opens into a small glass panel: what can be done here
// (share, your stats, ask about your year), every chapter or stop to go straight to, the other ways through the
// year, and the way out. The slash turns into a ✕ to close it.
//
// The view on screen says what is in it: `use(() => model)`, where a model is
//   { actions: [{ label, hint, gold, fn }], chips: { kicker, items: [{ label, on, to, sep, fn }] },
//     list: { kicker, items: [{ n, label, value, on, fn }] }, links: [{ label, fn }], pause(on) }
// It is read again each time the menu opens, so it always says where you are.
//
// On a phone it is not a panel but the whole screen: the year dims and blurs behind it and the words come up one
// after another; closing, they leave the same way before the year comes back (`closing`, see hide). Every row
// answers a cursor and a press in its own way (menu.css), and the one chosen lights for a breath before it acts.
// `onToggle(open)` tells whoever owns the stage, so the picture can step back while the menu has the screen.
//
// Above all of it sits the name you go by (`menu.you = { get, set, max }`): tap it and it becomes a field in place;
// Enter keeps the new name, Esc leaves it as it was.

import { esc } from './util.js';

const link = document.createElement('link');
link.rel = 'stylesheet';
link.href = new URL('../menu.css', import.meta.url).href;
document.head.appendChild(link);
// Until its sheet has arrived what it builds stays out of the page: shown unstyled, it would flash up and then
// slide away as the styles came in.
const styled = new Promise((r) => { link.onload = link.onerror = r; });

export class Menu {
  constructor(host) {
    this.provider = null;
    this.model = null;
    this.open = false;
    const el = this.el = document.createElement('div');
    el.className = 'slash-menu';
    el.innerHTML = `
      <div class="mn-scrim" aria-hidden="true"></div>
      <button class="slash-btn" aria-label="Menu" aria-expanded="false" aria-haspopup="menu">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path class="s1" d="M12 5.2v13.6"/><path class="s2" d="M12 5.2v13.6"/></svg>
      </button>
      <nav class="mn" aria-label="Menu"><div class="mn-you" hidden></div><div class="mn-in"></div><div class="mn-foot"></div></nav>`;
    el.style.display = 'none';
    styled.then(() => el.style.removeProperty('display'));
    host.appendChild(el);
    this.btn = el.querySelector('.slash-btn');
    this.panel = el.querySelector('.mn');
    this.body = el.querySelector('.mn-in');
    this.foot = el.querySelector('.mn-foot');
    this.youEl = el.querySelector('.mn-you');
    this.you = null;
    this.youEl.addEventListener('click', (e) => { if (e.target.closest('[data-you]')) this.rename(); });
    this.youEl.addEventListener('submit', (e) => { e.preventDefault(); this.renamed(true); });
    this.btn.addEventListener('click', () => (this.open ? this.hide() : this.show()));
    el.querySelector('.mn-scrim').addEventListener('pointerdown', (e) => { e.preventDefault(); this.hide(); });
    this.panel.addEventListener('click', (e) => {
      const b = e.target.closest('[data-k]');
      if (!b || !this.model || this.picking) return;
      const k = b.dataset.k, i = Number(k.slice(1)), m = this.model;
      // The ways to look are one quiet line until it is asked for: then the choices unfold in place, and the menu stays.
      if (k[0] === 't') {
        const set = b.closest('.mn-chipset'), open = !set.classList.contains('open');
        set.classList.toggle('open', open);
        b.setAttribute('aria-expanded', String(open));
        return;
      }
      const fn = k[0] === 'a' ? m.actions[i].fn : k[0] === 'l' ? m.list.items[i].fn : k[0] === 'c' ? m.chips.items[i].fn : m.links[i].fn;
      // The one chosen lights for a breath, then the menu leaves and it happens.
      b.classList.add('picked');
      if (k[0] === 'c') {
        // Among the chips, the one that will be lit afterwards: the one tapped, or the one a tap puts it back to.
        const to = m.chips.items[i].to, lit = (to != null && b.parentNode.querySelector(`[data-k="c${to}"]`)) || b;
        b.parentNode.querySelectorAll('.mn-chip').forEach((x) => { x.classList.toggle('on', x === lit); x.toggleAttribute('aria-pressed', false); });
        lit.setAttribute('aria-pressed', 'true');
      }
      this.picking = true;
      setTimeout(() => { this.picking = false; this.hide(); fn && fn(); }, this.reduced ? 0 : 130);
    });
    this.reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    // iOS shows :active only where something listens for touches.
    el.addEventListener('touchstart', () => {}, { passive: true });
    // While it is open the keys are its own: Esc closes it, and nothing reaches the view underneath.
    window.addEventListener('keydown', (e) => {
      if (!this.open) return;
      if (e.key === 'Escape' && this.editing) { e.preventDefault(); e.stopImmediatePropagation(); this.renamed(false); return; }
      if (e.key === 'Enter' && this.editing) return;                 // the field's own form keeps it
      if (e.key === 'Escape') { e.preventDefault(); this.hide(); this.btn.focus({ preventScroll: true }); }
      if (e.key !== 'Tab' && e.key !== 'Enter' && e.key !== ' ') e.stopImmediatePropagation();
      else if (e.key === ' ' && !e.target.closest('button')) e.stopImmediatePropagation();
    }, true);
  }

  /** Which view's menu this is (null: none on screen, as on the overview and the opening). */
  use(provider) {
    if (this.open) this.hide();
    this.provider = provider;
    this.el.classList.toggle('on', !!provider);
  }

  show() {
    if (!this.provider || this.open) return;
    const m = this.model = this.provider();
    if (!m) return;
    this.body.innerHTML = this.render(m);
    this.editing = false;
    this.drawYou();
    // The ways on stay at the foot of the panel, however long the list above them.
    this.foot.innerHTML = (m.links || []).map((l, i) => `<button class="mn-link" data-k="k${i}">${esc(l.label)}</button>`).join('');
    this.foot.hidden = !(m.links || []).length;
    this.open = true;
    clearTimeout(this.closingT);
    this.el.classList.remove('closing');
    this.el.classList.add('open');
    this.onToggle && this.onToggle(true);
    this.btn.setAttribute('aria-expanded', 'true');
    m.pause && m.pause(true);
    // The place you are is in view.
    const on = this.body.querySelector('.mn-it.on');
    this.body.scrollTop = 0;
    if (on && innerWidth > 640) on.scrollIntoView({ block: 'nearest' });   // (on a phone the menu opens at its head: what can be done here comes first)
  }

  /** The name row: the name, and a word saying it can be changed. */
  drawYou() {
    const Y = this.you;
    this.youEl.hidden = !Y;
    if (!Y) return;
    const n = Y.get();
    this.youEl.innerHTML = `<button class="mn-you-b" data-you aria-label="${n ? `Your name, ${esc(n)}. Change it` : 'Choose your name'}">
      <span class="mn-you-k">You</span><span class="mn-you-n${n ? '' : ' none'}">${esc(n || 'Choose a name')}</span><span class="mn-you-e">${n ? 'Change' : 'Set'}</span></button>`;
  }

  rename() {
    if (!this.you || this.editing) return;
    this.editing = true;
    const n = this.you.get();
    this.youEl.innerHTML = `<form class="mn-you-f" autocomplete="off"><span class="mn-you-k">You</span>
      <input class="mn-you-in" type="text" maxlength="${this.you.max || 18}" autocapitalize="words" autocorrect="off" spellcheck="false" enterkeyhint="done" placeholder="Your name" aria-label="Your name" value="${esc(n)}">
      <button class="mn-you-e" type="submit">Save</button></form>`;
    const input = this.youEl.querySelector('input');
    input.focus({ preventScroll: true });
    input.select();
    input.addEventListener('blur', () => setTimeout(() => this.editing && this.renamed(true), 120));
  }

  /** Done with the field: keep what was typed (`save`), or leave the name as it was. */
  renamed(save) {
    if (!this.editing) return;
    const input = this.youEl.querySelector('input');
    this.editing = false;
    if (save && input && input.value.trim()) this.you.set(input.value);
    this.drawYou();
    this.youEl.classList.remove('saved'); void this.youEl.offsetWidth; if (save) this.youEl.classList.add('saved');
  }

  hide() {
    if (!this.open) return;
    if (this.editing) this.renamed(true);
    this.open = false;
    this.el.classList.remove('open');
    // The words leave first, each a little after the last, and then the screen comes back.
    this.el.classList.add('closing');
    clearTimeout(this.closingT);
    this.closingT = setTimeout(() => this.el.classList.remove('closing'), 520);
    this.onToggle && this.onToggle(false);
    this.btn.setAttribute('aria-expanded', 'false');
    if (this.model && this.model.pause) this.model.pause(false);
  }

  render(m) {
    const acts = (m.actions || []).map((a, i) => `
      <button class="mn-act${a.gold ? ' gold' : ''}" data-k="a${i}" style="--i:${i}"><span>${esc(a.label)}</span>${a.hint ? `<small>${esc(a.hint)}</small>` : ''}</button>`).join('');
    const L = m.list;
    const list = L && L.items.length ? `
      <p class="eyebrow mn-k">${esc(L.kicker)}</p>
      <ol class="mn-list">${L.items.map((it, i) => `
        <li style="--i:${Math.min(i, 16)}"><button class="mn-it${it.on ? ' on' : ''}" data-k="l${i}"${it.on ? ' aria-current="true"' : ''}>
          <span class="mn-n">${esc(it.n)}</span><span class="mn-l">${esc(it.label)}</span>${it.value ? `<span class="mn-v">${esc(it.value)}</span>` : ''}
        </button></li>`).join('')}
      </ol>` : '';
    // The ways to look: one line saying which is in use, that opens into the choices (a `sep` one, such as Spatial,
    // stands apart after a slash).
    const C = m.chips;
    const cur = C ? C.items.find((c) => c.on) : null;
    const chips = C && C.items.length ? `
      <div class="mn-chipset">
        <button class="mn-view" data-k="t0" aria-expanded="false"><span class="eyebrow">${esc(C.kicker)}</span><span class="mn-view-v">${esc(cur ? cur.label : '')}</span><svg viewBox="0 0 12 12" aria-hidden="true"><path d="M6 1.5v9M1.5 6h9"/></svg></button>
        <div class="mn-chips"><div class="mn-chips-in">${C.items.map((c, i) => `${c.sep ? '<span class="mn-sep" aria-hidden="true">/</span>' : ''}<button class="mn-chip${c.on ? ' on' : ''}${c.sep ? ' far' : ''}" data-k="c${i}" style="--i:${i}"${c.on ? ' aria-pressed="true"' : ''}>${esc(c.label)}</button>`).join('')}</div></div>
      </div>` : '';
    return `${acts ? `<div class="mn-acts">${acts}</div>` : ''}${chips}${list}`;
  }
}

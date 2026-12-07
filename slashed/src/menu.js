// Slashed — the one control: a slash in the top-right corner.
//
// Everything that used to sit in the corners (Share, the way out, the deep dive's pill) lives behind it, so the
// screen shows the year and nothing else. Tap it and it opens into a small glass panel: what can be done here
// (share, your stats, ask about your year), every chapter or stop to go straight to, the other ways through the
// year, and the way out. The slash turns into a ✕ to close it.
//
// The view on screen says what is in it: `use(() => model)`, where a model is
//   { actions: [{ label, hint, gold, fn }], list: { kicker, items: [{ n, label, value, on, fn }] },
//     links: [{ label, fn }], pause(on) }
// It is read again each time the menu opens, so it always says where you are.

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
      <nav class="mn" aria-label="Menu"><div class="mn-in"></div><div class="mn-foot"></div></nav>`;
    el.style.display = 'none';
    styled.then(() => el.style.removeProperty('display'));
    host.appendChild(el);
    this.btn = el.querySelector('.slash-btn');
    this.panel = el.querySelector('.mn');
    this.body = el.querySelector('.mn-in');
    this.foot = el.querySelector('.mn-foot');
    this.btn.addEventListener('click', () => (this.open ? this.hide() : this.show()));
    el.querySelector('.mn-scrim').addEventListener('pointerdown', (e) => { e.preventDefault(); this.hide(); });
    this.panel.addEventListener('click', (e) => {
      const b = e.target.closest('[data-k]');
      if (!b || !this.model) return;
      const k = b.dataset.k, i = Number(k.slice(1));
      const fn = k[0] === 'a' ? this.model.actions[i].fn : k[0] === 'l' ? this.model.list.items[i].fn : this.model.links[i].fn;
      this.hide();
      fn && fn();
    });
    // While it is open the keys are its own: Esc closes it, and nothing reaches the view underneath.
    window.addEventListener('keydown', (e) => {
      if (!this.open) return;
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
    // The ways on stay at the foot of the panel, however long the list above them.
    this.foot.innerHTML = (m.links || []).map((l, i) => `<button class="mn-link" data-k="k${i}">${esc(l.label)}</button>`).join('');
    this.foot.hidden = !(m.links || []).length;
    this.open = true;
    this.el.classList.add('open');
    this.btn.setAttribute('aria-expanded', 'true');
    m.pause && m.pause(true);
    // The place you are is in view.
    const on = this.body.querySelector('.mn-it.on');
    this.body.scrollTop = 0;
    if (on) on.scrollIntoView({ block: 'nearest' });
  }

  hide() {
    if (!this.open) return;
    this.open = false;
    this.el.classList.remove('open');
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
    return `${acts ? `<div class="mn-acts">${acts}</div>` : ''}${list}`;
  }
}

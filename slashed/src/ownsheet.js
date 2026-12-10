// Wrapped — "Use your own data": the sheet where someone brings their own year.
//
// Two steps in one sheet, the share sheet's (share.js): pick a file (or drop one on the sheet, or try the sample),
// then see what was read and set it right. Which column is the date, the amount, the merchant; which way round its
// dates are written when the file cannot say; which year to play; the business's name and a first name, both
// optional. What the reel can make from it, and what drops out and why, is said as the choices change. "Make my reel"
// hands the summary (own.js, never the rows) to main.js, which plays it.
//
// The file is read here, by own.js. Nothing in this sheet sends anything anywhere: the only request it makes is for
// the sample, a file of this site.
//
//   openOwnSheet({ onMake(summary, { keep }), keepOn, note, root }) → { close }   (`note`: a line to open on)

import {
  loadRules, readFile, readTable, guessMap, scanDates, readRows, yearsIn, summarize, yearOf, whatItMakes,
} from './own.js';
import { chapters } from './chapters.js';
import { MONTHS } from './data.js';
import { esc, num } from './util.js';
import { dock } from './dock.js';
import { fx } from './sound.js';

const link = document.createElement('link');
link.rel = 'stylesheet';
link.href = new URL('../own.css', import.meta.url).href;
document.head.appendChild(link);
const styled = new Promise((r) => { link.onload = link.onerror = r; });

const SAMPLE = new URL('../docs/sample-transactions.csv', import.meta.url);
const ACCEPT = '.csv,.tsv,.txt,.json,.xlsx,text/csv,application/json';

// The columns the sheet asks about, in the order it asks. The ones after `more` show only when the file has them.
const ASK = [
  ['date', 'Date'], ['amount', 'Amount'], ['desc', 'Merchant'], ['category', 'Category'], ['country', 'Country'],
  ['card', 'Card'], ['time', 'Time'],
];
const MORE = [['debit', 'Money out'], ['credit', 'Money in'], ['mcc', 'MCC'], ['type', 'Debit or credit'], ['currency', 'Currency']];

const WHY = {
  'save-as-csv': 'That kind of file can’t be read here. Save it as CSV and try again.',
  'not-xlsx': 'That spreadsheet couldn’t be opened. Save it as CSV and try again.',
  'not-json': 'That file isn’t a table of payments or a Wrapped summary.',
  'not-summary': 'That file isn’t a table of payments or a Wrapped summary.',
  'summary-version': 'That summary is from a newer Wrapped. Make it again with this one.',
  'summary-year': 'That summary doesn’t say which year it is.',
  'summary-daily': 'That summary is missing its days.',
  'summary-empty': 'Nothing was spent in that summary.',
  rules: 'The page couldn’t finish loading. Reload and try again.',
};

const range = (S) => {
  if (!S.range) return String(S.year);
  const f = (s) => { const [, m, d] = s.split('-').map(Number); return `${MONTHS[m - 1]} ${d}`; };
  return `${f(S.range[0])} to ${f(S.range[1])}, ${S.year}`;
};
const list = (a) => (a.length <= 1 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`);

export function openOwnSheet({ onMake, keepOn = false, note = '', root = null }) {
  const st = {
    step: 'pick', busy: false, file: null, table: null, map: null, order: 'mdy', ambiguous: false, sign: 'auto',
    read: null, years: [], year: null, name: '', first: '', summary: null, from: null, keep: !!keepOn, made: null,
  };
  const wrap = document.createElement('div');
  wrap.className = 'sheet-backdrop own-sheet';
  wrap.innerHTML = `
    <div class="sheet" role="dialog" aria-modal="true" aria-label="Use your own data">
      <div class="sheet-head">
        <h3>Your own data</h3>
        <button class="link quiet" data-act="close">Close</button>
      </div>
      <div class="own-body" aria-live="polite"></div>
      <input class="own-file" type="file" accept="${ACCEPT}" hidden>
    </div>`;
  wrap.style.visibility = 'hidden';
  // In the slash menu's panel, as one of its pages (the menu's Back is its Close); without a menu, over the screen.
  let D = null;
  if (!root) {
    D = dock({ kicker: 'Your own data', label: 'Use your own data', onBack: () => close() });
    root = D ? D.root : document.getElementById('sheet-root');
  }
  if (D) wrap.classList.add('docked');
  root.appendChild(wrap);
  const body = wrap.querySelector('.own-body');
  const input = wrap.querySelector('.own-file');
  styled.then(() => { wrap.style.visibility = ''; requestAnimationFrame(() => wrap.classList.add('on')); });
  loadRules().catch(() => {});

  // ---------------------------------------------------------------- drawing

  function pickHtml(err = '') {
    return `
      <p class="own-lede">Bring a CSV of payments from your bank or card, or a Wrapped summary, and play your year as a reel.</p>
      <p class="own-drop">It is read here, in this browser. Nothing in it is sent anywhere.</p>
      <div class="sheet-actions">
        <button class="cta gold" data-act="pick"><span>Pick a file</span></button>
        <button class="cta" data-act="sample"><span>Try the sample</span></button>
      </div>
      <p class="sheet-note${err ? ' own-err' : ''}">${err ? esc(err) : 'CSV, Excel (.xlsx) or a Wrapped summary (.json). Or drop it here.'}</p>`;
  }

  function opts(sel) {
    const T = st.table, out = ['<option value="-1">Not in the file</option>'];
    T.header.forEach((h, i) => {
      const eg = (T.rows.find((r) => r[i]) || [])[i] || '';
      const tail = eg ? ` · ${eg.length > 18 ? `${eg.slice(0, 17)}…` : eg}` : '';
      out.push(`<option value="${i}"${i === sel ? ' selected' : ''}>${esc(h.length > 24 ? `${h.slice(0, 23)}…` : h)}${esc(tail)}</option>`);
    });
    return out.join('');
  }

  function fieldRows() {
    const M = st.map, rows = [...ASK, ...MORE.filter(([k]) => M[k] >= 0)];
    // With money out and money in apart, the single amount column is the one to leave unset.
    return rows.map(([k, label]) => `
      <label class="own-f"><span class="own-k">${label}</span>
        <span class="own-sel"><select data-f="${k}" aria-label="${label} column">${opts(M[k])}</select></span>
      </label>`).join('');
  }

  function mapHtml() {
    const T = st.table, n = st.read ? st.read.tx.length : 0;
    const signRow = st.map.amount >= 0 && !(st.map.debit >= 0 || st.map.credit >= 0) && st.map.type < 0;
    return `
      <p class="own-lede">${esc(st.file)}</p>
      <p class="own-drop">${num(T.rows.length)} rows${n ? `, ${num(n)} of them payments out` : ''}. Check what each column is.</p>
      <div class="own-fields">${fieldRows()}</div>
      ${st.ambiguous ? `
      <p class="own-q">How are its dates written?</p>
      <div class="seg own-seg" role="radiogroup" aria-label="Date order">
        <button role="radio" data-order="mdy" class="${st.order === 'mdy' ? 'on' : ''}" aria-checked="${st.order === 'mdy'}">Month first, 3/4 is Mar 4</button>
        <button role="radio" data-order="dmy" class="${st.order === 'dmy' ? 'on' : ''}" aria-checked="${st.order === 'dmy'}">Day first, 3/4 is Apr 3</button>
      </div>` : ''}
      ${signRow ? `
      <p class="own-q">How does it write money going out?</p>
      <div class="seg own-seg" role="radiogroup" aria-label="Spending sign">
        <button role="radio" data-sign="pos" class="${sideOf() === 1 ? 'on' : ''}" aria-checked="${sideOf() === 1}">As 12.00</button>
        <button role="radio" data-sign="neg" class="${sideOf() === -1 ? 'on' : ''}" aria-checked="${sideOf() === -1}">As −12.00</button>
      </div>` : ''}
      ${restHtml()}`;
  }

  function summaryHtml() {
    const S = st.summary;
    return `
      <p class="own-lede">${esc(st.file)}</p>
      <p class="own-drop">A Wrapped summary of ${esc(range(S))}${S.payments ? `, ${num(S.payments)} payments` : ''}.</p>
      ${restHtml()}`;
  }

  /** The year, the names, what it makes, keeping it, and the way on: the same under a table or a summary. */
  function restHtml() {
    const years = st.years;
    return `
      <div class="own-fields">
        ${years.length > 1 ? `
        <label class="own-f"><span class="own-k">Year</span>
          <span class="own-sel"><select data-x="year" aria-label="Year">${years.map((y) => `<option value="${y.year}"${y.year === st.year ? ' selected' : ''}>${y.year} · ${num(y.rows)} rows</option>`).join('')}</select></span>
        </label>` : ''}
        <label class="own-f"><span class="own-k">Business</span><input class="own-in" data-x="name" maxlength="60" autocomplete="off" spellcheck="false" placeholder="Your business" value="${esc(st.name)}"></label>
        <label class="own-f"><span class="own-k">First name</span><input class="own-in" data-x="first" maxlength="30" autocomplete="off" spellcheck="false" placeholder="Optional" value="${esc(st.first)}"></label>
      </div>
      <div class="own-make">${makesHtml()}</div>
      <div class="seg own-seg own-keep" role="radiogroup" aria-label="Where it is kept">
        <button role="radio" data-keep="0" class="${st.keep ? '' : 'on'}" aria-checked="${!st.keep}">Only while it’s open</button>
        <button role="radio" data-keep="1" class="${st.keep ? 'on' : ''}" aria-checked="${st.keep}">Keep on this device</button>
      </div>
      <div class="sheet-actions">
        <button class="cta gold" data-act="make"${st.made ? '' : ' disabled'}><span>Make my reel</span></button>
        <button class="cta" data-act="again"><span>Another file</span></button>
      </div>
      <p class="sheet-note">Party, Story and Ask stay off while your own data is open. They would send it off this device.</p>`;
  }

  function makesHtml() {
    if (!st.made) return `<p class="own-err">${esc(st.why || 'No dated payments found. Check the Date and Amount columns.')}</p>`;
    const { can, drop } = st.made;
    return `
      <p class="own-can"><span class="own-k">Makes</span> ${esc(list(can))}.</p>
      ${drop.length ? `<p class="own-not"><span class="own-k">Left out</span> ${drop.map((d) => `${esc(d.name)}, ${esc(d.why)}.`).join(' ')}</p>` : ''}`;
  }

  /** The step's words leave, and the next step's come up in their place. */
  function draw(html, swap = true) {
    if (!swap || !body.animate || matchMedia('(prefers-reduced-motion: reduce)').matches) { body.innerHTML = html; return; }
    const out = body.animate({ opacity: [1, 0], transform: ['none', 'translateY(-6px)'] }, { duration: 180, easing: 'cubic-bezier(.66,0,.2,1)', fill: 'forwards' });
    out.onfinish = () => {
      body.innerHTML = html;
      out.cancel();
      body.animate({ opacity: [0, 1], transform: ['translateY(10px)', 'none'] }, { duration: 420, easing: 'cubic-bezier(.16,.84,.24,1)' });
      wrap.querySelector('.sheet').scrollTop = 0;
    };
  }
  /** Only what depends on the choices (what it makes, and Make my reel), redrawn in place. */
  function redrawMakes() {
    const box = body.querySelector('.own-make');
    if (box) box.innerHTML = makesHtml();
    const go = body.querySelector('[data-act="make"]');
    if (go) go.disabled = !st.made;
  }

  // ---------------------------------------------------------------- reading

  const sideOf = () => (st.sign === 'neg' ? -1 : st.sign === 'pos' ? 1 : st.read ? st.read.spendSign : 1);

  function reread() {
    st.read = readRows(st.table, st.map, { order: st.order, sign: st.sign });
    st.years = yearsIn(st.read);
    if (!st.years.some((y) => y.year === st.year)) st.year = st.years.length ? st.years[0].year : null;
    rebuild();
  }

  function rebuild() {
    st.made = null; st.why = '';
    try {
      const S = st.table
        ? (st.year ? summarize(st.read, { year: st.year, name: st.name, first: st.first }) : null)
        : { ...st.summary, name: st.name || undefined, first: st.first || undefined };
      if (!S) return;
      if (!S.name) delete S.name;
      if (!S.first) delete S.first;
      const Y = yearOf(S);
      st.made = { ...whatItMakes(Y, chapters(Y)), S };
    } catch (err) {
      st.why = WHY[err.message] || '';
    }
  }

  async function take(fileLike, name) {
    if (st.busy) return;
    st.busy = true;
    wrap.classList.add('busy');
    try {
      await loadRules();
      const got = typeof fileLike === 'string' ? { kind: 'table', table: readTable(fileLike) } : await readFile(fileLike);
      st.file = name;
      if (got.kind === 'summary') {
        st.table = null; st.summary = got.summary; st.read = null;
        st.name = got.summary.name || ''; st.first = got.summary.first || '';
        st.years = [{ year: got.summary.year, rows: got.summary.payments || 0 }]; st.year = got.summary.year;
        rebuild();
        st.step = 'summary';
        draw(summaryHtml());
        fx('land', { force: 0.35 });
      } else {
        const T = got.table;
        if (!T.rows.length) throw new Error('not-summary');
        st.table = T; st.summary = null; st.map = guessMap(T); st.sign = 'auto';
        if (st.map.date >= 0) { const d = scanDates(T, st.map.date); st.order = d.order; st.ambiguous = d.ambiguous; } else st.ambiguous = false;
        st.name = ''; st.first = '';
        reread();
        st.step = 'map';
        draw(mapHtml());
        fx('land', { force: 0.35 });
      }
    } catch (err) {
      console.info('[slashed] could not read that file:', err.message);
      fx('no');
      draw(pickHtml(WHY[err.message] || 'That file couldn’t be read. A CSV with a date and an amount on each row works best.'));
    } finally {
      st.busy = false;
      wrap.classList.remove('busy');
    }
  }

  // ---------------------------------------------------------------- hands

  wrap.addEventListener('click', (e) => {
    if (e.target === wrap && !D) return close();
    const b = e.target.closest('button');
    if (!b || b.disabled) return;
    const a = b.dataset.act;
    if (a === 'close') close();
    else if (a === 'pick') input.click();
    else if (a === 'again') { st.step = 'pick'; input.value = ''; draw(pickHtml()); }
    else if (a === 'sample') {
      fetch(SAMPLE, { credentials: 'omit' }).then((r) => (r.ok ? r.text() : Promise.reject(new Error('sample'))))
        .then((t) => take(t, 'sample-transactions.csv'))
        .catch(() => draw(pickHtml('The sample didn’t load. Try again.')));
    } else if (a === 'make') {
      clearTimeout(typing); rebuild();            // a name typed a moment ago is in it
      if (!st.made) return;
      const S = st.made.S;
      close(true);                                // (the menu goes with it: the reel plays the file)
      onMake(S, { keep: st.keep });
    } else if (b.dataset.order) {
      st.order = b.dataset.order; reread(); segOn(b); redrawMakes();
    } else if (b.dataset.sign) {
      st.sign = b.dataset.sign; reread(); segOn(b); redrawMakes();
    } else if (b.dataset.keep) {
      st.keep = b.dataset.keep === '1'; segOn(b);
    }
  });
  const segOn = (b) => b.parentElement.querySelectorAll('button').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-checked', String(x === b)); });

  wrap.addEventListener('change', (e) => {
    const t = e.target;
    if (t.dataset.f) {
      const k = t.dataset.f, v = Number(t.value);
      // A column is one thing: picked for this, it lets go of whatever else it was.
      for (const f of Object.keys(st.map)) if (f !== k && st.map[f] === v && v >= 0) st.map[f] = -1;
      st.map[k] = v;
      if (k === 'date' && v >= 0) { const d = scanDates(st.table, v); st.order = d.order; st.ambiguous = d.ambiguous; }
      reread();
      // The rows (one column freed elsewhere) and the questions under them can change: the step is drawn again, still.
      const y = wrap.querySelector('.sheet').scrollTop;
      draw(mapHtml(), false);
      wrap.querySelector('.sheet').scrollTop = y;
    } else if (t.dataset.x === 'year') { st.year = Number(t.value); rebuild(); redrawMakes(); }
  });
  let typing = 0;
  wrap.addEventListener('input', (e) => {
    const t = e.target;
    if (t.dataset.x !== 'name' && t.dataset.x !== 'first') return;
    st[t.dataset.x] = t.value;
    clearTimeout(typing);
    typing = setTimeout(() => { rebuild(); redrawMakes(); }, 220);
  });
  wrap.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('.own-in')) e.target.blur(); });

  input.addEventListener('change', () => { const f = input.files && input.files[0]; if (f) take(f, f.name); });

  // A file dropped anywhere on the sheet.
  let over = 0;
  wrap.addEventListener('dragenter', (e) => { e.preventDefault(); over++; wrap.classList.add('drag'); });
  wrap.addEventListener('dragover', (e) => { e.preventDefault(); if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy'; });
  wrap.addEventListener('dragleave', () => { if (--over <= 0) { over = 0; wrap.classList.remove('drag'); } });
  wrap.addEventListener('drop', (e) => {
    e.preventDefault(); over = 0; wrap.classList.remove('drag');
    const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (f) take(f, f.name);
  });

  const onKey = (e) => { if (e.key === 'Escape' && !D) close(); };   // (docked, the menu's own Escape is its Back)
  window.addEventListener('keydown', onKey);

  let closed = false;
  function close(hide = false) {
    if (closed) return;
    closed = true;
    window.removeEventListener('keydown', onKey);
    if (D) D.leave(hide);
    wrap.classList.remove('on');
    // What was read goes with the sheet: nothing of the file is kept but the summary handed on.
    st.table = st.read = st.summary = null;
    setTimeout(() => wrap.remove(), 420);
  }

  draw(pickHtml(note), false);
  return { close };
}

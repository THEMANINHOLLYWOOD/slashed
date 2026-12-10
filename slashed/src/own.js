// Wrapped — your own data.
//
// Anyone with a card or bank export can play the reel with their own year. The file is read here, in this browser,
// and nothing in it is ever sent anywhere: no request, no beacon, nothing to Ask or a party (main.js switches those
// off while it is open). It goes one way, in three steps:
//
//   a file (CSV, a Wrapped summary, or an .xlsx)  →  rows of transactions  →  a Wrapped summary v1  →  a year (Y)
//
// The summary is the small aggregate the reel needs (docs/own-data.md); the MCP server (mcp/slashed_mcp.py) makes
// the same summary on a machine, so an agent can work on the data and hand the result to this page. The year has the
// shape data.js builds for the demo, with `own: true`, and `null` wherever only the platform could know (rank, the twin,
// time signed in, agents): those chapters drop out (chapters.js).
//
// Kept in memory only, unless someone asks for "Keep on this device" (then the summary, never the rows, goes to
// localStorage until "Forget my data").
//
//   loadRules()                        → the shared rules (assets/own-rules.json), once
//   readFile(file)                     → { kind: 'table', table } | { kind: 'summary', summary }
//   readTable(text)                    → { delim, header, rows, headed }
//   guessMap(table)                    → { date, time, amount, debit, credit, desc, category, mcc, country, card, type, currency } (column index or -1)
//   scanDates(table, col)              → { order, ambiguous, years }
//   readRows(table, map, opts)         → { tx, inflow, skipped, bad, currency, spendSign }
//   summarize(read, opts)              → a Wrapped summary v1
//   yearOf(summary)                    → Y
//   whatItMakes(Y)                     → { can: [names], drop: [{ name, why }] }
//   keep / kept / forget               → the summary on this device (localStorage), only when asked
//   unpackMine(str), fetchHandoff(url) → a summary from the address (#mine=…, #src=…)

import { MONTHS, MONTHS_LONG, CATEGORIES, TYPES, miles, typeScores, bestType } from './data.js';

export const FORMAT = 'slashed-summary';
export const VERSION = 1;
const STORE = 'slashed.own.v1';
const CAT_IDS = CATEGORIES.map((c) => c.id);
const CAT_LABEL = Object.fromEntries(CATEGORIES.map((c) => [c.id, c.label]));
const MAX_MERCHANTS = 500;

// ------------------------------------------------------------------ the rules

let R = null, loading = null;

/** Lowercase, accents off, letters and digits apart ("ADS1234" → "ads 1234"), everything else a single space. */
export function norm(s) {
  return String(s ?? '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/([a-z])(\d)/g, '$1 $2').replace(/(\d)([a-z])/g, '$1 $2').replace(/[^a-z0-9]+/g, ' ').trim();
}

function prep(raw) {
  const vendors = raw.vendors.map((v) => ({ ...v, match: v.match.map(norm).filter(Boolean) }));
  const byName = new Map(vendors.map((v) => [norm(v.name), v]));
  const countries = raw.countries;
  const place = new Map();
  for (const c of countries) {
    for (const k of [c.code, c.iso3, c.name, c.short, ...(c.aka || [])]) if (k) place.set(norm(k), c);
  }
  const phrases = (list) => list.map(norm).filter(Boolean).sort((a, b) => b.length - a.length);
  return {
    vendors, byName, countries, place,
    processors: new Set(raw.processors),
    boilerplate: phrases(raw.boilerplate), cities: phrases(raw.cities),
    states: new Set(raw.states), legal: new Set(raw.legal),
    skip: phrases(raw.skip), cashback: phrases(raw.cashback), yieldWords: phrases(raw.yield),
    keywords: Object.fromEntries(Object.entries(raw.keywords).map(([k, v]) => [k, phrases(v)])),
    mcc: raw.mcc, currencies: raw.currencies, money: raw.money,
  };
}

/** The rules every reader shares (assets/own-rules.json). A static file of this site: nothing is sent to fetch it. */
export function loadRules() {
  if (R) return Promise.resolve(R);
  if (!loading) {
    loading = fetch(new URL('../assets/own-rules.json', import.meta.url), { credentials: 'omit' })
      .then((r) => { if (!r.ok) throw new Error('rules'); return r.json(); })
      .then((raw) => (R = prep(raw)))
      .catch((err) => { loading = null; throw err; });
  }
  return loading;
}
const rules = () => { if (!R) throw new Error('own.js: loadRules() first'); return R; };

const has = (hay, phrase) => ` ${hay} `.includes(` ${phrase} `);

/** A known vendor in the words, by the longest name it goes by that is there ("uber eats" before "uber"). */
const vendorCache = new Map();
export function vendorOf(text) {
  const n = norm(text);
  if (vendorCache.has(n)) return vendorCache.get(n);
  let best = null, len = 0;
  for (const v of rules().vendors) for (const t of v.match) if (t.length > len && has(n, t)) { best = v; len = t.length; }
  if (vendorCache.size > 5000) vendorCache.clear();
  vendorCache.set(n, best);
  return best;
}

/** The country a cell names (a code, a three-letter code, a name or a common other name), or null. */
export function countryOf(text) {
  const n = norm(text);
  return n ? rules().place.get(n) || null : null;
}
export const countryByCode = (code) => (code ? rules().countries.find((c) => c.code === String(code).toUpperCase()) || null : null);

function catOfMcc(code) {
  const n = Number(String(code ?? '').replace(/\D/g, ''));
  if (!n) return null;
  for (const [cat, spans] of Object.entries(rules().mcc)) if (spans.some(([a, b]) => n >= a && n <= b)) return cat;
  return null;
}
function catOfWords(text) {
  const n = norm(text);
  if (!n) return null;
  for (const cat of ['ads', 'saas', 'travel', 'inventory']) if (rules().keywords[cat].some((k) => has(n, k))) return cat;
  return null;
}

// ------------------------------------------------------------------ merchant names

const titleWord = (w) => (w.length <= 3 && !/[aeiouy]/.test(w) ? w.toUpperCase() : w.charAt(0).toUpperCase() + w.slice(1));

/**
 * A merchant's name out of what a statement says: no "POS" or "SQ *", no store numbers, card numbers, references,
 * phone numbers or dates, no city and state on the end, no "Inc". "SQ *BLUE BOTTLE COFFEE #12 SAN FRANCISCO CA" →
 * "Blue Bottle Coffee". Returns { name, key } (the key groups the ways one merchant is written).
 */
export function cleanName(raw) {
  const Rl = rules();
  let s = String(raw ?? '').trim();
  // A processor in front ("SQ *", "TST* ", "PAYPAL *"): the merchant is after it. Otherwise a star ends the name
  // ("NETFLIX.COM*12345").
  const star = s.match(/^\s*([A-Za-z]{1,7})\s?\*\s*(.+)$/);
  if (star && Rl.processors.has(star[1].toLowerCase())) s = star[2];
  else if (s.includes('*')) { const [a, ...b] = s.split('*'); s = a.trim().length >= 3 ? a : b.join(' '); }
  s = s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/\bhttps?:\/\//g, ' ').replace(/\bwww\./g, ' ')
    .replace(/\.(com|net|org|io|co|so|ai|app|dev|us|uk)\b/g, ' ')
    .replace(/\b\d{1,2}\/\d{1,2}(\/\d{2,4})?\b/g, ' ')               // dates
    .replace(/\b\d{3}[-. ]\d{3}[-. ]\d{4}\b/g, ' ')                   // phone numbers
    .replace(/[x*]{2,}\d{2,}/g, ' ')                                  // card numbers
    .replace(/#\s*\d+/g, ' ')                                         // store numbers
    .replace(/\b(store|str|location|loc|terminal|term|ref|reference|id)\s*\d+\b/g, ' ')
    .replace(/[^a-z0-9&' ]+/g, ' ').replace(/'/g, '');
  let t = s.split(/\s+/).filter(Boolean)
    .filter((w) => !/^\d{2,}$/.test(w) && !(/\d/.test(w) && w.length >= 4 && (w.match(/\d/g) || []).length >= 2) && !/^x+$/.test(w));
  const startsWith = (p) => { const q = p.split(' '); return q.every((w, i) => t[i] === w) ? q.length : 0; };
  const endsWith = (p) => { const q = p.split(' '), o = t.length - q.length; return o > 0 && q.every((w, i) => t[o + i] === w) ? q.length : 0; };
  for (let again = true; again && t.length > 1;) {
    again = false;
    for (const p of Rl.boilerplate) { const k = startsWith(p); if (k && k < t.length) { t = t.slice(k); again = true; break; } }
    if (t[0] === 'on' && /^\d/.test(t[1] || '')) { t = t.slice(2); again = true; }
  }
  for (let again = true; again && t.length > 1;) {
    again = false;
    const last = t[t.length - 1];
    if (Rl.states.has(last) || Rl.legal.has(last) || /^\d+$/.test(last) || (Rl.processors.has(last) && t.length > 2)) { t.pop(); again = true; continue; }
    for (const c of Rl.cities) { const k = endsWith(c); if (k) { t = t.slice(0, t.length - k); again = true; break; } }
  }
  if (t[0] === 'the' && t.length > 1) t = t.slice(1);
  if (!t.length) t = norm(raw).split(' ').filter((w) => /[a-z]/.test(w)).slice(0, 2);
  if (!t.length) return { name: 'Unnamed', key: 'unnamed' };
  t = t.slice(0, 4);
  const name = t.map(titleWord).join(' ').replace(/ & /g, ' & ');
  const core = t.filter((w) => !Rl.legal.has(w) && w !== '&' && w !== 'and');
  return { name, key: (core.length ? core : t).slice(0, 2).join(' ') };
}

// ------------------------------------------------------------------ files

/** What a file is, read here: a table of rows, or a summary already made. */
export async function readFile(file) {
  await loadRules();
  const name = String(file.name || '').toLowerCase();
  if (/\.xlsx$/.test(name) || file.type === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet') {
    const rows = await readXlsx(await file.arrayBuffer());
    return { kind: 'table', table: tableOf(rows, ',') };
  }
  if (/\.xls$|\.numbers$|\.pdf$|\.ofx$|\.qfx$/.test(name)) throw new Error('save-as-csv');
  const text = await file.text();
  const t = text.trim();
  if (t.startsWith('{')) {
    let json;
    try { json = JSON.parse(t); } catch (_) { throw new Error('not-json'); }
    return { kind: 'summary', summary: checkSummary(json) };
  }
  return { kind: 'table', table: readTable(text) };
}

/** The separator a text table uses: whichever comes the same number of times on the most lines. */
function sniff(text) {
  const lines = text.split(/\r?\n/).filter((l) => l.trim()).slice(0, 30);
  let best = ',', score = -1;
  for (const d of [',', ';', '\t', '|']) {
    const counts = lines.map((l) => { let n = 0, q = false; for (const ch of l) { if (ch === '"') q = !q; else if (ch === d && !q) n++; } return n; });
    const freq = new Map();
    for (const n of counts) if (n > 0) freq.set(n, (freq.get(n) || 0) + 1);
    const top = Math.max(0, ...freq.values());
    const s = top + (d === ',' ? 0.5 : 0);
    if (top > 0 && s > score) { score = s; best = d; }
  }
  return best;
}

/** Rows of cells, quotes and all (a quoted cell may hold the separator, a quote doubled, or a line break). */
function parseDelimited(text, d) {
  const rows = [];
  let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch;
    } else if (ch === '"' && cell.trim() === '') { q = true; cell = ''; }
    else if (ch === d) { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.map((r) => r.map((c) => c.trim())).filter((r) => r.some((c) => c !== ''));
}

export function readTable(text) {
  text = String(text).replace(/^﻿/, '');
  const d = sniff(text);
  return tableOf(parseDelimited(text, d), d);
}

const looksDate = (s) => /\d{1,4}[\/\-.]\d{1,2}[\/\-.]\d{1,4}|\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b.*\d/i.test(s);
const looksNum = (s) => /^[\s(\-−+]*[^\d\s]{0,4}\s?[\d.,\s]+\)?\s*(cr|dr)?[-]?$/i.test(s) && /\d/.test(s);

/** A table out of rows: where the header is (a statement can have lines of its own above it), and the rows under it. */
function tableOf(rows, delim) {
  const widths = new Map();
  for (const r of rows.slice(0, 200)) widths.set(r.length, (widths.get(r.length) || 0) + 1);
  const modal = [...widths.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0]?.[0] || 0;
  let h = -1;
  for (let i = 0; i < Math.min(25, rows.length - 1); i++) {
    const r = rows[i], cells = r.filter((c) => c !== '');
    if (cells.length < 2 || cells.length < modal * 0.6) continue;
    const words = cells.filter((c) => /[a-z]/i.test(c) && !looksDate(c) && !looksNum(c)).length;
    if (words >= Math.max(2, cells.length * 0.6)) {
      const next = rows[i + 1];
      if (next && next.some((c) => looksDate(c) || looksNum(c))) { h = i; break; }
    }
    // The first line that is already data: no header at all.
    if (r.some(looksDate) && r.some(looksNum)) break;
  }
  const width = Math.max(modal, h >= 0 ? rows[h].length : 0);
  const header = h >= 0 ? rows[h].map((c, i) => c || `Column ${i + 1}`) : Array.from({ length: width }, (_, i) => `Column ${i + 1}`);
  while (header.length < width) header.push(`Column ${header.length + 1}`);
  const body = rows.slice(h + 1).filter((r) => r.filter((c) => c !== '').length >= 2).map((r) => {
    const o = r.slice(0, header.length);
    while (o.length < header.length) o.push('');
    return o;
  });
  return { delim, header, rows: body, headed: h >= 0 };
}

// ---- .xlsx, with no library: a zip of XML. The browser's own inflater reads the parts.

async function inflate(bytes) {
  const ds = new DecompressionStream('deflate-raw');
  const out = new Response(new Blob([bytes]).stream().pipeThrough(ds));
  return new Uint8Array(await out.arrayBuffer());
}

async function unzip(buf) {
  const u8 = new Uint8Array(buf), dv = new DataView(buf);
  let eocd = -1;
  for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('not-xlsx');
  const n = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const files = new Map(), dec = new TextDecoder();
  for (let k = 0; k < n; k++) {
    if (dv.getUint32(p, true) !== 0x02014b50) break;
    const method = dv.getUint16(p + 10, true), size = dv.getUint32(p + 20, true);
    const nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), off = dv.getUint32(p + 42, true);
    const name = dec.decode(u8.subarray(p + 46, p + 46 + nl));
    files.set(name, { method, size, off });
    p += 46 + nl + xl + cl;
  }
  return async (name) => {
    const f = files.get(name);
    if (!f) return null;
    const start = f.off + 30 + dv.getUint16(f.off + 26, true) + dv.getUint16(f.off + 28, true);
    const raw = u8.subarray(start, start + f.size);
    return dec.decode(f.method === 0 ? raw : await inflate(raw));
  };
}

/** The first sheet of an .xlsx as rows of text. Dates stay as Excel's day numbers; scanDates reads those. */
export async function readXlsx(buf) {
  const get = await unzip(buf);
  const xml = (s) => new DOMParser().parseFromString(s, 'application/xml');
  const shared = [];
  const ss = await get('xl/sharedStrings.xml');
  if (ss) for (const si of xml(ss).getElementsByTagName('si')) shared.push([...si.getElementsByTagName('t')].map((t) => t.textContent).join(''));
  let path = 'xl/worksheets/sheet1.xml';
  const wb = await get('xl/workbook.xml'), rels = await get('xl/_rels/workbook.xml.rels');
  if (wb && rels) {
    const first = xml(wb).getElementsByTagName('sheet')[0];
    const rid = first && (first.getAttribute('r:id') || first.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id'));
    const rel = rid && [...xml(rels).getElementsByTagName('Relationship')].find((r) => r.getAttribute('Id') === rid);
    if (rel) { const t = rel.getAttribute('Target'); path = t.startsWith('/') ? t.slice(1) : `xl/${t}`; }
  }
  const sheet = await get(path);
  if (!sheet) throw new Error('not-xlsx');
  const col = (ref) => { let n = 0; for (const ch of ref.replace(/\d+/g, '')) n = n * 26 + (ch.charCodeAt(0) - 64); return n - 1; };
  const rows = [];
  for (const r of xml(sheet).getElementsByTagName('row')) {
    const out = [];
    for (const c of r.getElementsByTagName('c')) {
      const t = c.getAttribute('t'), v = c.getElementsByTagName('v')[0], is = c.getElementsByTagName('is')[0];
      let text = '';
      if (t === 's') text = shared[Number(v && v.textContent)] ?? '';
      else if (t === 'inlineStr') text = is ? [...is.getElementsByTagName('t')].map((x) => x.textContent).join('') : '';
      else text = v ? v.textContent : '';
      const i = c.getAttribute('r') ? col(c.getAttribute('r')) : out.length;
      while (out.length < i) out.push('');
      out[i] = String(text).trim();
    }
    if (out.some((x) => x !== '')) rows.push(out);
  }
  return rows;
}

// ------------------------------------------------------------------ reading cells

const MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };
const fullYear = (y) => (y < 100 ? (y < 70 ? 2000 + y : 1900 + y) : y);
const daysIn = (y, m) => new Date(y, m + 1, 0).getDate();
const okDate = (y, m, d) => y >= 1990 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= daysIn(y, m - 1);

/**
 * A date (and an hour, when the cell has a time) out of a cell. `order` settles 3/4/2026: 'mdy' (March 4) or 'dmy'
 * (April 3). Returns { y, m (1-12), d, h (0-23 or null), p1, p2 } or null; p1/p2 are the two small numbers of an
 * all-number date, for working out the order.
 */
export function parseDate(cell, order = 'mdy') {
  let s = String(cell ?? '').trim();
  if (!s) return null;
  let h = null;
  // An Excel day number (with a fraction for the time).
  if (/^\d{5}(\.\d+)?$/.test(s)) {
    const v = Number(s);
    if (v > 20000 && v < 80000) {
      const t = new Date(Math.round((v - 25569) * 86400000));
      const frac = v % 1;
      return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate(), h: frac > 0 ? Math.floor(frac * 24 + 1e-6) : null };
    }
  }
  const tm = s.match(/(?:^|[\sT])(\d{1,2}):(\d{2})(?::\d{2}(?:\.\d+)?)?\s*([ap])?\.?\s*m?\.?/i);
  if (tm) {
    let hh = Number(tm[1]);
    if (tm[3]) { const pm = tm[3].toLowerCase() === 'p'; if (hh === 12) hh = pm ? 12 : 0; else if (pm) hh += 12; }
    if (hh >= 0 && hh <= 23) h = hh;
    s = s.slice(0, tm.index) + ' ' + s.slice(tm.index + tm[0].length);
  }
  let m;
  if ((m = s.match(/(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})/))) { const y = +m[1], mo = +m[2], d = +m[3]; return okDate(y, mo, d) ? { y, m: mo, d, h } : null; }
  if ((m = s.match(/^\s*(\d{4})(\d{2})(\d{2})\s*$/))) { const y = +m[1], mo = +m[2], d = +m[3]; return okDate(y, mo, d) ? { y, m: mo, d, h } : null; }
  if ((m = s.match(/(\d{1,2})(?:st|nd|rd|th)?[\s\-\/.]+([a-z]{3,9})\.?[\s\-\/.,]+(\d{2,4})/i)) && MON[m[2].toLowerCase().slice(0, m[2].length >= 4 && m[2].toLowerCase().startsWith('sept') ? 4 : 3)]) {
    const mo = MON[m[2].toLowerCase().slice(0, 3)], y = fullYear(+m[3]), d = +m[1];
    return okDate(y, mo, d) ? { y, m: mo, d, h } : null;
  }
  if ((m = s.match(/([a-z]{3,9})\.?[\s\-\/.]+(\d{1,2})(?:st|nd|rd|th)?,?[\s\-\/.]+(\d{2,4})/i)) && MON[m[1].toLowerCase().slice(0, 3)]) {
    const mo = MON[m[1].toLowerCase().slice(0, 3)], y = fullYear(+m[3]), d = +m[2];
    return okDate(y, mo, d) ? { y, m: mo, d, h } : null;
  }
  if ((m = s.match(/(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{2,4})/))) {
    const p1 = +m[1], p2 = +m[2], y = fullYear(+m[3]);
    const [mo, d] = order === 'dmy' ? [p2, p1] : [p1, p2];
    return okDate(y, mo, d) ? { y, m: mo, d, h, p1, p2 } : { bad: true, p1, p2 };
  }
  return null;
}

/** How a date column is written: which order its all-number dates are in, whether that is a guess, and its years. */
export function scanDates(table, col) {
  let dm = 0, md = 0, dots = 0, n = 0;
  for (const r of table.rows) {
    const s = r[col];
    if (!s) continue;
    const p = parseDate(s, 'mdy');
    if (!p || p.p1 == null) continue;
    n++;
    if (p.p1 > 12 && p.p2 <= 12) dm++;
    if (p.p2 > 12 && p.p1 <= 12) md++;
    if (/\d\.\d/.test(s)) dots++;
  }
  let order = 'mdy', ambiguous = false;
  if (dm && !md) order = 'dmy';
  else if (md && !dm) order = 'mdy';
  else if (dm || md) order = dm > md ? 'dmy' : 'mdy';
  else if (n) { ambiguous = true; order = dots > n / 2 ? 'dmy' : 'mdy'; }
  const years = {};
  for (const r of table.rows) { const p = parseDate(r[col], order); if (p && !p.bad) years[p.y] = (years[p.y] || 0) + 1; }
  return { order, ambiguous, years };
}

/** The decimal mark a column of amounts uses: "1.234,56" says comma. */
function decimalOf(values) {
  let comma = 0, dot = 0;
  for (const v of values) {
    const s = String(v).replace(/\s*(cr|dr)\.?$/i, '').replace(/[)\-−\s]+$/, '');
    if (/\d,\d{1,2}$/.test(s)) comma++;
    else if (/\d\.\d{1,2}$/.test(s)) dot++;
  }
  return comma > dot ? ',' : '.';
}

/** An amount out of a cell: "$1,234.56", "(12.00)", "-12", "12.00-", "12,00 €", "12.00 CR". { v, cr } or null. */
export function parseMoney(cell, dec = '.') {
  let s = String(cell ?? '').trim();
  if (!s) return null;
  let neg = false, cr = null;
  const tail = s.match(/\s*\b(cr|dr)\.?$/i);
  if (tail) { cr = tail[1].toLowerCase() === 'cr'; s = s.slice(0, tail.index); }
  if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }
  if (/^[^\d]*[-−–]/.test(s) || /[-−–]\s*$/.test(s)) neg = true;
  s = s.replace(/[^\d.,]/g, '');
  if (!/\d/.test(s)) return null;
  if (dec === ',') s = s.replace(/\./g, '').replace(',', '.');
  else s = s.replace(/,/g, '');
  const v = Number(s);
  if (!Number.isFinite(v)) return null;
  return { v: neg ? -v : v, cr };
}

/** The money a column is written in, from the symbols and codes in it ("$", "€", "GBP"), or null. */
function currencyIn(values) {
  const R0 = rules(), seen = new Map();
  for (const v of values) {
    const s = String(v);
    const sym = s.match(/(US\$|CA\$|C\$|A\$|NZ\$|HK\$|MX\$|R\$|S\$|[$€£¥₹₩₪₺]|\b[A-Z]{3}\b|zł|kr)/);
    if (sym && R0.currencies[sym[1]]) { const c = R0.currencies[sym[1]]; seen.set(c, (seen.get(c) || 0) + 1); }
  }
  const top = [...seen.entries()].sort((a, b) => b[1] - a[1])[0];
  return top ? top[0] : null;
}

// ------------------------------------------------------------------ which column is which

export const FIELDS = [
  ['date', 'Date'], ['amount', 'Amount'], ['debit', 'Money out'], ['credit', 'Money in'], ['desc', 'Merchant'],
  ['category', 'Category'], ['country', 'Country'], ['card', 'Card'], ['time', 'Time'], ['mcc', 'MCC'], ['type', 'Debit or credit'], ['currency', 'Currency'],
];
const HEAD = {
  date: [/^(transaction|trans|txn|purchase|posting|posted|booking|value)?\s*date$/, /date|datetime|timestamp|when/],
  time: [/^(transaction |trans )?time$/, /\btime\b|hour/],
  amount: [/^(transaction |billing |net |txn )?amount( \(?[a-z$€£]{1,4}\)?)?$/, /amount|^amt|value|^total$|^sum$/],
  debit: [/^(debit|withdrawals?|money out|paid out|spent|outflow|charges?)( amount)?$/, /debit|withdraw|money out|outflow/],
  credit: [/^(credit|deposits?|money in|paid in|inflow|refunds?)( amount)?$/, /credit(?! card)|deposit|money in|inflow/],
  desc: [/^(merchant|merchant name|payee|vendor|counterparty|supplier)$/, /merchant|payee|vendor|description|details|memo|narrative|name|transaction|particulars|reference/],
  category: [/^(category|categories|expense category|spend category)$/, /categor|expense type|spend type|mcc desc/],
  mcc: [/^mcc$|merchant category code|^mcc code$/, /\bmcc\b/],
  country: [/^(merchant )?country( code)?$/, /country/],
  card: [/^(card|card number|card last ?4|last ?4|last four|card ending)$/, /card|last ?4|last four|cardholder|card member/],
  type: [/^(type|transaction type|dr\/cr|cr\/dr|debit\/credit|credit\/debit|direction)$/, /^type\b|transaction type/],
  currency: [/^(currency|currency code|curr)$/, /^currency|^curr\b/],
};
const AWAY = /original|foreign|local|balance|exchange|rate|fee|tax|tip|running|available|limit/;

/** Each column as the guesser sees it: how much of it reads as a date, an amount, words, a time, a country. */
function profile(table) {
  const sample = table.rows.slice(0, 400);
  return table.header.map((h, i) => {
    const vals = sample.map((r) => r[i]).filter((v) => v !== '' && v != null);
    const n = Math.max(1, vals.length);
    // (a date either way round: 15/03 is only a date day first)
    const isDate = (v) => { const p = parseDate(v); return p && (!p.bad || !parseDate(v, 'dmy').bad); };
    const date = vals.filter(isDate).length / n;
    const money = vals.filter((v) => looksNum(v) && parseMoney(v) !== null).length / n;
    const words = vals.filter((v) => /[a-z]{2}/i.test(v)).length / n;
    const time = vals.filter((v) => /^\d{1,2}:\d{2}/.test(v)).length / n;
    const place = vals.filter((v) => countryOf(v)).length / n;
    const distinct = new Set(vals).size;
    const len = vals.reduce((a, v) => a + String(v).length, 0) / n;
    return { i, head: norm(h), fill: vals.length / Math.max(1, sample.length), date, money, words, time, place, distinct, len };
  });
}

/** Which column holds what, guessed from the header first and what is in it second. -1: none. */
export function guessMap(table) {
  const P = profile(table), used = new Set();
  const pick = (field, ok, fallback = null) => {
    const [exact, loose] = HEAD[field];
    const score = (c) => (exact.test(c.head) ? 3 : loose.test(c.head) ? 2 : 0) - (field !== 'currency' && AWAY.test(c.head) ? 2.5 : 0);
    const cand = P.filter((c) => !used.has(c.i) && c.fill > 0.05 && ok(c) && score(c) > 0).sort((a, b) => score(b) - score(a) || b.fill - a.fill);
    let c = cand[0] || null;
    if (!c && fallback) c = P.filter((x) => !used.has(x.i) && fallback(x)).sort((a, b) => b.fill - a.fill)[0] || null;
    if (c) used.add(c.i);
    return c ? c.i : -1;
  };
  const map = {};
  map.date = pick('date', (c) => c.date > 0.6, (c) => c.date > 0.85);
  map.debit = pick('debit', (c) => c.money > 0.3);
  map.credit = pick('credit', (c) => c.money > 0.3);
  map.amount = pick('amount', (c) => c.money > 0.6, map.debit < 0 ? (c) => c.money > 0.9 && c.date < 0.5 && c.distinct > 5 : null);
  if (map.amount >= 0 && !(map.debit >= 0 && map.credit >= 0)) { if (map.debit >= 0) used.delete(map.debit); if (map.credit >= 0) used.delete(map.credit); map.debit = map.credit = -1; }
  if (map.amount >= 0 && map.debit >= 0 && map.credit >= 0) { used.delete(map.amount); map.amount = -1; }
  map.time = pick('time', (c) => c.time > 0.6);
  map.mcc = pick('mcc', (c) => c.money > 0.6);
  map.country = pick('country', (c) => c.place > 0.5, (c) => c.place > 0.8 && c.words > 0.5 && c.distinct >= 2);
  map.type = pick('type', (c) => c.distinct <= 12 && c.words > 0.8);
  map.currency = pick('currency', (c) => c.distinct <= 30);
  map.category = pick('category', (c) => c.words > 0.6);
  map.card = pick('card', () => true);
  map.desc = pick('desc', (c) => c.words > 0.5, (c) => c.words > 0.7 && c.len > 6);
  return map;
}

// ------------------------------------------------------------------ rows → transactions

/**
 * Every row as a transaction. `opts`: { order ('mdy' | 'dmy'), sign ('auto' | 'pos' | 'neg': which way spending
 * is written in a single amount column) }. Money going out is spend; money coming in is left out of it, except
 * cashback and interest, which are kept apart. Transfers between one's own accounts and card payments are skipped.
 */
export function readRows(table, map, { order = 'mdy', sign = 'auto' } = {}) {
  const Rl = rules();
  const at = (r, k) => (map[k] >= 0 ? r[map[k]] ?? '' : '');
  const decimal = decimalOf(table.rows.slice(0, 500).flatMap((r) => [at(r, 'amount'), at(r, 'debit'), at(r, 'credit')].filter(Boolean)));
  // Which way spending goes in a single column: most rows are purchases.
  let spendSign = sign === 'neg' ? -1 : 1;
  if (sign === 'auto' && map.amount >= 0 && map.type < 0) {
    let neg = 0, pos = 0;
    for (const r of table.rows) { const m = parseMoney(at(r, 'amount'), decimal); if (m && m.cr == null && m.v) { if (m.v < 0) neg++; else pos++; } }
    spendSign = neg > pos ? -1 : 1;
  }
  const tx = [], inflow = [];
  let skipped = 0, bad = 0;
  for (const r of table.rows) {
    const p = parseDate(at(r, 'date'), order);
    if (!p || p.bad) { bad++; continue; }
    if (p.h == null && map.time >= 0) { const t = parseDate(`2000-01-01 ${at(r, 'time')}`); if (t && t.h != null) p.h = t.h; }
    let out = 0, inn = 0;
    if (map.debit >= 0 || map.credit >= 0) {
      const dv = parseMoney(at(r, 'debit'), decimal), cv = parseMoney(at(r, 'credit'), decimal);
      if (dv && dv.v) out = Math.abs(dv.v);
      if (cv && cv.v) inn = Math.abs(cv.v);
      if (!out && !inn && map.amount >= 0) { const m = parseMoney(at(r, 'amount'), decimal); if (m) { if (m.v * spendSign > 0) out = Math.abs(m.v); else inn = Math.abs(m.v); } }
    } else {
      const m = parseMoney(at(r, 'amount'), decimal);
      if (!m) { bad++; continue; }
      const kind = norm(at(r, 'type'));
      if (m.cr != null) { if (m.cr) inn = Math.abs(m.v); else out = Math.abs(m.v); }
      else if (kind && /\b(credit|refund|return|deposit|reversal|payment received|cr)\b/.test(kind)) inn = Math.abs(m.v);
      else if (kind && /\b(debit|purchase|sale|charge|withdrawal|fee|dr|spend|payment)\b/.test(kind)) out = Math.abs(m.v);
      else if (m.v * spendSign > 0) out = Math.abs(m.v);
      else inn = Math.abs(m.v);
    }
    const desc = at(r, 'desc') || at(r, 'category') || '';
    const nd = norm(desc);
    if (Rl.skip.some((k) => has(nd, k))) { skipped++; continue; }
    if (inn > 0 && !out) {
      const kind = Rl.cashback.some((k) => has(nd, k)) ? 'cashback' : Rl.yieldWords.some((k) => has(nd, k)) ? 'yield' : null;
      if (kind) inflow.push({ y: p.y, m: p.m, d: p.d, amt: inn, kind });
      continue;
    }
    if (!(out > 0)) continue;
    const c = map.country >= 0 ? countryOf(at(r, 'country')) : null;
    const card = at(r, 'card');
    const last4 = (card.match(/(\d{4})\D*$/) || [])[1];
    tx.push({
      y: p.y, m: p.m, d: p.d, h: p.h ?? null, amt: out, desc,
      cat: at(r, 'category'), mcc: at(r, 'mcc'), country: c ? c.code : null,
      card: card ? (last4 || norm(card)) : null,
    });
  }
  const cur = map.currency >= 0 ? currencyIn(table.rows.slice(0, 500).map((r) => at(r, 'currency'))) : null;
  return { tx, inflow, skipped, bad, spendSign, currency: cur || currencyIn(table.rows.slice(0, 500).flatMap((r) => [at(r, 'amount'), at(r, 'debit')])) || 'USD' };
}

/** Rows a year has, by year: the year with the most is where a file opens. */
export function yearsIn(read) {
  const n = {};
  for (const t of read.tx) n[t.y] = (n[t.y] || 0) + 1;
  return Object.entries(n).map(([y, k]) => ({ year: Number(y), rows: k })).sort((a, b) => b.rows - a.rows || b.year - a.year);
}

// ------------------------------------------------------------------ transactions → a summary

const round2 = (v) => Math.round(v * 100) / 100;
const dayOfYear = (y, m, d) => Math.round((Date.UTC(y, m - 1, d) - Date.UTC(y, 0, 1)) / 86400000);
const iso = (y, m, d) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

/** The category of one transaction: its MCC, then a vendor we know, then the file's own category, then its words. */
function catOfTx(t, vendor) {
  return catOfMcc(t.mcc) || (vendor && vendor.cat) || catOfWords(t.cat) || catOfWords(t.desc) || 'other';
}

/**
 * The Wrapped summary v1 for one calendar year of a read file. `opts`: { year, name, first, home, currency, edits }.
 * `edits` (the MCP's, or none): { rename: { from: to }, exclude: [names], category: { name: cat } }, by merchant name.
 */
export function summarize(read, { year, name = '', first = '', home = null, currency = null, edits = null } = {}) {
  const days = daysIn(year, 1) === 29 ? 366 : 365;
  const daily = new Array(days).fill(0);
  const E = edits || {}, low = (s) => String(s).toLowerCase();
  const rename = new Map(Object.entries(E.rename || {}).map(([a, b]) => [low(a), b]));
  const exclude = new Set((E.exclude || []).map(low));
  const recat = new Map(Object.entries(E.category || {}).map(([a, b]) => [low(a), b]));
  const groups = new Map(), countries = new Map(), cards = new Map(), hours = new Array(24).fill(0);
  let timed = 0, midnight = 0, payments = 0, biggest = 0, first0 = null, last0 = null, withCard = 0, withCountry = 0;
  const homeCount = new Map();
  const rows = read.tx.filter((t) => t.y === year);
  for (const t of rows) if (t.country) homeCount.set(t.country, (homeCount.get(t.country) || 0) + 1);
  const homeCode = home || ([...homeCount.entries()].sort((a, b) => b[1] - a[1])[0] || [null])[0];
  for (const t of rows) {
    const v = vendorOf(t.desc);
    let nm, key;
    if (v) { nm = v.name; key = `v:${v.name}`; } else { const c = cleanName(t.desc); nm = c.name; key = `g:${c.key}`; }
    if (rename.has(low(nm))) { nm = rename.get(low(nm)); key = `r:${low(nm)}`; }
    if (exclude.has(low(nm))) continue;
    const doy = dayOfYear(t.y, t.m, t.d);
    daily[doy] += t.amt;
    payments++;
    biggest = Math.max(biggest, t.amt);
    if (first0 == null || doy < first0) first0 = doy;
    if (last0 == null || doy > last0) last0 = doy;
    let g = groups.get(key);
    if (!g) groups.set(key, (g = { names: new Map(), cats: new Map(), total: 0, count: 0, monthly: new Array(12).fill(0), forced: null }));
    g.names.set(nm, (g.names.get(nm) || 0) + 1);
    const cat = recat.get(low(nm)) || catOfTx(t, v);
    if (recat.has(low(nm))) g.forced = cat;
    g.cats.set(cat, (g.cats.get(cat) || 0) + t.amt);
    g.total += t.amt; g.count++; g.monthly[t.m - 1] += t.amt;
    if (t.h != null) { timed++; hours[t.h]++; if (t.h === 0) midnight++; }
    if (t.card) { withCard++; if (!cards.has(t.card)) cards.set(t.card, t.m - 1); else cards.set(t.card, Math.min(cards.get(t.card), t.m - 1)); }
    if (t.country) withCountry++;
    if (t.country && homeCode && t.country !== homeCode) {
      let c = countries.get(t.country);
      if (!c) countries.set(t.country, (c = { total: 0, payments: 0, monthly: new Array(12).fill(0), biggest: 0, bdate: null, fdoy: Infinity, vendors: new Set(), cats: new Map() }));
      c.total += t.amt; c.payments++; c.monthly[t.m - 1] += t.amt;
      if (t.amt > c.biggest) { c.biggest = t.amt; c.bdate = iso(t.y, t.m, t.d); }
      if (doy < c.fdoy) { c.fdoy = doy; c.fdate = iso(t.y, t.m, t.d); }
      c.vendors.add(key);
      c.cats.set(cat, (c.cats.get(cat) || 0) + t.amt);
    }
  }
  const top = (m) => [...m.entries()].sort((a, b) => b[1] - a[1] || String(a[0]).length - String(b[0]).length)[0][0];
  const merchants = [...groups.values()].map((g) => ({
    name: top(g.names), category: g.forced || top(g.cats), total: round2(g.total), count: g.count, monthly: g.monthly.map(round2),
  })).sort((a, b) => b.total - a.total);
  const listed = merchants.slice(0, MAX_MERCHANTS), rest = merchants.slice(MAX_MERCHANTS);
  const n = rows.length || 1;
  const S = {
    format: FORMAT, version: VERSION, year,
    name: String(name || '').trim().slice(0, 60) || undefined,
    first: String(first || '').trim().slice(0, 30) || undefined,
    currency: currency || read.currency || 'USD',
    home: homeCode && withCountry >= n * 0.3 ? homeCode : undefined,
    range: first0 == null ? undefined : [isoOfDoy(year, first0), isoOfDoy(year, last0)],
    daily: daily.map(round2),
    payments,
    merchants: listed,
  };
  if (rest.length) {
    const cats = {};
    for (const m of rest) cats[m.category] = round2((cats[m.category] || 0) + m.total);
    S.others = {
      merchants: rest.length, software: rest.filter((m) => m.category === 'saas').length,
      total: round2(rest.reduce((a, m) => a + m.total, 0)),
      monthly: new Array(12).fill(0).map((_, i) => round2(rest.reduce((a, m) => a + m.monthly[i], 0))), categories: cats,
    };
  }
  if (S.home && countries.size) {
    S.countries = [...countries.entries()].map(([code, c]) => ({
      code, total: round2(c.total), payments: c.payments, monthly: c.monthly.map(round2),
      biggest: round2(c.biggest), biggest_date: c.bdate, first_date: c.fdate, vendors: c.vendors.size, category: top(c.cats),
    })).sort((a, b) => b.total - a.total);
  }
  // Hours, when the file says them and they are not all the same stamp (a file that writes every row at midnight
  // has no times at all).
  const hoursSeen = hours.filter((v) => v > 0).length;
  if (timed >= n * 0.5 && hoursSeen >= 3 && midnight < timed * 0.8) S.hours = hours;
  if (withCard >= n * 0.5 && cards.size) {
    const monthly = new Array(12).fill(0);
    for (const m of cards.values()) monthly[m]++;
    S.cards = { count: cards.size, monthly };
  }
  if (biggest > 0) S.biggest_charge = round2(biggest);
  const back = (kind) => round2(read.inflow.filter((x) => x.y === year && x.kind === kind).reduce((a, x) => a + x.amt, 0));
  if (back('cashback') > 0) S.cashback = back('cashback');
  if (back('yield') > 0) S.yield = back('yield');
  const prior = read.tx.filter((t) => t.y === year - 1);
  if (prior.length) S.prior = { year: year - 1, spend: round2(prior.reduce((a, t) => a + t.amt, 0)), months: new Set(prior.map((t) => t.m)).size };
  for (const k of Object.keys(S)) if (S[k] === undefined) delete S[k];
  return S;
}
function isoOfDoy(year, doy) { const t = new Date(Date.UTC(year, 0, 1 + doy)); return iso(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate()); }

// ------------------------------------------------------------------ a summary → a year

const num0 = (v) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : 0; };
const text = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, max);
const twelve = (a) => Array.from({ length: 12 }, (_, i) => num0(Array.isArray(a) ? a[i] : 0));

/** A summary as this page will trust it: the format named, a year, and the days of that year. Throws if not. */
export function checkSummary(S) {
  if (!S || typeof S !== 'object' || S.format !== FORMAT) throw new Error('not-summary');
  if (Number(S.version) !== VERSION) throw new Error('summary-version');
  const year = Math.round(Number(S.year));
  if (!(year >= 1990 && year <= 2100)) throw new Error('summary-year');
  if (!Array.isArray(S.daily) || S.daily.length < 365 || S.daily.length > 366) throw new Error('summary-daily');
  if (!S.daily.some((v) => num0(v) > 0)) throw new Error('summary-empty');
  return S;
}

const label = (y, doy) => { const t = new Date(y, 0, 1 + doy); return `${MONTHS_LONG[t.getMonth()]} ${t.getDate()}`; };
const shortDay = (s) => { const p = parseDate(s); return p && !p.bad ? `${MONTHS[p.m - 1]} ${p.d}` : null; };

/** The year the reel plays, out of a summary: the shape data.js builds, `own: true`, null where only the platform knows. */
export function yearOf(S0) {
  const S = checkSummary(S0), Rl = rules();
  const year = Math.round(Number(S.year)), days = daysIn(year, 1) === 29 ? 366 : 365;
  const daily = Array.from({ length: days }, (_, i) => Math.round(num0(S.daily[i])));
  const monthStart = [];
  for (let m = 0, at = 0; m < 12; m++) { monthStart.push(at); at += daysIn(year, m); }
  const spendM = monthStart.map((s, m) => daily.slice(s, s + daysIn(year, m)).reduce((a, v) => a + v, 0));
  const spend = spendM.reduce((a, v) => a + v, 0);
  if (!(spend > 0)) throw new Error('summary-empty');
  let peakMonth = 0;
  spendM.forEach((v, i) => { if (v > spendM[peakMonth]) peakMonth = i; });
  const active = spendM.filter((v) => v > 0).length;
  let doy = 0;
  daily.forEach((v, i) => { if (v > daily[doy]) doy = i; });
  let sm = 11;
  while (monthStart[sm] > doy) sm--;
  const firstDay = daily.findIndex((v) => v > 0), lastDay = days - 1 - [...daily].reverse().findIndex((v) => v > 0);
  const whole = firstDay <= 6 && lastDay >= days - 7;
  const span = whole ? 'Jan 1 – Dec 31' : `${label(year, firstDay).replace(/^(\w{3})\w*/, '$1')} – ${label(year, lastDay).replace(/^(\w{3})\w*/, '$1')}`;

  // ---- vendors
  const vendorMark = (nm) => Rl.byName.get(norm(nm)) || vendorOf(nm);
  const seen = new Set();
  const merchants = (Array.isArray(S.merchants) ? S.merchants : []).map((x) => {
    const name = text(x && x.name, 48) || 'Unnamed';
    const v = vendorMark(name);
    const monthly = twelve(x && x.monthly);
    const amount = Math.round(num0(x && x.total) || monthly.reduce((a, b) => a + b, 0));
    let id = norm(name).replace(/ /g, '-') || 'vendor';
    while (seen.has(id)) id += '-';
    seen.add(id);
    return {
      id, name: v && norm(v.name) === norm(name) ? v.name : name, ...(v && v.short && norm(v.name) === norm(name) ? { short: v.short } : {}),
      cat: CAT_IDS.includes(x && x.category) ? x.category : 'other', logo: v && norm(v.name) === norm(name) ? v.logo || null : null,
      amount, monthly: monthly.map(Math.round), months: Math.max(1, monthly.filter((m) => m > 0).length), count: Math.round(num0(x && x.count)) || null,
    };
  }).filter((m) => m.amount > 0).sort((a, b) => b.amount - a.amount).map((m, i) => ({ ...m, rank: i + 1, share: m.amount / spend }));
  const others = S.others && typeof S.others === 'object' ? S.others : null;
  const top5 = merchants.slice(0, 5);
  const loyal = merchants.length ? merchants.reduce((a, b) => (b.months > a.months ? b : a)) : null;
  const software = merchants.filter((m) => m.cat === 'saas').length + Math.round(num0(others && others.software));

  // ---- mix: the named vendors, the long tail, and whatever the file did not name
  const byCat = Object.fromEntries(CAT_IDS.map((id) => [id, 0]));
  for (const m of merchants) byCat[m.cat] += m.amount;
  if (others && others.categories) for (const [k, v] of Object.entries(others.categories)) if (CAT_IDS.includes(k)) byCat[k] += num0(v);
  const named = Object.values(byCat).reduce((a, b) => a + b, 0);
  if (spend > named) byCat.other += spend - named;
  const catTotal = Object.values(byCat).reduce((a, b) => a + b, 0) || 1;
  const mix = CATEGORIES.map((c) => ({ id: c.id, label: c.label, share: byCat[c.id] / catTotal, amount: Math.round((spend * byCat[c.id]) / catTotal) }))
    .filter((c) => c.share >= 0.005);
  const topCat = mix.reduce((a, b) => (b.share > a.share ? b : a), mix[0]);
  const told = mix.filter((c) => c.share >= 0.03).length;
  const mixOk = merchants.length >= 3 && told >= 2 && (mix.find((c) => c.id === 'other') || { share: 0 }).share <= 0.85;
  const adsShare = (mix.find((c) => c.id === 'ads') || { share: 0 }).share;

  // ---- clock
  let hours = null, peakHour = null, peakShare = 0, lateShare = 0;
  if (Array.isArray(S.hours) && S.hours.length === 24) {
    const h = S.hours.map(num0), tot = h.reduce((a, b) => a + b, 0);
    if (tot > 0 && h.filter((v) => v > 0).length >= 3) {
      hours = h.map((v) => v / tot);
      peakHour = 0;
      hours.forEach((v, i) => { if (v > hours[peakHour]) peakHour = i; });
      peakShare = hours[peakHour];
      hours.forEach((v, i) => { if (i >= 22 || i < 5) lateShare += v; });
    }
  }
  const quarters = [0, 1, 2, 3].map((q) => spendM[q * 3] + spendM[q * 3 + 1] + spendM[q * 3 + 2]);
  const hardestQuarter = quarters.indexOf(Math.max(...quarters)) + 1;
  let streak = 0;
  for (let i = 0, run = 0; i < days; i++) { run = daily[i] > 0 ? run + 1 : 0; streak = Math.max(streak, run); }

  // ---- cards
  let cards = null, cardsM = null, tier = null, firstCardMonth = null;
  if (S.cards && num0(S.cards.count) >= 1) {
    cards = Math.round(num0(S.cards.count));
    cardsM = twelve(S.cards.monthly).map(Math.round);
    const sum = cardsM.reduce((a, b) => a + b, 0);
    if (sum !== cards) { cardsM = new Array(12).fill(0); cardsM[Math.max(0, spendM.findIndex((v) => v > 0))] = cards; }
    tier = cards <= 5 ? 1 : cards <= 20 ? 2 : cards <= 50 ? 3 : cards <= 100 ? 4 : 5;
    firstCardMonth = MONTHS_LONG[cardsM.findIndex((v) => v > 0)] || null;
  }

  // ---- map: home, and everywhere else money went, farthest first
  const homeP = countryByCode(S.home);
  // A file says the country, not the city: places are named by country, and set on the map at its main city.
  const hq = homeP ? { city: homeP.short || homeP.name, country: homeP.name, code: homeP.code, lat: homeP.lat, lon: homeP.lon } : null;
  let countries = [];
  if (hq && Array.isArray(S.countries)) {
    const asleepOf = (tz) => { let n = 0; for (let h = 9; h < 17; h++) { const at = (((h - Math.round(tz)) % 24) + 24) % 24; if (at >= 22 || at < 6) n++; } return n / 8; };
    countries = S.countries.map((c) => {
      const P = countryByCode(c && c.code);
      if (!P || P.code === hq.code) return null;
      const amount = Math.round(num0(c.total));
      if (!amount) return null;
      const monthly = twelve(c.monthly).map(Math.round);
      const payments = Math.max(1, Math.round(num0(c.payments)) || monthly.filter((v) => v > 0).length);
      const mi = Math.round(miles(hq, P));
      const bm = monthly.indexOf(Math.max(...monthly)), fm = monthly.findIndex((v) => v > 0);
      const tz = P.tz - homeP.tz;
      const cat = CAT_IDS.includes(c.category) ? c.category : 'other';
      return {
        id: P.code.toLowerCase(), name: P.name, ...(P.short ? { short: P.short } : {}), city: P.short || P.name, lat: P.lat, lon: P.lon,
        miles: mi, amount, payments, monthly, months: monthly.filter((v) => v > 0).length || 1,
        ticket: Math.round(amount / payments),
        biggest: { amount: Math.round(num0(c.biggest)) || Math.round(amount / payments), month: bm, label: (c.biggest_date && longDay(c.biggest_date)) || MONTHS_LONG[bm] },
        first: { month: Math.max(0, fm), label: (c.first_date && longDay(c.first_date)) || MONTHS_LONG[Math.max(0, fm)] },
        cur: P.cur, sym: P.sym, rate: null, local: null, tz, asleep: asleepOf(tz),
        flight: Math.round(mi / 500 + 0.7), cat, catLabel: CAT_LABEL[cat],
        vendors: Math.max(1, Math.round(num0(c.vendors)) || 1), isNew: false,
      };
    }).filter(Boolean);
    const abroadTotal = countries.reduce((a, c) => a + c.amount, 0);
    [...countries].sort((a, b) => b.amount - a.amount).forEach((c, k) => { c.rank = k + 1; c.share = c.amount / Math.max(1, abroadTotal); });
    countries.sort((a, b) => b.miles - a.miles);
  }
  const abroad = {
    amount: countries.reduce((a, c) => a + c.amount, 0),
    payments: countries.reduce((a, c) => a + c.payments, 0),
    paymentMiles: countries.reduce((a, c) => a + c.payments * c.miles, 0),
    zones: new Set([0, ...countries.map((c) => c.tz)]).size,
    top: countries.reduce((a, c) => (!a || c.amount > a.amount ? c : a), null),
    newest: null,
  };
  abroad.laps = abroad.paymentMiles / 24901;
  const crossBorder = abroad.amount / spend;

  // ---- what came back, when the file has it
  const cashback = num0(S.cashback) ? Math.round(num0(S.cashback)) : null;
  const yld = num0(S.yield) ? Math.round(num0(S.yield)) : null;
  const returned = cashback || yld ? (cashback || 0) + (yld || 0) : null;
  const P0 = S.prior && typeof S.prior === 'object' ? S.prior : null;
  const yoy = P0 && num0(P0.spend) > 0 && Number(P0.months) >= 10 && active >= 10 ? (spend - num0(P0.spend)) / num0(P0.spend) : null;

  const business = text(S.name, 60) || 'Your business';
  const first = text(S.first, 30) || null;
  const Y = {
    own: true, business, first, holder: first || (text(S.name, 60) ? business : ''), span, currency: text(S.currency, 3).toUpperCase() || 'USD',
    year, days,
    spend, spendM, peakMonth, avgMonth: Math.round(spend / Math.max(1, active)), active, yoy, wires: null,
    daily, monthStart, spike: { doy, month: sm, day: doy - monthStart[sm] + 1, label: `${MONTHS_LONG[sm]} ${doy - monthStart[sm] + 1}`, amount: daily[doy] },
    charge: num0(S.biggest_charge) ? Math.round(num0(S.biggest_charge)) : null,
    cards, cardsM, tier, firstCardMonth, since: null,
    merchants, top5, loyal, uniqueMerchants: merchants.length + Math.round(num0(others && others.merchants)), software,
    mix, mixOk, topCat, fastest: null,
    hours, peakHour, peakShare, lateShare, hardestQuarter, streak,
    hq, countries, crossBorder, abroad,
    agents: { api: 0, mcp: 0, total: 0 }, automation: 0,
    rank: null, ranks: {}, vertical: null,
    cashback, yield: yld, returned,
    hoursIn: null, weeks: null, peakWeek: null, weekLabels: null, longestSession: null,
    twin: null, contact: null, payments: Math.round(num0(S.payments)) || null,
  };
  Y.scores = typeScores({
    countries: countries.length, crossBorder, ads: mixOk ? adsShare : 0, software,
    lateShare: hours ? lateShare : 0, yoy, agents: 0, automation: 0,
  });
  Y.type = bestType(Y.scores);
  const monthCache = new Map();
  Y.month = (m) => {
    if (m < 0 || m > 11) return null;
    if (!monthCache.has(m)) monthCache.set(m, monthOf(Y, m));
    return monthCache.get(m);
  };
  return Y;
}
function longDay(s) { const p = parseDate(s); return p && !p.bad ? `${MONTHS_LONG[p.m - 1]} ${p.d}` : null; }

function monthOf(Y, m) {
  const dim = daysIn(Y.year, m), s = Y.monthStart[m];
  const daily = Y.daily.slice(s, s + dim);
  let bi = 0;
  daily.forEach((v, i) => { if (v > daily[bi]) bi = i; });
  const spend = Y.spendM[m];
  const merchants = Y.merchants.filter((x) => x.monthly[m] > 0)
    .map((x) => ({ ...x, amount: x.monthly[m] })).sort((a, b) => b.amount - a.amount)
    .map((x, i) => ({ ...x, rank: i + 1, share: x.amount / Math.max(1, spend) }));
  const prev = m > 0 ? Y.spendM[m - 1] : 0;
  return {
    index: m, name: MONTHS_LONG[m], short: MONTHS[m], days: dim,
    spend, cards: Y.cardsM ? Y.cardsM[m] : null, daily,
    biggestDay: { day: bi + 1, amount: daily[bi], label: `${MONTHS_LONG[m]} ${bi + 1}` },
    merchants, delta: prev > 0 ? (spend - prev) / prev : null, isPeak: m === Y.peakMonth,
  };
}

/**
 * What a year can make, and what drops out and why, in the words the sheet uses. `list` is chapters.js's for it
 * (passed in, so this file stays free of the page's own modules).
 */
export function whatItMakes(Y, list) {
  const can = list.map((c) => c.kicker);
  const ids = new Set(list.map((c) => c.id));
  const drop = [];
  if (!ids.has('issued')) drop.push({ name: 'Cards', why: Y.cards ? 'only one card in the file' : 'no card column' });
  if (!ids.has('vendors')) drop.push({ name: 'Top vendors', why: 'fewer than three merchants' });
  if (!ids.has('mix')) drop.push({ name: 'Spend mix', why: 'the merchants did not say what kind of spend they were' });
  if (!ids.has('clock')) drop.push({ name: 'Peak hour', why: Y.hours ? 'no hour stood out' : 'no times in the file' });
  if (!ids.has('map')) drop.push({ name: 'Countries', why: Y.hq ? 'payments in fewer than three other countries' : 'no country column' });
  if (!ids.has('returned')) drop.push({ name: 'Cashback', why: 'none in the file' });
  if (!ids.has('standing')) drop.push({ name: 'Your type', why: 'nothing in the file leans one way' });
  drop.push({ name: 'Agents, Time signed in, your rank and your twin', why: 'only the app has those' });
  return { can, drop };
}

// ------------------------------------------------------------------ keeping it, and forgetting it

/** Keep the summary (never the rows) on this device, because they asked. */
export function keep(S) {
  try { localStorage.setItem(STORE, JSON.stringify({ summary: S, at: Date.now() })); return true; } catch (_) { return false; }
}
/** The summary kept on this device, or null. */
export function kept() {
  try {
    const raw = localStorage.getItem(STORE);
    if (!raw) return null;
    return checkSummary(JSON.parse(raw).summary);
  } catch (_) { return null; }
}
/** Gone from this device. */
export function forget() {
  try { localStorage.removeItem(STORE); } catch (_) { /* nothing kept */ }
  vendorCache.clear();
}

// ------------------------------------------------------------------ from the address

const b64url = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000)); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const unb64url = (s) => { const b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)); const u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; };

/** `#mine=…`: a summary carried in the link itself (raw deflate, base64url). The page drops it from the address at once. */
export async function unpackMine(str) {
  if (!/^[A-Za-z0-9_-]{8,}$/.test(str) || str.length > 4e6) throw new Error('not-summary');
  const json = new TextDecoder().decode(await inflate(unb64url(str)));
  return checkSummary(JSON.parse(json));
}
export async function packMine(S) {
  const cs = new CompressionStream('deflate-raw');
  const out = new Uint8Array(await new Response(new Blob([JSON.stringify(S)]).stream().pipeThrough(cs)).arrayBuffer());
  return b64url(out);
}

/**
 * `#src=http://127.0.0.1:PORT/TOKEN`: a summary handed over once by the MCP server on this same machine. Only a
 * loopback address is ever asked (anything else is refused before a request is made), without cookies or a referrer.
 */
export async function fetchHandoff(url) {
  const ok = /^http:\/\/(127\.0\.0\.1|localhost|\[::1\]):(\d{2,5})\/([A-Za-z0-9_-]{16,64})$/.exec(String(url));
  if (!ok) throw new Error('not-loopback');
  const res = await fetch(url, { method: 'GET', mode: 'cors', credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer' });
  if (!res.ok) throw new Error('handoff-gone');
  return checkSummary(await res.json());
}

/** The currency symbol for a summary's money ("$", "€", "£"). */
export const moneyOf = (code) => (R && R.money[String(code || '').toUpperCase()]) || '$';
export { TYPES };

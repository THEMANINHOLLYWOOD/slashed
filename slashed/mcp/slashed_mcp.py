#!/usr/bin/env python3
"""Wrapped MCP server: your own transactions, on your own machine, for an agent to work with.

An MCP server over stdio (JSON-RPC 2.0, protocol 2025-06-18), Python 3 standard library only. It reads a CSV (or an
.xlsx, or a Wrapped summary) of payments that you name, with the same rules the Wrapped site uses in the browser
(src/own.js, assets/own-rules.json), lets an agent look at it and tidy it, and turns it into a "Wrapped summary v1"
(docs/own-data.md) that the site plays as a reel.

Security model, in short (docs/own-data.md has it in full):
  - It runs as you, over stdio, and only for the client that started it. Nothing is listened for on any network,
    except open_reel's one-time handoff on 127.0.0.1 (below).
  - It makes no outbound network calls at all. No telemetry. stderr gets counts and errors, never the data.
  - It reads only files you name, and only regular files. Set SLASHED_DATA_DIR to confine every read and write to one
    folder.
  - What it reads lives in this process's memory and nowhere else, until `forget` or the process ends.
  - save_summary writes the summary to a path you name, readable by you alone (0600).
  - open_reel serves the summary once, to the Wrapped site in your browser: from 127.0.0.1 only, on a random port,
    under a random 128-bit token, for one request, for 60 seconds, to the site's own origins only.
  - reel_link puts the summary in the link itself. Anyone with that link can open it: it is for you, not to share.

Setup:
  Claude Code:    claude mcp add slashed -- python3 /abs/path/slashed/mcp/slashed_mcp.py
  Claude Desktop: see the README ("Your own data, through an agent").
"""

import base64
import csv
import datetime as dt
import io
import json
import math
import os
import re
import secrets
import stat
import sys
import threading
import unicodedata
import zipfile
import zlib
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from xml.etree import ElementTree as ET

PROTOCOL = '2025-06-18'
VERSION = '1.0.0'
FORMAT, SUMMARY_VERSION = 'slashed-summary', 1
SITE = 'https://slashed.inchipala.com'
SITES = ('https://slashed.inchipala.com', 'https://slashed-tau.vercel.app')
LOCAL_SITE = re.compile(r'^http://(localhost|127\.0\.0\.1)(:\d{2,5})?$')
MAX_FILE = 64 * 1024 * 1024
MAX_MERCHANTS = 500
CATS = ['ads', 'saas', 'travel', 'inventory', 'other']
CAT_LABEL = {'ads': 'Ads', 'saas': 'Software', 'travel': 'Travel', 'inventory': 'Inventory', 'other': 'Other'}
MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']


def log(msg):
    """Counts and errors only: never a row, a name or an amount."""
    sys.stderr.write(f'[slashed-mcp] {msg}\n')
    sys.stderr.flush()


class Refused(Exception):
    """Said to the agent as the tool's error."""


# ------------------------------------------------------------------ the rules (shared with the browser)

def norm(s):
    s = unicodedata.normalize('NFKD', str(s if s is not None else '').lower())
    s = ''.join(ch for ch in s if not unicodedata.combining(ch))
    s = re.sub(r'([a-z])(\d)', r'\1 \2', s)
    s = re.sub(r'(\d)([a-z])', r'\1 \2', s)
    return re.sub(r'[^a-z0-9]+', ' ', s).strip()


def has(hay, phrase):
    return f' {phrase} ' in f' {hay} '


def _rules_path():
    here = os.path.dirname(os.path.abspath(__file__))
    return os.path.join(here, '..', 'assets', 'own-rules.json')


class Rules:
    def __init__(self, raw):
        self.vendors = [dict(v, match=[m for m in (norm(x) for x in v['match']) if m]) for v in raw['vendors']]
        self.by_name = {norm(v['name']): v for v in self.vendors}
        self.countries = raw['countries']
        self.place = {}
        for c in self.countries:
            for k in [c['code'], c.get('iso3'), c['name'], c.get('short')] + list(c.get('aka', [])):
                if k:
                    self.place[norm(k)] = c
        phrases = lambda xs: sorted([p for p in (norm(x) for x in xs) if p], key=len, reverse=True)
        self.processors = set(raw['processors'])
        self.boilerplate = phrases(raw['boilerplate'])
        self.cities = phrases(raw['cities'])
        self.states = set(raw['states'])
        self.legal = set(raw['legal'])
        self.skip = phrases(raw['skip'])
        self.cashback = phrases(raw['cashback'])
        self.yield_words = phrases(raw['yield'])
        self.keywords = {k: phrases(v) for k, v in raw['keywords'].items()}
        self.mcc = raw['mcc']
        self.currencies = raw['currencies']
        self.money = raw['money']
        self._vendor_cache = {}

    def vendor_of(self, text):
        n = norm(text)
        if n in self._vendor_cache:
            return self._vendor_cache[n]
        best, length = None, 0
        for v in self.vendors:
            for t in v['match']:
                if len(t) > length and has(n, t):
                    best, length = v, len(t)
        if len(self._vendor_cache) > 20000:
            self._vendor_cache.clear()
        self._vendor_cache[n] = best
        return best

    def country_of(self, text):
        n = norm(text)
        return self.place.get(n) if n else None

    def country_by_code(self, code):
        code = str(code or '').upper()
        return next((c for c in self.countries if c['code'] == code), None)

    def cat_of_mcc(self, code):
        digits = re.sub(r'\D', '', str(code or ''))
        if not digits:
            return None
        n = int(digits)
        for cat, spans in self.mcc.items():
            if any(a <= n <= b for a, b in spans):
                return cat
        return None

    def cat_of_words(self, text):
        n = norm(text)
        if not n:
            return None
        for cat in ['ads', 'saas', 'travel', 'inventory']:
            if any(has(n, k) for k in self.keywords[cat]):
                return cat
        return None

    def clean_name(self, raw):
        """A merchant's name out of what a statement says (the same steps as own.js cleanName)."""
        s = str(raw or '').strip()
        star = re.match(r'^\s*([A-Za-z]{1,7})\s?\*\s*(.+)$', s)
        if star and star.group(1).lower() in self.processors:
            s = star.group(2)
        elif '*' in s:
            a, _, b = s.partition('*')
            s = a if len(a.strip()) >= 3 else b.replace('*', ' ')
        s = unicodedata.normalize('NFKD', s.lower())
        s = ''.join(ch for ch in s if not unicodedata.combining(ch))
        s = re.sub(r'\bhttps?://', ' ', s)
        s = re.sub(r'\bwww\.', ' ', s)
        s = re.sub(r'\.(com|net|org|io|co|so|ai|app|dev|us|uk)\b', ' ', s)
        s = re.sub(r'\b\d{1,2}/\d{1,2}(/\d{2,4})?\b', ' ', s)
        s = re.sub(r'\b\d{3}[-. ]\d{3}[-. ]\d{4}\b', ' ', s)
        s = re.sub(r'[x*]{2,}\d{2,}', ' ', s)
        s = re.sub(r'#\s*\d+', ' ', s)
        s = re.sub(r'\b(store|str|location|loc|terminal|term|ref|reference|id)\s*\d+\b', ' ', s)
        s = re.sub(r"[^a-z0-9&' ]+", ' ', s).replace("'", '')
        t = [w for w in s.split() if not re.match(r'^\d{2,}$', w)
             and not (re.search(r'\d', w) and len(w) >= 4 and len(re.findall(r'\d', w)) >= 2)
             and not re.match(r'^x+$', w)]

        def starts(p):
            q = p.split(' ')
            return len(q) if len(t) >= len(q) and t[:len(q)] == q else 0

        def ends(p):
            q = p.split(' ')
            o = len(t) - len(q)
            return len(q) if o > 0 and t[o:] == q else 0

        again = True
        while again and len(t) > 1:
            again = False
            for p in self.boilerplate:
                k = starts(p)
                if k and k < len(t):
                    t = t[k:]
                    again = True
                    break
            if len(t) > 1 and t[0] == 'on' and re.match(r'^\d', t[1]):
                t = t[2:]
                again = True
        again = True
        while again and len(t) > 1:
            again = False
            last = t[-1]
            if last in self.states or last in self.legal or re.match(r'^\d+$', last) or (last in self.processors and len(t) > 2):
                t.pop()
                again = True
                continue
            for c in self.cities:
                k = ends(c)
                if k:
                    t = t[:len(t) - k]
                    again = True
                    break
        if len(t) > 1 and t[0] == 'the':
            t = t[1:]
        if not t:
            t = [w for w in norm(raw).split(' ') if re.search(r'[a-z]', w)][:2]
        if not t:
            return 'Unnamed', 'unnamed'
        t = t[:4]
        title = lambda w: w.upper() if len(w) <= 3 and not re.search(r'[aeiouy]', w) else w[:1].upper() + w[1:]
        name = ' '.join(title(w) for w in t)
        core = [w for w in t if w not in self.legal and w not in ('&', 'and')]
        return name, ' '.join((core or t)[:2])


def load_rules():
    try:
        with open(_rules_path(), encoding='utf-8') as f:
            return Rules(json.load(f))
    except OSError as err:
        raise SystemExit(f'slashed-mcp: could not read the rules file next to the site ({err}); run it from inside the slashed folder')


R = None

# ------------------------------------------------------------------ files

def data_root():
    root = os.environ.get('SLASHED_DATA_DIR', '').strip()
    return os.path.realpath(os.path.expanduser(root)) if root else None


def safe_path(path, writing=False):
    """A path the user named: inside SLASHED_DATA_DIR when that is set, and (to read) a regular file."""
    if not isinstance(path, str) or not path.strip():
        raise Refused('Give a path to a file.')
    p = os.path.realpath(os.path.expanduser(path.strip()))
    root = data_root()
    if root and os.path.commonpath([root, p]) != root:
        raise Refused(f'That path is outside SLASHED_DATA_DIR ({root}).')
    if writing:
        parent = os.path.dirname(p)
        if not os.path.isdir(parent):
            raise Refused('The folder for that file does not exist.')
        if os.path.lexists(path) and os.path.islink(os.path.expanduser(path.strip())):
            raise Refused('That path is a link. Name the file itself.')
        if os.path.exists(p) and not stat.S_ISREG(os.stat(p).st_mode):
            raise Refused('That path is not a regular file.')
        return p
    try:
        st = os.stat(p)
    except OSError:
        raise Refused('No file at that path.')
    if not stat.S_ISREG(st.st_mode):
        raise Refused('That path is not a regular file.')
    if st.st_size > MAX_FILE:
        raise Refused('That file is over 64 MB. Export one year, or fewer columns.')
    return p


def decode(raw):
    for enc in ('utf-8-sig', 'utf-16') if raw[:2] in (b'\xff\xfe', b'\xfe\xff') else ('utf-8-sig', 'cp1252', 'latin-1'):
        try:
            return raw.decode(enc)
        except UnicodeDecodeError:
            continue
    return raw.decode('latin-1', errors='replace')


def sniff(text):
    lines = [l for l in re.split(r'\r?\n', text) if l.strip()][:30]
    best, score = ',', -1
    for d in [',', ';', '\t', '|']:
        counts = []
        for l in lines:
            n, q = 0, False
            for ch in l:
                if ch == '"':
                    q = not q
                elif ch == d and not q:
                    n += 1
            counts.append(n)
        freq = {}
        for n in counts:
            if n > 0:
                freq[n] = freq.get(n, 0) + 1
        top = max(freq.values()) if freq else 0
        s = top + (0.5 if d == ',' else 0)
        if top > 0 and s > score:
            score, best = s, d
    return best


DATE_HINT = re.compile(r'\d{1,4}[/\-.]\d{1,2}[/\-.]\d{1,4}|\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b.*\d', re.I)
NUM_HINT = re.compile(r'^[\s(\-−+]*[^\d\s]{0,4}\s?[\d.,\s]+\)?\s*(cr|dr)?[-]?$', re.I)
looks_date = lambda s: bool(DATE_HINT.search(s))
looks_num = lambda s: bool(NUM_HINT.match(s)) and bool(re.search(r'\d', s))


def table_of(rows, delim):
    widths = {}
    for r in rows[:200]:
        widths[len(r)] = widths.get(len(r), 0) + 1
    modal = sorted(widths.items(), key=lambda kv: (-kv[1], -kv[0]))[0][0] if widths else 0
    h = -1
    for i in range(min(25, len(rows) - 1)):
        r = rows[i]
        cells = [c for c in r if c != '']
        if len(cells) < 2 or len(cells) < modal * 0.6:
            continue
        words = len([c for c in cells if re.search(r'[a-z]', c, re.I) and not looks_date(c) and not looks_num(c)])
        if words >= max(2, len(cells) * 0.6):
            nxt = rows[i + 1] if i + 1 < len(rows) else None
            if nxt and any(looks_date(c) or looks_num(c) for c in nxt):
                h = i
                break
        if any(looks_date(c) for c in r) and any(looks_num(c) for c in r):
            break
    width = max(modal, len(rows[h]) if h >= 0 else 0)
    header = [c or f'Column {i + 1}' for i, c in enumerate(rows[h])] if h >= 0 else [f'Column {i + 1}' for i in range(width)]
    while len(header) < width:
        header.append(f'Column {len(header) + 1}')
    body = []
    for r in rows[h + 1:]:
        if len([c for c in r if c != '']) < 2:
            continue
        o = r[:len(header)]
        o += [''] * (len(header) - len(o))
        body.append(o)
    return {'delim': delim, 'header': header, 'rows': body, 'headed': h >= 0}


def read_table(text, delim=None):
    text = text.lstrip('﻿')
    d = delim or sniff(text)
    rows = [[c.strip() for c in r] for r in csv.reader(io.StringIO(text, newline=''), delimiter=d)]
    rows = [r for r in rows if any(c != '' for c in r)]
    return table_of(rows, d)


def read_xlsx(path):
    """The first sheet of an .xlsx as rows of text: it is a zip of XML, read with the standard library."""
    try:
        z = zipfile.ZipFile(path)
    except zipfile.BadZipFile:
        raise Refused('That spreadsheet could not be opened. Save it as CSV and try again.')
    with z:
        for info in z.infolist():
            if info.file_size > 256 * 1024 * 1024:
                raise Refused('That spreadsheet is too big to open here. Save it as CSV.')

        def xml(name):
            try:
                data = z.read(name)
            except KeyError:
                return None
            if b'<!DOCTYPE' in data or b'<!ENTITY' in data:
                raise Refused('That spreadsheet has parts that are not read here. Save it as CSV.')
            return ET.fromstring(data)

        ns = {'m': 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}
        shared = []
        ss = xml('xl/sharedStrings.xml')
        if ss is not None:
            for si in ss.findall('m:si', ns):
                shared.append(''.join(t.text or '' for t in si.iter('{%s}t' % ns['m'])))
        path_in = 'xl/worksheets/sheet1.xml'
        wb, rels = xml('xl/workbook.xml'), xml('xl/_rels/workbook.xml.rels')
        if wb is not None and rels is not None:
            first = wb.find('m:sheets/m:sheet', ns)
            rid = first.get('{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id') if first is not None else None
            for rel in rels:
                if rel.get('Id') == rid:
                    t = rel.get('Target')
                    path_in = t[1:] if t.startswith('/') else f'xl/{t}'
        sheet = xml(path_in)
        if sheet is None:
            raise Refused('That spreadsheet has no sheet to read. Save it as CSV.')

        def col(ref):
            n = 0
            for ch in re.sub(r'\d+', '', ref):
                n = n * 26 + (ord(ch) - 64)
            return n - 1

        rows = []
        for r in sheet.iter('{%s}row' % ns['m']):
            out = []
            for c in r.findall('m:c', ns):
                t, v = c.get('t'), c.find('m:v', ns)
                if t == 's':
                    text = shared[int(v.text)] if v is not None and v.text and v.text.isdigit() and int(v.text) < len(shared) else ''
                elif t == 'inlineStr':
                    text = ''.join(x.text or '' for x in c.iter('{%s}t' % ns['m']))
                else:
                    text = v.text if v is not None and v.text else ''
                i = col(c.get('r')) if c.get('r') else len(out)
                while len(out) < i:
                    out.append('')
                if len(out) == i:
                    out.append(str(text).strip())
                else:
                    out[i] = str(text).strip()
            if any(x != '' for x in out):
                rows.append(out)
        return rows


# ------------------------------------------------------------------ cells

MON = {'jan': 1, 'feb': 2, 'mar': 3, 'apr': 4, 'may': 5, 'jun': 6, 'jul': 7, 'aug': 8, 'sep': 9, 'oct': 10, 'nov': 11, 'dec': 12}
full_year = lambda y: (2000 + y if y < 70 else 1900 + y) if y < 100 else y


def days_in(y, m):
    """Days in month m (0-11) of year y."""
    nxt = dt.date(y + (m == 11), (m + 1) % 12 + 1, 1)
    return (nxt - dt.timedelta(days=1)).day


def ok_date(y, m, d):
    return 1990 <= y <= 2100 and 1 <= m <= 12 and 1 <= d <= days_in(y, m - 1)


TIME_RE = re.compile(r'(?:^|[\sT])(\d{1,2}):(\d{2})(?::\d{2}(?:\.\d+)?)?\s*([ap])?\.?\s*m?\.?', re.I)


def parse_date(cell, order='mdy'):
    s = str(cell if cell is not None else '').strip()
    if not s:
        return None
    h = None
    if re.match(r'^\d{5}(\.\d+)?$', s):
        v = float(s)
        if 20000 < v < 80000:
            t = dt.datetime(1970, 1, 1) + dt.timedelta(milliseconds=round((v - 25569) * 86400000))
            frac = v % 1
            return {'y': t.year, 'm': t.month, 'd': t.day, 'h': math.floor(frac * 24 + 1e-6) if frac > 0 else None}
    tm = TIME_RE.search(s)
    if tm:
        hh = int(tm.group(1))
        if tm.group(3):
            pm = tm.group(3).lower() == 'p'
            hh = (12 if pm else 0) if hh == 12 else hh + 12 if pm else hh
        if 0 <= hh <= 23:
            h = hh
        s = s[:tm.start()] + ' ' + s[tm.end():]
    m = re.search(r'(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})', s)
    if m:
        y, mo, d = int(m.group(1)), int(m.group(2)), int(m.group(3))
        return {'y': y, 'm': mo, 'd': d, 'h': h} if ok_date(y, mo, d) else None
    m = re.match(r'^\s*(\d{4})(\d{2})(\d{2})\s*$', s)
    if m:
        y, mo, d = int(m.group(1)), int(m.group(2)), int(m.group(3))
        return {'y': y, 'm': mo, 'd': d, 'h': h} if ok_date(y, mo, d) else None
    m = re.search(r'(\d{1,2})(?:st|nd|rd|th)?[\s\-/.]+([a-z]{3,9})\.?[\s\-/.,]+(\d{2,4})', s, re.I)
    if m and m.group(2).lower()[:3] in MON:
        mo, y, d = MON[m.group(2).lower()[:3]], full_year(int(m.group(3))), int(m.group(1))
        return {'y': y, 'm': mo, 'd': d, 'h': h} if ok_date(y, mo, d) else None
    m = re.search(r'([a-z]{3,9})\.?[\s\-/.]+(\d{1,2})(?:st|nd|rd|th)?,?[\s\-/.]+(\d{2,4})', s, re.I)
    if m and m.group(1).lower()[:3] in MON:
        mo, y, d = MON[m.group(1).lower()[:3]], full_year(int(m.group(3))), int(m.group(2))
        return {'y': y, 'm': mo, 'd': d, 'h': h} if ok_date(y, mo, d) else None
    m = re.search(r'(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})', s)
    if m:
        p1, p2, y = int(m.group(1)), int(m.group(2)), full_year(int(m.group(3)))
        mo, d = (p2, p1) if order == 'dmy' else (p1, p2)
        return {'y': y, 'm': mo, 'd': d, 'h': h, 'p1': p1, 'p2': p2} if ok_date(y, mo, d) else {'bad': True, 'p1': p1, 'p2': p2}
    return None


def scan_dates(table, col):
    dm = md = dots = n = 0
    for r in table['rows']:
        s = r[col] if col < len(r) else ''
        if not s:
            continue
        p = parse_date(s, 'mdy')
        if not p or 'p1' not in p:
            continue
        n += 1
        if p['p1'] > 12 and p['p2'] <= 12:
            dm += 1
        if p['p2'] > 12 and p['p1'] <= 12:
            md += 1
        if re.search(r'\d\.\d', s):
            dots += 1
    order, ambiguous = 'mdy', False
    if dm and not md:
        order = 'dmy'
    elif md and not dm:
        order = 'mdy'
    elif dm or md:
        order = 'dmy' if dm > md else 'mdy'
    elif n:
        ambiguous, order = True, ('dmy' if dots > n / 2 else 'mdy')
    years = {}
    for r in table['rows']:
        p = parse_date(r[col] if col < len(r) else '', order)
        if p and not p.get('bad'):
            years[p['y']] = years.get(p['y'], 0) + 1
    return {'order': order, 'ambiguous': ambiguous, 'years': years}


def decimal_of(values):
    comma = dot = 0
    for v in values:
        s = re.sub(r'\s*(cr|dr)\.?$', '', str(v), flags=re.I)
        s = re.sub(r'[)\-−\s]+$', '', s)
        if re.search(r'\d,\d{1,2}$', s):
            comma += 1
        elif re.search(r'\d\.\d{1,2}$', s):
            dot += 1
    return ',' if comma > dot else '.'


def parse_money(cell, dec='.'):
    s = str(cell if cell is not None else '').strip()
    if not s:
        return None
    neg, cr = False, None
    tail = re.search(r'\s*\b(cr|dr)\.?$', s, re.I)
    if tail:
        cr = tail.group(1).lower() == 'cr'
        s = s[:tail.start()]
    if re.match(r'^\(.*\)$', s):
        neg, s = True, s[1:-1]
    if re.match(r'^[^\d]*[-−–]', s) or re.search(r'[-−–]\s*$', s):
        neg = True
    s = re.sub(r'[^\d.,]', '', s)
    if not re.search(r'\d', s):
        return None
    s = s.replace('.', '').replace(',', '.', 1) if dec == ',' else s.replace(',', '')
    try:
        v = float(s)
    except ValueError:
        return None
    if not math.isfinite(v):
        return None
    return {'v': -v if neg else v, 'cr': cr}


CUR_RE = re.compile(r'(US\$|CA\$|C\$|A\$|NZ\$|HK\$|MX\$|R\$|S\$|[$€£¥₹₩₪₺]|\b[A-Z]{3}\b|zł|kr)')


def currency_in(values):
    seen = {}
    for v in values:
        m = CUR_RE.search(str(v))
        if m and m.group(1) in R.currencies:
            c = R.currencies[m.group(1)]
            seen[c] = seen.get(c, 0) + 1
    return max(seen.items(), key=lambda kv: kv[1])[0] if seen else None


# ------------------------------------------------------------------ which column is which

FIELDS = ['date', 'time', 'amount', 'debit', 'credit', 'desc', 'category', 'mcc', 'country', 'card', 'type', 'currency']
FIELD_NAMES = {'date': 'Date', 'time': 'Time', 'amount': 'Amount', 'debit': 'Money out', 'credit': 'Money in', 'desc': 'Merchant',
               'category': 'Category', 'mcc': 'MCC', 'country': 'Country', 'card': 'Card', 'type': 'Debit or credit', 'currency': 'Currency'}
HEAD = {
    'date': [r'^(transaction|trans|txn|purchase|posting|posted|booking|value)?\s*date$', r'date|datetime|timestamp|when'],
    'time': [r'^(transaction |trans )?time$', r'\btime\b|hour'],
    'amount': [r'^(transaction |billing |net |txn )?amount( \(?[a-z$€£]{1,4}\)?)?$', r'amount|^amt|value|^total$|^sum$'],
    'debit': [r'^(debit|withdrawals?|money out|paid out|spent|outflow|charges?)( amount)?$', r'debit|withdraw|money out|outflow'],
    'credit': [r'^(credit|deposits?|money in|paid in|inflow|refunds?)( amount)?$', r'credit(?! card)|deposit|money in|inflow'],
    'desc': [r'^(merchant|merchant name|payee|vendor|counterparty|supplier)$', r'merchant|payee|vendor|description|details|memo|narrative|name|transaction|particulars|reference'],
    'category': [r'^(category|categories|expense category|spend category)$', r'categor|expense type|spend type|mcc desc'],
    'mcc': [r'^mcc$|merchant category code|^mcc code$', r'\bmcc\b'],
    'country': [r'^(merchant )?country( code)?$', r'country'],
    'card': [r'^(card|card number|card last ?4|last ?4|last four|card ending)$', r'card|last ?4|last four|cardholder|card member'],
    'type': [r'^(type|transaction type|dr/cr|cr/dr|debit/credit|credit/debit|direction)$', r'^type\b|transaction type'],
    'currency': [r'^(currency|currency code|curr)$', r'^currency|^curr\b'],
}
AWAY = re.compile(r'original|foreign|local|balance|exchange|rate|fee|tax|tip|running|available|limit')


def is_date(v):
    """A date either way round: 15/03 is only a date day first."""
    p = parse_date(v)
    return bool(p) and (not p.get('bad') or not parse_date(v, 'dmy').get('bad'))


def profile(table):
    sample = table['rows'][:400]
    out = []
    for i, h in enumerate(table['header']):
        vals = [r[i] for r in sample if i < len(r) and r[i] != '']
        n = max(1, len(vals))
        date = len([v for v in vals if is_date(v)]) / n
        money = len([v for v in vals if looks_num(v) and parse_money(v) is not None]) / n
        words = len([v for v in vals if re.search(r'[a-z]{2}', v, re.I)]) / n
        time = len([v for v in vals if re.match(r'^\d{1,2}:\d{2}', v)]) / n
        place = len([v for v in vals if R.country_of(v)]) / n
        out.append({'i': i, 'head': norm(h), 'fill': len(vals) / max(1, len(sample)), 'date': date, 'money': money, 'words': words,
                    'time': time, 'place': place, 'distinct': len(set(vals)), 'len': sum(len(v) for v in vals) / n})
    return out


def guess_map(table):
    P, used, M = profile(table), set(), {}

    def pick(field, ok, fallback=None):
        exact, loose = HEAD[field]

        def score(c):
            s = 3 if re.search(exact, c['head']) else 2 if re.search(loose, c['head']) else 0
            return s - (2.5 if field != 'currency' and AWAY.search(c['head']) else 0)
        cand = sorted([c for c in P if c['i'] not in used and c['fill'] > 0.05 and ok(c) and score(c) > 0],
                      key=lambda c: (-score(c), -c['fill']))
        c = cand[0] if cand else None
        if not c and fallback:
            fb = sorted([x for x in P if x['i'] not in used and fallback(x)], key=lambda x: -x['fill'])
            c = fb[0] if fb else None
        if c:
            used.add(c['i'])
        return c['i'] if c else -1

    M['date'] = pick('date', lambda c: c['date'] > 0.6, lambda c: c['date'] > 0.85)
    M['debit'] = pick('debit', lambda c: c['money'] > 0.3)
    M['credit'] = pick('credit', lambda c: c['money'] > 0.3)
    M['amount'] = pick('amount', lambda c: c['money'] > 0.6,
                       (lambda c: c['money'] > 0.9 and c['date'] < 0.5 and c['distinct'] > 5) if M['debit'] < 0 else None)
    if M['amount'] >= 0 and not (M['debit'] >= 0 and M['credit'] >= 0):
        used.discard(M['debit'])
        used.discard(M['credit'])
        M['debit'] = M['credit'] = -1
    if M['amount'] >= 0 and M['debit'] >= 0 and M['credit'] >= 0:
        used.discard(M['amount'])
        M['amount'] = -1
    M['time'] = pick('time', lambda c: c['time'] > 0.6)
    M['mcc'] = pick('mcc', lambda c: c['money'] > 0.6)
    M['country'] = pick('country', lambda c: c['place'] > 0.5, lambda c: c['place'] > 0.8 and c['words'] > 0.5 and c['distinct'] >= 2)
    M['type'] = pick('type', lambda c: c['distinct'] <= 12 and c['words'] > 0.8)
    M['currency'] = pick('currency', lambda c: c['distinct'] <= 30)
    M['category'] = pick('category', lambda c: c['words'] > 0.6)
    M['card'] = pick('card', lambda c: True)
    M['desc'] = pick('desc', lambda c: c['words'] > 0.5, lambda c: c['words'] > 0.7 and c['len'] > 6)
    return M


# ------------------------------------------------------------------ rows → transactions

def read_rows(table, M, order='mdy', sign='auto'):
    at = lambda r, k: (r[M[k]] if M.get(k, -1) >= 0 and M[k] < len(r) else '')
    dec = decimal_of([v for r in table['rows'][:500] for v in (at(r, 'amount'), at(r, 'debit'), at(r, 'credit')) if v])
    spend_sign = -1 if sign == 'neg' else 1
    if sign == 'auto' and M.get('amount', -1) >= 0 and M.get('type', -1) < 0:
        neg = pos = 0
        for r in table['rows']:
            m = parse_money(at(r, 'amount'), dec)
            if m and m['cr'] is None and m['v']:
                if m['v'] < 0:
                    neg += 1
                else:
                    pos += 1
        spend_sign = -1 if neg > pos else 1
    tx, inflow, skipped, bad = [], [], 0, 0
    for r in table['rows']:
        p = parse_date(at(r, 'date'), order)
        if not p or p.get('bad'):
            bad += 1
            continue
        if p.get('h') is None and M.get('time', -1) >= 0:
            t = parse_date(f"2000-01-01 {at(r, 'time')}")
            if t and t.get('h') is not None:
                p['h'] = t['h']
        out = inn = 0.0
        if M.get('debit', -1) >= 0 or M.get('credit', -1) >= 0:
            dv, cv = parse_money(at(r, 'debit'), dec), parse_money(at(r, 'credit'), dec)
            if dv and dv['v']:
                out = abs(dv['v'])
            if cv and cv['v']:
                inn = abs(cv['v'])
            if not out and not inn and M.get('amount', -1) >= 0:
                m = parse_money(at(r, 'amount'), dec)
                if m:
                    if m['v'] * spend_sign > 0:
                        out = abs(m['v'])
                    else:
                        inn = abs(m['v'])
        else:
            m = parse_money(at(r, 'amount'), dec)
            if not m:
                bad += 1
                continue
            kind = norm(at(r, 'type'))
            if m['cr'] is not None:
                if m['cr']:
                    inn = abs(m['v'])
                else:
                    out = abs(m['v'])
            elif kind and re.search(r'\b(credit|refund|return|deposit|reversal|payment received|cr)\b', kind):
                inn = abs(m['v'])
            elif kind and re.search(r'\b(debit|purchase|sale|charge|withdrawal|fee|dr|spend|payment)\b', kind):
                out = abs(m['v'])
            elif m['v'] * spend_sign > 0:
                out = abs(m['v'])
            else:
                inn = abs(m['v'])
        desc = at(r, 'desc') or at(r, 'category') or ''
        nd = norm(desc)
        if any(has(nd, k) for k in R.skip):
            skipped += 1
            continue
        if inn > 0 and not out:
            kind = 'cashback' if any(has(nd, k) for k in R.cashback) else 'yield' if any(has(nd, k) for k in R.yield_words) else None
            if kind:
                inflow.append({'y': p['y'], 'm': p['m'], 'd': p['d'], 'amt': inn, 'kind': kind})
            continue
        if not out > 0:
            continue
        c = R.country_of(at(r, 'country')) if M.get('country', -1) >= 0 else None
        card = at(r, 'card')
        last4 = re.search(r'(\d{4})\D*$', card)
        tx.append({'y': p['y'], 'm': p['m'], 'd': p['d'], 'h': p.get('h'), 'amt': out, 'desc': desc,
                   'cat': at(r, 'category'), 'mcc': at(r, 'mcc'), 'country': c['code'] if c else None,
                   'card': (last4.group(1) if last4 else norm(card)) if card else None})
    cur = currency_in([at(r, 'currency') for r in table['rows'][:500]]) if M.get('currency', -1) >= 0 else None
    cur = cur or currency_in([v for r in table['rows'][:500] for v in (at(r, 'amount'), at(r, 'debit'))]) or 'USD'
    return {'tx': tx, 'inflow': inflow, 'skipped': skipped, 'bad': bad, 'spend_sign': spend_sign, 'currency': cur}


# ------------------------------------------------------------------ the session: one file in memory

def iso(y, m, d):
    return f'{y:04d}-{m:02d}-{d:02d}'


def doy(y, m, d):
    return (dt.date(y, m, d) - dt.date(y, 1, 1)).days


r2 = lambda v: round(v + 0.0, 2)


class Session:
    def __init__(self):
        self.reset()

    def reset(self):
        self.path = None
        self.kind = None          # 'table' | 'summary'
        self.table = None
        self.summary_in = None
        self.map = None
        self.order, self.ambiguous, self.sign = 'mdy', False, 'auto'
        self.read = None
        self.year = None
        self.name, self.first, self.home = '', '', None
        self.edits = {'rename': {}, 'exclude': [], 'category': {}}
        self._tx = None

    # ---- loading
    def load(self, path, delimiter=None, date_order=None, sign=None):
        p = safe_path(path)
        self.reset()
        self.path = p
        low = p.lower()
        if low.endswith(('.xls', '.numbers', '.pdf', '.ofx', '.qfx')):
            raise Refused('That kind of file is not read here. Save it as CSV and load that.')
        if low.endswith('.xlsx'):
            self.kind = 'table'
            self.table = table_of(read_xlsx(p), ',')
        else:
            with open(p, 'rb') as f:
                text = decode(f.read())
            if text.strip().startswith('{'):
                try:
                    S = json.loads(text)
                except ValueError:
                    raise Refused('That file is not a table of payments or a Wrapped summary.')
                check_summary(S)
                self.kind, self.summary_in = 'summary', S
                self.year = int(S['year'])
                self.name, self.first, self.home = S.get('name', ''), S.get('first', ''), S.get('home')
                log(f'loaded a summary for {self.year}')
                return
            self.kind = 'table'
            self.table = read_table(text, delimiter if delimiter in (',', ';', '\t', '|') else None)
        if not self.table['rows']:
            raise Refused('No rows were found in that file.')
        self.map = guess_map(self.table)
        if self.map['date'] >= 0:
            d = scan_dates(self.table, self.map['date'])
            self.order, self.ambiguous = d['order'], d['ambiguous']
        if date_order in ('mdy', 'dmy'):
            self.order = date_order
        if sign in ('pos', 'neg', 'auto'):
            self.sign = sign
        self.reread()
        log(f"loaded {len(self.table['rows'])} rows, {len(self.read['tx'])} payments out")

    def reread(self):
        self.read = read_rows(self.table, self.map, self.order, self.sign)
        self._tx = None
        ys = self.years()
        if ys and self.year not in [y['year'] for y in ys]:
            self.year = ys[0]['year']

    def need(self):
        if not self.kind:
            raise Refused('Nothing is loaded. Call load_transactions with the path to a CSV first.')

    def need_table(self):
        self.need()
        if self.kind != 'table':
            raise Refused('A summary is loaded, not a table of payments: this needs the payments themselves.')

    def years(self):
        if self.kind == 'summary':
            return [{'year': int(self.summary_in['year']), 'rows': self.summary_in.get('payments', 0)}]
        n = {}
        for t in self.read['tx']:
            n[t['y']] = n.get(t['y'], 0) + 1
        return sorted([{'year': y, 'rows': k} for y, k in n.items()], key=lambda x: (-x['rows'], -x['year']))

    # ---- every payment, named and sorted the way the summary will have it
    def tx(self):
        """Each payment with its merchant (cleaned, grouped, renamed) and category, after the edits. Excluded ones are left out."""
        if self._tx is not None:
            return self._tx
        low = lambda s: str(s).lower()
        rename = {low(a): b for a, b in self.edits['rename'].items()}
        exclude = set(low(x) for x in self.edits['exclude'])
        recat = {low(a): b for a, b in self.edits['category'].items()}
        groups, rows = {}, []
        for t in self.read['tx']:
            v = R.vendor_of(t['desc'])
            if v:
                nm, key = v['name'], 'v:' + v['name']
            else:
                nm, k = R.clean_name(t['desc'])
                key = 'g:' + k
            if low(nm) in rename:
                nm = rename[low(nm)]
                key = 'r:' + low(nm)
            cat = R.cat_of_mcc(t['mcc']) or (v and v['cat']) or R.cat_of_words(t['cat']) or R.cat_of_words(t['desc']) or 'other'
            g = groups.setdefault(key, {'names': {}, 'cats': {}})
            g['names'][nm] = g['names'].get(nm, 0) + 1
            g['cats'][cat] = g['cats'].get(cat, 0) + t['amt']
            rows.append((t, key, nm))
        top = lambda m: sorted(m.items(), key=lambda kv: (-kv[1], len(str(kv[0]))))[0][0]
        named = {k: top(g['names']) for k, g in groups.items()}
        cats = {k: top(g['cats']) for k, g in groups.items()}
        out = []
        for t, key, nm in rows:
            name = named[key]
            if low(name) in exclude or low(nm) in exclude:
                continue
            cat = recat.get(low(name)) or cats[key]
            out.append(dict(t, merchant=name, category=cat if cat in CATS else 'other'))
        self._tx = out
        return out

    # ---- the summary
    def summary(self, year=None):
        self.need()
        if self.kind == 'summary':
            S = dict(self.summary_in)
            if self.name:
                S['name'] = self.name
            if self.first:
                S['first'] = self.first
            return S
        year = int(year or self.year or 0)
        if not year:
            raise Refused('No dated payments were found. Check the date and amount columns with describe and set_mapping.')
        rows = [t for t in self.tx() if t['y'] == year]
        if not rows:
            raise Refused(f'No payments in {year}.')
        days = 366 if days_in(year, 1) == 29 else 365
        daily = [0.0] * days
        merchants, countries, cards = {}, {}, {}
        hours = [0] * 24
        timed = midnight = with_card = with_country = 0
        biggest = 0.0
        first0 = last0 = None
        home_count = {}
        for t in rows:
            if t['country']:
                home_count[t['country']] = home_count.get(t['country'], 0) + 1
        home = self.home or (max(home_count.items(), key=lambda kv: kv[1])[0] if home_count else None)
        for t in rows:
            i = doy(t['y'], t['m'], t['d'])
            daily[i] += t['amt']
            biggest = max(biggest, t['amt'])
            first0 = i if first0 is None else min(first0, i)
            last0 = i if last0 is None else max(last0, i)
            M = merchants.setdefault(t['merchant'], {'name': t['merchant'], 'category': t['category'], 'total': 0.0, 'count': 0, 'monthly': [0.0] * 12})
            M['total'] += t['amt']
            M['count'] += 1
            M['monthly'][t['m'] - 1] += t['amt']
            if t['h'] is not None:
                timed += 1
                hours[t['h']] += 1
                midnight += t['h'] == 0
            if t['card']:
                with_card += 1
                cards[t['card']] = min(cards.get(t['card'], 11), t['m'] - 1)
            if t['country']:
                with_country += 1
            if t['country'] and home and t['country'] != home:
                c = countries.setdefault(t['country'], {'code': t['country'], 'total': 0.0, 'payments': 0, 'monthly': [0.0] * 12,
                                                        'biggest': 0.0, 'biggest_date': None, 'first': None, 'vendors': set(), 'cats': {}})
                c['total'] += t['amt']
                c['payments'] += 1
                c['monthly'][t['m'] - 1] += t['amt']
                if t['amt'] > c['biggest']:
                    c['biggest'], c['biggest_date'] = t['amt'], iso(t['y'], t['m'], t['d'])
                if c['first'] is None or i < c['first'][0]:
                    c['first'] = (i, iso(t['y'], t['m'], t['d']))
                c['vendors'].add(t['merchant'])
                c['cats'][t['category']] = c['cats'].get(t['category'], 0) + t['amt']
        ms = sorted(merchants.values(), key=lambda m: -m['total'])
        for m in ms:
            m['total'] = r2(m['total'])
            m['monthly'] = [r2(v) for v in m['monthly']]
        listed, rest = ms[:MAX_MERCHANTS], ms[MAX_MERCHANTS:]
        n = len(rows)
        S = {'format': FORMAT, 'version': SUMMARY_VERSION, 'year': year}
        if self.name.strip():
            S['name'] = self.name.strip()[:60]
        if self.first.strip():
            S['first'] = self.first.strip()[:30]
        S['currency'] = self.read['currency'] or 'USD'
        if home and with_country >= n * 0.3:
            S['home'] = home
        if first0 is not None:
            S['range'] = [iso_of_doy(year, first0), iso_of_doy(year, last0)]
        S['daily'] = [r2(v) for v in daily]
        S['payments'] = n
        S['merchants'] = listed
        if rest:
            cats = {}
            for m in rest:
                cats[m['category']] = r2(cats.get(m['category'], 0) + m['total'])
            S['others'] = {'merchants': len(rest), 'software': len([m for m in rest if m['category'] == 'saas']),
                           'total': r2(sum(m['total'] for m in rest)),
                           'monthly': [r2(sum(m['monthly'][i] for m in rest)) for i in range(12)], 'categories': cats}
        if 'home' in S and countries:
            S['countries'] = [{'code': c['code'], 'total': r2(c['total']), 'payments': c['payments'], 'monthly': [r2(v) for v in c['monthly']],
                               'biggest': r2(c['biggest']), 'biggest_date': c['biggest_date'], 'first_date': c['first'][1],
                               'vendors': len(c['vendors']), 'category': max(c['cats'].items(), key=lambda kv: kv[1])[0]}
                              for c in sorted(countries.values(), key=lambda c: -c['total'])]
        if timed >= n * 0.5 and len([h for h in hours if h]) >= 3 and midnight < timed * 0.8:
            S['hours'] = hours
        if with_card >= n * 0.5 and cards:
            monthly = [0] * 12
            for m in cards.values():
                monthly[m] += 1
            S['cards'] = {'count': len(cards), 'monthly': monthly}
        if biggest > 0:
            S['biggest_charge'] = r2(biggest)
        back = lambda kind: r2(sum(x['amt'] for x in self.read['inflow'] if x['y'] == year and x['kind'] == kind))
        if back('cashback') > 0:
            S['cashback'] = back('cashback')
        if back('yield') > 0:
            S['yield'] = back('yield')
        prior = [t for t in self.tx() if t['y'] == year - 1]
        if prior:
            S['prior'] = {'year': year - 1, 'spend': r2(sum(t['amt'] for t in prior)), 'months': len(set(t['m'] for t in prior))}
        return S


def iso_of_doy(year, i):
    t = dt.date(year, 1, 1) + dt.timedelta(days=i)
    return iso(t.year, t.month, t.day)


def check_summary(S):
    if not isinstance(S, dict) or S.get('format') != FORMAT:
        raise Refused('That file is not a Wrapped summary.')
    if S.get('version') != SUMMARY_VERSION:
        raise Refused('That summary is from another version of Wrapped.')
    y = S.get('year')
    if not isinstance(y, int) or not 1990 <= y <= 2100:
        raise Refused('That summary does not say which year it is.')
    d = S.get('daily')
    if not isinstance(d, list) or not 365 <= len(d) <= 366:
        raise Refused('That summary is missing its days.')
    return S


def makes(S):
    """What the reel can make of a summary, and what drops out and why (the same rules as chapters.js)."""
    spend = sum(v for v in S['daily'] if isinstance(v, (int, float)) and v > 0)
    ms = S.get('merchants') or []
    can, drop = ['Volume', 'Biggest day'], []
    cards = (S.get('cards') or {}).get('count', 0)
    (can.append('Cards') if cards >= 2 else drop.append({'chapter': 'Cards', 'why': 'only one card in the file' if cards == 1 else 'no card column'}))
    (can.append('Top vendors') if len(ms) >= 3 else drop.append({'chapter': 'Top vendors', 'why': 'fewer than three merchants'}))
    by = {}
    for m in ms:
        by[m.get('category', 'other')] = by.get(m.get('category', 'other'), 0) + m.get('total', 0)
    for k, v in ((S.get('others') or {}).get('categories') or {}).items():
        by[k] = by.get(k, 0) + v
    named = sum(by.values())
    if spend > named:
        by['other'] = by.get('other', 0) + spend - named
    tot = sum(by.values()) or 1
    told = len([v for v in by.values() if v / tot >= 0.03])
    if len(ms) >= 3 and told >= 2 and by.get('other', 0) / tot <= 0.85:
        can.append('Spend mix')
    else:
        drop.append({'chapter': 'Spend mix', 'why': 'the merchants did not say what kind of spend they were'})
    h = S.get('hours')
    if h and sum(h) and max(h) / sum(h) >= 1.5 / 24:
        can.append('Peak hour')
    else:
        drop.append({'chapter': 'Peak hour', 'why': 'no hour stood out' if h else 'no times in the file'})
    cs = S.get('countries') or []
    if S.get('home') and len(cs) >= 3:
        can.append('Countries')
    else:
        drop.append({'chapter': 'Countries', 'why': 'payments in fewer than three other countries' if S.get('home') else 'no country column'})
    can.append('Your type')
    if (S.get('cashback') or 0) > 0 or (S.get('yield') or 0) > 0:
        can.append('Cashback' if S.get('cashback') else 'Interest')
    else:
        drop.append({'chapter': 'Cashback', 'why': 'none in the file'})
    drop.append({'chapter': 'Agents, Time signed in, rank and twin', 'why': 'only the app has those'})
    return {'can_make': can, 'drops_out': drop}


# ------------------------------------------------------------------ handing a summary to the browser

def pack(S):
    """`#mine=`: the summary, raw-deflated (zlib wbits=-15) and base64url, as the site reads it."""
    c = zlib.compressobj(9, zlib.DEFLATED, -15)
    raw = c.compress(json.dumps(S, separators=(',', ':')).encode('utf-8')) + c.flush()
    return base64.urlsafe_b64encode(raw).decode('ascii').rstrip('=')


def site_of(site):
    s = (site or SITE).rstrip('/')
    if s in SITES or LOCAL_SITE.match(s):
        return s
    raise Refused(f'The reel opens on {SITE} (or a local copy of the site on localhost).')


def origin_ok(origin):
    return bool(origin) and (origin in SITES or bool(LOCAL_SITE.match(origin)))


class Handoff:
    """One summary, served once, to the Wrapped site in this machine's browser: 127.0.0.1, a random port, a random
    128-bit token, one GET, 60 seconds, the site's own origins only (with Chrome's Private Network Access preflight)."""

    def __init__(self, S, ttl=60):
        self.body = json.dumps(S, separators=(',', ':')).encode('utf-8')
        self.token = secrets.token_urlsafe(16)
        self.used = False
        self.lock = threading.Lock()
        H = self

        class Handler(BaseHTTPRequestHandler):
            server_version = 'slashed'
            sys_version = ''

            def log_message(self, *a):          # nothing about a request is written anywhere
                pass

            def cors(self):
                o = self.headers.get('Origin', '')
                if not origin_ok(o):
                    return False
                self.send_header('Access-Control-Allow-Origin', o)
                self.send_header('Vary', 'Origin')
                return True

            def mine(self):
                """This token, asked for by this machine's own name (no rebound name), from the site's own pages."""
                host = self.headers.get('Host', '')
                return (self.path == '/' + H.token and host in (f'127.0.0.1:{H.port}', f'localhost:{H.port}')
                        and origin_ok(self.headers.get('Origin', '')))

            def do_OPTIONS(self):
                if not self.mine():
                    self.send_response(403)
                    self.send_header('Content-Length', '0')
                    self.end_headers()
                    return
                self.send_response(204)
                self.cors()
                self.send_header('Access-Control-Allow-Methods', 'GET')
                if self.headers.get('Access-Control-Request-Headers'):
                    self.send_header('Access-Control-Allow-Headers', self.headers.get('Access-Control-Request-Headers'))
                if self.headers.get('Access-Control-Request-Private-Network', '').lower() == 'true':
                    self.send_header('Access-Control-Allow-Private-Network', 'true')
                self.send_header('Access-Control-Max-Age', '60')
                self.send_header('Content-Length', '0')
                self.end_headers()

            def do_GET(self):
                ok = self.mine()
                with H.lock:
                    give = ok and not H.used
                    if give:
                        H.used = True
                if not give:
                    self.send_response(404 if not ok else 410)
                    self.send_header('Content-Length', '0')
                    self.end_headers()
                    return
                self.send_response(200)
                self.cors()
                self.send_header('Content-Type', 'application/json')
                self.send_header('Cache-Control', 'no-store')
                self.send_header('Content-Length', str(len(H.body)))
                self.end_headers()
                self.wfile.write(H.body)
                log('handed the summary to the browser once; the handoff is closed')
                threading.Thread(target=H.stop, daemon=True).start()

            def do_POST(self):
                self.send_response(405)
                self.send_header('Content-Length', '0')
                self.end_headers()

        self.httpd = ThreadingHTTPServer(('127.0.0.1', 0), Handler)
        self.httpd.daemon_threads = True
        self.port = self.httpd.server_address[1]
        threading.Thread(target=self.httpd.serve_forever, daemon=True).start()
        self.timer = threading.Timer(ttl, self.stop)
        self.timer.daemon = True
        self.timer.start()

    def stop(self):
        try:
            self.timer.cancel()
        except Exception:
            pass
        try:
            self.httpd.shutdown()
            self.httpd.server_close()
        except Exception:
            pass
        self.body = b''


# ------------------------------------------------------------------ tools

S0 = Session()
LIVE = []          # handoffs still open


def describe(full=True):
    s = S0
    s.need()
    if s.kind == 'summary':
        S = s.summary()
        return {'file': os.path.basename(s.path), 'kind': 'summary', 'year': S['year'], 'payments': S.get('payments'),
                'business_name': S.get('name') or None, 'first_name': S.get('first') or None, **makes(S)}
    T = s.table
    tx = s.read['tx']
    dates = sorted((t['y'], t['m'], t['d']) for t in tx)
    cols = []
    for i, h in enumerate(T['header']):
        eg = next((r[i] for r in T['rows'] if i < len(r) and r[i]), '')
        cols.append({'index': i, 'header': h, 'example': eg[:40]})
    out = {
        'file': os.path.basename(s.path), 'kind': 'table', 'delimiter': {',': 'comma', ';': 'semicolon', '\t': 'tab', '|': 'pipe'}.get(T['delim'], T['delim']),
        'rows': len(T['rows']), 'payments_out': len(tx), 'skipped_transfers_and_card_payments': s.read['skipped'], 'unreadable_rows': s.read['bad'],
        'date_range': [iso(*dates[0]), iso(*dates[-1])] if dates else None,
        'date_order': {'mdy': 'month first', 'dmy': 'day first'}[s.order], 'date_order_is_a_guess': s.ambiguous,
        'spending_sign': 'positive' if s.read['spend_sign'] == 1 else 'negative', 'currency': s.read['currency'],
        'mapping': {FIELD_NAMES[k]: (T['header'][v] if v >= 0 else None) for k, v in s.map.items()},
        'years': s.years(), 'year': s.year, 'business_name': s.name or None, 'first_name': s.first or None,
        'edits': s.edits,
    }
    if full:
        out['columns'] = cols
        if s.year:
            try:
                out.update(makes(s.summary()))
            except Refused:
                pass
    return out


def t_load(a):
    S0.load(a.get('path'), a.get('delimiter'), a.get('date_order'), a.get('sign'))
    return describe()


def t_describe(a):
    return describe()


def t_set_mapping(a):
    S0.need_table()
    T = S0.table
    keys = {'date': 'date', 'amount': 'amount', 'money_out': 'debit', 'money_in': 'credit', 'merchant': 'desc', 'description': 'desc',
            'category': 'category', 'country': 'country', 'card': 'card', 'time': 'time', 'mcc': 'mcc', 'type': 'type', 'currency': 'currency'}
    for k, field in keys.items():
        if k not in a:
            continue
        v = a[k]
        if v is None or (isinstance(v, str) and v.strip().lower() in ('', 'none', 'null', '-')):
            S0.map[field] = -1
            continue
        if isinstance(v, int) or (isinstance(v, str) and v.strip().isdigit() and v.strip() not in T['header']):
            i = int(v)
        else:
            want = norm(v)
            i = next((j for j, h in enumerate(T['header']) if norm(h) == want), -1)
            if i < 0:
                raise Refused(f'No column called "{v}". The columns are: ' + ', '.join(T['header']))
        if not 0 <= i < len(T['header']):
            raise Refused(f'There is no column {i}.')
        for f in S0.map:
            if f != field and S0.map[f] == i:
                S0.map[f] = -1
        S0.map[field] = i
        if field == 'date':
            d = scan_dates(T, i)
            S0.order, S0.ambiguous = d['order'], d['ambiguous']
    if a.get('date_order') in ('mdy', 'dmy'):
        S0.order, S0.ambiguous = a['date_order'], False
    if a.get('sign') in ('pos', 'neg', 'auto'):
        S0.sign = a['sign']
    S0.reread()
    return describe(full=False) | makes_or_none()


def makes_or_none():
    try:
        return makes(S0.summary())
    except Refused as err:
        return {'can_make': [], 'problem': str(err)}


BY = {'month', 'day', 'weekday', 'hour', 'merchant', 'category', 'country', 'card'}
WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']


def t_query(a):
    S0.need_table()
    by = a.get('by', 'month')
    if by not in BY:
        raise Refused('by is one of: ' + ', '.join(sorted(BY)))
    year = a.get('year', S0.year)
    rows = [t for t in S0.tx() if year in (None, 'all') or t['y'] == int(year)]
    f = a.get('filter') or {}
    if f.get('merchant'):
        want = str(f['merchant']).lower()
        rows = [t for t in rows if want in t['merchant'].lower()]
    if f.get('category'):
        rows = [t for t in rows if t['category'] == f['category']]
    if f.get('country'):
        c = R.country_of(f['country'])
        code = c['code'] if c else str(f['country']).upper()
        rows = [t for t in rows if t['country'] == code]
    if f.get('month'):
        m = f['month']
        m = MONTHS.index(m[:3].title()) + 1 if isinstance(m, str) and m[:3].title() in MONTHS else int(m)
        rows = [t for t in rows if t['m'] == m]
    if f.get('min_amount') is not None:
        rows = [t for t in rows if t['amt'] >= float(f['min_amount'])]
    if f.get('max_amount') is not None:
        rows = [t for t in rows if t['amt'] <= float(f['max_amount'])]
    if f.get('search'):
        q = norm(f['search'])
        rows = [t for t in rows if q in norm(t['desc'])]
    key = {
        'month': lambda t: f"{t['y']}-{t['m']:02d}", 'day': lambda t: iso(t['y'], t['m'], t['d']),
        'weekday': lambda t: WEEKDAYS[dt.date(t['y'], t['m'], t['d']).weekday()],
        'hour': lambda t: f"{t['h']:02d}:00" if t['h'] is not None else 'no time',
        'merchant': lambda t: t['merchant'], 'category': lambda t: CAT_LABEL[t['category']],
        'country': lambda t: t['country'] or 'not given', 'card': lambda t: t['card'] or 'not given',
    }[by]
    out = {}
    for t in rows:
        k = key(t)
        g = out.setdefault(k, {'key': k, 'total': 0.0, 'count': 0})
        g['total'] += t['amt']
        g['count'] += 1
    groups = list(out.values())
    for g in groups:
        g['total'] = r2(g['total'])
        g['average'] = r2(g['total'] / g['count']) if g['count'] else 0
    sort = a.get('sort') or ('key' if by in ('month', 'day', 'hour') else 'total')
    if sort == 'key':
        groups.sort(key=lambda g: g['key'])
    else:
        groups.sort(key=lambda g: -g.get(sort if sort in ('total', 'count', 'average') else 'total', 0))
    top = a.get('top')
    total = r2(sum(t['amt'] for t in rows))
    return {'year': year, 'by': by, 'payments': len(rows), 'total': total, 'currency': S0.read['currency'],
            'groups': groups[:int(top)] if top else groups}


def t_edit(a):
    S0.need()
    E = S0.edits
    note = []
    if S0.kind == 'table':
        for old, new in (a.get('rename') or {}).items():
            if str(new).strip():
                E['rename'][str(old)] = str(new).strip()[:48]
                note.append(f'renamed {old}')
        merge = a.get('merge')
        if merge:
            into = str(merge.get('into', '')).strip()[:48]
            if not into:
                raise Refused('merge needs "into": the one name to keep.')
            for old in merge.get('names') or []:
                E['rename'][str(old)] = into
            note.append(f"merged {len(merge.get('names') or [])} into {into}")
        for nm in a.get('exclude') or []:
            if str(nm).lower() not in [x.lower() for x in E['exclude']]:
                E['exclude'].append(str(nm))
        for nm in a.get('include') or []:
            E['exclude'] = [x for x in E['exclude'] if x.lower() != str(nm).lower()]
        for nm, cat in (a.get('category') or {}).items():
            if cat not in CATS:
                raise Refused('A category is one of: ' + ', '.join(CATS))
            E['category'][str(nm)] = cat
        S0._tx = None
    elif any(a.get(k) for k in ('rename', 'merge', 'exclude', 'include', 'category')):
        raise Refused('A summary is loaded: merchants can only be changed with the payments themselves.')
    if 'business_name' in a:
        S0.name = str(a['business_name'] or '').strip()[:60]
    if 'first_name' in a:
        S0.first = str(a['first_name'] or '').strip()[:30]
    if a.get('year'):
        y = int(a['year'])
        if y not in [x['year'] for x in S0.years()]:
            raise Refused(f'No payments in {y}.')
        S0.year = y
    if 'home' in a:
        c = R.country_of(a['home']) if a['home'] else None
        if a['home'] and not c:
            raise Refused('Name the home country by its name or its two-letter code.')
        S0.home = c['code'] if c else None
    if a.get('reset'):
        S0.edits = {'rename': {}, 'exclude': [], 'category': {}}
        S0._tx = None
    return describe(full=False) | makes_or_none()


def t_summary(a):
    S = S0.summary(a.get('year'))
    return {'summary': S, **makes(S)}


def t_save_summary(a):
    S = S0.summary(a.get('year'))
    p = safe_path(a.get('path'), writing=True)
    fd = os.open(p, os.O_WRONLY | os.O_CREAT | os.O_TRUNC | getattr(os, 'O_NOFOLLOW', 0), 0o600)
    try:
        os.fchmod(fd, 0o600)
        with os.fdopen(fd, 'w', encoding='utf-8') as f:
            json.dump(S, f, separators=(',', ':'))
    except Exception:
        try:
            os.close(fd)
        except OSError:
            pass
        raise
    log('saved a summary (0600)')
    return {'saved': p, 'permissions': '0600, readable by you alone', 'year': S['year'],
            'next': f'Open {SITE}, choose "Use your own data" in the menu, and pick this file. It is read in the browser and sent nowhere.'}


def t_open_reel(a):
    S = S0.summary(a.get('year'))
    site = site_of(a.get('site'))
    for h in LIVE:
        h.stop()
    LIVE.clear()
    h = Handoff(S, ttl=60)
    LIVE.append(h)
    log(f'opened a one-time handoff on 127.0.0.1:{h.port} for 60 seconds')
    return {'link': f'{site}/#src=http://127.0.0.1:{h.port}/{h.token}', 'expires_in_seconds': 60, 'uses': 1,
            'note': 'Open the link in a browser on this machine within a minute. The page fetches the summary once from this '
                    'process, on 127.0.0.1, and drops the link from the address bar. After that the link is dead. If the browser '
                    'blocks the request (Safari does), use save_summary and open the file with "Use your own data" instead.'}


def t_reel_link(a):
    S = S0.summary(a.get('year'))
    site = site_of(a.get('site'))
    link = f'{site}/#mine={pack(S)}'
    return {'link': link, 'length': len(link),
            'warning': 'This link contains your data itself. Anyone who gets it can open it, and it sits in your browser history '
                       'like any link you open. Do not share it. open_reel or save_summary are the private ways to open your reel.'}


def t_forget(a):
    for h in LIVE:
        h.stop()
    LIVE.clear()
    S0.reset()
    if R:
        R._vendor_cache.clear()
    log('forgot everything that was loaded')
    return {'forgotten': True}


YEAR = {'type': 'integer', 'description': 'Calendar year. Defaults to the one chosen (the year with the most rows).'}
SITE_ARG = {'type': 'string', 'description': f'Where the reel opens. Defaults to {SITE}; a local copy of the site (http://localhost:PORT) also works.'}
CAT_ENUM = {'type': 'string', 'enum': CATS}
TOOLS = [
    {'name': 'load_transactions', 'title': 'Load transactions',
     'description': 'Read a CSV, TSV or .xlsx of payments (any bank or card export), or a Wrapped summary (.json), from a path on this machine. '
                    'The delimiter, header row, dates (ISO, US m/d/y, d/m/y), amounts (symbols, commas, parentheses, minus signs, CR/DR) '
                    'and debit/credit columns are worked out the same way the Wrapped site does it. Transfers and card payments are left '
                    'out. Returns what was read and how each column was mapped. The file stays on this machine; this replaces anything loaded before.',
     'inputSchema': {'type': 'object', 'properties': {
         'path': {'type': 'string', 'description': 'Absolute path to the file.'},
         'delimiter': {'type': 'string', 'enum': [',', ';', '\t', '|'], 'description': 'Only if the guess is wrong.'},
         'date_order': {'type': 'string', 'enum': ['mdy', 'dmy'], 'description': 'For dates like 3/4/2025: month first (mdy) or day first (dmy).'},
         'sign': {'type': 'string', 'enum': ['auto', 'pos', 'neg'], 'description': 'How money going out is written in a single amount column.'},
     }, 'required': ['path'], 'additionalProperties': False},
     'annotations': {'readOnlyHint': True, 'openWorldHint': False}},
    {'name': 'describe', 'title': 'Describe',
     'description': 'What is loaded: rows, payments, date range, columns with an example each, the mapping, date order, years, edits, '
                    'and which reel chapters the data can make (and which drop out, and why).',
     'inputSchema': {'type': 'object', 'properties': {}, 'additionalProperties': False},
     'annotations': {'readOnlyHint': True, 'openWorldHint': False}},
    {'name': 'set_mapping', 'title': 'Set column mapping',
     'description': 'Say which column is which, by header name or index; null leaves a field unmapped. Also sets the date order and the spending sign.',
     'inputSchema': {'type': 'object', 'properties': {
         **{k: {'type': ['string', 'integer', 'null']} for k in ['date', 'amount', 'money_out', 'money_in', 'merchant', 'category', 'country', 'card', 'time', 'mcc', 'type', 'currency']},
         'date_order': {'type': 'string', 'enum': ['mdy', 'dmy']}, 'sign': {'type': 'string', 'enum': ['auto', 'pos', 'neg']},
     }, 'additionalProperties': False},
     'annotations': {'readOnlyHint': False, 'destructiveHint': False, 'idempotentHint': True, 'openWorldHint': False}},
    {'name': 'query', 'title': 'Query',
     'description': 'Totals, counts and averages of money out, grouped by month, day, weekday, hour, merchant, category, country or card, '
                    'with filters and a top N. Merchants are cleaned and grouped (and renamed, merged, excluded and recategorised by edit).',
     'inputSchema': {'type': 'object', 'properties': {
         'by': {'type': 'string', 'enum': sorted(BY)},
         'year': {'type': ['integer', 'string'], 'description': 'A year, or "all". Defaults to the chosen year.'},
         'filter': {'type': 'object', 'properties': {
             'merchant': {'type': 'string', 'description': 'Part of a merchant name.'}, 'category': CAT_ENUM,
             'country': {'type': 'string'}, 'month': {'type': ['integer', 'string']},
             'min_amount': {'type': 'number'}, 'max_amount': {'type': 'number'},
             'search': {'type': 'string', 'description': 'Words in the original description.'}}, 'additionalProperties': False},
         'top': {'type': 'integer', 'minimum': 1},
         'sort': {'type': 'string', 'enum': ['total', 'count', 'average', 'key']},
     }, 'additionalProperties': False},
     'annotations': {'readOnlyHint': True, 'openWorldHint': False}},
    {'name': 'edit', 'title': 'Edit',
     'description': 'Tidy the data before it becomes a reel: rename merchants, merge several into one, exclude or include merchants, '
                    'set a merchant\'s category (ads, saas, travel, inventory, other), set the business name, first name, year or home country. '
                    'Changes live in memory only; reset clears them.',
     'inputSchema': {'type': 'object', 'properties': {
         'rename': {'type': 'object', 'additionalProperties': {'type': 'string'}, 'description': '{ "old name": "new name" }'},
         'merge': {'type': 'object', 'properties': {'into': {'type': 'string'}, 'names': {'type': 'array', 'items': {'type': 'string'}}}, 'required': ['into', 'names']},
         'exclude': {'type': 'array', 'items': {'type': 'string'}}, 'include': {'type': 'array', 'items': {'type': 'string'}},
         'category': {'type': 'object', 'additionalProperties': CAT_ENUM, 'description': '{ "merchant": "ads" }'},
         'business_name': {'type': 'string'}, 'first_name': {'type': 'string'}, 'year': {'type': 'integer'},
         'home': {'type': ['string', 'null'], 'description': 'Home country (name or two-letter code); payments elsewhere are "abroad".'},
         'reset': {'type': 'boolean'},
     }, 'additionalProperties': False},
     'annotations': {'readOnlyHint': False, 'destructiveHint': False, 'openWorldHint': False}},
    {'name': 'summary', 'title': 'Wrapped summary',
     'description': 'The Wrapped summary v1 (docs/own-data.md) for one year: daily totals, merchants with category and months, countries, '
                    'hours, cards, cashback. The small aggregate the reel needs, and nothing more. Returned here only.',
     'inputSchema': {'type': 'object', 'properties': {'year': YEAR}, 'additionalProperties': False},
     'annotations': {'readOnlyHint': True, 'openWorldHint': False}},
    {'name': 'save_summary', 'title': 'Save summary',
     'description': 'Write the Wrapped summary to a path you name, readable by you alone (0600). Open it on the site with "Use your own data": '
                    'it is read in the browser and sent nowhere. The private way to get your reel.',
     'inputSchema': {'type': 'object', 'properties': {'path': {'type': 'string', 'description': 'Absolute path for the .json file.'}, 'year': YEAR},
                     'required': ['path'], 'additionalProperties': False},
     'annotations': {'readOnlyHint': False, 'destructiveHint': True, 'idempotentHint': True, 'openWorldHint': False}},
    {'name': 'open_reel', 'title': 'Open the reel',
     'description': 'A one-time link that opens the reel in a browser on this machine. The summary is served once from 127.0.0.1 (random port, '
                    'random 128-bit token, 60 seconds, the Wrapped site only) and the page drops the link from the address bar. Nothing goes to '
                    'any server. If the browser refuses (Safari can), use save_summary.',
     'inputSchema': {'type': 'object', 'properties': {'year': YEAR, 'site': SITE_ARG}, 'additionalProperties': False},
     'annotations': {'readOnlyHint': True, 'openWorldHint': False}},
    {'name': 'reel_link', 'title': 'Reel link (contains your data)',
     'description': 'A link with the summary inside it (#mine=…). WARNING: the link contains your data. Anyone who gets it can open it, and it '
                    'stays in browser history. Never share it or paste it anywhere public. Prefer open_reel or save_summary.',
     'inputSchema': {'type': 'object', 'properties': {'year': YEAR, 'site': SITE_ARG}, 'additionalProperties': False},
     'annotations': {'readOnlyHint': True, 'openWorldHint': False}},
    {'name': 'forget', 'title': 'Forget',
     'description': 'Drop everything loaded from memory, and close any open handoff.',
     'inputSchema': {'type': 'object', 'properties': {}, 'additionalProperties': False},
     'annotations': {'readOnlyHint': False, 'destructiveHint': True, 'openWorldHint': False}},
]
CALLS = {'load_transactions': t_load, 'describe': t_describe, 'set_mapping': t_set_mapping, 'query': t_query, 'edit': t_edit,
         'summary': t_summary, 'save_summary': t_save_summary, 'open_reel': t_open_reel, 'reel_link': t_reel_link, 'forget': t_forget}

INSTRUCTIONS = (
    'Wrapped turns a year of payments into a Spotify-Wrapped-style reel. Load a CSV with load_transactions, check the mapping '
    'with describe (fix it with set_mapping), tidy merchants with edit, look around with query, then open_reel (one-time, local) '
    'or save_summary (a file to open on the site). Everything stays on this machine; there are no network calls. reel_link '
    'puts the data in the link itself: only use it if the user asks, and tell them not to share it.')


# ------------------------------------------------------------------ JSON-RPC over stdio

def reply(id_, result=None, error=None):
    msg = {'jsonrpc': '2.0', 'id': id_}
    if error is not None:
        msg['error'] = error
    else:
        msg['result'] = result
    sys.stdout.write(json.dumps(msg, ensure_ascii=False) + '\n')
    sys.stdout.flush()


def handle(msg):
    if not isinstance(msg, dict) or msg.get('jsonrpc') != '2.0':
        return reply(None, error={'code': -32600, 'message': 'Invalid Request'})
    method, id_, params = msg.get('method'), msg.get('id'), msg.get('params') or {}
    if id_ is None:                       # a notification: nothing to say back
        return
    if method == 'initialize':
        return reply(id_, {'protocolVersion': PROTOCOL, 'capabilities': {'tools': {'listChanged': False}},
                           'serverInfo': {'name': 'slashed', 'title': 'Wrapped', 'version': VERSION}, 'instructions': INSTRUCTIONS})
    if method == 'ping':
        return reply(id_, {})
    if method == 'tools/list':
        return reply(id_, {'tools': TOOLS})
    if method == 'tools/call':
        name, args = params.get('name'), params.get('arguments') or {}
        fn = CALLS.get(name)
        if not fn:
            return reply(id_, error={'code': -32602, 'message': f'Unknown tool: {name}'})
        try:
            out = fn(args)
            return reply(id_, {'content': [{'type': 'text', 'text': json.dumps(out, ensure_ascii=False, indent=1)}],
                               'structuredContent': out, 'isError': False})
        except Refused as err:
            return reply(id_, {'content': [{'type': 'text', 'text': str(err)}], 'isError': True})
        except Exception as err:          # said as a tool error, without the data in it
            log(f'{name} failed: {type(err).__name__}')
            return reply(id_, {'content': [{'type': 'text', 'text': f'{name} could not finish ({type(err).__name__}).'}], 'isError': True})
    return reply(id_, error={'code': -32601, 'message': f'Method not found: {method}'})


def main():
    global R
    R = load_rules()
    log('ready (stdio; no network)')
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        try:
            msg = json.loads(line)
        except ValueError:
            reply(None, error={'code': -32700, 'message': 'Parse error'})
            continue
        if isinstance(msg, list):
            for m in msg:
                handle(m)
        else:
            handle(msg)
    for h in LIVE:
        h.stop()


if __name__ == '__main__':
    main()

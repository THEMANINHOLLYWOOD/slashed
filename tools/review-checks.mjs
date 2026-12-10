// Checks for the kinds of break this site has already shipped once (REVIEW.md lists them). Run before a push:
//
//   node tools/review-checks.mjs          from the repository root; exits 1 if any check fails
//
// Each check is one past incident turned into a test, so it cannot come back unseen:
//   - the import map must come before every module and modulepreload (8cfb153: older Chrome and Samsung Internet
//     lost the 3D stage);
//   - no public page or API route appears without being on the list below (Dec 10: a test page went public
//     without the owner's approval; add a new one here only once he has said yes);
//   - nothing that looks like a key or token is committed (the repository is public);
//   - every module the start needs is preloaded (tools/preload-check.mjs).
// The party has its own: tools/party-test.mjs (many simulated phones in one room).
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT = path.join(path.dirname(new URL(import.meta.url).pathname), '..');
const SITE = path.join(ROOT, 'slashed');
let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'ok  ' : 'FAIL'} ${m}`); if (!c) fails++; };

// 1. Import map first.
const html = fs.readFileSync(path.join(SITE, 'index.html'), 'utf8').replace(/<!--[\s\S]*?-->/g, '');
const mapAt = html.indexOf('<script type="importmap">');
const firstModule = Math.min(...['rel="modulepreload"', '<script type="module"'].map((s) => { const i = html.indexOf(s); return i < 0 ? Infinity : i; }));
ok(mapAt >= 0 && mapAt < firstModule, 'the import map comes before every module and modulepreload in index.html');

// 2. Public pages and routes: only the ones already live on Dec 10, 2026 (the camera's /s/<id> share page and
// api/snap.py among them, added that day: still to be confirmed with the owner).
const APPROVED_PAGES = new Set([
  'index.html', 'party/index.html', 'ride/index.html',
  ...['agents', 'clock', 'field', 'hours', 'issued', 'map', 'mix', 'returned', 'spike', 'thanks', 'twin', 'vendors', 'volume'].map((k) => `c/${k}/index.html`),
  ...['admachine', 'globetrotter', 'nightshift', 'operator', 'rocket', 'saas'].map((k) => `t/${k}/index.html`),
]);
const APPROVED_API = new Set(['ask.py', 'sfx.py', 'snap.py']);
const pages = [];
const walk = (d, rel = '') => {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    if (['node_modules', 'dist', '.vercel'].includes(e.name) || e.name.startsWith('.')) continue;
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) walk(path.join(d, e.name), r);
    else if (/\.html?$/.test(e.name)) pages.push(r);
  }
};
walk(SITE);
const newPages = pages.filter((p) => !APPROVED_PAGES.has(p));
ok(!newPages.length, `no public page without approval${newPages.length ? `: ${newPages.join(', ')}` : ''}`);
const api = fs.existsSync(path.join(SITE, 'api')) ? fs.readdirSync(path.join(SITE, 'api')).filter((f) => !f.startsWith('.') && !f.startsWith('__')) : [];
const newApi = api.filter((f) => !APPROVED_API.has(f));
ok(!newApi.length, `no API route without approval${newApi.length ? `: ${newApi.join(', ')}` : ''}`);
const vj = JSON.parse(fs.readFileSync(path.join(SITE, 'vercel.json'), 'utf8'));
const rewrites = (vj.rewrites || []).map((r) => r.source);
ok(rewrites.every((s) => s === '/s/:id'), `no new public address in vercel.json rewrites (${rewrites.join(', ') || 'none'})`);

// 3. No keys in the tree (tracked files only).
const files = execFileSync('git', ['ls-files'], { cwd: ROOT, encoding: 'utf8' }).split('\n').filter((f) => f && !/\.(png|jpe?g|webp|gif|mp3|m4a|wav|mp4|glb|woff2?|ico|zip)$/i.test(f) && !/package-lock\.json$/.test(f));
const KEY = /(sk-ant-[A-Za-z0-9_-]{20,}|sk-[A-Za-z0-9]{32,}|ghp_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}|AKIA[0-9A-Z]{16}|xox[baprs]-[A-Za-z0-9-]{20,}|vercel_blob_rw_[A-Za-z0-9_]{20,}|-----BEGIN [A-Z ]*PRIVATE KEY-----)/;
const leaks = files.filter((f) => { try { return KEY.test(fs.readFileSync(path.join(ROOT, f), 'utf8')); } catch (_) { return false; } });
ok(!leaks.length, `no key or token committed${leaks.length ? `: ${leaks.join(', ')}` : ''}`);

// 4. The start's modules are preloaded.
let pre = true;
try { execFileSync('node', [path.join(ROOT, 'tools/preload-check.mjs')], { stdio: 'pipe' }); } catch (_) { pre = false; }
ok(pre, 'every module the start needs is preloaded (tools/preload-check.mjs miss)');

console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);

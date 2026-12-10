// Whether index.html preloads every module the page needs to start (there is no build step, so a module it does not
// name is only found after the one that imports it has been read: a network round trip later, for each level).
//
//   node tools/preload-check.mjs            from the repository root; exits 1 if any is missing
//   node tools/preload-check.mjs miss       also prints the missing ones
import fs from 'fs'; import path from 'path';
const root = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'slashed'), src = path.join(root, 'src');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const pre = new Set([...html.matchAll(/rel="modulepreload" href="src\/([^"]+)"/g)].map((m) => m[1]));
const deps = {}, dyn = {};
for (const f of fs.readdirSync(src).filter((f) => f.endsWith('.js'))) {
  const s = fs.readFileSync(path.join(src, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  deps[f] = [...new Set([...s.matchAll(/^\s*(?:import|export)\s[^'"]*?from\s*['"]\.\/([^'"]+)['"]/gm), ...s.matchAll(/^\s*import\s*['"]\.\/([^'"]+)['"]/gm)].map((m) => m[1]))];
  dyn[f] = [...new Set([...s.matchAll(/import\(\s*['"]\.\/([^'"]+)['"]\s*\)/g)].map((m) => m[1]))];
}
const boot = ['main.js', 'scene.js', 'types.js', 'hubring.js'];
const round = {}; const q = boot.map((f) => [f, pre.has(f) ? 0 : 1]);
while (q.length) { const [f, r] = q.shift(); if (round[f] != null && round[f] <= r) continue; round[f] = r; for (const d of deps[f] || []) q.push([d, pre.has(d) ? r : r + 1]); }
const all = Object.keys(round), miss = all.filter((f) => !pre.has(f));
const max = Math.max(...Object.values(round));
console.log(JSON.stringify({ boot: all.length, preloaded: pre.size, missing: miss.length, extraRounds: max, byRound: Object.fromEntries([...Array(max + 1).keys()].map((r) => [r, all.filter((f) => round[f] === r).length])) }));
if (process.argv[2] === 'list') console.log(all.sort().join('\n'));
if (process.argv[2] === 'miss') console.log(miss.sort().join(' '));
const stale = [...pre].filter((f) => !all.includes(f)); if (stale.length) console.log('preloaded but not in boot graph:', stale.join(' '));
process.exit(miss.length ? 1 : 0);

// Wrapped: every module parses, and every name one module imports from another is one the other exports.
//   node tools/sounds/imports.mjs [file.js …]
// (A no-build site has no bundler to say so: a misspelt import is a blank page.)
import { readdirSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const dir = fileURLToPath(new URL('../../slashed/src/', import.meta.url));
const files = readdirSync(dir).filter((f) => f.endsWith('.js'));
let bad = 0;
const exportsOf = {};
for (const f of files) {
  const s = readFileSync(dir + f, 'utf8');
  const ex = new Set();
  for (const m of s.matchAll(/^export\s+(?:async\s+)?(?:function\*?|class|const|let|var)\s+([A-Za-z_$][\w$]*)/gm)) ex.add(m[1]);
  for (const m of s.matchAll(/^export\s+(?:const|let|var)\s+([^;]*);/gm)) for (const n of m[1].matchAll(/(?:^|,)\s*([A-Za-z_$][\w$]*)\s*=/g)) ex.add(n[1]);
  for (const m of s.matchAll(/^export\s*\{([^}]*)\}/gm)) for (const n of m[1].split(',')) { const p = n.trim().split(/\s+as\s+/); if (p[0]) ex.add((p[1] || p[0]).trim()); }
  if (/^export\s+default\b/m.test(s)) ex.add('default');
  if (/^export\s+\*\s+from/m.test(s)) ex.add('*');
  exportsOf[f] = ex;
}
const only = process.argv.slice(2);
for (const f of files) {
  if (only.length && !only.includes(f)) continue;
  const s = readFileSync(dir + f, 'utf8');
  try { execFileSync('node', ['--input-type=module', '--check'], { input: s, stdio: ['pipe', 'pipe', 'pipe'] }); }
  catch (e) { bad++; console.log('SYNTAX', f, String(e.stderr).split('\n').slice(0, 6).join('\n')); }
  for (const m of s.matchAll(/^import\s*\{([^}]*)\}\s*from\s*'\.\/([\w.-]+\.js)'/gm)) {
    const ex = exportsOf[m[2]];
    if (!ex) { bad++; console.log('MISSING FILE', f, m[2]); continue; }
    if (ex.has('*')) continue;
    for (const n of m[1].split(',')) { const name = n.trim().split(/\s+as\s+/)[0].trim(); if (name && !ex.has(name)) { bad++; console.log('NO EXPORT', f, 'wants', name, 'from', m[2]); } }
  }
}
console.log(bad ? bad + ' problems' : 'clean: ' + (only.length || files.length) + ' files');
process.exit(bad ? 1 : 0);

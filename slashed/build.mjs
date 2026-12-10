// The build for the live site. Vercel runs it on every push (vercel.json: `node build.mjs`) and serves `dist/`.
//
// The source tree stays a working site by itself (python3 serve.py, no build): nothing here changes a source file.
// What the build does, into dist/:
//   1. copies the site as it is (so /src/, /dev/, the stylesheets that load themselves and every asset keep their
//      addresses);
//   2. links src/main.js and everything it imports, now or later, into ONE minified file, b/app-<hash>.js. One file
//      means one request where there were eighty, and a page that is open while a new version goes live never
//      mixes old modules with new ones;
//   3. joins the stylesheets index.html names into one, app-<hash>.css, in the same order;
//   4. points dist/index.html at those two.
// The names carry a hash of their contents, so they can be cached for good (vercel.json).
//
// It can never leave the site worse off than no build: if any step from 2 on fails, dist/ is the plain copy, which
// is the site exactly as it was served before there was a build, and /build.json says so ("mode": "plain", and
// why). On a preview, or with --strict, a failure stops the build instead, so it is seen.
//
// Rules the source has to keep for the bundle to work (it does today):
//   - a path made from import.meta.url is written from src/ ('../menu.css'): the bundle sits one folder deep too;
//   - a module from another site is in index.html's import map, or is imported by its full https address.
//
//   node build.mjs            # what Vercel runs
//   node build.mjs --strict   # fail instead of falling back
import { cp, mkdir, rm, readFile, writeFile, readdir, stat } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(ROOT, 'dist');
const STRICT = process.argv.includes('--strict') || process.env.VERCEL_ENV === 'preview';
const SHA = (process.env.VERCEL_GIT_COMMIT_SHA || '').slice(0, 7);

// Not part of the site: the build's own files, what Vercel runs as functions, and the card's PNG maps (the app
// loads the WebP ones; the PNGs are what tools/ makes those from).
const SKIP_TOP = new Set(['dist', 'node_modules', 'api', 'build.mjs', 'package.json', 'package-lock.json', 'vercel.json']);
const skip = (rel) => {
  const base = path.basename(rel);
  if (base.startsWith('.') || base === '__pycache__' || base.endsWith('.pyc')) return true;
  if (/^assets\/card\/[^/]+\.png$/.test(rel)) return true;
  return false;
};

const hash = (buf) => createHash('sha256').update(buf).digest('hex').slice(0, 10);
const kb = (n) => `${(n / 1024).toFixed(0)} KB`;

async function copySite() {
  await rm(OUT, { recursive: true, force: true });
  await mkdir(OUT, { recursive: true });
  for (const name of await readdir(ROOT)) {
    if (SKIP_TOP.has(name) || skip(name)) continue;
    await cp(path.join(ROOT, name), path.join(OUT, name), {
      recursive: true,
      filter: (src) => !skip(path.relative(ROOT, src).split(path.sep).join('/')),
    });
  }
}

async function bundle() {
  const esbuild = await import('esbuild');
  const html = await readFile(path.join(ROOT, 'index.html'), 'utf8');

  // What comes from another site: the import map's names (three, mp4-muxer) and anything imported by address.
  const map = html.match(/<script type="importmap">([\s\S]*?)<\/script>/);
  if (!map) throw new Error('index.html has no import map');
  const external = [...Object.keys(JSON.parse(map[1]).imports || {}).flatMap((k) => [k, `${k}/*`]), 'https://*', 'http://*'];

  // 2. The code.
  const js = await esbuild.build({
    entryPoints: [path.join(ROOT, 'src/main.js')],
    bundle: true, format: 'esm', minify: true, target: 'es2022', legalComments: 'none',
    external, outdir: path.join(OUT, 'b'), entryNames: 'app-[hash]',
    sourcemap: 'linked', sourcesContent: false,
    metafile: true, logLevel: 'warning',
  });
  const outs = Object.keys(js.metafile.outputs).filter((f) => f.endsWith('.js'));
  if (outs.length !== 1) throw new Error(`expected one bundle, got ${outs.length}`);
  const app = `b/${path.basename(outs[0])}`;
  const appBytes = (await stat(path.join(OUT, app))).size;

  // 3. The stylesheets index.html names, in its order.
  const sheets = [...html.matchAll(/^[ \t]*<link rel="stylesheet" href="([^":]+\.css)">[ \t]*\r?\n/gm)];
  if (!sheets.length) throw new Error('index.html names no stylesheet of its own');
  let css = '';
  for (const m of sheets) {
    const src = await readFile(path.join(ROOT, m[1]), 'utf8');
    if (/@import\b/.test(src)) throw new Error(`${m[1]} has an @import, which joining would move`);
    css += (await esbuild.transform(src, { loader: 'css', minifyWhitespace: true, legalComments: 'none' })).code;
  }
  const cssName = `app-${hash(css)}.css`;
  await writeFile(path.join(OUT, cssName), css);

  // 4. The page.
  let page = html;
  const pre = page.match(/^[ \t]*<link rel="modulepreload" href="src\/[^"]+">[ \t]*\r?\n/gm) || [];
  if (!pre.length) throw new Error('index.html preloads no module of its own');
  pre.forEach((line, i) => { page = page.replace(line, i ? '' : `  <link rel="modulepreload" href="${app}">\n`); });
  sheets.forEach((m, i) => { page = page.replace(m[0], i ? '' : `  <link rel="stylesheet" href="${cssName}">\n`); });
  const entry = '<script type="module" src="src/main.js"></script>';
  if (page.split(entry).length !== 2) throw new Error('index.html does not start src/main.js exactly once');
  page = page.replace(entry, `<script type="module" src="${app}"></script>`);
  if (/(modulepreload" href="src\/|<script type="module" src="src\/)/.test(page)) throw new Error('a module of its own is still named in the page');
  page = page.replace('<head>', `<head>\n  <meta name="slashed-build" content="bundle${SHA ? ` ${SHA}` : ''}">`);
  await writeFile(path.join(OUT, 'index.html'), page);

  return { app, appBytes, css: cssName, cssBytes: Buffer.byteLength(css), modules: Object.keys(js.metafile.inputs).length, sheets: sheets.map((m) => m[1]) };
}

const t0 = Date.now();
await copySite();
let info;
try {
  info = { mode: 'bundle', ...(await bundle()) };
  console.log(`[build] bundle: ${info.modules} modules -> ${info.app} (${kb(info.appBytes)}), ${info.sheets.length} stylesheets -> ${info.css} (${kb(info.cssBytes)})`);
} catch (err) {
  if (STRICT) { console.error('[build] failed:', err); process.exit(1); }
  console.error('[build] the bundle failed, so the site goes out as plain files (as it did before the build):', err);
  await copySite();                                   // (whatever the failed step left behind is gone)
  info = { mode: 'plain', error: String((err && err.message) || err).slice(0, 400) };
}
await writeFile(path.join(OUT, 'build.json'), `${JSON.stringify({ ...info, commit: SHA || null, builtAt: new Date().toISOString() }, null, 2)}\n`);
console.log(`[build] ${info.mode}, ${Date.now() - t0} ms`);

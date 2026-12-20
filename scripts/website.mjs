import { build } from 'esbuild';
import { mkdir, writeFile, cp, copyFile, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const app = resolve('apps/web'),
  hosted = resolve(app, 'hosted'),
  modules = resolve(app, 'node_modules');
const out = resolve('dist/aeon'),
  assets = resolve(out, 'app');
const base = '/aeon/';
await mkdir(assets, { recursive: true });
const result = await build({
  stdin: { contents: "import './buffer'; import './start';", loader: 'tsx', resolveDir: hosted },
  tsconfig: resolve(app, 'tsconfig.json'),
  entryNames: 'index',
  outdir: assets,
  format: 'esm',
  bundle: true,
  platform: 'browser',
  splitting: true,
  chunkNames: 'modules/[name]-[hash]',
  target: 'es2022',
  jsx: 'automatic',
  minify: true,
  loader: { '.module.css': 'local-css' },
  metafile: true,
  legalComments: 'eof',
  define: { 'process.env.NODE_ENV': '"production"', 'process.env.NEXT_PUBLIC_AEON_STATIC': '"1"' },
  plugins: [
    {
      name: 'browser-adapters',
      setup(b) {
        b.onResolve({ filter: /^@\/lib\/(wallet|cards)$/ }, ({ path }) => ({
          path: resolve(hosted, path.split('/').at(-1) + '.ts'),
        }));
        b.onResolve({ filter: /^@aeon\/sdk$/ }, (args) => {
          if (!args.importer.endsWith('/estate/storage.ts'))
            throw Error('Server SDK import from ' + args.importer);
          return { path: resolve(hosted, 'read.ts') };
        });
      },
    },
  ],
});
const privateCode = Object.keys(result.metafile.inputs).filter(
  (f) =>
    (f.includes('packages/sdk/src/') && !f.endsWith('/protection.ts')) ||
    f.endsWith('/route.ts') ||
    f.endsWith('/lib/wallet.ts'),
);
if (privateCode.length) throw Error('Unexpected server code in static build: ' + privateCode);
await writeFile(resolve('dist', 'metafile.json'), JSON.stringify(result.metafile));
for (const [from, to] of [
  [
    '@fontsource-variable/bricolage-grotesque/files/bricolage-grotesque-latin-wght-normal.woff2',
    'display.woff2',
  ],
  ['@fontsource-variable/dm-sans/files/dm-sans-latin-wght-normal.woff2', 'body.woff2'],
  ['@fontsource/caveat/files/caveat-latin-700-normal.woff2', 'note.woff2'],
  ['zxing-wasm/dist/reader/zxing_reader.wasm', 'zxing_reader.wasm'],
  ['snarkjs/build/snarkjs.min.js', 'snarkjs.min.js'],
])
  await copyFile(resolve(modules, from), resolve(assets, to));
for (const file of ['aeon_heir.wasm', 'aeon_heir_final.zkey'])
  await copyFile('circuits/artifacts/' + file, resolve(assets, file));
await cp(resolve(hosted, 'evidence/assets'), resolve(out, 'assets'), { recursive: true });
await mkdir(resolve(out, 'evidence'), { recursive: true });
for (const file of ['index.html', 'replay.js'])
  await copyFile(resolve(hosted, 'evidence', file), resolve(out, 'evidence', file));
for (const name of ['try', 'recover']) {
  const source = resolve(app, 'public/portable', name + '.html');
  await copyFile(source, resolve(out, name + '.html'));
  await mkdir(resolve(out, name), { recursive: true });
  const html = await readFile(source, 'utf8');
  await writeFile(
    resolve(out, name, 'index.html'),
    html
      .replace('<head>', '<head><base href="' + base + '">')
      .replace("base-uri 'none'", "base-uri 'self'"),
  );
}
const fonts = [
  ['display', 'Bricolage Grotesque Variable', '100 900'],
  ['body', 'DM Sans Variable', '100 900'],
  ['note', 'Caveat', '700'],
]
  .map(
    ([file, name, weight]) =>
      '@font-face{font-family:"' +
      name +
      '";font-weight:' +
      weight +
      ';font-display:swap;src:url("app/' +
      file +
      '.woff2") format("woff2")}',
  )
  .join('');
const csp =
  "default-src 'none'; frame-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; worker-src 'self' blob:; connect-src 'self' https://friendbot.stellar.org https://soroban-testnet.stellar.org https://horizon-testnet.stellar.org; font-src 'self'; base-uri 'self'; form-action 'none'";
for (const [route, title] of Object.entries({
  '': 'A little love, for later.',
  vault: 'My vault',
  claim: 'Claim a share',
  guardian: 'Guardian',
  lab: 'Evidence lab',
})) {
  const dir = resolve(out, route);
  await mkdir(dir, { recursive: true });
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${csp}"><base href="${base}"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="referrer" content="no-referrer"><title>AEON · ${title}</title><link rel="icon" href="assets/icon.svg"><link rel="preload" href="app/display.woff2" as="font" type="font/woff2" crossorigin><style>${fonts}body{margin:0;background:#c8c3ff}#boot{font:800 26px 'Bricolage Grotesque Variable',sans-serif;text-align:center;color:#211937;background:#c8c3ff;padding:30vh 0;height:100vh}</style><link rel="stylesheet" href="app/index.css"><script type="module" src="app/index.js"></script></head><body><div id="root"><div id="boot">✦ aeon<noscript><p>Turn on JavaScript to use this app.</p><a href="evidence/">Read the evidence</a></noscript></div></div></body></html>`;
  await writeFile(resolve(dir, 'index.html'), html);
}
await writeFile(resolve(out, '.nojekyll'), '');
await copyFile('third-party/PORTABLE-NOTICES.txt', resolve(out, 'PORTABLE-NOTICES.txt'));
if (process.env.AEON_MEDIA) {
  for (const file of [
    'AEON-film.mp4',
    'AEON-film.srt',
    'AEON-film.txt',
    'AEON-film.vtt',
    'AEON-pitch.pdf',
    'snarkjs-source.zip',
  ]) {
    await copyFile(resolve(process.env.AEON_MEDIA, file), resolve(out, file));
  }
}
console.log('Static application built at', out);

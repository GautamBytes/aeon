import { build } from 'esbuild';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';

const app = resolve('apps/web');
const src = resolve(app, 'portable');
const output = resolve(app, 'public/portable');
await mkdir(output, { recursive: true });
const read = (file) => readFile(file, 'utf8');
const base64 = async (file) => (await readFile(file)).toString('base64');
const fonts = await Promise.all(
  [
    [
      'Bric',
      '@fontsource-variable/bricolage-grotesque/files/bricolage-grotesque-latin-wght-normal',
    ],
    ['DM', '@fontsource-variable/dm-sans/files/dm-sans-latin-wght-normal'],
    ['Note', '@fontsource/caveat/files/caveat-latin-700-normal'],
  ].map(
    async ([name, path]) =>
      '@font-face{font-family:' +
      name +
      ';font-weight:100 900;src:url(data:font/woff2;base64,' +
      (await base64(resolve(app, 'node_modules/' + path + '.woff2'))) +
      ') format("woff2")}',
  ),
);
const styles = fonts.join('') + (await read(resolve(src, 'design.css')));
const art = {};
for (const key of ['Courier', 'Mark', 'clock', 'coins', 'mail', 'safe', 'shield', 'study'])
  art[key] = 'data:image/svg+xml;base64,' + (await base64(resolve(src, 'art', key + '.svg')));
const assets =
  'globalThis.__AEON_WASM__="' +
  (await base64('circuits/artifacts/aeon_heir.wasm')) +
  '";globalThis.__AEON_ZKEY__="' +
  (await base64('circuits/artifacts/aeon_heir_final.zkey')) +
  '";';
const prover = await read(resolve(app, 'node_modules/snarkjs/build/snarkjs.min.js'));
const digest = (text) => createHash('sha256').update(text).digest('base64');
for (const [entry, title] of [
  ['try', 'Two envelopes'],
  ['recover', 'Recovery kit'],
]) {
  const bundle = await build({
    stdin: {
      contents: `import {Buffer} from "buffer"; globalThis.Buffer=Buffer; require("./${entry}.tsx");`,
      resolveDir: src,
    },
    bundle: true,
    write: false,
    target: 'es2022',
    format: 'iife',
    platform: 'browser',
    jsx: 'automatic',
    minify: true,
    define: { 'process.env.NODE_ENV': '"production"', AEON_ART: JSON.stringify(art) },
  });
  const qr =
    entry === 'recover'
      ? 'globalThis.__AEON_QR__="' +
        (await base64(resolve(app, 'node_modules/zxing-wasm/dist/reader/zxing_reader.wasm'))) +
        '";'
      : '';
  const scripts = [assets + qr, prover, bundle.outputFiles[0].text].map((s) =>
    s.replace(/<\/script/gi, '<\\/script').replace(/\r\n?/g, '\n'),
  );
  const security =
    "default-src 'none'; base-uri 'none'; form-action 'none'; img-src data: blob:; font-src data:; style-src 'unsafe-inline'; connect-src https://soroban-testnet.stellar.org https://friendbot.stellar.org https://horizon-testnet.stellar.org; worker-src blob:; script-src 'wasm-unsafe-eval' " +
    scripts.map((s) => "'sha256-" + digest(s) + "'").join(' ');
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${security}"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="referrer" content="no-referrer"><title>${title} · AEON</title><link rel="icon" href="${art.Mark}"><style>${styles}</style></head><body><div id="app"><p>Opening AEON… Enable JavaScript in a current browser to continue.</p></div>${scripts.map((s) => '<script>' + s + '</script>').join('')}</body></html>`;
  await writeFile(resolve(output, entry + '.html'), html);
  console.log(
    entry + '.html',
    Buffer.byteLength(html),
    'bytes',
    createHash('sha256').update(html).digest('hex'),
  );
}

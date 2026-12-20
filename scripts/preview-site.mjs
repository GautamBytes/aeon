import { createServer } from 'node:http';
import { createReadStream, statSync } from 'node:fs';
import { extname, resolve, sep } from 'node:path';
const root = resolve('dist/aeon');
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.wasm': 'application/wasm',
  '.css': 'text/css',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.vtt': 'text/vtt',
  '.mp4': 'video/mp4',
  '.json': 'application/json',
  '.pdf': 'application/pdf',
  '.zip': 'application/zip',
  '.txt': 'text/plain',
};
createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/aeon' || url.pathname === '/')
    return res.writeHead(302, { location: '/aeon/' }).end();
  if (!url.pathname.startsWith('/aeon/') || !['GET', 'HEAD'].includes(req.method))
    return res.writeHead(404).end();
  let file = resolve('dist', '.' + url.pathname);
  if (file !== root && !file.startsWith(root + sep)) return res.writeHead(404).end();
  if (file.endsWith('/') || url.pathname.endsWith('/')) file = resolve(file, 'index.html');
  const stat = statSync(file, { throwIfNoEntry: false });
  if (stat?.isDirectory()) return res.writeHead(301, { location: url.pathname + '/' }).end();
  if (!stat?.isFile()) return res.writeHead(404).end();
  const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || '');
  const start = range ? Number(range[1]) : 0,
    end = range?.[2] ? Math.min(stat.size - 1, Number(range[2])) : stat.size - 1;
  if (start > end) return res.writeHead(416).end();
  if (range) res.setHeader('Content-Range', 'bytes ' + start + '-' + end + '/' + stat.size);
  res.writeHead(range ? 206 : 200, {
    'Content-Type': types[extname(file)] || 'application/octet-stream',
    'Content-Length': end - start + 1,
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'no-cache',
  });
  if (req.method === 'HEAD') return res.end();
  const stream = createReadStream(file, { start, end });
  res.on('close', () => stream.destroy());
  stream.pipe(res);
}).listen(35446, '127.0.0.1', () => console.log('Preview at http://localhost:35446/aeon/'));

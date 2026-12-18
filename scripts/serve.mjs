// Serves web/ on this machine the way the host does: its headers, its page for a missing
// address, and a closing slash on folders. Usage: node scripts/serve.mjs [port]
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { dirname, extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { headers } from './host.mjs';

const web = resolve(dirname(fileURLToPath(import.meta.url)), '../web'), port = Number(process.argv[2] ?? 8000);
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml',
  '.ico': 'image/x-icon', '.png': 'image/png', '.jpg': 'image/jpeg', '.json': 'application/json' };

createServer(async (request, response) => {
  const { pathname, search } = new URL(request.url, 'http://localhost');
  const extra = Object.fromEntries(headers(pathname).map(({ key, value }) => [key, value]));
  let file = resolve(web, '.' + decodeURIComponent(pathname)), status = 200;
  try {
    if (!file.startsWith(web)) throw new Error('Outside web');
    if ((await stat(file)).isDirectory()) {
      if (!pathname.endsWith('/')) { response.writeHead(308, { ...extra, Location: pathname + '/' + search }).end(); return; }
      file = resolve(file, 'index.html');
    }
    await stat(file);
  } catch {
    file = resolve(web, '404.html');
    status = 404;
  }
  response.writeHead(status, { ...extra, 'Content-Type': types[extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-store' });
  response.end(await readFile(file));
}).listen(port, '127.0.0.1', () => console.log(`http://127.0.0.1:${port}`));

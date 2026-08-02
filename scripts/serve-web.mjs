import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../apps/web/dist/', import.meta.url));
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json' };
const server = createServer(async (req, res) => {
  const requested = normalize(decodeURIComponent(new URL(req.url ?? '/', 'http://localhost').pathname));
  const candidate = join(root, requested === '/' ? 'index.html' : requested);
  try {
    const body = await readFile(candidate);
    res.writeHead(200, { 'content-type': types[extname(candidate)] ?? 'application/octet-stream' });
    res.end(body);
  } catch {
    try { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(await readFile(join(root, 'index.html'))); }
    catch { res.writeHead(404); res.end('Not found'); }
  }
});
server.listen(Number(process.env.PORT || 4173), '0.0.0.0');

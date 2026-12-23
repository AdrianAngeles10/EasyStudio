/* A tiny local web server with no dependencies: npm start, then open http://localhost:8080 */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.PORT) || 8080;
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/plain; charset=utf-8',
};

http
  .createServer((req, res) => {
    const missing = () => res.writeHead(404).end('Not found');
    let name;
    try {
      name = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    } catch {
      return missing();
    }
    const file = path.join(root, name.endsWith('/') ? name + 'index.html' : name);
    const inside = path.relative(root, file);
    /* never serve anything outside the project, or hidden files such as .git */
    if (path.isAbsolute(inside) || inside.split(path.sep).some((p) => p.startsWith('.'))) return missing();
    fs.readFile(file, (err, data) => {
      if (err) return missing();
      res.writeHead(200, {
        'Content-Type': types[path.extname(file)] || 'application/octet-stream',
        'Cache-Control': 'no-cache',
      });
      res.end(data);
    });
  })
  .listen(port, '127.0.0.1', () => console.log(`ggeasy studios is running at http://localhost:${port}`));

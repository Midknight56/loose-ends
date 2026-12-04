// A tiny static server for the try-it page (no dependencies). usage: node serve.mjs [port] [root]
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

const red = process.argv.includes('--red');
const args = process.argv.slice(2).filter((a) => a !== '--red');
const root = path.resolve(args[1] || path.join(here, 'public'));
// --red serves a broken page on purpose (checks find nothing, no watchdog), to prove the page tests fail on it.
const breakIt = (file, text) => {
  if (!red) return text;
  if (file.endsWith('worker.js')) return text.replace('const checks = (pre) => fresh(', 'const checks = (pre) => ({ findings: [], states: 0 }) || fresh(');
  if (file.endsWith('app.js')) return text.replace('const LIMIT_MS = 2000;', 'const LIMIT_MS = 600000;');
  return text;
};
const port = Number(args[0] || 4173);
const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.wasm': 'application/wasm', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.cypher': 'text/plain; charset=utf-8', '.txt': 'text/plain; charset=utf-8', '.ico': 'image/x-icon',
};

http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  let file = path.join(root, decodeURIComponent(url.pathname));
  if (!file.startsWith(root)) { res.writeHead(403); return res.end(); }
  if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(/\.js$/.test(file) ? breakIt(file, data.toString('utf8')) : data);
  });
}).listen(port, '127.0.0.1', () => console.log(`serving ${root} on http://127.0.0.1:${port}`));

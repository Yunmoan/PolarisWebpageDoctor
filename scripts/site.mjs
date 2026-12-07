import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { cpSync, lstatSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { basename, dirname, extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { onRequestGet as connection } from '../edge-functions/api/connection.js';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const output = resolve(root, 'dist');
const source = join(root, 'site');
const config = JSON.parse(readFileSync(join(root, 'edgeone.json'), 'utf8'));
if (dirname(output) !== root || basename(output) !== 'dist' || lstatSync(output, { throwIfNoEntry: false })?.isSymbolicLink()) {
  throw new Error('Invalid build output directory');
}
rmSync(output, { recursive: true, force: true });
cpSync(source, output, { recursive: true });
const htmlPath = join(output, 'index.html');
let html = readFileSync(htmlPath, 'utf8');
for (const name of ['icons.css', 'site.css', 'probes.js', 'report.js', 'app.js', 'wordmark.svg']) {
  const asset = join(output, 'assets', name);
  const extension = extname(name);
  const hash = createHash('sha256').update(readFileSync(asset)).digest('hex').slice(0, 10);
  const filename = `${basename(name, extension)}.${hash}${extension}`;
  renameSync(asset, join(output, 'assets', filename));
  html = html.replaceAll(`./assets/${name}`, `./assets/${filename}`);
}
writeFileSync(htmlPath, html);
cpSync(join(root, 'edgeone.json'), join(output, 'edgeone.json'));
if (!process.argv.includes('--git-deploy')) cpSync(join(root, 'edge-functions'), join(output, 'edge-functions'), { recursive: true });
console.log('Built Polaris Webpage Doctor into dist/');

if (process.argv.includes('--serve')) {
  const port = Number(process.env.WEBSITE_DOCTOR_PORT || 4173);
  const types = {
    '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.avif': 'image/avif',
    '.woff': 'font/woff', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8',
  };
  const headers = Object.fromEntries(config.headers[0].headers.map(({ key, value }) => [key, value]));
  const server = createServer(async (request, response) => {
    try {
      const path = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
      if (path === '/api/connection' && request.method === 'GET') {
        const reply = connection({ request: { version: `HTTP/${request.httpVersion}` } });
        response.writeHead(reply.status, { ...headers, ...Object.fromEntries(reply.headers) });
        response.end(await reply.text());
        return;
      }
      if (path.startsWith('/edge-functions/')) throw new Error('Not a static route');
      const filename = resolve(output, `.${path === '/' ? '/index.html' : path}`);
      if (!filename.startsWith(output + sep)) throw new Error('Outside output directory');
      const contents = await readFile(filename);
      response.writeHead(200, { ...headers, 'Content-Type': types[extname(filename)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      response.end(contents);
    } catch {
      response.writeHead(404, { ...headers, 'Content-Type': 'text/plain; charset=utf-8' });
      response.end('Not found');
    }
  });
  server.listen(port, '127.0.0.1', () => console.log(`Polaris Webpage Doctor is available at http://127.0.0.1:${port}`));
}

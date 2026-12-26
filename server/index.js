import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApiHandler } from './app.js';
import { loadConfig } from './config.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

let config;
try {
  config = loadConfig();
} catch (error) {
  console.error(`[PrtCWiki] ${error?.message || '配置加载失败'}`);
  process.exit(1);
}

function resolveStaticRoot() {
  if (process.env.STATIC_DIR) return path.resolve(process.env.STATIC_DIR);
  const parent = path.resolve(__dirname, '..');
  if (fs.existsSync(path.join(parent, 'assets'))) return parent;
  return path.resolve(parent, 'dist');
}

const staticRoot = resolveStaticRoot();
const handleApiRequest = createApiHandler(config);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
};

function serveStatic(req, res, url) {
  const method = req.method || 'GET';
  if (method !== 'GET' && method !== 'HEAD') {
    res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Method Not Allowed');
    return;
  }

  let pathname;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch {
    pathname = '/';
  }

  const relative = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  let filePath = path.resolve(staticRoot, relative);
  if (filePath !== staticRoot && !filePath.startsWith(staticRoot + path.sep)) {
    filePath = path.resolve(staticRoot, 'index.html');
  }

  let stat = null;
  try {
    stat = fs.statSync(filePath);
  } catch {
    stat = null;
  }

  if (!stat || !stat.isFile()) {
    if (path.extname(pathname)) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }
    filePath = path.resolve(staticRoot, 'index.html');
    try {
      stat = fs.statSync(filePath);
    } catch {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }
  }

  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  let cacheControl = 'public, max-age=3600';
  if (filePath.endsWith('index.html')) cacheControl = 'no-store';
  else if (pathname.startsWith('/assets/')) cacheControl = 'public, max-age=31536000, immutable';

  res.writeHead(200, {
    'Content-Type': contentType,
    'Content-Length': stat.size,
    'Cache-Control': cacheControl,
  });
  if (method === 'HEAD') {
    res.end();
    return;
  }
  fs.createReadStream(filePath).pipe(res);
}

const server = http.createServer((req, res) => {
  let url;
  try {
    url = new URL(req.url || '/', 'http://localhost');
  } catch {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Bad Request');
    return;
  }

  if (url.pathname.startsWith('/api/')) {
    handleApiRequest(req, res);
    return;
  }

  serveStatic(req, res, url);
});

server.listen(config.port, config.host, () => {
  console.log(`[PrtCWiki] server listening on http://${config.host}:${config.port}`);
  console.log(`[PrtCWiki] static root: ${staticRoot}`);
  console.log(`[PrtCWiki] data repo: ${config.owner}/${config.repo}@${config.branch} (${config.dataPath})`);
});

server.on('error', (error) => {
  console.error('[PrtCWiki] server error:', error?.message || error);
  process.exit(1);
});

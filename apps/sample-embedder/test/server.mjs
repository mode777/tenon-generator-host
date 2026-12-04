import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const distRoot = path.resolve(here, '../dist');
const DEFAULT_PORT = 4181;
const HOST_ORIGIN = 'http://127.0.0.1:4180';

const BASE_CSP = [
  "default-src 'self'",
  "script-src 'self'",
  `frame-src ${HOST_ORIGIN}`,
  "connect-src 'self' https: blob:",
  "img-src 'self' data: blob:",
  "style-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
  "object-src 'none'",
].join('; ');

const BLOCKED_CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "frame-src 'none'",
  "connect-src 'self'",
  "img-src 'none'",
  "style-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "object-src 'none'",
].join('; ');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.glb': 'model/gltf-binary',
};

function headers(csp) {
  return {
    'Content-Security-Policy': csp,
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'no-store',
  };
}

async function sendFile(res, filePath, csp, method) {
  try {
    const body = await readFile(filePath);
    res.writeHead(200, {
      ...headers(csp),
      'Content-Type': MIME[path.extname(filePath)] ?? 'application/octet-stream',
      'Content-Length': body.byteLength,
    });
    res.end(method === 'HEAD' ? undefined : body);
  } catch {
    res.writeHead(404, headers("default-src 'none'"));
    res.end('not found\n');
  }
}

export async function startServer({ port = DEFAULT_PORT } = {}) {
  const server = http.createServer(async (req, res) => {
    const method = req.method ?? 'GET';
    if (method !== 'GET' && method !== 'HEAD') {
      res.writeHead(405, { Allow: 'GET, HEAD' });
      res.end();
      return;
    }
    const pathname = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`).pathname;
    if (pathname === '/' || pathname === '/index.html') {
      await sendFile(res, path.join(distRoot, 'index.html'), BASE_CSP, method);
      return;
    }
    if (pathname === '/frame-blocked.html') {
      await sendFile(
        res,
        path.join(distRoot, 'frame-blocked.html'),
        BLOCKED_CSP,
        method,
      );
      return;
    }
    if (pathname === '/no-sandbox.html') {
      await sendFile(res, path.join(distRoot, 'no-sandbox.html'), BASE_CSP, method);
      return;
    }
    await sendFile(res, path.join(distRoot, pathname.slice(1)), BASE_CSP, method);
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '0.0.0.0', () => {
      server.off('error', reject);
      resolve();
    });
  });
  return { server, port: server.address().port };
}

export async function stopServer(server) {
  server.closeAllConnections?.();
  await new Promise((resolve) => server.close(resolve));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { port } = await startServer();
  console.log(`Sample embedder: http://localhost:${port}/`);
}

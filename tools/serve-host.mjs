import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  executionCsp,
  hostCsp,
  securityHeaders,
} from '../apps/host/security-policy.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const root = path.resolve(repoRoot, process.env.TENON_HOST_DIR ?? 'apps/host/dist');
const port = Number(process.env.TENON_PORT ?? 4180);
const rawBase = process.env.TENON_BASE_PATH ?? '/';
const basePath = `/${rawBase.replace(/^\/+|\/+$/g, '')}/`.replace('//', '/');
const frameAncestors = process.env.TENON_FRAME_ANCESTORS ?? '*';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
};

function send(res, status, headers, body, method) {
  res.writeHead(status, {
    ...headers,
    ...(body === undefined ? {} : { 'Content-Length': Buffer.byteLength(body) }),
  });
  res.end(method === 'HEAD' ? undefined : body);
}

const server = http.createServer(async (req, res) => {
  const method = req.method ?? 'GET';
  if (method !== 'GET' && method !== 'HEAD') {
    res.writeHead(405, { Allow: 'GET, HEAD' });
    res.end();
    return;
  }

  const pathname = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`).pathname;
  if (!pathname.startsWith(basePath)) {
    send(res, 404, { 'Content-Type': 'text/plain; charset=utf-8' }, 'not found\n', method);
    return;
  }
  let relative = pathname.slice(basePath.length);
  if (relative === '' || relative.endsWith('/')) relative += 'index.html';
  const filePath = path.resolve(root, relative);
  if (filePath !== root && !filePath.startsWith(root + path.sep)) {
    send(res, 404, { 'Content-Type': 'text/plain; charset=utf-8' }, 'not found\n', method);
    return;
  }

  const isExecution = relative === 'v1/execution.html';
  const isHost = relative === 'v1/embed.html';
  const isImmutableAsset = relative.startsWith('assets/');
  const isExecutionScript =
    relative === 'v1/execution-main.js' || relative === 'v1/execution-bootstrap.js';
  const cache = isImmutableAsset
    ? 'public, max-age=31536000, immutable'
    : 'no-cache';
  const csp = isHost ? hostCsp(frameAncestors) : isExecution ? executionCsp() : "default-src 'none'";
  const extra =
    isImmutableAsset || isExecutionScript
      ? {
          'Access-Control-Allow-Origin': '*',
          'Cross-Origin-Resource-Policy': 'cross-origin',
        }
      : {};
  const headers = {
    ...securityHeaders(csp, cache),
    ...extra,
  };

  try {
    const body = await readFile(filePath);
    send(
      res,
      200,
      {
        ...headers,
        'Content-Type': MIME[path.extname(filePath)] ?? 'application/octet-stream',
      },
      body,
      method,
    );
  } catch {
    send(res, 404, { 'Content-Type': 'text/plain; charset=utf-8' }, 'not found\n', method);
  }
});

server.listen(port, '0.0.0.0', () => {
  console.log(`TENON host: http://127.0.0.1:${port}${basePath}v1/embed.html`);
  console.log(`Base path: ${basePath}`);
  console.log(`Frame ancestors: ${frameAncestors}`);
});

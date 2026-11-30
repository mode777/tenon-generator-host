import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const distRoot = path.resolve(here, '../dist');
const DEFAULT_PORT = 4180;
const IMPORT_MAP_CSP_HASH =
  "'sha256-KeDxr743nlX4Vpv7uQpjLrAZDAFbP814mSNeZl4mPOU='";

const EXECUTION_CSP = [
  'sandbox allow-scripts',
  "default-src 'none'",
  `script-src 'self' blob: ${IMPORT_MAP_CSP_HASH}`,
  'img-src blob: data:',
  "style-src 'none'",
  "connect-src 'none'",
  "frame-src 'none'",
  "worker-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "object-src 'none'",
  "media-src 'none'",
  "font-src 'none'",
].join('; ');

const HOST_CSP = [
  'sandbox allow-scripts',
  "default-src 'none'",
  "script-src 'self' blob:",
  "img-src 'none'",
  "style-src 'none'",
  "connect-src 'none'",
  "frame-src 'self' blob:",
  "worker-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "object-src 'none'",
  "media-src 'none'",
  "font-src 'none'",
  'frame-ancestors *',
].join('; ');

const HARNESS_CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "frame-src 'self'",
  "connect-src 'self'",
  "img-src 'none'",
  "style-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "object-src 'none'",
].join('; ');

function brokerHarnessCsp(hostOrigin) {
  return [
    "default-src 'self'",
    "script-src 'self'",
    `frame-src ${hostOrigin}`,
    "connect-src 'self'",
    "img-src 'none'",
    "style-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    "object-src 'none'",
  ].join('; ');
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
};

function securityHeaders(csp) {
  return {
    'Content-Security-Policy': csp,
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'no-store',
  };
}

async function sendFile(res, filePath, headers, method) {
  try {
    const body = await readFile(filePath);
    res.writeHead(200, {
      ...securityHeaders(headers.csp),
      'Content-Type': MIME[path.extname(filePath)] ?? 'application/octet-stream',
      'Content-Length': body.byteLength,
      ...headers.extra,
    });
    res.end(method === 'HEAD' ? undefined : body);
  } catch {
    res.writeHead(404, securityHeaders("default-src 'none'"));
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
    if (pathname === '/' || pathname === '/v1/harness.html') {
      await sendFile(res, path.join(distRoot, 'v1/harness.html'), { csp: HARNESS_CSP }, method);
      return;
    }
    if (
      pathname === '/v1/broker-harness.html' ||
      pathname === '/v1/sdk-harness.html'
    ) {
      await sendFile(
        res,
        path.join(distRoot, pathname.slice(1)),
        { csp: brokerHarnessCsp(`http://127.0.0.1:${server.address().port}`) },
        method,
      );
      return;
    }
    if (pathname === '/v1/embed.html') {
      await sendFile(res, path.join(distRoot, 'v1/embed.html'), { csp: HOST_CSP }, method);
      return;
    }
    if (pathname === '/v1/execution.html') {
      await sendFile(res, path.join(distRoot, 'v1/execution.html'), { csp: EXECUTION_CSP }, method);
      return;
    }
    if (pathname.startsWith('/assets/') || pathname.startsWith('/runtimes/')) {
      await sendFile(
        res,
        path.join(distRoot, pathname.slice(1)),
        {
          csp: "default-src 'none'",
          extra: {
            'Access-Control-Allow-Origin': '*',
            'Cross-Origin-Resource-Policy': 'cross-origin',
          },
        },
        method,
      );
      return;
    }

    res.writeHead(404, securityHeaders("default-src 'none'"));
    res.end('not found\n');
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
  console.log(`Execution harness: http://127.0.0.1:${port}/`);
}

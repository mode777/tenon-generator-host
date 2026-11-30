import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const publicRoot = path.join(here, 'public');
const runtimeRoot = path.join(here, 'runtimes');
const DEFAULT_PORT = 4173;

export const probes = [];

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
};

function baseSecurityHeaders() {
  return {
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'no-store',
  };
}

function hostCsp(origin, explicit = false) {
  const script = explicit ? `${origin} blob:` : "'self' blob:";
  const frame = explicit ? `${origin} blob:` : "'self' blob:";
  return [
    'sandbox allow-scripts',
    "default-src 'none'",
    `script-src ${script}`,
    "img-src 'none'",
    "style-src 'none'",
    "connect-src 'none'",
    `frame-src ${frame}`,
    "worker-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    "object-src 'none'",
    "media-src 'none'",
    "font-src 'none'",
    'frame-ancestors *',
  ].join('; ');
}

function executionCsp(origin, explicit = false) {
  const script = explicit ? `${origin} blob:` : "'self' blob:";
  return [
    'sandbox allow-scripts',
    "default-src 'none'",
    `script-src ${script}`,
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
}

const IMPORT_MAP_CSP_HASH =
  "'sha256-KeDxr743nlX4Vpv7uQpjLrAZDAFbP814mSNeZl4mPOU='";

function executionCspHash(origin) {
  return executionCsp(origin).replace(
    "script-src 'self' blob:",
    `script-src 'self' blob: ${IMPORT_MAP_CSP_HASH}`,
  );
}

function executionCspUnsafe(origin) {
  return executionCsp(origin, false).replace(
    "script-src 'self' blob:",
    `script-src 'self' ${origin} blob: 'unsafe-inline'`,
  );
}

function embedderCsp(hostOrigin) {
  return [
    "default-src 'self'",
    "script-src 'self'",
    `frame-src ${hostOrigin}`,
    "connect-src 'self'",
    "img-src 'none'",
    "style-src 'none'",
    "worker-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    "object-src 'none'",
  ].join('; ');
}

function isHostRequest(hostHeader = '') {
  return hostHeader.startsWith('127.0.0.1') || hostHeader.startsWith('[::1]');
}

function safeResolve(root, relative) {
  const candidate = path.resolve(root, relative);
  return candidate === root || candidate.startsWith(root + path.sep) ? candidate : null;
}

async function serveFile(res, filePath, headers, method) {
  try {
    const body = await readFile(filePath);
    const type = MIME[path.extname(filePath)] ?? 'application/octet-stream';
    res.writeHead(200, {
      ...baseSecurityHeaders(),
      ...headers,
      'Content-Type': type,
      'Content-Length': body.byteLength,
    });
    if (method === 'HEAD') {
      res.end();
    } else {
      res.end(body);
    }
  } catch (error) {
    if (error?.code === 'ENOENT') {
      res.writeHead(404, { ...baseSecurityHeaders(), 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('not found\n');
      return;
    }
    res.writeHead(500, { ...baseSecurityHeaders(), 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('server error\n');
  }
}

function probeResponse(req, res, pathname) {
  probes.push({
    path: pathname,
    host: req.headers.host ?? null,
    origin: req.headers.origin ?? null,
    referer: req.headers.referer ?? null,
    at: Date.now(),
  });
  if (pathname === '/__probe/import.js') {
    res.writeHead(200, {
      ...baseSecurityHeaders(),
      'Content-Type': 'text/javascript; charset=utf-8',
      'Access-Control-Allow-Origin': '*',
    });
    res.end('export const probe = "import-ran";\n');
    return;
  }
  res.writeHead(204, {
    ...baseSecurityHeaders(),
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': '*',
  });
  res.end();
}

export async function startServer({ port = DEFAULT_PORT } = {}) {
  const hostOrigin = `http://127.0.0.1:${port}`;
  const embedderOrigin = `http://localhost:${port}`;

  const server = http.createServer(async (req, res) => {
    const method = req.method ?? 'GET';
    if (method === 'OPTIONS') {
      res.writeHead(204, {
        ...baseSecurityHeaders(),
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, HEAD, POST, OPTIONS',
        'Access-Control-Allow-Headers': '*',
      });
      res.end();
      return;
    }
    if (method !== 'GET' && method !== 'HEAD') {
      res.writeHead(405, { ...baseSecurityHeaders(), Allow: 'GET, HEAD, OPTIONS' });
      res.end();
      return;
    }

    let pathname;
    try {
      pathname = new URL(req.url ?? '/', `http://${req.headers.host ?? '127.0.0.1'}`).pathname;
    } catch {
      res.writeHead(400, baseSecurityHeaders());
      res.end();
      return;
    }

    if (pathname === '/__probe-log') {
      res.writeHead(200, {
        ...baseSecurityHeaders(),
        'Content-Type': 'application/json; charset=utf-8',
      });
      res.end(JSON.stringify(probes));
      return;
    }

    if (pathname.startsWith('/__probe')) {
      probeResponse(req, res, pathname);
      return;
    }

    const onHost = isHostRequest(req.headers.host);
    const csp = {
      host: hostCsp(hostOrigin),
      hostExplicit: hostCsp(hostOrigin, true),
      execution: executionCsp(hostOrigin),
      executionExplicit: executionCsp(hostOrigin, true),
      executionHash: executionCspHash(hostOrigin),
      executionUnsafe: executionCspUnsafe(hostOrigin),
      embedder: embedderCsp(hostOrigin),
    };

    if (pathname === '/' || pathname === '/index.html') {
      const file = onHost ? 'v1/host.html' : 'v1/embedder.html';
      const policy = onHost ? csp.host : csp.embedder;
      await serveFile(res, path.join(publicRoot, file), { 'Content-Security-Policy': policy }, method);
      return;
    }

    const htmlRoutes = new Map([
      ['/v1/embed.html', ['v1/host.html', csp.host]],
      ['/v1/embed-explicit.html', ['v1/host.html', csp.hostExplicit]],
      ['/v1/execution.html', ['v1/execution.html', csp.execution]],
      ['/v1/execution-explicit.html', ['v1/execution.html', csp.executionExplicit]],
      ['/v1/execution-hash.html', ['v1/execution.html', csp.executionHash]],
      ['/v1/execution-unsafe.html', ['v1/execution.html', csp.executionUnsafe]],
    ]);
    const route = htmlRoutes.get(pathname);
    if (route) {
      await serveFile(res, path.join(publicRoot, route[0]), { 'Content-Security-Policy': route[1] }, method);
      return;
    }

    if (pathname === '/sw.js') {
      res.writeHead(200, {
        ...baseSecurityHeaders(),
        'Content-Type': 'text/javascript; charset=utf-8',
        'Access-Control-Allow-Origin': '*',
      });
      res.end("self.addEventListener('install', () => {});\n");
      return;
    }

    if (pathname.startsWith('/v1/assets/')) {
      const filePath = safeResolve(publicRoot, pathname.slice(1));
      if (!filePath) {
        res.writeHead(404);
        res.end();
        return;
      }
      await serveFile(
        res,
        filePath,
        {
          'Access-Control-Allow-Origin': '*',
          'Cross-Origin-Resource-Policy': 'cross-origin',
        },
        method,
      );
      return;
    }

    if (pathname.startsWith('/runtimes/')) {
      const filePath = safeResolve(runtimeRoot, pathname.slice('/runtimes/'.length));
      if (!filePath) {
        res.writeHead(404);
        res.end();
        return;
      }
      await serveFile(
        res,
        filePath,
        {
          'Access-Control-Allow-Origin': '*',
          'Cross-Origin-Resource-Policy': 'cross-origin',
        },
        method,
      );
      return;
    }

    res.writeHead(404, { ...baseSecurityHeaders(), 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('not found\n');
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '0.0.0.0', () => {
      server.off('error', reject);
      resolve();
    });
  });

  const actualPort = server.address().port;
  return {
    server,
    port: actualPort,
    hostOrigin: `http://127.0.0.1:${actualPort}`,
    embedderOrigin: `http://localhost:${actualPort}`,
    probes,
  };
}

export async function stopServer(server) {
  server.closeAllConnections?.();
  await new Promise((resolve) => server.close(resolve));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { hostOrigin, embedderOrigin } = await startServer({
    port: Number(process.env.M0_PORT ?? DEFAULT_PORT),
  });
  console.log(`M0 host:     ${hostOrigin}/v1/embed.html`);
  console.log(`M0 embedder: ${embedderOrigin}/`);
}

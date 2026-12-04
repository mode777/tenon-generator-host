import { execFileSync, spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import {
  startServer as startSampleServer,
  stopServer as stopSampleServer,
} from '../../sample-embedder/test/server.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const hostRoot = path.resolve(here, '..');
const repoRoot = path.resolve(hostRoot, '../..');
const resultsFile = path.join(hostRoot, 'test-results', 'self-host-results.json');
const port = 4180;
const samplePort = 4181;
const base = '/tenon/';
const cdpUrl = process.env.TENON_CDP_URL ?? null;

function check(condition, message) {
  if (!condition) throw new Error(message);
}

async function waitForServer(url, timeoutMs = 10_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url);
      if (response.ok) return response;
    } catch {
      // retry
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`server did not start: ${url}`);
}

let browser = null;
let context = null;
let serverProcess = null;
let sample = null;

try {
  execFileSync('npm', ['run', 'build'], {
    cwd: hostRoot,
    env: { ...process.env, TENON_BASE: base, TENON_OUT_DIR: 'dist-selfhost' },
    stdio: 'inherit',
  });
  execFileSync('npm', ['run', 'build:test'], {
    cwd: path.join(repoRoot, 'apps/sample-embedder'),
    stdio: 'inherit',
  });

  serverProcess = spawn(process.execPath, [path.join(repoRoot, 'tools/serve-host.mjs')], {
    env: {
      ...process.env,
      TENON_HOST_DIR: path.join(hostRoot, 'dist-selfhost'),
      TENON_BASE_PATH: base,
      TENON_PORT: String(port),
      TENON_FRAME_ANCESTORS: '*',
    },
    stdio: 'ignore',
  });
  sample = await startSampleServer({ port: samplePort });

  const hostResponse = await waitForServer(`http://127.0.0.1:${port}${base}v1/embed.html`);
  const hostCsp = hostResponse.headers.get('content-security-policy') ?? '';
  check(hostCsp.includes('sandbox allow-scripts'), 'missing host sandbox CSP');
  check(hostCsp.includes('frame-ancestors *'), 'missing frame-ancestors');
  check(hostResponse.headers.get('cache-control') === 'no-cache', 'host cache policy');
  const executionResponse = await fetch(
    `http://127.0.0.1:${port}${base}v1/execution.html`,
  );
  const executionCsp = executionResponse.headers.get('content-security-policy') ?? '';
  check(
    executionCsp.includes("script-src 'self' blob: https: 'unsafe-inline'"),
    'missing execution CSP',
  );
  check(executionCsp.includes('connect-src https: blob:'), 'missing execution connect CSP');
  check(!executionCsp.includes('sha256-'), 'stale execution import-map hash');
  const executionMain = await fetch(
    `http://127.0.0.1:${port}${base}v1/execution-main.js`,
  );
  check(executionMain.ok, 'execution entry missing');
  check(
    executionMain.headers.get('access-control-allow-origin') === '*',
    'execution entry CORS missing',
  );
  check(
    (executionMain.headers.get('cache-control') ?? '').includes('no-cache'),
    'execution entry cache policy',
  );
  const runtimeResponse = await fetch(
    `http://127.0.0.1:${port}${base}runtimes/three-0.180.0/build/three.module.js`,
  );
  check(runtimeResponse.status === 404, 'local runtime still served');
  const manifest = await (await fetch(`http://127.0.0.1:${port}${base}build-manifest.json`)).json();
  check(manifest.base === base, 'manifest base path');
  check(manifest.files.length > 0, 'manifest files');
  check(
    !manifest.files.some((file) => file.path.startsWith('runtimes/')),
    'manifest still lists runtimes',
  );

  browser = cdpUrl
    ? await chromium.connectOverCDP(cdpUrl)
    : await chromium.launch({
        headless: true,
        args: ['--no-sandbox', '--disable-dev-shm-usage'],
      });
  context = await browser.newContext();
  const page = await context.newPage();
  const hostUrl = `http://127.0.0.1:${port}${base}v1/embed.html`;
  await page.goto(
    `http://localhost:${samplePort}/no-sandbox.html?host=${encodeURIComponent(hostUrl)}`,
    { waitUntil: 'load', timeout: 30_000 },
  );
  await page.waitForFunction(() => window.__NO_SANDBOX_RESULT__ !== undefined, undefined, {
    timeout: 30_000,
  });
  const result = await page.evaluate(() => window.__NO_SANDBOX_RESULT__);
  check(result?.ready === 'ready', 'self-host host not ready');
  check(result?.ok === true, 'self-host run failed');
  check(result?.glbBytes > 0, 'self-host no GLB');
  check(result?.stats?.triangles === 12, 'self-host stats');

  await mkdir(path.dirname(resultsFile), { recursive: true });
  await writeFile(
    resultsFile,
    JSON.stringify(
      {
        browser: browser.version(),
        base,
        headers: {
          hostCsp,
          executionCsp,
          executionMainCors: executionMain.headers.get('access-control-allow-origin'),
          executionMainCache: executionMain.headers.get('cache-control'),
          runtimeStatus: runtimeResponse.status,
        },
        manifest: { base: manifest.base, files: manifest.files.length },
        result,
      },
      null,
      2,
    ) + '\n',
  );
  console.log(`Self-host e2e passed in ${browser.version()}`);
  console.log(`Wrote ${resultsFile}`);
} catch (error) {
  console.error(`Self-host e2e failed: ${error.message}`);
  process.exitCode = 1;
} finally {
  if (context) await context.close().catch(() => {});
  if (browser) await browser.close().catch(() => {});
  if (sample) await stopSampleServer(sample.server);
  if (serverProcess) serverProcess.kill();
}

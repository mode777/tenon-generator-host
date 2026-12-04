import { chromium } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer, stopServer } from './server.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const resultsFile = path.join(here, '..', 'test-results', 'execution-results.json');
const cdpUrl = process.env.TENON_CDP_URL ?? null;
const server = await startServer();
let browser = null;
let context = null;

function check(condition, message) {
  if (!condition) throw new Error(message);
}

function caseResult(results, name) {
  const result = results[name];
  check(result && typeof result === 'object', `${name}: missing result`);
  return result;
}

try {
  browser = cdpUrl
    ? await chromium.connectOverCDP(cdpUrl)
    : await chromium.launch({
        headless: true,
        args: ['--no-sandbox', '--disable-dev-shm-usage'],
      });
  context = await browser.newContext();
  const page = await context.newPage();
  const errors = [];
  const consoleMessages = [];
  const requests = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (consoleMessages.length < 50) consoleMessages.push(message.text());
  });
  page.on('request', (request) => requests.push(request.url()));

  await page.goto(`http://127.0.0.1:${server.port}/`, {
    waitUntil: 'load',
    timeout: 30_000,
  });
  await page.waitForFunction(() => window.__EXECUTION_COMPLETE__ === true, undefined, {
    timeout: 120_000,
  });
  const results = await page.evaluate(() => window.__EXECUTION_RESULTS__);

  const valid = caseResult(results, 'valid');
  check(valid.ok === true, 'valid: run failed');
  check(Number(valid.glbBytes) > 0, 'valid: no GLB bytes');
  check(valid.moduleUrlRevoked === true, 'valid: blob URL was not revoked');
  check(valid.storageDenied === true, 'valid: storage was not denied');

  check(caseResult(results, 'default').ok === true, 'default: run failed');
  check(caseResult(results, 'missing').error?.code === 'entry-missing', 'missing: wrong code');
  check(caseResult(results, 'throwing').error?.code === 'generator', 'throwing: wrong code');
  check(caseResult(results, 'scene').error?.code === 'abi-scene', 'scene: wrong code');
  check(caseResult(results, 'plain').error?.code === 'abi-output', 'plain: wrong code');
  check(caseResult(results, 'shader').error?.code === 'material', 'shader: wrong code');
  check(caseResult(results, 'badImport').error?.code === 'import', 'badImport: wrong code');
  const noAddons = caseResult(results, 'noAddons');
  check(noAddons.ok === true, 'noAddons: run failed');
  check(Number(noAddons.glbBytes) > 0, 'noAddons: no GLB bytes');
  const three0181 = caseResult(results, 'three0181');
  check(three0181.ok === true, 'three0181: run failed');
  check(Number(three0181.glbBytes) > 0, 'three0181: no GLB bytes');
  const convex = caseResult(results, 'convex');
  check(convex.ok === true, 'convex: run failed');
  check(Number(convex.glbBytes) > 0, 'convex: no GLB bytes');
  const badCdn = caseResult(results, 'badCdnImport');
  check(badCdn.error?.code === 'import', 'badCdnImport: wrong code');
  check(
    typeof badCdn.error?.message === 'string' &&
      (badCdn.error.message.includes('DoesNotExist') ||
        badCdn.error.message.includes('three/addons/')),
    `badCdnImport: message did not name the module: ${String(badCdn.error?.message)}`,
  );
  check(caseResult(results, 'hang').error?.code === 'timeout', 'hang: wrong code');
  check(
    !requests.some((url) => url.includes('/runtimes/')),
    `execution requested a local runtime: ${requests.filter((url) => url.includes('/runtimes/')).join(', ')}`,
  );
  check(
    requests.some((url) => url.includes('cdn.jsdelivr.net/npm/three@0.180.0/build/three.module.js')),
    'execution did not request three from the CDN',
  );
  check(
    requests.some((url) => url.includes('examples/jsm/geometries/ConvexGeometry.js')),
    'execution did not request ConvexGeometry from the CDN',
  );
  check(
    requests.some((url) => url.includes('examples/jsm/math/ConvexHull.js')),
    'execution did not request ConvexHull from the CDN',
  );
  check(errors.length === 0, `page errors: ${errors.join('; ')}`);

  await mkdir(path.dirname(resultsFile), { recursive: true });
  await writeFile(
    resultsFile,
    JSON.stringify(
      {
        browser: browser.version(),
        results,
        requests,
        errors,
        console: consoleMessages,
      },
      null,
      2,
    ) + '\n',
  );
  console.log(`Execution e2e passed in ${browser.version()}`);
  console.log(`Wrote ${resultsFile}`);
} catch (error) {
  console.error(`Execution e2e failed: ${error.message}`);
  process.exitCode = 1;
} finally {
  if (context) await context.close().catch(() => {});
  if (browser) await browser.close().catch(() => {});
  await stopServer(server.server);
}

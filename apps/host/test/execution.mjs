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
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (consoleMessages.length < 50) consoleMessages.push(message.text());
  });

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
  check(caseResult(results, 'hang').error?.code === 'timeout', 'hang: wrong code');
  check(errors.length === 0, `page errors: ${errors.join('; ')}`);

  await mkdir(path.dirname(resultsFile), { recursive: true });
  await writeFile(
    resultsFile,
    JSON.stringify(
      {
        browser: browser.version(),
        results,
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

import { chromium } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer, stopServer } from './server.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const resultsFile = path.join(here, '..', 'test-results', 'sdk-results.json');
const cdpUrl = process.env.TENON_CDP_URL ?? null;
const server = await startServer();
let browser = null;
let context = null;

function check(condition, message) {
  if (!condition) throw new Error(message);
}

function caseResult(data, name) {
  const value = data.cases?.[name];
  check(value && typeof value === 'object', `${name}: missing result`);
  return value;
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

  await page.goto(`http://localhost:${server.port}/v1/sdk-harness.html`, {
    waitUntil: 'load',
    timeout: 30_000,
  });
  await page.waitForFunction(() => window.__SDK_COMPLETE__ === true, undefined, {
    timeout: 180_000,
  });
  const data = await page.evaluate(() => window.__SDK_RESULTS__);
  await mkdir(path.dirname(resultsFile), { recursive: true });
  await writeFile(
    resultsFile,
    JSON.stringify(
      { browser: browser.version(), data, errors, console: consoleMessages },
      null,
      2,
    ) + '\n',
  );

  check(data.ready?.protocol === 1, 'ready: wrong protocol');
  check(data.ready?.runtimes?.[0]?.version === '0.180.0', 'ready: wrong runtime');
  check(data.ready?.limits?.runTimeoutMs === 12_000, 'ready: wrong timeout');

  const sessionAndRun = caseResult(data, 'sessionAndRun');
  check(sessionAndRun.session?.id, 'session: missing id');
  check(/^[0-9a-f]{64}$/.test(sessionAndRun.session.sourceSha256), 'session: bad hash');
  check(sessionAndRun.session.runtime?.revision === '180', 'session: bad runtime');
  check(sessionAndRun.session.license?.name === 'M0 test', 'session: missing license');
  check(sessionAndRun.session.provenance?.title === 'SDK harness box', 'session: missing provenance');
  check(sessionAndRun.run?.glbBytes > 0, 'run: no GLB');
  check(sessionAndRun.run.stats?.triangles === 12, 'run: wrong triangles');
  check(sessionAndRun.run.runtimeRevision === '180', 'run: wrong revision');
  check(/^[0-9a-f]{64}$/.test(sessionAndRun.run.outputSha256), 'run: bad output hash');

  const coalesce = caseResult(data, 'coalesce');
  check(coalesce.firstResult?.glbBytes > 0, 'coalesce: first failed');
  check(coalesce.secondResult?.glbBytes > 0, 'coalesce: second failed');
  check(
    coalesce.secondResult.outputSha256 === coalesce.thirdResult?.outputSha256,
    'coalesce: latest values were not shared',
  );
  check(
    coalesce.firstResult.outputSha256 !== coalesce.secondResult.outputSha256,
    'coalesce: first and latest were identical',
  );

  const cancel = caseResult(data, 'cancel');
  check(cancel.cancelled?.code === 'cancelled', 'cancel: wrong code');
  check(cancel.after?.glbBytes > 0, 'cancel: session did not recover');

  check(
    caseResult(data, 'dispose').error?.code === 'session-disposed',
    'dispose: wrong code',
  );
  check(caseResult(data, 'sourceHash').code === 'source-hash', 'sourceHash: wrong code');
  check(caseResult(data, 'importsInvalid').code === 'protocol', 'importsInvalid: wrong code');
  check(
    caseResult(data, 'unsupportedRuntime').code === 'runtime-unsupported',
    'unsupportedRuntime: wrong code',
  );

  const timeout = caseResult(data, 'handshakeTimeout');
  check(timeout.error?.code === 'host-ready-timeout', 'handshakeTimeout: wrong code');
  check(timeout.before === timeout.after, 'handshakeTimeout: iframe leaked');

  const component = caseResult(data, 'webComponent');
  check(component.run?.glbBytes > 0, 'webComponent: no GLB');
  check(component.sessionId, 'webComponent: no session');

  check(data.iframesAfterDispose === 0, 'dispose: iframe leaked');
  check(errors.length === 0, `page errors: ${errors.join('; ')}`);

  console.log(`SDK e2e passed in ${browser.version()}`);
  console.log(`Wrote ${resultsFile}`);
} catch (error) {
  console.error(`SDK e2e failed: ${error.message}`);
  process.exitCode = 1;
} finally {
  if (context) await context.close().catch(() => {});
  if (browser) await browser.close().catch(() => {});
  await stopServer(server.server);
}

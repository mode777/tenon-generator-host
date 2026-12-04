import { chromium } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer, stopServer } from './server.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const resultsFile = path.join(here, '..', 'test-results', 'broker-results.json');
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

  await page.goto(`http://localhost:${server.port}/v1/broker-harness.html`, {
    waitUntil: 'load',
    timeout: 30_000,
  });
  await page.waitForFunction(() => window.__BROKER_COMPLETE__ === true, undefined, {
    timeout: 180_000,
  });
  const data = await page.evaluate(() => window.__BROKER_RESULTS__);
  await mkdir(path.dirname(resultsFile), { recursive: true });
  await writeFile(
    resultsFile,
    JSON.stringify(
      { browser: browser.version(), data, errors, console: consoleMessages },
      null,
      2,
    ) + '\n',
  );

  const ready = data.ready;
  check(ready?.type === 'ready', 'ready: wrong type');
  check(ready.protocol === 1, 'ready: wrong protocol');
  check(ready.runtimes?.[0]?.version === '0.180.0', 'ready: wrong runtime');
  check(ready.limits?.runTimeoutMs === 12_000, 'ready: wrong default timeout');
  check(ready.features?.freshRealm === true, 'ready: freshRealm not advertised');

  const created = caseResult(data, 'createSession');
  check(created.type === 'sessionReady', 'createSession: not ready');
  check(typeof created.sessionId === 'string', 'createSession: no session id');
  check(/^[0-9a-f]{64}$/.test(created.sourceSha256), 'createSession: bad source hash');

  const run = caseResult(data, 'run');
  check(run.ok === true, 'run: failed');
  check(run.glbBytes > 0, 'run: no GLB');
  check(run.stats?.triangles === 12, 'run: wrong triangle count');
  check(run.runtimeRevision === '180', 'run: wrong runtime revision');
  check(/^[0-9a-f]{64}$/.test(run.outputSha256), 'run: bad output hash');
  check(run.sourceSha256 === created.sourceSha256, 'run: source hash mismatch');

  const second = caseResult(data, 'secondRun');
  check(second.ok === true, 'secondRun: failed');
  check(second.outputSha256 !== run.outputSha256, 'secondRun: output hash did not change');

  const realm = caseResult(data, 'realmFreshness');
  check(realm.first?.ok === true, 'realmFreshness: first run failed');
  check(realm.second?.ok === true, 'realmFreshness: second run failed');

  const busy = caseResult(data, 'busy');
  check(busy.second?.ok === false, 'busy: second run did not fail');
  check(busy.second?.error?.code === 'busy', 'busy: wrong code');
  check(busy.firstResult?.ok === true, 'busy: first run failed');

  const cancel = caseResult(data, 'cancel');
  check(cancel.cancelled?.ok === false, 'cancel: run did not fail');
  check(cancel.cancelled?.error?.code === 'cancelled', 'cancel: wrong code');
  check(cancel.after?.ok === true, 'cancel: session did not recover');

  const dispose = caseResult(data, 'dispose');
  check(dispose.disposedMessage?.type === 'disposed', 'dispose: no disposed message');
  check(dispose.after?.error?.code === 'session-disposed', 'dispose: wrong run code');

  const idle = caseResult(data, 'idle');
  check(idle.expired?.type === 'sessionExpired', 'idle: no expiry message');
  check(idle.after?.error?.code === 'session-expired', 'idle: wrong run code');

  check(caseResult(data, 'sourceHash').code === 'source-hash', 'sourceHash: wrong code');
  check(
    caseResult(data, 'unsupportedRuntime').code === 'runtime-unsupported',
    'unsupportedRuntime: wrong code',
  );
  check(
    caseResult(data, 'missingSource').code === 'source-missing',
    'missingSource: wrong code',
  );
  for (const name of [
    'importsMissing',
    'importsHttp',
    'importsRelative',
    'importsOversized',
  ]) {
    check(caseResult(data, name).code === 'protocol', `${name}: wrong code`);
  }
  check(
    caseResult(data, 'importsNoAddons').type === 'sessionReady',
    'importsNoAddons: session was not accepted',
  );
  check(caseResult(data, 'malformed').code === 'protocol', 'malformed: wrong code');

  const timeout = caseResult(data, 'timeout');
  check(data.timeoutLimits?.runTimeoutMs === 500, 'timeout: limit override missing');
  check(timeout.timedOut?.error?.code === 'timeout', 'timeout: wrong code');
  check(timeout.after?.ok === true, 'timeout: session did not recover');

  check(errors.length === 0, `page errors: ${errors.join('; ')}`);

  await mkdir(path.dirname(resultsFile), { recursive: true });
  await writeFile(
    resultsFile,
    JSON.stringify(
      { browser: browser.version(), data, errors, console: consoleMessages },
      null,
      2,
    ) + '\n',
  );
  console.log(`Broker e2e passed in ${browser.version()}`);
  console.log(`Wrote ${resultsFile}`);
} catch (error) {
  console.error(`Broker e2e failed: ${error.message}`);
  process.exitCode = 1;
} finally {
  if (context) await context.close().catch(() => {});
  if (browser) await browser.close().catch(() => {});
  await stopServer(server.server);
}

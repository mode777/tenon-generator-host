import { chromium, firefox, webkit } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer, stopServer, probes } from './server.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const resultsDir = path.join(here, 'results');
const resultsFile = process.env.M0_RESULTS_FILE
  ? path.resolve(process.env.M0_RESULTS_FILE)
  : path.join(resultsDir, 'm0-results.json');

const cdpUrl = process.env.M0_CDP_URL ?? null;
const engines = cdpUrl
  ? [{ name: 'chromium-cdp', type: chromium, cdp: true }]
  : [
      {
        name: 'chromium',
        type: chromium,
        options: { args: ['--no-sandbox', '--disable-dev-shm-usage'] },
      },
      { name: 'firefox', type: firefox, options: {} },
      { name: 'webkit', type: webkit, options: {} },
    ];

function errorInfo(error) {
  return {
    name: error?.name ?? 'Error',
    message: error?.message ?? String(error),
  };
}

function summarizeBrowser(browser) {
  if (!browser.ok) return `launch/run failed: ${browser.error.message}`;
  const scenarios = browser.data?.scenarios ?? {};
  const self = scenarios['host-self'];
  const explicit = scenarios['host-explicit'];
  const hash = scenarios['hash-import-map'];
  const sameOrigin = scenarios['sandbox-allow-same-origin'];
  const warm = scenarios['warm-20'];
  const parts = [
    `self=${self?.ok ? 'ready' : self?.error?.name ?? 'missing'}`,
    `explicit=${explicit?.ok ? 'ready' : explicit?.error?.name ?? 'missing'}`,
    `hash=${hash?.ok ? 'ready' : hash?.error?.name ?? 'missing'}`,
    `runs=${warm?.runs?.filter((run) => run.ok).length ?? 0}/20`,
    `probeAttempts=${browser.probeRequests?.length ?? 0}`,
    `probeReached=${probes.length}`,
  ];
  if (sameOrigin?.host) parts.push(`opaqueWithAllowSameOrigin=${sameOrigin.host.isOpaque}`);
  return parts.join(', ');
}

await mkdir(resultsDir, { recursive: true });
const server = await startServer();
const results = {
  startedAt: new Date().toISOString(),
  hostOrigin: server.hostOrigin,
  embedderOrigin: server.embedderOrigin,
  browsers: {},
};

try {
  for (const engine of engines) {
    const started = Date.now();
    let browser = null;
    let context = null;
    try {
      browser = engine.cdp
        ? await chromium.connectOverCDP(cdpUrl)
        : await engine.type.launch({ headless: true, timeout: 30_000, ...engine.options });
      context = await browser.newContext({ acceptDownloads: true });
      const page = await context.newPage();
      const consoleMessages = [];
      const pageErrors = [];
      const requestFailures = [];
      const requests = [];
      const downloads = [];
      const popups = [];

      page.on('console', (message) => {
        if (consoleMessages.length < 100) {
          consoleMessages.push({ type: message.type(), text: message.text() });
        }
      });
      page.on('pageerror', (error) => pageErrors.push(errorInfo(error)));
      page.on('requestfailed', (request) =>
        requestFailures.push({
          url: request.url(),
          error: request.failure()?.errorText ?? null,
        }),
      );
      page.on('request', (request) => {
        if (requests.length < 500) requests.push(request.url());
      });
      page.on('download', (download) => downloads.push(download.suggestedFilename()));
      page.on('popup', (popup) => popups.push(popup.url()));

      await page.goto(`${server.embedderOrigin}/`, { waitUntil: 'load', timeout: 30_000 });
      await page.waitForFunction(() => window.__M0_COMPLETE__ === true, undefined, {
        timeout: 240_000,
      });
      const data = await page.evaluate(() => window.__M0_RESULTS__);

      results.browsers[engine.name] = {
        ok: true,
        version: browser.version(),
        elapsedMs: Date.now() - started,
        data,
        downloads,
        popups,
        pageErrors,
        requestFailures,
        probeRequests: requests.filter((url) => url.includes('/__probe')),
        requests: requests.filter((url) => url.includes('/runtimes/') || url.includes('/v1/')),
        console: consoleMessages,
      };
    } catch (error) {
      results.browsers[engine.name] = {
        ok: false,
        elapsedMs: Date.now() - started,
        error: errorInfo(error),
      };
    } finally {
      if (context) await context.close().catch(() => {});
      if (browser) await browser.close().catch(() => {});
    }
    console.log(`${engine.name}: ${summarizeBrowser(results.browsers[engine.name])}`);
  }
} finally {
  results.finishedAt = new Date().toISOString();
  results.probes = probes;
  for (const browser of Object.values(results.browsers)) {
    if (browser.ok) browser.probes = probes;
  }
  await mkdir(path.dirname(resultsFile), { recursive: true });
  await writeFile(resultsFile, JSON.stringify(results, null, 2) + '\n');
  await stopServer(server.server);
}

const ranAny = Object.values(results.browsers).some((browser) => browser.ok);
console.log(`Wrote ${resultsFile}`);
if (!ranAny) {
  console.error('No browser completed the M0 run.');
  process.exitCode = 1;
}

const HOST_ORIGIN = 'http://127.0.0.1:4173';
const BOX_SOURCE = `
import * as THREE from 'three';

export function entry(values) {
  const geometry = new THREE.BoxGeometry(
    Number(values.width ?? 1),
    Number(values.height ?? 1),
    Number(values.depth ?? 1)
  );
  const material = new THREE.MeshStandardMaterial({ color: values.color ?? '#c8b89e' });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'm0-box';
  return mesh;
}
`;

const results = {
  startedAt: new Date().toISOString(),
  userAgent: navigator.userAgent,
  hostOrigin: HOST_ORIGIN,
  scenarios: {},
};
const status = document.getElementById('status');

function setStatus(text) {
  if (status) status.textContent = text;
}

function errorInfo(error) {
  return {
    name: error?.name ?? 'Error',
    message: error?.message ?? String(error),
  };
}

function waitForMessage(port, predicate, timeoutMs) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error(`timed out after ${timeoutMs} ms`));
    }, timeoutMs);
    const onMessage = (event) => {
      if (!predicate(event.data)) return;
      cleanup();
      resolve(event.data);
    };
    const cleanup = () => {
      clearTimeout(timer);
      port.removeEventListener('message', onMessage);
    };
    port.addEventListener('message', onMessage);
  });
}

function waitForLoad(iframe, timeoutMs) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error(`iframe load timed out after ${timeoutMs} ms`));
    }, timeoutMs);
    const onLoad = () => {
      cleanup();
      resolve();
    };
    const onError = () => {
      cleanup();
      reject(new Error('iframe failed to load'));
    };
    const cleanup = () => {
      clearTimeout(timer);
      iframe.removeEventListener('load', onLoad);
      iframe.removeEventListener('error', onError);
    };
    iframe.addEventListener('load', onLoad);
    iframe.addEventListener('error', onError);
  });
}

async function createHost({ path = '/v1/embed-explicit.html', sandbox = null, hidden = false }) {
  const iframe = document.createElement('iframe');
  if (sandbox !== null) iframe.setAttribute('sandbox', sandbox);
  iframe.hidden = hidden;
  iframe.width = '0';
  iframe.height = '0';
  iframe.frameBorder = '0';
  iframe.title = 'TENON M0 host';

  const started = performance.now();
  const loaded = waitForLoad(iframe, 10_000);
  iframe.src = `${HOST_ORIGIN}${path}`;
  document.body.append(iframe);

  try {
    await loaded;
    const channel = new MessageChannel();
    channel.port1.start();
    const nonce = crypto.randomUUID();
    const ready = waitForMessage(
      channel.port1,
      (data) => data?.type === 'm0-ready' && data.nonce === nonce,
      15_000,
    );
    iframe.contentWindow.postMessage({ type: 'm0-init', nonce }, '*', [channel.port2]);
    const readyMessage = await ready;
    return {
      iframe,
      port: channel.port1,
      nonce,
      ready: readyMessage.host,
      readyMs: performance.now() - started,
    };
  } catch (error) {
    iframe.remove();
    throw error;
  }
}

async function run(host, options = {}) {
  const requestId = crypto.randomUUID();
  const started = performance.now();
  const result = waitForMessage(
    host.port,
    (data) => data?.type === 'm0-result' && data.nonce === host.nonce && data.requestId === requestId,
    (options.timeoutMs ?? 12_000) + 8_000,
  );
  host.port.postMessage({
    type: 'm0-run',
    nonce: host.nonce,
    requestId,
    source: BOX_SOURCE,
    entry: 'entry',
    values: {
      width: 1,
      height: 2,
      depth: 3,
      color: '#c8b89e',
      ...options.values,
    },
    timeoutMs: options.timeoutMs ?? 12_000,
    executionPath: options.executionPath,
  });
  const message = await result;
  return {
    ...message,
    runMs: performance.now() - started,
  };
}

async function scenario(name, options, body) {
  setStatus(`running ${name}`);
  const started = performance.now();
  let host = null;
  try {
    host = await createHost(options);
    const record = {
      ok: true,
      readyMs: host.readyMs,
      host: host.ready,
      runs: [],
    };
    await body(host, record);
    record.elapsedMs = performance.now() - started;
    results.scenarios[name] = record;
  } catch (error) {
    results.scenarios[name] = {
      ok: false,
      error: errorInfo(error),
      elapsedMs: performance.now() - started,
    };
  } finally {
    if (host) {
      host.port.close();
      host.iframe.remove();
    }
  }
}

async function runMany(host, count, options = {}) {
  const runs = [];
  for (let index = 0; index < count; index += 1) {
    const result = await run(host, {
      ...options,
      values: { width: 1 + index * 0.1 },
    });
    if (!result.ok) {
      runs.push({ ok: false, error: result.error, runMs: result.runMs });
      break;
    }
    runs.push({
      ok: true,
      runMs: result.runMs,
      glbBytes: result.glbBytes,
      glbSha256: result.glbSha256,
      transferTestDetached: result.transferTestDetached,
      timings: result.timings,
      memory: result.memory,
    });
  }
  return runs;
}

async function main() {
  await scenario('host-self', { path: '/v1/embed.html' }, async (host, record) => {
    const result = await run(host);
    record.runs.push({
      ok: result.ok,
      runMs: result.runMs,
      glbBytes: result.glbBytes,
      glbSha256: result.glbSha256,
      transferTestDetached: result.transferTestDetached,
      timings: result.timings,
      memory: result.memory,
      error: result.error ?? null,
      probes: result.probes ?? null,
    });
  });

  await scenario('host-explicit', { path: '/v1/embed-explicit.html' }, async (host, record) => {
    const result = await run(host);
    record.runs.push({
      ok: result.ok,
      runMs: result.runMs,
      glbBytes: result.glbBytes,
      glbSha256: result.glbSha256,
      transferTestDetached: result.transferTestDetached,
      timings: result.timings,
      memory: result.memory,
      error: result.error ?? null,
      probes: result.probes ?? null,
    });
  });

  await scenario(
    'sandbox-allow-same-origin',
    { path: '/v1/embed-explicit.html', sandbox: 'allow-scripts allow-same-origin' },
    async (host, record) => {
      const result = await run(host);
      record.runs.push({
        ok: result.ok,
        runMs: result.runMs,
        glbBytes: result.glbBytes,
        error: result.error ?? null,
        memory: result.memory,
      });
    },
  );

  await scenario(
    'hash-import-map',
    { path: '/v1/embed-explicit.html' },
    async (host, record) => {
      const result = await run(host, { executionPath: '/v1/execution-hash.html' });
      record.runs.push({
        ok: result.ok,
        runMs: result.runMs,
        glbBytes: result.glbBytes,
        glbSha256: result.glbSha256,
        transferTestDetached: result.transferTestDetached,
        timings: result.timings,
        memory: result.memory,
        error: result.error ?? null,
        remote: result.remote ?? null,
        probes: result.probes ?? null,
      });
    },
  );

  await scenario(
    'unsafe-import-map',
    { path: '/v1/embed-explicit.html' },
    async (host, record) => {
      const result = await run(host, { executionPath: '/v1/execution-unsafe.html' });
      record.runs.push({
        ok: result.ok,
        runMs: result.runMs,
        glbBytes: result.glbBytes,
        error: result.error ?? null,
        remote: result.remote ?? null,
        probes: result.probes ?? null,
      });
    },
  );

  await scenario('visible-10', { path: '/v1/embed-explicit.html' }, async (host, record) => {
    record.runs = await runMany(host, 10, { executionPath: '/v1/execution-hash.html' });
  });

  await scenario(
    'hidden-10',
    { path: '/v1/embed-explicit.html', hidden: true },
    async (host, record) => {
      record.runs = await runMany(host, 10, { executionPath: '/v1/execution-hash.html' });
    },
  );

  await scenario('warm-20', { path: '/v1/embed-explicit.html' }, async (host, record) => {
    record.runs = await runMany(host, 20, { executionPath: '/v1/execution-hash.html' });
  });

  results.finishedAt = new Date().toISOString();
  window.__M0_RESULTS__ = results;
  window.__M0_COMPLETE__ = true;
  setStatus('complete');
}

main().catch((error) => {
  results.fatal = errorInfo(error);
  results.finishedAt = new Date().toISOString();
  window.__M0_RESULTS__ = results;
  window.__M0_COMPLETE__ = true;
  setStatus(`fatal: ${error.message}`);
});

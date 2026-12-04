import { sha256Hex, type ValuePair } from '@tenon/protocol';

const HOST_ORIGIN = 'http://127.0.0.1:4180';
const status = document.getElementById('status');
const cases: Record<string, unknown> = {};
const results: Record<string, unknown> = { cases };

const CDN_IMPORTS: Record<string, string> = {
  three: 'https://cdn.jsdelivr.net/npm/three@0.180.0/build/three.module.js',
  'three/addons/': 'https://cdn.jsdelivr.net/npm/three@0.180.0/examples/jsm/',
};

const BOX_SOURCE = `
import * as THREE from 'three';
export function entry(values) {
  const geometry = new THREE.BoxGeometry(
    Number(values.width ?? 1),
    Number(values.height ?? 1),
    Number(values.depth ?? 1)
  );
  return new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: '#c8b89e' }));
}
`;

const DELAY_SOURCE = `
import * as THREE from 'three';
export async function entry() {
  await new Promise((resolve) => setTimeout(resolve, 250));
  return new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
}
`;

const CANCELLABLE_SOURCE = `
import * as THREE from 'three';
export async function entry(values) {
  if (values.hang === true) await new Promise(() => {});
  return new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
}
`;

const REALM_SOURCE = `
import * as THREE from 'three';
export function entry() {
  if (globalThis.__tenonRealmMarker === true) throw new Error('realm was reused');
  globalThis.__tenonRealmMarker = true;
  return new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
}
`;

const VALUES: ValuePair[] = [
  ['width', 1],
  ['height', 2],
  ['depth', 3],
];

function setStatus(text: string): void {
  if (status) status.textContent = text;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function waitForMessage(
  port: MessagePort,
  predicate: (message: Record<string, unknown>) => boolean,
  timeoutMs = 15_000,
): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error(`timed out after ${timeoutMs} ms`));
    }, timeoutMs);
    const onMessage = (event: MessageEvent) => {
      if (!isRecord(event.data) || !predicate(event.data)) return;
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

function waitForLoad(iframe: HTMLIFrameElement, timeoutMs = 10_000): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error(`host iframe load timed out after ${timeoutMs} ms`));
    }, timeoutMs);
    const onLoad = () => {
      cleanup();
      resolve();
    };
    const cleanup = () => {
      clearTimeout(timer);
      iframe.removeEventListener('load', onLoad);
    };
    iframe.addEventListener('load', onLoad);
  });
}

interface HostConnection {
  iframe: HTMLIFrameElement;
  port: MessagePort;
  nonce: string;
  ready: Record<string, unknown>;
}

async function connectHost(query = ''): Promise<HostConnection> {
  const iframe = document.createElement('iframe');
  iframe.setAttribute('sandbox', 'allow-scripts');
  iframe.hidden = true;
  iframe.width = '0';
  iframe.height = '0';
  iframe.frameBorder = '0';
  iframe.src = `${HOST_ORIGIN}/v1/embed.html${query}`;

  const loaded = waitForLoad(iframe);
  document.body.append(iframe);
  await loaded;

  const channel = new MessageChannel();
  channel.port1.start();
  const nonce = crypto.randomUUID();
  const ready = waitForMessage(
    channel.port1,
    (message) => message.type === 'ready' && message.nonce === nonce,
  );
  iframe.contentWindow?.postMessage(
    { type: 'host-init', protocol: 1, nonce },
    '*',
    [channel.port2],
  );
  const readyMessage = await ready;
  return { iframe, port: channel.port1, nonce, ready: readyMessage };
}

async function createSession(
  host: HostConnection,
  source: string,
  overrides: {
    sha256?: string;
    runtime?: { name: string; version: string };
    imports?: Record<string, string> | null;
    options?: Record<string, unknown>;
  } = {},
): Promise<Record<string, unknown>> {
  const requestId = crypto.randomUUID();
  const sha256 = overrides.sha256 ?? (await sha256Hex(source));
  host.port.postMessage({
    type: 'createSession',
    requestId,
    generator: {
      format: 'javascript-esm',
      formatVersion: 1,
      entry: 'entry',
      source: { text: source, sha256, kind: 'inline' },
      runtime: overrides.runtime ?? { name: 'three', version: '0.180.0' },
      ...(overrides.imports === null
        ? {}
        : { imports: overrides.imports ?? CDN_IMPORTS }),
    },
    ...(overrides.options === undefined ? {} : { options: overrides.options }),
  });
  return waitForMessage(
    host.port,
    (message) =>
      (message.type === 'sessionReady' || message.type === 'error') &&
      message.requestId === requestId,
  );
}

async function run(
  host: HostConnection,
  sessionId: string,
  values: ValuePair[],
  runId: string = crypto.randomUUID(),
): Promise<Record<string, unknown>> {
  host.port.postMessage({ type: 'run', sessionId, runId, values });
  const message = await waitForMessage(
    host.port,
    (candidate) => candidate.type === 'result' && candidate.runId === runId,
  );
  if (message.glb instanceof ArrayBuffer) {
    message.glbBytes = message.glb.byteLength;
  }
  return message;
}

async function record(
  name: string,
  fn: () => Promise<unknown>,
): Promise<void> {
  setStatus(name);
  try {
    cases[name] = await fn();
  } catch (error) {
    cases[name] = {
      harnessError: error instanceof Error ? error.message : String(error),
    };
  }
}

async function main(): Promise<void> {
  const host = await connectHost();
  results.ready = host.ready;

  let boxSession = '';
  await record('createSession', async () => {
    const message = await createSession(host, BOX_SOURCE);
    boxSession = typeof message.sessionId === 'string' ? message.sessionId : '';
    return message;
  });

  await record('run', async () => run(host, boxSession, VALUES));
  await record('secondRun', async () =>
    run(host, boxSession, [
      ['width', 2],
      ['height', 2],
      ['depth', 2],
    ]),
  );

  await record('realmFreshness', async () => {
    const created = await createSession(host, REALM_SOURCE);
    if (typeof created.sessionId !== 'string') return { created };
    const first = await run(host, created.sessionId, []);
    const second = await run(host, created.sessionId, []);
    return { created, first, second };
  });

  await record('busy', async () => {
    const created = await createSession(host, DELAY_SOURCE);
    if (typeof created.sessionId !== 'string') return { created };
    const first = run(host, created.sessionId, [], 'busy-run-1');
    const second = await run(host, created.sessionId, [], 'busy-run-2');
    const firstResult = await first;
    return { second, firstResult };
  });

  await record('cancel', async () => {
    const created = await createSession(host, CANCELLABLE_SOURCE);
    if (typeof created.sessionId !== 'string') return { created };
    const runId = crypto.randomUUID();
    const pending = run(host, created.sessionId, [['hang', true]], runId);
    await new Promise((resolve) => setTimeout(resolve, 100));
    host.port.postMessage({ type: 'cancel', sessionId: created.sessionId, runId });
    const cancelled = await pending;
    const after = await run(host, created.sessionId, [['hang', false]]);
    return { cancelled, after };
  });

  await record('dispose', async () => {
    const created = await createSession(host, BOX_SOURCE);
    if (typeof created.sessionId !== 'string') return { created };
    const disposed = waitForMessage(
      host.port,
      (message) =>
        message.type === 'disposed' && message.sessionId === created.sessionId,
    );
    host.port.postMessage({ type: 'dispose', sessionId: created.sessionId });
    const disposedMessage = await disposed;
    const after = await run(host, created.sessionId, []);
    return { disposedMessage, after };
  });

  await record('idle', async () => {
    const created = await createSession(host, BOX_SOURCE, {
      options: { idleTimeoutMs: 200 },
    });
    if (typeof created.sessionId !== 'string') return { created };
    const expired = await waitForMessage(
      host.port,
      (message) =>
        message.type === 'sessionExpired' && message.sessionId === created.sessionId,
    );
    const after = await run(host, created.sessionId, []);
    return { expired, after };
  });

  await record('sourceHash', async () =>
    createSession(host, BOX_SOURCE, { sha256: '0'.repeat(64) }),
  );
  await record('unsupportedRuntime', async () =>
    createSession(host, BOX_SOURCE, {
      runtime: { name: 'three', version: '1.0.0' },
    }),
  );
  await record('missingSource', async () => createSession(host, ''));
  await record('importsMissing', async () =>
    createSession(host, BOX_SOURCE, { imports: null }),
  );
  await record('importsHttp', async () =>
    createSession(host, BOX_SOURCE, {
      imports: { ...CDN_IMPORTS, three: 'http://cdn.example/three.module.js' },
    }),
  );
  await record('importsRelative', async () =>
    createSession(host, BOX_SOURCE, {
      imports: { ...CDN_IMPORTS, three: '../three.module.js' },
    }),
  );
  await record('importsNoAddons', async () => {
    const { 'three/addons/': _addons, ...imports } = CDN_IMPORTS;
    return createSession(host, BOX_SOURCE, { imports });
  });
  await record('importsOversized', async () => {
    const imports: Record<string, string> = { ...CDN_IMPORTS };
    for (let index = 0; index < 40; index += 1) {
      imports[`extra${index}`] = `https://cdn.example/${index}.js`;
    }
    return createSession(host, BOX_SOURCE, { imports });
  });
  await record('malformed', async () => {
    const response = waitForMessage(host.port, (message) => message.type === 'error');
    host.port.postMessage({ type: 'not-a-message' });
    return response;
  });

  const timeoutHost = await connectHost('?runTimeoutMs=500');
  results.timeoutLimits = timeoutHost.ready.limits;
  await record('timeout', async () => {
    const created = await createSession(timeoutHost, CANCELLABLE_SOURCE);
    if (typeof created.sessionId !== 'string') return { created };
    const timedOut = await run(timeoutHost, created.sessionId, [['hang', true]]);
    const after = await run(timeoutHost, created.sessionId, [['hang', false]]);
    return { timedOut, after };
  });

  timeoutHost.port.close();
  timeoutHost.iframe.remove();
  host.port.close();
  host.iframe.remove();

  results.finishedAt = new Date().toISOString();
  (window as unknown as { __BROKER_RESULTS__: unknown }).__BROKER_RESULTS__ = results;
  (window as unknown as { __BROKER_COMPLETE__: boolean }).__BROKER_COMPLETE__ = true;
  setStatus('complete');
}

main().catch((error: unknown) => {
  results.fatal = {
    name: error instanceof Error ? error.name : 'Error',
    message: error instanceof Error ? error.message : String(error),
  };
  (window as unknown as { __BROKER_RESULTS__: unknown }).__BROKER_RESULTS__ = results;
  (window as unknown as { __BROKER_COMPLETE__: boolean }).__BROKER_COMPLETE__ = true;
  setStatus('fatal');
});

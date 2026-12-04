import { sha256Hex } from '@tenon/protocol';

const HOST_URL =
  new URLSearchParams(location.search).get('host') ??
  'http://127.0.0.1:4180/v1/embed.html';

const THREE_CDN = 'https://cdn.jsdelivr.net/npm/three@0.180.0';
const GENERATOR_IMPORTS: Record<string, string> = {
  three: `${THREE_CDN}/build/three.module.js`,
  'three/addons/': `${THREE_CDN}/examples/jsm/`,
};

function waitForMessage(
  port: MessagePort,
  predicate: (data: Record<string, unknown>) => boolean,
  timeoutMs = 10_000,
): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error('probe timeout'));
    }, timeoutMs);
    const onMessage = (event: MessageEvent) => {
      if (!event.data || typeof event.data !== 'object') return;
      const data = event.data as Record<string, unknown>;
      if (!predicate(data)) return;
      cleanup();
      resolve(data);
    };
    const cleanup = () => {
      clearTimeout(timer);
      port.removeEventListener('message', onMessage);
    };
    port.addEventListener('message', onMessage);
  });
}

async function main(): Promise<void> {
  const source = await (await fetch('generators/box.js')).text();
  const sha256 = await sha256Hex(source);
  const iframe = document.createElement('iframe');
  iframe.hidden = true;
  iframe.width = '0';
  iframe.height = '0';
  iframe.src = HOST_URL;

  const loaded = new Promise<void>((resolve) => {
    iframe.addEventListener('load', () => resolve(), { once: true });
  });
  document.body.append(iframe);
  await loaded;

  const channel = new MessageChannel();
  channel.port1.start();
  const nonce = crypto.randomUUID();
  const ready = waitForMessage(
    channel.port1,
    (data) => data.type === 'ready' && data.nonce === nonce,
  );
  iframe.contentWindow?.postMessage(
    { type: 'host-init', protocol: 1, nonce },
    '*',
    [channel.port2],
  );
  const readyMessage = await ready;

  const requestId = crypto.randomUUID();
  channel.port1.postMessage({
    type: 'createSession',
    requestId,
    generator: {
      format: 'javascript-esm',
      formatVersion: 1,
      entry: 'entry',
      source: { text: source, sha256, kind: 'inline' },
      runtime: { name: 'three', version: '0.180.0' },
      imports: GENERATOR_IMPORTS,
    },
  });
  const sessionReady = await waitForMessage(
    channel.port1,
    (data) => data.type === 'sessionReady' && data.requestId === requestId,
  );
  const sessionId = String(sessionReady.sessionId);
  const runId = crypto.randomUUID();
  channel.port1.postMessage({
    type: 'run',
    sessionId,
    runId,
    values: [
      ['width', 1],
      ['height', 2],
      ['depth', 3],
    ],
  });
  const result = await waitForMessage(
    channel.port1,
    (data) => data.type === 'result' && data.runId === runId,
  );

  channel.port1.close();
  iframe.remove();
  (window as unknown as { __NO_SANDBOX_RESULT__: unknown }).__NO_SANDBOX_RESULT__ = {
    ready: readyMessage.type,
    sessionId,
    ok: result.ok,
    glbBytes: result.glb instanceof ArrayBuffer ? result.glb.byteLength : 0,
    stats: result.stats,
  };
}

main().catch((error: unknown) => {
  (window as unknown as { __NO_SANDBOX_RESULT__: unknown }).__NO_SANDBOX_RESULT__ = {
    error: error instanceof Error ? error.message : String(error),
  };
});

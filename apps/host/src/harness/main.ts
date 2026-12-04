import { sha256Hex } from '@tenon/protocol';

const status = document.getElementById('status');
const results: Record<string, unknown> = {};

const CDN_IMPORTS: Record<string, string> = {
  three: 'https://cdn.jsdelivr.net/npm/three@0.180.0/build/three.module.js',
  'three/addons/': 'https://cdn.jsdelivr.net/npm/three@0.180.0/examples/jsm/',
};

const THREE_ONLY_IMPORTS: Record<string, string> = {
  three: 'https://cdn.jsdelivr.net/npm/three@0.180.0/build/three.module.js',
};

const THREE_0181_IMPORTS: Record<string, string> = {
  three: 'https://cdn.jsdelivr.net/npm/three@0.181.0/build/three.module.js',
};

function setStatus(text: string): void {
  if (status) status.textContent = text;
}

function waitForMessage(
  port: MessagePort,
  predicate: (data: Record<string, unknown>) => boolean,
  timeoutMs: number,
): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error(`timed out after ${timeoutMs} ms`));
    }, timeoutMs);
    const onMessage = (event: MessageEvent) => {
      const data = event.data;
      if (!data || typeof data !== 'object') return;
      const record = data as Record<string, unknown>;
      if (!predicate(record)) return;
      cleanup();
      resolve(record);
    };
    const cleanup = () => {
      clearTimeout(timer);
      port.removeEventListener('message', onMessage);
    };
    port.addEventListener('message', onMessage);
  });
}

function waitForLoad(iframe: HTMLIFrameElement, timeoutMs: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error('execution iframe load timed out'));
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

async function runRealm(
  source: string,
  entry: string,
  values: readonly (readonly [string, string | number | boolean])[],
  timeoutMs = 5_000,
  imports: Record<string, string> = CDN_IMPORTS,
): Promise<Record<string, unknown>> {
  const iframe = document.createElement('iframe');
  iframe.setAttribute('sandbox', 'allow-scripts');
  iframe.hidden = true;
  iframe.width = '0';
  iframe.height = '0';
  iframe.frameBorder = '0';
  iframe.src = '/v1/execution.html';

  const channel = new MessageChannel();
  channel.port1.start();
  const nonce = crypto.randomUUID();
  const runId = crypto.randomUUID();
  const sourceSha256 = await sha256Hex(source);

  const loaded = waitForLoad(iframe, 5_000);
  document.body.append(iframe);

  try {
    await loaded;
    const ready = waitForMessage(
      channel.port1,
      (data) => data.type === 'exec-ready' && data.nonce === nonce,
      5_000,
    );
    iframe.contentWindow?.postMessage(
      { type: 'exec-init', protocol: 1, nonce, imports },
      '*',
      [channel.port2],
    );
    await ready;

    const result = waitForMessage(
      channel.port1,
      (data) =>
        (data.type === 'exec-result' || data.type === 'exec-error') &&
        data.nonce === nonce &&
        data.runId === runId,
      timeoutMs,
    );
    channel.port1.postMessage({
      type: 'exec-run',
      protocol: 1,
      nonce,
      runId,
      source: { text: source, sha256: sourceSha256 },
      entry,
      values,
    });
    return await result;
  } catch (error) {
    return {
      type: 'exec-error',
      ok: false,
      error: {
        code: error instanceof Error && error.message.startsWith('timed out') ? 'timeout' : 'internal',
        message: error instanceof Error ? error.message : String(error),
      },
    };
  } finally {
    channel.port1.close();
    iframe.remove();
  }
}

const BOX_SOURCE = `
import * as THREE from 'three';

export function entry(values) {
  if (Object.getPrototypeOf(values) !== null) throw new Error('values must have a null prototype');
  const geometry = new THREE.BoxGeometry(
    Number(values.width ?? 1),
    Number(values.height ?? 1),
    Number(values.depth ?? 1)
  );
  const material = new THREE.MeshStandardMaterial({ color: values.color ?? '#c8b89e' });
  return new THREE.Mesh(geometry, material);
}
`;

const DEFAULT_SOURCE = `
import * as THREE from 'three';
export default function (values) {
  return new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
}
`;

const CONVEX_SOURCE = `
import * as THREE from 'three';
import { ConvexGeometry } from 'three/addons/geometries/ConvexGeometry.js';

export function entry() {
  const points = [
    new THREE.Vector3(-1, -1, -1),
    new THREE.Vector3(-1, -1, 1),
    new THREE.Vector3(-1, 1, -1),
    new THREE.Vector3(-1, 1, 1),
    new THREE.Vector3(1, -1, -1),
    new THREE.Vector3(1, -1, 1),
    new THREE.Vector3(1, 1, -1),
    new THREE.Vector3(1, 1, 1),
  ];
  return new THREE.Mesh(
    new ConvexGeometry(points),
    new THREE.MeshStandardMaterial({ color: '#c8b89e' })
  );
}
`;

const VALUES = [
  ['width', 1],
  ['height', 2],
  ['depth', 3],
  ['color', '#c8b89e'],
] as const;

async function main(): Promise<void> {
  setStatus('valid run');
  results.valid = await runRealm(BOX_SOURCE, 'entry', VALUES);

  setStatus('default export');
  results.default = await runRealm(DEFAULT_SOURCE, 'default', []);

  setStatus('missing entry');
  results.missing = await runRealm('export const entry = 1;', 'entry', []);

  setStatus('throwing entry');
  results.throwing = await runRealm("export function entry() { throw new Error('boom'); }", 'entry', []);

  setStatus('scene');
  results.scene = await runRealm(
    "import * as THREE from 'three'; export function entry() { return new THREE.Scene(); }",
    'entry',
    [],
  );

  setStatus('plain object');
  results.plain = await runRealm('export function entry() { return { isObject3D: false }; }', 'entry', []);

  setStatus('shader material');
  results.shader = await runRealm(
    "import * as THREE from 'three'; export function entry() { return new THREE.Mesh(new THREE.BoxGeometry(), new THREE.ShaderMaterial()); }",
    'entry',
    [],
  );

  setStatus('no addons mapping');
  results.noAddons = await runRealm(BOX_SOURCE, 'entry', VALUES, 5_000, THREE_ONLY_IMPORTS);

  setStatus('three 0.181 mapping');
  results.three0181 = await runRealm(BOX_SOURCE, 'entry', VALUES, 5_000, THREE_0181_IMPORTS);

  setStatus('convex geometry from CDN');
  results.convex = await runRealm(CONVEX_SOURCE, 'entry', []);

  setStatus('bad import');
  results.badImport = await runRealm(
    "import { missing } from 'not-a-module'; export function entry() { return missing; }",
    'entry',
    [],
  );

  setStatus('missing CDN module');
  results.badCdnImport = await runRealm(
    "import { missing } from 'three/addons/geometries/DoesNotExist.js'; export function entry() { return missing; }",
    'entry',
    [],
  );

  setStatus('hang');
  results.hang = await runRealm(
    'export async function entry() { await new Promise(() => {}); }',
    'entry',
    [],
    1_000,
  );

  (window as unknown as { __EXECUTION_RESULTS__: unknown }).__EXECUTION_RESULTS__ = results;
  (window as unknown as { __EXECUTION_COMPLETE__: boolean }).__EXECUTION_COMPLETE__ = true;
  setStatus('complete');
}

main().catch((error: unknown) => {
  results.fatal = {
    name: error instanceof Error ? error.name : 'Error',
    message: error instanceof Error ? error.message : String(error),
  };
  (window as unknown as { __EXECUTION_RESULTS__: unknown }).__EXECUTION_RESULTS__ = results;
  (window as unknown as { __EXECUTION_COMPLETE__: boolean }).__EXECUTION_COMPLETE__ = true;
  setStatus('fatal');
});

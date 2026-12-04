import type { ValuePair } from '@tenon/protocol';
import {
  TenonHostClient,
  TenonError,
  isTenonError,
  type TenonResult,
} from '@tenon/sdk';
import {
  TenonGeneratorElement,
  defineTenonGenerator,
} from '@tenon/sdk/web-component';

const HOST_ORIGIN = 'http://127.0.0.1:4180';
const HOST_EMBED = `${HOST_ORIGIN}/v1/embed.html`;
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
export async function entry(values) {
  await new Promise((resolve) => setTimeout(resolve, 250));
  return new THREE.Mesh(
    new THREE.BoxGeometry(Number(values.width ?? 1), 1, 1),
    new THREE.MeshBasicMaterial()
  );
}
`;

const CANCELLABLE_SOURCE = `
import * as THREE from 'three';
export async function entry(values) {
  if (values.hang === true) await new Promise(() => {});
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

function normalize(result: TenonResult): Record<string, unknown> {
  return {
    glbBytes: result.glb.byteLength,
    stats: result.stats,
    extensionsUsed: result.extensionsUsed,
    extensionsRequired: result.extensionsRequired,
    warnings: result.warnings,
    runtimeRevision: result.runtimeRevision,
    sourceSha256: result.sourceSha256,
    outputSha256: result.outputSha256,
  };
}

function normalizeError(error: unknown): Record<string, unknown> {
  if (isTenonError(error)) {
    return {
      code: error.code,
      message: error.message,
      retryable: error.retryable,
      requestId: error.requestId,
      runId: error.runId,
      sessionId: error.sessionId,
    };
  }
  return {
    code: 'harness',
    message: error instanceof Error ? error.message : String(error),
  };
}

async function createBoxSession(client: TenonHostClient) {
  const sha256 = await import('@tenon/protocol').then((protocol) =>
    protocol.sha256Hex(BOX_SOURCE),
  );
  return client.createSession({
    format: 'javascript-esm',
    formatVersion: 1,
    entry: 'entry',
    source: { text: BOX_SOURCE, sha256, kind: 'inline' },
    runtime: { name: 'three', version: '0.180.0' },
    imports: CDN_IMPORTS,
    license: { name: 'M0 test' },
    provenance: { title: 'SDK harness box' },
  });
}

async function createSessionFor(client: TenonHostClient, source: string) {
  const { sha256Hex } = await import('@tenon/protocol');
  return client.createSession({
    format: 'javascript-esm',
    formatVersion: 1,
    entry: 'entry',
    source: { text: source, sha256: await sha256Hex(source), kind: 'inline' },
    runtime: { name: 'three', version: '0.180.0' },
    imports: CDN_IMPORTS,
  });
}

async function record(name: string, fn: () => Promise<unknown>): Promise<void> {
  setStatus(name);
  try {
    cases[name] = await fn();
  } catch (error) {
    cases[name] = { error: normalizeError(error) };
  }
}

async function main(): Promise<void> {
  const client = new TenonHostClient({ src: HOST_EMBED, handshakeTimeoutMs: 5_000 });
  const info = await client.connect();
  results.ready = info;

  await record('sessionAndRun', async () => {
    const session = await createBoxSession(client);
    const run = normalize(await session.run(VALUES));
    return {
      session: {
        id: session.id,
        sourceSha256: session.sourceSha256,
        runtime: session.runtime,
        license: session.license,
        provenance: session.provenance,
        warnings: session.warnings,
      },
      run,
    };
  });

  await record('coalesce', async () => {
    const session = await createSessionFor(client, DELAY_SOURCE);
    const first = session.run([['width', 1]]);
    const second = session.run([['width', 2]]);
    const third = session.run([['width', 3]]);
    const firstResult = normalize(await first);
    const secondResult = normalize(await second);
    const thirdResult = normalize(await third);
    return { firstResult, secondResult, thirdResult };
  });

  await record('cancel', async () => {
    const session = await createSessionFor(client, CANCELLABLE_SOURCE);
    const pending = session.run([['hang', true]]);
    setTimeout(() => session.cancel(), 100);
    let cancelled: unknown;
    try {
      await pending;
      cancelled = { unexpected: 'resolved' };
    } catch (error) {
      cancelled = normalizeError(error);
    }
    const after = normalize(await session.run([['hang', false]]));
    return { cancelled, after };
  });

  await record('dispose', async () => {
    const session = await createBoxSession(client);
    await session.dispose();
    try {
      await session.run(VALUES);
      return { unexpected: 'resolved' };
    } catch (error) {
      return { error: normalizeError(error) };
    }
  });

  await record('sourceHash', async () => {
    const { sha256Hex } = await import('@tenon/protocol');
    const source = BOX_SOURCE;
    const validHash = await sha256Hex(source);
    const wrong = validHash === '0'.repeat(64) ? '1'.repeat(64) : '0'.repeat(64);
    try {
      await client.createSession({
        format: 'javascript-esm',
        formatVersion: 1,
        entry: 'entry',
        source: { text: source, sha256: wrong, kind: 'inline' },
        runtime: { name: 'three', version: '0.180.0' },
        imports: CDN_IMPORTS,
      });
      return { unexpected: 'resolved' };
    } catch (error) {
      return normalizeError(error);
    }
  });

  await record('importsInvalid', async () => {
    const { sha256Hex } = await import('@tenon/protocol');
    try {
      await client.createSession({
        format: 'javascript-esm',
        formatVersion: 1,
        entry: 'entry',
        source: { text: BOX_SOURCE, sha256: await sha256Hex(BOX_SOURCE), kind: 'inline' },
        runtime: { name: 'three', version: '0.180.0' },
        imports: { ...CDN_IMPORTS, three: 'http://cdn.example/three.module.js' },
      });
      return { unexpected: 'resolved' };
    } catch (error) {
      return normalizeError(error);
    }
  });

  await record('unsupportedRuntime', async () => {
    const { sha256Hex } = await import('@tenon/protocol');
    try {
      await client.createSession({
        format: 'javascript-esm',
        formatVersion: 1,
        entry: 'entry',
        source: { text: BOX_SOURCE, sha256: await sha256Hex(BOX_SOURCE), kind: 'inline' },
        runtime: { name: 'three', version: '1.0.0' },
        imports: CDN_IMPORTS,
      });
      return { unexpected: 'resolved' };
    } catch (error) {
      return normalizeError(error);
    }
  });

  await record('handshakeTimeout', async () => {
    const before = document.querySelectorAll('iframe').length;
    const failing = new TenonHostClient({
      src: `${HOST_ORIGIN}/v1/missing.html`,
      handshakeTimeoutMs: 300,
    });
    try {
      await failing.connect();
      return { unexpected: 'connected' };
    } catch (error) {
      const after = document.querySelectorAll('iframe').length;
      await failing.dispose();
      return { error: normalizeError(error), before, after };
    }
  });

  await record('webComponent', async () => {
    defineTenonGenerator();
    const element = document.createElement(
      'tenon-generator',
    ) as TenonGeneratorElement;
    element.setAttribute('src', HOST_EMBED);
    document.body.append(element);
    try {
      const { sha256Hex } = await import('@tenon/protocol');
      const session = await element.createSession({
        format: 'javascript-esm',
        formatVersion: 1,
        entry: 'entry',
        source: { text: BOX_SOURCE, sha256: await sha256Hex(BOX_SOURCE), kind: 'inline' },
        runtime: { name: 'three', version: '0.180.0' },
        imports: CDN_IMPORTS,
      });
      const run = normalize(await element.run(VALUES));
      return { sessionId: session.id, run };
    } finally {
      await element.dispose();
      element.remove();
    }
  });

  await client.dispose();
  results.iframesAfterDispose = document.querySelectorAll('iframe').length;
  results.finishedAt = new Date().toISOString();
  (window as unknown as { __SDK_RESULTS__: unknown }).__SDK_RESULTS__ = results;
  (window as unknown as { __SDK_COMPLETE__: boolean }).__SDK_COMPLETE__ = true;
  setStatus('complete');
}

main().catch((error: unknown) => {
  results.fatal = normalizeError(error);
  (window as unknown as { __SDK_RESULTS__: unknown }).__SDK_RESULTS__ = results;
  (window as unknown as { __SDK_COMPLETE__: boolean }).__SDK_COMPLETE__ = true;
  setStatus('fatal');
});

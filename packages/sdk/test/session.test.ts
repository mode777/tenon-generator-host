import { describe, expect, it } from 'vitest';
import type { ValuePair } from '@tenon/protocol';
import {
  TenonSession,
  type SessionClient,
  type SessionInfo,
  type TenonResult,
} from '../src/session.js';

const INFO: SessionInfo = {
  id: 'session-1',
  sourceSha256: '0'.repeat(64),
  runtime: {
    name: 'three',
    version: '0.180.0',
    revision: '180',
    abi: 'tenon-generator-v1',
  },
  warnings: [],
};

function result(label: string): TenonResult {
  return {
    glb: new ArrayBuffer(8),
    stats: { nodes: 1, meshes: 1, primitives: 1, triangles: 12, materials: 1, textures: 0, images: 0 },
    extensionsUsed: [],
    extensionsRequired: [],
    warnings: [label],
    runtimeRevision: '180',
    sourceSha256: INFO.sourceSha256,
    outputSha256: '1'.repeat(64),
  };
}

class MockClient implements SessionClient {
  readonly runTimeoutMs = 1_000;
  readonly calls: ValuePair[][] = [];
  readonly cancellations: string[] = [];
  disposed = false;
  private resolvers: Array<{
    resolve: (value: TenonResult) => void;
    reject: (error: unknown) => void;
  }> = [];

  runOnce(_sessionId: string, _runId: string, values: ValuePair[]): Promise<TenonResult> {
    this.calls.push(values);
    return new Promise<TenonResult>((resolve, reject) => {
      this.resolvers.push({ resolve, reject });
    });
  }

  cancelRun(_sessionId: string, runId: string): void {
    this.cancellations.push(runId);
  }

  async disposeSession(): Promise<void> {
    this.disposed = true;
  }

  resolveNext(value: TenonResult): void {
    const resolver = this.resolvers.shift();
    if (!resolver) throw new Error('no pending run');
    resolver.resolve(value);
  }
}

describe('TenonSession coalescing', () => {
  it('runs the latest values after the active run', async () => {
    const client = new MockClient();
    const session = new TenonSession(client, INFO);
    const first = session.run([['value', 1]]);
    const second = session.run([['value', 2]]);
    const third = session.run([['value', 3]]);

    expect(client.calls).toEqual([[['value', 1]]]);
    const firstResult = result('first');
    client.resolveNext(firstResult);
    await expect(first).resolves.toBe(firstResult);
    await Promise.resolve();
    expect(client.calls).toEqual([[['value', 1]], [['value', 3]]]);

    const latest = result('latest');
    client.resolveNext(latest);
    await expect(second).resolves.toBe(latest);
    await expect(third).resolves.toBe(latest);
    expect(session.state).toBe('ready');
  });

  it('cancels the active run and rejects pending work', async () => {
    const client = new MockClient();
    const session = new TenonSession(client, INFO);
    const active = session.run([['value', 1]]);
    const pending = session.run([['value', 2]]);
    session.cancel();
    expect(client.cancellations).toHaveLength(1);
    await expect(pending).rejects.toMatchObject({ code: 'cancelled' });
    const resolver = (client as unknown as { resolvers: Array<{ reject: (error: unknown) => void }> })
      .resolvers[0];
    resolver?.reject(Object.assign(new Error('cancelled'), { code: 'cancelled' }));
    await expect(active).rejects.toBeTruthy();
  });

  it('disposes pending work and the transport session', async () => {
    const client = new MockClient();
    const session = new TenonSession(client, INFO);
    const pending = session.run([['value', 1]]);
    await session.dispose();
    expect(client.disposed).toBe(true);
    expect(session.state).toBe('disposed');
    await expect(pending).rejects.toBeTruthy();
    await expect(session.run([])).rejects.toMatchObject({ code: 'session-disposed' });
  });
});

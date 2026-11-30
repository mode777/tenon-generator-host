import type {
  GlbStats,
  License,
  Provenance,
  RuntimeProfile,
  ValuePair,
} from '@tenon/protocol';
import { TenonError } from './errors.js';

export interface TenonResult {
  glb: ArrayBuffer;
  stats: GlbStats;
  extensionsUsed: string[];
  extensionsRequired: string[];
  warnings: string[];
  runtimeRevision: string;
  sourceSha256: string;
  outputSha256: string;
}

export interface SessionInfo {
  id: string;
  sourceSha256: string;
  runtime: RuntimeProfile;
  license?: License;
  provenance?: Provenance;
  warnings: string[];
}

export interface SessionClient {
  readonly runTimeoutMs: number;
  runOnce(sessionId: string, runId: string, values: ValuePair[]): Promise<TenonResult>;
  cancelRun(sessionId: string, runId: string): void;
  disposeSession(sessionId: string): Promise<void>;
}

interface Deferred<T> {
  promise: Promise<T>;
  resolve(value: T): void;
  reject(error: unknown): void;
}

function createDeferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

export class TenonSession {
  readonly id: string;
  readonly sourceSha256: string;
  readonly runtime: RuntimeProfile;
  readonly license: License | undefined;
  readonly provenance: Provenance | undefined;
  readonly warnings: string[];

  private readonly client: SessionClient;
  private active: {
    runId: string;
    promise: Promise<TenonResult>;
    reject: (error: unknown) => void;
  } | null = null;
  private pending: { values: ValuePair[]; deferred: Deferred<TenonResult> } | null = null;
  private disposed = false;
  private expired = false;

  constructor(client: SessionClient, info: SessionInfo) {
    this.client = client;
    this.id = info.id;
    this.sourceSha256 = info.sourceSha256;
    this.runtime = info.runtime;
    this.license = info.license;
    this.provenance = info.provenance;
    this.warnings = info.warnings;
  }

  get state(): 'ready' | 'running' | 'disposed' | 'expired' {
    if (this.disposed) return 'disposed';
    if (this.expired) return 'expired';
    return this.active ? 'running' : 'ready';
  }

  run(values: ValuePair[]): Promise<TenonResult> {
    if (this.disposed) {
      return Promise.reject(
        new TenonError('session-disposed', 'session was disposed', {
          sessionId: this.id,
        }),
      );
    }
    if (this.expired) {
      return Promise.reject(
        new TenonError('session-expired', 'session expired', { sessionId: this.id }),
      );
    }
    if (this.active) {
      if (!this.pending) {
        this.pending = { values, deferred: createDeferred<TenonResult>() };
      } else {
        this.pending.values = values;
      }
      return this.pending.deferred.promise;
    }
    return this.begin(values);
  }

  cancel(): void {
    if (this.active) this.client.cancelRun(this.id, this.active.runId);
    const pending = this.pending;
    this.pending = null;
    pending?.deferred.reject(
      new TenonError('cancelled', 'run cancelled', { sessionId: this.id }),
    );
  }

  async dispose(): Promise<void> {
    if (this.disposed) return;
    this.disposed = true;
    const error = new TenonError('session-disposed', 'session was disposed', {
      sessionId: this.id,
    });
    if (this.active) {
      this.client.cancelRun(this.id, this.active.runId);
      this.active.reject(error);
      this.active = null;
    }
    this.rejectPending(error);
    await this.client.disposeSession(this.id).catch(() => {});
  }

  /** @internal */
  handleExpired(): void {
    this.expired = true;
    const error = new TenonError('session-expired', 'session expired', {
      sessionId: this.id,
    });
    if (this.active) {
      this.active.reject(error);
      this.active = null;
    }
    this.rejectPending(error);
  }

  /** @internal */
  handleHostError(error: TenonError): void {
    this.rejectPending(error);
  }

  private begin(values: ValuePair[]): Promise<TenonResult> {
    const runId = crypto.randomUUID();
    const deferred = createDeferred<TenonResult>();
    this.client.runOnce(this.id, runId, values).then(
      deferred.resolve,
      deferred.reject,
    );
    this.active = { runId, promise: deferred.promise, reject: deferred.reject };
    deferred.promise
      .then(
        () => this.finishActive(),
        () => this.finishActive(),
      )
      .catch(() => {});
    return deferred.promise;
  }

  private finishActive(): void {
    this.active = null;
    if (!this.pending || this.disposed || this.expired) return;
    const pending = this.pending;
    this.pending = null;
    this.begin(pending.values).then(
      pending.deferred.resolve,
      pending.deferred.reject,
    );
  }

  private rejectPending(error: TenonError): void {
    const pending = this.pending;
    this.pending = null;
    pending?.deferred.reject(error);
  }
}

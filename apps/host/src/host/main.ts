import {
  DEFAULT_LIMITS,
  makeError,
  sha256Hex,
  validateCancel,
  validateCreateSession,
  validateDispose,
  validateHostInit,
  validateRun,
  type CreateSessionMessage,
  type DisposedMessage,
  type ErrorCode,
  type GeneratorDescriptor,
  type HostToEmbedderMessage,
  type Limits,
  type ReadyMessage,
  type ResultMessage,
  type RunMessage,
  type RuntimeProfile,
  type SessionExpiredMessage,
  type SessionReadyMessage,
} from '@tenon/protocol';
import { hashGlb, validateGlb } from '@tenon/output-validator';
import { startExecution, type RunningExecution } from './execution-supervisor.js';

const HOST_VERSION = '0.1.0';

// Advertised profile only. The runtime modules themselves come from the
// generator descriptor's CDN import map; the host ships no three.js files.
const THREE_RUNTIME = Object.freeze({
  name: 'three',
  version: '0.180.0',
  revision: '180',
  abi: 'tenon-generator-v1',
} as const);

function sessionRuntime(version: string): RuntimeProfile {
  const revision = /^0\.(\d+)\.\d+$/.exec(version)?.[1] ?? THREE_RUNTIME.revision;
  return { name: 'three', version, revision, abi: THREE_RUNTIME.abi };
}

interface ActiveRun {
  runId: string;
  execution: RunningExecution;
}

interface Session {
  id: string;
  generator: GeneratorDescriptor;
  sourceSha256: string;
  runtime: RuntimeProfile;
  idleTimeoutMs: number;
  idleTimer: ReturnType<typeof setTimeout> | null;
  active: ActiveRun | null;
}

let port: MessagePort | null = null;
let initialized = false;
let nonce: string | null = null;
const sessions = new Map<string, Session>();
const disposedSessions = new Set<string>();
const expiredSessions = new Set<string>();

function readLimits(): Limits {
  const params = new URLSearchParams(location.search);
  const numberParam = (name: string, fallback: number): number => {
    const raw = params.get(name);
    if (!raw) return fallback;
    const value = Number(raw);
    if (!Number.isFinite(value)) return fallback;
    return Math.max(50, Math.min(Math.floor(value), fallback));
  };
  return {
    ...DEFAULT_LIMITS,
    runTimeoutMs: numberParam('runTimeoutMs', DEFAULT_LIMITS.runTimeoutMs),
  };
}

const limits = readLimits();

function send(message: HostToEmbedderMessage, transfer: Transferable[] = []): void {
  port?.postMessage(message, transfer);
}

function sendError(
  code: ErrorCode,
  message: string,
  requestId?: string,
  sessionId?: string,
): void {
  const error = makeError(code, message, code === 'busy' || code === 'timeout');
  send({
    type: 'error',
    code: error.code,
    message: error.message,
    retryable: error.retryable,
    ...(requestId === undefined ? {} : { requestId }),
    ...(sessionId === undefined ? {} : { sessionId }),
  });
}

function sendRunFailure(runId: string, code: ErrorCode, message: string): void {
  const result: ResultMessage = {
    type: 'result',
    runId,
    ok: false,
    error: makeError(code, message, code === 'busy' || code === 'timeout'),
  };
  send(result);
}

function clearIdle(session: Session): void {
  if (session.idleTimer) {
    clearTimeout(session.idleTimer);
    session.idleTimer = null;
  }
}

function armIdle(session: Session): void {
  clearIdle(session);
  session.idleTimer = setTimeout(() => {
    if (session.active) return;
    sessions.delete(session.id);
    expiredSessions.add(session.id);
    const expired: SessionExpiredMessage = { type: 'sessionExpired', sessionId: session.id };
    send(expired);
  }, session.idleTimeoutMs);
}

function sessionIdleTimeout(requested?: number): number {
  if (requested === undefined) return limits.sessionIdleTimeoutMs;
  return Math.max(100, Math.min(requested, limits.sessionIdleTimeoutMs));
}

async function createSession(message: CreateSessionMessage): Promise<void> {
  const validation = validateCreateSession(message, limits);
  if (!validation.ok) {
    sendError(validation.error.code, validation.error.message, message.requestId);
    return;
  }
  const generator = validation.value.generator;
  const actualHash = await sha256Hex(generator.source.text);
  if (actualHash !== generator.source.sha256) {
    sendError('source-hash', 'source hash does not match the supplied text', message.requestId);
    return;
  }
  if (
    generator.runtime.name !== THREE_RUNTIME.name ||
    !/^0\.\d+\.\d+$/.test(generator.runtime.version)
  ) {
    sendError(
      'runtime-unsupported',
      `unsupported runtime ${generator.runtime.name}@${generator.runtime.version}`,
      message.requestId,
    );
    return;
  }
  const runtime = sessionRuntime(generator.runtime.version);

  const session: Session = {
    id: crypto.randomUUID(),
    generator,
    sourceSha256: actualHash,
    runtime,
    idleTimeoutMs: sessionIdleTimeout(validation.value.options?.idleTimeoutMs),
    idleTimer: null,
    active: null,
  };
  sessions.set(session.id, session);
  armIdle(session);

  const ready: SessionReadyMessage = {
    type: 'sessionReady',
    requestId: message.requestId,
    sessionId: session.id,
    sourceSha256: actualHash,
    runtime,
    warnings: [],
  };
  if (generator.license !== undefined) ready.license = generator.license;
  if (generator.provenance !== undefined) ready.provenance = generator.provenance;
  send(ready);
}

async function runSession(message: { ok: true; value: RunMessage }): Promise<void> {
  const { sessionId, runId } = message.value;
  const session = sessions.get(sessionId);
  if (!session) {
    if (disposedSessions.has(sessionId)) {
      sendRunFailure(runId, 'session-disposed', 'session was disposed');
    } else if (expiredSessions.has(sessionId)) {
      sendRunFailure(runId, 'session-expired', 'session expired');
    } else {
      sendRunFailure(runId, 'session-unknown', 'unknown session');
    }
    return;
  }
  if (session.active) {
    sendRunFailure(runId, 'busy', 'a run is already active');
    return;
  }

  clearIdle(session);
  const execution = startExecution({
    source: { text: session.generator.source.text, sha256: session.sourceSha256 },
    entry: session.generator.entry,
    imports: session.generator.imports,
    values: message.value.values,
    timeoutMs: limits.runTimeoutMs,
  });
  const active: ActiveRun = { runId, execution };
  session.active = active;

  execution.promise
    .then(async (executionResult) => {
      if (sessions.get(session.id) !== session) return;
      session.active = null;

      if (!executionResult.ok) {
        sendRunFailure(runId, executionResult.error.code, executionResult.error.message);
        armIdle(session);
        return;
      }

      const validation = validateGlb(executionResult.glb, limits);
      if (!validation.ok) {
        sendRunFailure(runId, validation.error.code, validation.error.message);
        armIdle(session);
        return;
      }

      const outputSha256 = await hashGlb(executionResult.glb);
      if (sessions.get(session.id) !== session) return;
      const glb = executionResult.glb;
      const result: ResultMessage = {
        type: 'result',
        runId,
        ok: true,
        glb,
        stats: validation.value.stats,
        extensionsUsed: validation.value.extensionsUsed,
        extensionsRequired: validation.value.extensionsRequired,
        warnings: validation.value.warnings,
        runtimeRevision: session.runtime.revision,
        sourceSha256: session.sourceSha256,
        outputSha256,
      };
      send(result, [glb]);
      armIdle(session);
    })
    .catch(() => {
      if (sessions.get(session.id) !== session) return;
      session.active = null;
      sendRunFailure(runId, 'internal', 'host failed while running the generator');
      armIdle(session);
    });
}

function cancelRun(sessionId: string, runId?: string): void {
  const session = sessions.get(sessionId);
  if (!session?.active) return;
  if (runId !== undefined && session.active.runId !== runId) return;
  session.active.execution.cancel();
}

function disposeSession(sessionId: string): void {
  const session = sessions.get(sessionId);
  if (session) {
    clearIdle(session);
    session.active?.execution.cancel();
    sessions.delete(sessionId);
  }
  disposedSessions.add(sessionId);
  const disposed: DisposedMessage = { type: 'disposed', sessionId };
  send(disposed);
}

function handlePortMessage(event: MessageEvent): void {
  const data = event.data;
  if (!data || typeof data !== 'object') {
    sendError('protocol', 'message must be an object');
    return;
  }
  const type = (data as Record<string, unknown>).type;

  if (type === 'createSession') {
    const validation = validateCreateSession(data, limits);
    if (!validation.ok) {
      sendError(
        validation.error.code,
        validation.error.message,
        typeof (data as Record<string, unknown>).requestId === 'string'
          ? ((data as Record<string, unknown>).requestId as string)
          : undefined,
      );
      return;
    }
    void createSession(validation.value);
    return;
  }

  if (type === 'run') {
    const validation = validateRun(data, limits);
    if (!validation.ok) {
      sendError('protocol', validation.error.message);
      return;
    }
    void runSession(validation);
    return;
  }

  if (type === 'cancel') {
    const validation = validateCancel(data);
    if (!validation.ok) {
      sendError('protocol', validation.error.message);
      return;
    }
    cancelRun(validation.value.sessionId, validation.value.runId);
    return;
  }

  if (type === 'dispose') {
    const validation = validateDispose(data);
    if (!validation.ok) {
      sendError('protocol', validation.error.message);
      return;
    }
    disposeSession(validation.value.sessionId);
    return;
  }

  sendError('protocol', `unknown message type ${String(type)}`);
}

window.addEventListener('message', async (event) => {
  if (event.source !== window.parent || window.parent === window) return;
  if (initialized || !event.ports?.[0]) return;
  const init = validateHostInit(event.data);
  if (!init.ok) return;

  initialized = true;
  port = event.ports[0];
  port.start();
  nonce = init.value.nonce;

  const ready: ReadyMessage = {
    type: 'ready',
    protocol: 1,
    nonce,
    hostVersion: HOST_VERSION,
    runtimes: [{ ...THREE_RUNTIME }],
    limits,
    features: {
      freshRealm: true,
      residentRealm: false,
      debug: false,
      importMapRuntimes: true,
    },
  };
  send(ready);
  port.addEventListener('message', handlePortMessage);
});

import {
  DEFAULT_LIMITS,
  makeError,
  utf8ByteLength,
  validateImports,
  validateValues,
  type ErrorCode,
  type Validation,
  type ValuePair,
} from '@tenon/protocol';

export const EXEC_PROTOCOL_VERSION = 1 as const;

export interface ExecInitMessage {
  type: 'exec-init';
  protocol: typeof EXEC_PROTOCOL_VERSION;
  nonce: string;
  imports: Record<string, string>;
}

export interface ExecReadyMessage {
  type: 'exec-ready';
  protocol: typeof EXEC_PROTOCOL_VERSION;
  nonce: string;
}

export interface ExecRunMessage {
  type: 'exec-run';
  protocol: typeof EXEC_PROTOCOL_VERSION;
  nonce: string;
  runId: string;
  source: { text: string; sha256: string };
  entry: string;
  values: ValuePair[];
}

export interface ExecSuccessMessage {
  type: 'exec-result';
  protocol: typeof EXEC_PROTOCOL_VERSION;
  nonce: string;
  runId: string;
  ok: true;
  glb: ArrayBuffer;
  glbBytes: number;
  moduleUrlRevoked: boolean;
  storageDenied: boolean;
  timings: Record<string, number>;
}

export interface ExecFailureMessage {
  type: 'exec-error';
  protocol: typeof EXEC_PROTOCOL_VERSION;
  nonce: string;
  runId: string;
  ok: false;
  error: { code: ErrorCode; message: string };
  moduleUrlRevoked: boolean;
  storageDenied: boolean;
  timings: Record<string, number>;
}

export type ExecResultMessage = ExecSuccessMessage | ExecFailureMessage;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function fail(message: string): Validation<never> {
  return { ok: false, error: makeError('protocol', message) };
}

function pass<T>(value: T): Validation<T> {
  return { ok: true, value };
}

export function validateExecInit(input: unknown): Validation<ExecInitMessage> {
  if (!isRecord(input)) return fail('exec-init must be an object');
  if (input.type !== 'exec-init') return fail('message.type must be "exec-init"');
  if (input.protocol !== EXEC_PROTOCOL_VERSION) {
    return { ok: false, error: makeError('protocol-unsupported', 'exec protocol must be 1') };
  }
  if (typeof input.nonce !== 'string' || input.nonce.length === 0) {
    return fail('exec-init.nonce must be a non-empty string');
  }
  const imports = validateImports(input.imports);
  if (!imports.ok) return imports;
  return pass({
    type: 'exec-init',
    protocol: EXEC_PROTOCOL_VERSION,
    nonce: input.nonce,
    imports: imports.value,
  });
}

export function validateExecRun(input: unknown): Validation<ExecRunMessage> {
  if (!isRecord(input)) return fail('exec-run must be an object');
  if (input.type !== 'exec-run') return fail('message.type must be "exec-run"');
  if (input.protocol !== EXEC_PROTOCOL_VERSION) {
    return { ok: false, error: makeError('protocol-unsupported', 'exec protocol must be 1') };
  }
  if (typeof input.nonce !== 'string' || input.nonce.length === 0) {
    return fail('exec-run.nonce must be a non-empty string');
  }
  if (typeof input.runId !== 'string' || input.runId.length === 0) {
    return fail('exec-run.runId must be a non-empty string');
  }
  if (!isRecord(input.source)) return fail('exec-run.source must be an object');
  if (typeof input.source.text !== 'string' || input.source.text.length === 0) {
    return fail('exec-run.source.text must be a non-empty string');
  }
  if (typeof input.source.sha256 !== 'string') {
    return fail('exec-run.source.sha256 must be a string');
  }
  if (utf8ByteLength(input.source.text) > DEFAULT_LIMITS.sourceBytes) {
    return { ok: false, error: makeError('source-size', 'source exceeds the size limit') };
  }
  if (typeof input.entry !== 'string' || input.entry.length === 0) {
    return fail('exec-run.entry must be a non-empty string');
  }
  const values = validateValues(input.values);
  if (!values.ok) return values;

  return pass({
    type: 'exec-run',
    protocol: EXEC_PROTOCOL_VERSION,
    nonce: input.nonce,
    runId: input.runId,
    source: { text: input.source.text, sha256: input.source.sha256 },
    entry: input.entry,
    values: values.value,
  });
}

import type { ErrorCode } from '@tenon/protocol';

export interface TenonErrorOptions {
  retryable?: boolean;
  requestId?: string;
  runId?: string;
  sessionId?: string;
}

export class TenonError extends Error {
  readonly code: ErrorCode;
  readonly retryable: boolean;
  readonly requestId: string | undefined;
  readonly runId: string | undefined;
  readonly sessionId: string | undefined;

  constructor(code: ErrorCode, message: string, options: TenonErrorOptions = {}) {
    super(message);
    this.name = 'TenonError';
    this.code = code;
    this.retryable = options.retryable ?? false;
    this.requestId = options.requestId;
    this.runId = options.runId;
    this.sessionId = options.sessionId;
  }
}

export function isTenonError(value: unknown): value is TenonError {
  return value instanceof TenonError;
}

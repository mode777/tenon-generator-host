export const ERROR_CODES = [
  'protocol',
  'protocol-unsupported',
  'host-load',
  'host-ready-timeout',
  'session-unknown',
  'session-expired',
  'session-disposed',
  'busy',
  'cancelled',
  'timeout',
  'source-missing',
  'source-size',
  'source-hash',
  'runtime-unsupported',
  'runtime-load',
  'import',
  'entry-missing',
  'generator',
  'abi-output',
  'abi-scene',
  'material',
  'export',
  'output-size',
  'output-invalid',
  'output-uri',
  'output-extension',
  'output-animations',
  'output-extras',
  'output-structure',
  'internal',
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

export interface ProtocolError {
  code: ErrorCode;
  message: string;
  retryable: boolean;
}

export function isErrorCode(value: unknown): value is ErrorCode {
  return typeof value === 'string' && (ERROR_CODES as readonly string[]).includes(value);
}

export function makeError(
  code: ErrorCode,
  message: string,
  retryable = false,
): ProtocolError {
  return { code, message, retryable };
}

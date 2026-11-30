import { describe, expect, it } from 'vitest';
import { TenonError, isTenonError } from '../src/errors.js';

describe('TenonError', () => {
  it('carries the stable code and metadata', () => {
    const error = new TenonError('busy', 'busy', {
      retryable: true,
      requestId: 'request-1',
      runId: 'run-1',
      sessionId: 'session-1',
    });
    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe('TenonError');
    expect(error.code).toBe('busy');
    expect(error.retryable).toBe(true);
    expect(error.requestId).toBe('request-1');
    expect(error.runId).toBe('run-1');
    expect(error.sessionId).toBe('session-1');
    expect(isTenonError(error)).toBe(true);
    expect(isTenonError(new Error('plain'))).toBe(false);
  });
});

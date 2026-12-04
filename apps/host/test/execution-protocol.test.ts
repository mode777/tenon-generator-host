import { describe, expect, it } from 'vitest';
import { validateExecInit, validateExecRun } from '../src/execution-protocol.js';

const SOURCE = 'export function entry() { return {}; }';
const SHA = '0'.repeat(64);
const IMPORTS = {
  three: 'https://cdn.jsdelivr.net/npm/three@0.180.0/build/three.module.js',
  'three/addons/': 'https://cdn.jsdelivr.net/npm/three@0.180.0/examples/jsm/',
};

function run(overrides: Record<string, unknown> = {}) {
  return {
    type: 'exec-run',
    protocol: 1,
    nonce: 'n1',
    runId: 'r1',
    source: { text: SOURCE, sha256: SHA },
    entry: 'entry',
    values: [['width', 1]],
    ...overrides,
  };
}

describe('execution protocol', () => {
  it('accepts init and run messages', () => {
    expect(
      validateExecInit({ type: 'exec-init', protocol: 1, nonce: 'n1', imports: IMPORTS }).ok,
    ).toBe(true);
    expect(validateExecRun(run()).ok).toBe(true);
  });

  it('rejects missing or unsafe init imports', () => {
    expect(validateExecInit({ type: 'exec-init', protocol: 1, nonce: 'n1' }).ok).toBe(false);
    expect(
      validateExecInit({
        type: 'exec-init',
        protocol: 1,
        nonce: 'n1',
        imports: { ...IMPORTS, three: 'http://cdn.example/three.js' },
      }).ok,
    ).toBe(false);
  });

  it('rejects unsupported protocol versions', () => {
    expect(
      validateExecInit({ type: 'exec-init', protocol: 2, nonce: 'n1', imports: IMPORTS }).ok,
    ).toBe(false);
    expect(validateExecRun(run({ protocol: 2 })).ok).toBe(false);
  });

  it('rejects missing source, entry and invalid values', () => {
    expect(validateExecRun(run({ source: { text: '', sha256: SHA } })).ok).toBe(false);
    expect(validateExecRun(run({ entry: '' })).ok).toBe(false);
    expect(validateExecRun(run({ values: [['width', null]] })).ok).toBe(false);
  });

  it('rejects oversize source', () => {
    expect(
      validateExecRun(
        run({
          source: { text: 'x'.repeat(2 * 1024 * 1024 + 1), sha256: SHA },
        }),
      ).ok,
    ).toBe(false);
  });
});

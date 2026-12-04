import { describe, expect, it } from 'vitest';
import {
  DEFAULT_LIMITS,
  isKnownMessageType,
  isLowercaseSha256,
  sha256Hex,
  utf8ByteLength,
  validateCancel,
  validateCreateSession,
  validateDispose,
  validateErrorMessage,
  validateHostInit,
  validateReady,
  validateResult,
  validateRun,
  validateSessionExpired,
  validateSessionReady,
  validateValues,
} from '../src/index.js';

const SOURCE = 'export function entry() { return {}; }';
const SHA = '0'.repeat(64);
const IMPORTS = {
  three: 'https://cdn.jsdelivr.net/npm/three@0.180.0/build/three.module.js',
  'three/addons/': 'https://cdn.jsdelivr.net/npm/three@0.180.0/examples/jsm/',
};

function generator(overrides: Record<string, unknown> = {}) {
  return {
    format: 'javascript-esm',
    formatVersion: 1,
    entry: 'entry',
    source: { text: SOURCE, sha256: SHA, kind: 'inline' },
    runtime: { name: 'three', version: '0.180.0' },
    imports: IMPORTS,
    ...overrides,
  };
}

function session(overrides: Record<string, unknown> = {}) {
  return { type: 'createSession', requestId: 'request-1', generator: generator(), ...overrides };
}

describe('DEFAULT_LIMITS', () => {
  it('matches SPEC.md section 8.6', () => {
    expect(DEFAULT_LIMITS).toEqual({
      sourceBytes: 2 * 1024 * 1024,
      glbBytes: 8 * 1024 * 1024,
      values: 256,
      importEntries: 32,
      importKeyChars: 256,
      importUrlChars: 2_048,
      loadTimeoutMs: 5_000,
      runTimeoutMs: 12_000,
      sessionIdleTimeoutMs: 5 * 60 * 1000,
      activeRunsPerSession: 1,
      jsonChunkBytes: 2 * 1024 * 1024,
      nodes: 20_000,
      meshes: 2_000,
      primitives: 10_000,
      triangles: 2_000_000,
      materials: 1_000,
      textures: 64,
      images: 64,
      accessors: 50_000,
    });
  });
});

describe('hashing', () => {
  it('computes the M0 digest with Web Crypto', async () => {
    await expect(sha256Hex('m0-digest')).resolves.toBe(
      'c33709b8303f48b8fa2c67462aca073793a940f5f304e7882aa827198c292fcc',
    );
  });

  it('counts UTF-8 bytes and validates lowercase SHA-256', () => {
    expect(utf8ByteLength('é')).toBe(2);
    expect(isLowercaseSha256(SHA)).toBe(true);
    expect(isLowercaseSha256('A'.repeat(64))).toBe(false);
    expect(isLowercaseSha256(SHA.slice(0, 63))).toBe(false);
  });
});

describe('host-init', () => {
  it('accepts protocol 1 with a nonce', () => {
    const result = validateHostInit({ type: 'host-init', protocol: 1, nonce: 'n1' });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.nonce).toBe('n1');
  });

  it('rejects an unsupported protocol with a stable code', () => {
    const result = validateHostInit({ type: 'host-init', protocol: 2, nonce: 'n1' });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('protocol-unsupported');
  });
});

describe('createSession', () => {
  it('accepts a valid javascript-esm generator with a CDN import map', () => {
    const result = validateCreateSession(session());
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.generator.format).toBe('javascript-esm');
      expect(result.value.generator.source.sha256).toBe(SHA);
      expect(result.value.generator.imports).toEqual(IMPORTS);
    }
  });

  it('requires imports for javascript-esm generators', () => {
    const result = validateCreateSession(
      session({ generator: generator({ imports: undefined }) }),
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('protocol');
  });

  it('rejects unsafe import map values', () => {
    const cases: Array<Record<string, string>> = [
      { ...IMPORTS, three: 'http://cdn.example/three.js' },
      { ...IMPORTS, three: '../three.js' },
      { ...IMPORTS, three: 'https:cdn.example/three.js' },
      { ...IMPORTS, three: '//cdn.example/three.js' },
      { ...IMPORTS, three: 'data:text/javascript,export default 1' },
      { ...IMPORTS, three: 'blob:https://cdn.example/abc' },
      { ...IMPORTS, three: 'javascript:alert(1)' },
      { ...IMPORTS, three: 'https://user:pass@cdn.example/three.js' },
      { ...IMPORTS, three: '' },
      { ...IMPORTS, '': 'https://cdn.example/empty-key.js' },
    ];
    for (const imports of cases) {
      const result = validateCreateSession(
        session({ generator: generator({ imports }) }),
      );
      expect(result.ok, JSON.stringify(imports)).toBe(false);
    }
  });

  it('accepts maps without three or three/addons/ entries', () => {
    const { three: _three, ...noThree } = IMPORTS;
    const { 'three/addons/': _addons, ...noAddons } = IMPORTS;
    expect(
      validateCreateSession(session({ generator: generator({ imports: noThree }) })).ok,
    ).toBe(true);
    expect(
      validateCreateSession(session({ generator: generator({ imports: noAddons }) })).ok,
    ).toBe(true);
    expect(
      validateCreateSession(
        session({
          generator: generator({
            imports: { 'some-library': 'https://cdn.example/some-library.js' },
          }),
        }),
      ).ok,
    ).toBe(true);
  });

  it('requires prefix entries to map to a trailing-slash URL', () => {
    const result = validateCreateSession(
      session({
        generator: generator({
          imports: { ...IMPORTS, 'three/addons/': 'https://cdn.example/three' },
        }),
      }),
    );
    expect(result.ok).toBe(false);
  });

  it('bounds import entries and URL length', () => {
    const tooMany: Record<string, string> = { ...IMPORTS };
    for (let index = 0; index < DEFAULT_LIMITS.importEntries; index += 1) {
      tooMany[`extra${index}`] = `https://cdn.example/${index}.js`;
    }
    expect(
      validateCreateSession(session({ generator: generator({ imports: tooMany }) })).ok,
    ).toBe(false);
    expect(
      validateCreateSession(
        session({
          generator: generator({
            imports: {
              ...IMPORTS,
              three: `https://cdn.example/${'x'.repeat(DEFAULT_LIMITS.importUrlChars)}.js`,
            },
          }),
        }),
      ).ok,
    ).toBe(false);
  });

  it('rejects a source hash with the wrong shape', () => {
    const result = validateCreateSession(
      session({
        generator: generator({
          source: { text: SOURCE, sha256: 'ABC', kind: 'inline' },
        }),
      }),
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('protocol');
  });

  it('rejects a source over the configured limit', () => {
    const result = validateCreateSession(
      session({
        generator: generator({
          source: { text: 'x'.repeat(20), sha256: SHA, kind: 'inline' },
        }),
      }),
      { ...DEFAULT_LIMITS, sourceBytes: 10 },
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('source-size');
  });

  it('rejects a missing source with source-missing', () => {
    const result = validateCreateSession(
      session({ generator: generator({ source: { text: '', sha256: SHA, kind: 'inline' } }) }),
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('source-missing');
  });

  it('rejects an unknown format and a missing entry', () => {
    const badFormat = validateCreateSession(
      session({ generator: generator({ format: 'wasm' }) }),
    );
    expect(badFormat.ok).toBe(false);
    const badEntry = validateCreateSession(
      session({ generator: generator({ entry: '' }) }),
    );
    expect(badEntry.ok).toBe(false);
  });

  it('rejects a non-fresh isolation option', () => {
    const result = validateCreateSession(session({ options: { isolation: 'resident' } }));
    expect(result.ok).toBe(false);
  });
});

describe('values', () => {
  it('accepts scalar pairs', () => {
    const result = validateValues([
      ['width', 2],
      ['label', 'box'],
      ['visible', true],
    ]);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value).toEqual([
      ['width', 2],
      ['label', 'box'],
      ['visible', true],
    ]);
  });

  it('rejects duplicate, malformed and non-finite keys/values', () => {
    expect(validateValues([['width', 1], ['width', 2]]).ok).toBe(false);
    expect(validateValues([['1bad', 1]]).ok).toBe(false);
    expect(validateValues([[`k${'x'.repeat(129)}`, 1]]).ok).toBe(false);
    expect(validateValues([['width', Number.NaN]]).ok).toBe(false);
    expect(validateValues([['width', null]]).ok).toBe(false);
    expect(validateValues([['width', { nested: true }]]).ok).toBe(false);
  });

  it('rejects more entries than the limit', () => {
    const pairs = Array.from({ length: 257 }, (_, index) => [`k${index}`, index]);
    expect(validateValues(pairs).ok).toBe(false);
  });
});

describe('run, cancel and dispose', () => {
  it('accepts a valid run', () => {
    const result = validateRun({
      type: 'run',
      sessionId: 'session-1',
      runId: 'run-1',
      values: [['width', 2]],
    });
    expect(result.ok).toBe(true);
  });

  it('rejects a run with no values array', () => {
    expect(validateRun({ type: 'run', sessionId: 's', runId: 'r' }).ok).toBe(false);
  });

  it('accepts cancel with and without a run id', () => {
    expect(validateCancel({ type: 'cancel', sessionId: 's' }).ok).toBe(true);
    expect(validateCancel({ type: 'cancel', sessionId: 's', runId: 'r' }).ok).toBe(true);
  });

  it('accepts dispose and rejects a missing session', () => {
    expect(validateDispose({ type: 'dispose', sessionId: 's' }).ok).toBe(true);
    expect(validateDispose({ type: 'dispose' }).ok).toBe(false);
  });
});

describe('ready', () => {
  const ready = {
    type: 'ready',
    protocol: 1,
    nonce: 'n1',
    hostVersion: '0.0.0',
    runtimes: [
      { name: 'three', version: '0.180.0', revision: '180', abi: 'tenon-generator-v1' },
    ],
    limits: DEFAULT_LIMITS,
    features: { freshRealm: true },
  };

  it('accepts a complete ready message', () => {
    const result = validateReady(ready);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.runtimes[0]?.revision).toBe('180');
      expect(result.value.limits.values).toBe(256);
    }
  });

  it('rejects an empty runtime list and a wrong limit', () => {
    expect(validateReady({ ...ready, runtimes: [] }).ok).toBe(false);
    expect(
      validateReady({
        ...ready,
        limits: { ...DEFAULT_LIMITS, activeRunsPerSession: 2 },
      }).ok,
    ).toBe(false);
  });
});

describe('result', () => {
  const stats = { nodes: 1, meshes: 1, primitives: 1, triangles: 12, materials: 1, textures: 0, images: 0 };

  it('accepts a successful result with a transferred buffer', () => {
    const result = validateResult({
      type: 'result',
      runId: 'run-1',
      ok: true,
      glb: new ArrayBuffer(8),
      stats,
      extensionsUsed: [],
      extensionsRequired: [],
      warnings: [],
      runtimeRevision: '180',
      sourceSha256: SHA,
      outputSha256: SHA,
    });
    expect(result.ok).toBe(true);
  });

  it('accepts a documented failure and rejects an unknown code', () => {
    const failure = validateResult({
      type: 'result',
      runId: 'run-1',
      ok: false,
      error: { code: 'timeout', message: 'run timed out', retryable: true },
    });
    expect(failure.ok).toBe(true);
    const unknown = validateResult({
      type: 'result',
      runId: 'run-1',
      ok: false,
      error: { code: 'made-up', message: 'no', retryable: false },
    });
    expect(unknown.ok).toBe(false);
  });
});

describe('session and error messages', () => {
  const runtime = {
    name: 'three',
    version: '0.180.0',
    revision: '180',
    abi: 'tenon-generator-v1',
  };

  it('accepts sessionReady and rejects a bad hash', () => {
    const ready = validateSessionReady({
      type: 'sessionReady',
      requestId: 'request-1',
      sessionId: 'session-1',
      sourceSha256: SHA,
      runtime,
      warnings: [],
    });
    expect(ready.ok).toBe(true);
    expect(
      validateSessionReady({
        type: 'sessionReady',
        requestId: 'request-1',
        sessionId: 'session-1',
        sourceSha256: 'bad',
        runtime,
        warnings: [],
      }).ok,
    ).toBe(false);
  });

  it('accepts disposed and sessionExpired messages', () => {
    expect(validateDispose({ type: 'dispose', sessionId: 's' }).ok).toBe(true);
    expect(
      validateSessionExpired({ type: 'sessionExpired', sessionId: 's' }).ok,
    ).toBe(true);
    expect(validateSessionExpired({ type: 'sessionExpired' }).ok).toBe(false);
  });

  it('accepts a documented error and rejects an unknown code', () => {
    expect(
      validateErrorMessage({
        type: 'error',
        code: 'busy',
        message: 'busy',
        retryable: true,
        requestId: 'request-1',
      }).ok,
    ).toBe(true);
    expect(
      validateErrorMessage({
        type: 'error',
        code: 'not-real',
        message: 'bad',
        retryable: false,
      }).ok,
    ).toBe(false);
  });
});

describe('message type guard', () => {
  it('recognizes the documented types only', () => {
    expect(isKnownMessageType('host-init')).toBe(true);
    expect(isKnownMessageType('result')).toBe(true);
    expect(isKnownMessageType('unknown')).toBe(false);
  });
});

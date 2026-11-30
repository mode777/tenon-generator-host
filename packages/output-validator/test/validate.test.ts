import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { DEFAULT_LIMITS } from '@tenon/protocol';
import {
  ALLOWED_EXTENSIONS,
  hashGlb,
  validateGlb,
} from '../src/index.js';

function baseJson(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    asset: { version: '2.0' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    meshes: [
      {
        primitives: [
          {
            attributes: { POSITION: 0 },
            indices: 1,
          },
        ],
      },
    ],
    accessors: [
      { count: 3, type: 'SCALAR', componentType: 5125, bufferView: 0 },
      { count: 3, type: 'SCALAR', componentType: 5125, bufferView: 0 },
    ],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: 36 }],
    buffers: [{ byteLength: 36 }],
    ...overrides,
  };
}

function makeGlb(json: Record<string, unknown>, bin = new Uint8Array(36)): Uint8Array {
  return makeRawGlb(JSON.stringify(json), bin);
}

function makeRawGlb(jsonText: string, bin = new Uint8Array(36)): Uint8Array {
  const encoder = new TextEncoder();
  const jsonBytes = encoder.encode(jsonText);
  const jsonPaddedLength = Math.ceil(jsonBytes.byteLength / 4) * 4;
  const binPaddedLength = Math.ceil(bin.byteLength / 4) * 4;
  const hasBin = binPaddedLength > 0;
  const total =
    12 + 8 + jsonPaddedLength + (hasBin ? 8 + binPaddedLength : 0);
  const out = new Uint8Array(total);
  const view = new DataView(out.buffer);
  view.setUint32(0, 0x46546c67, true);
  view.setUint32(4, 2, true);
  view.setUint32(8, total, true);
  view.setUint32(12, jsonPaddedLength, true);
  view.setUint32(16, 0x4e4f534a, true);
  out.set(jsonBytes, 20);
  for (let index = jsonBytes.byteLength; index < jsonPaddedLength; index += 1) {
    out[20 + index] = 0x20;
  }
  if (hasBin) {
    const binOffset = 20 + jsonPaddedLength;
    view.setUint32(binOffset, binPaddedLength, true);
    view.setUint32(binOffset + 4, 0x004e4942, true);
    out.set(bin, binOffset + 8);
  }
  return out;
}

function expectCode(result: ReturnType<typeof validateGlb>, code: string): void {
  expect(result.ok).toBe(false);
  if (!result.ok) expect(result.error.code).toBe(code);
}

describe('valid GLB', () => {
  it('validates a minimal core glTF 2.0 GLB and returns stats', () => {
    const result = validateGlb(makeGlb(baseJson()));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.stats).toEqual({
      nodes: 1,
      meshes: 1,
      primitives: 1,
      triangles: 1,
      materials: 0,
      textures: 0,
      images: 0,
    });
    expect(result.value.extensionsUsed).toEqual([]);
    expect(result.value.warnings).toEqual([]);
    expect(result.value.binByteLength).toBe(36);
  });

  it('allows the documented KHR_materials_unlit extension', () => {
    expect(ALLOWED_EXTENSIONS).toEqual(['KHR_materials_unlit']);
    const result = validateGlb(
      makeGlb(
        baseJson({
          extensionsUsed: ['KHR_materials_unlit'],
          materials: [{ extensions: { KHR_materials_unlit: {} } }],
          meshes: [
            {
              primitives: [
                { attributes: { POSITION: 0 }, indices: 1, material: 0 },
              ],
            },
          ],
        }),
      ),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.extensionsUsed).toEqual(['KHR_materials_unlit']);
    expect(result.value.warnings).toContain('extension KHR_materials_unlit requires consumer support');
  });

  it('accepts allowed image data URIs', () => {
    const result = validateGlb(
      makeGlb(
        baseJson({
          images: [{ uri: 'data:image/png;base64,AAAA' }],
          textures: [{ source: 0 }],
        }),
      ),
    );
    expect(result.ok).toBe(true);
  });
});

describe('container checks', () => {
  it('rejects bad magic, version, length and missing JSON', () => {
    const glb = makeGlb(baseJson());
    const badMagic = glb.slice();
    new DataView(badMagic.buffer).setUint32(0, 0, true);
    expectCode(validateGlb(badMagic), 'output-invalid');

    const badVersion = glb.slice();
    new DataView(badVersion.buffer).setUint32(4, 1, true);
    expectCode(validateGlb(badVersion), 'output-invalid');

    const badLength = glb.slice();
    new DataView(badLength.buffer).setUint32(8, glb.byteLength + 4, true);
    expectCode(validateGlb(badLength), 'output-invalid');

    const noJson = glb.slice();
    new DataView(noJson.buffer).setUint32(16, 0x004e4942, true);
    expectCode(validateGlb(noJson), 'output-invalid');
  });

  it('rejects malformed JSON and unknown chunks', () => {
    expectCode(validateGlb(makeRawGlb('{')), 'output-invalid');
    const glb = makeGlb(baseJson());
    const unknownChunk = glb.slice();
    const jsonLength = new DataView(unknownChunk.buffer).getUint32(12, true);
    const binOffset = 20 + jsonLength;
    new DataView(unknownChunk.buffer).setUint32(binOffset + 4, 0x12345678, true);
    expectCode(validateGlb(unknownChunk), 'output-invalid');
  });

  it('enforces GLB and JSON chunk size limits', () => {
    const glb = makeGlb(baseJson());
    expectCode(validateGlb(glb, { ...DEFAULT_LIMITS, glbBytes: 20 }), 'output-size');
    expectCode(
      validateGlb(glb, { ...DEFAULT_LIMITS, jsonChunkBytes: 10 }),
      'output-size',
    );
  });
});

describe('URIs and extensions', () => {
  it('rejects external buffer and image URIs', () => {
    expectCode(
      validateGlb(makeGlb(baseJson({ buffers: [{ byteLength: 36, uri: 'https://x' }] }))),
      'output-uri',
    );
    expectCode(
      validateGlb(makeGlb(baseJson({ images: [{ uri: 'https://x/image.png' }] }))),
      'output-uri',
    );
  });

  it('rejects non-image data URIs', () => {
    expectCode(
      validateGlb(makeGlb(baseJson({ images: [{ uri: 'data:image/svg+xml,<svg/>' }] }))),
      'output-uri',
    );
  });

  it('rejects unsupported extensions and TENON recursion', () => {
    expectCode(
      validateGlb(makeGlb(baseJson({ extensionsUsed: ['KHR_materials_clearcoat'] }))),
      'output-extension',
    );
    expectCode(
      validateGlb(makeGlb(baseJson({ extensionsUsed: ['TENON_generator'] }))),
      'output-extension',
    );
    expectCode(
      validateGlb(
        makeGlb(baseJson({ extensionsUsed: ['KHR_materials_unlit'], extensions: { TENON_generator: {} } })),
      ),
      'output-extension',
    );
  });

  it('rejects animations and extras', () => {
    expectCode(validateGlb(makeGlb(baseJson({ animations: [{}] }))), 'output-animations');
    expectCode(validateGlb(makeGlb(baseJson({ nodes: [{ mesh: 0, extras: {} }] }))), 'output-extras');
  });
});

describe('structure and limits', () => {
  it('requires exactly one scene root', () => {
    expectCode(
      validateGlb(
        makeGlb(
          baseJson({
            nodes: [{ mesh: 0 }, { mesh: 0 }],
            scenes: [{ nodes: [0, 1] }],
          }),
        ),
      ),
      'output-structure',
    );
    expectCode(validateGlb(makeGlb(baseJson({ scenes: [{ nodes: [5] }] }))), 'output-structure');
  });

  it('enforces node, triangle and accessor limits', () => {
    const glb = makeGlb(baseJson());
    expectCode(validateGlb(glb, { ...DEFAULT_LIMITS, nodes: 0 }), 'output-structure');
    expectCode(validateGlb(glb, { ...DEFAULT_LIMITS, triangles: 0 }), 'output-structure');
    expectCode(validateGlb(glb, { ...DEFAULT_LIMITS, accessors: 1 }), 'output-structure');
  });

  it('rejects prototype-polluting keys and deep JSON', () => {
    expectCode(
      validateGlb(makeRawGlb('{"asset":{"version":"2.0"},"__proto__":{}}')),
      'output-invalid',
    );
    let nested: Record<string, unknown> = {};
    for (let index = 0; index < 70; index += 1) nested = { nested };
    expectCode(validateGlb(makeGlb(baseJson({ nested }))), 'output-invalid');
  });
});

describe('hash', () => {
  it('hashes the exact GLB bytes with SHA-256', async () => {
    const glb = makeGlb(baseJson());
    const expected = createHash('sha256').update(glb).digest('hex');
    await expect(hashGlb(glb)).resolves.toBe(expected);
    await expect(hashGlb(glb.buffer)).resolves.toBe(expected);
  });
});

import { describe, expect, it } from 'vitest';
import { importOrigins } from '../src/imports.js';

describe('importOrigins', () => {
  it('returns unique HTTPS origins in map order', () => {
    expect(
      importOrigins({
        three: 'https://cdn.jsdelivr.net/npm/three@0.180.0/build/three.module.js',
        'three/addons/': 'https://cdn.jsdelivr.net/npm/three@0.180.0/examples/jsm/',
        extra: 'https://modules.example/lib.js',
      }),
    ).toEqual(['https://cdn.jsdelivr.net', 'https://modules.example']);
  });

  it('ignores values that are not absolute URLs', () => {
    expect(importOrigins({ three: 'not-a-url' })).toEqual([]);
  });
});

import { describe, expect, it } from 'vitest';
import {
  createRuntimeImportMap,
  RUNTIME_BASE_PATH,
  RUNTIME_FILES,
  THREE_RUNTIME,
} from '../src/index.js';

describe('three runtime profile', () => {
  it('pins three 0.180.0 and the v1 ABI', () => {
    expect(THREE_RUNTIME).toEqual({
      name: 'three',
      version: '0.180.0',
      revision: '180',
      abi: 'tenon-generator-v1',
    });
  });

  it('maps the bare specifiers to the pinned runtime paths', () => {
    expect(createRuntimeImportMap()).toEqual({
      three: `${RUNTIME_BASE_PATH}/build/three.module.js`,
      'three/addons/': `${RUNTIME_BASE_PATH}/examples/jsm/`,
    });
    expect(createRuntimeImportMap('/custom/runtime/')).toEqual({
      three: '/custom/runtime/build/three.module.js',
      'three/addons/': '/custom/runtime/examples/jsm/',
    });
  });

  it('contains the four allowed addon files and the core build', () => {
    const paths = RUNTIME_FILES.map((file) => file.path);
    expect(paths).toContain('build/three.module.js');
    expect(paths).toContain('build/three.core.js');
    expect(paths).toContain('examples/jsm/exporters/GLTFExporter.js');
    expect(paths).toContain('examples/jsm/geometries/ConvexGeometry.js');
    expect(paths).toContain('examples/jsm/utils/BufferGeometryUtils.js');
    expect(paths).toContain('LICENSE');
  });
});

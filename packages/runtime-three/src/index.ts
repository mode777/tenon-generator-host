export const THREE_RUNTIME = Object.freeze({
  name: 'three',
  version: '0.180.0',
  revision: '180',
  abi: 'tenon-generator-v1',
} as const);

export type ThreeRuntimeProfile = typeof THREE_RUNTIME;

export const RUNTIME_BASE_PATH = '/runtimes/three-0.180.0';

export const RUNTIME_FILES = Object.freeze([
  { source: 'build/three.module.js', path: 'build/three.module.js' },
  { source: 'build/three.core.js', path: 'build/three.core.js' },
  {
    source: 'examples/jsm/exporters/GLTFExporter.js',
    path: 'examples/jsm/exporters/GLTFExporter.js',
  },
  {
    source: 'examples/jsm/geometries/ConvexGeometry.js',
    path: 'examples/jsm/geometries/ConvexGeometry.js',
  },
  {
    source: 'examples/jsm/utils/BufferGeometryUtils.js',
    path: 'examples/jsm/utils/BufferGeometryUtils.js',
  },
  { source: 'LICENSE', path: 'LICENSE' },
] as const);

export function createRuntimeImportMap(
  basePath: string = RUNTIME_BASE_PATH,
): Record<string, string> {
  const base = basePath.endsWith('/') ? basePath.slice(0, -1) : basePath;
  return {
    three: `${base}/build/three.module.js`,
    'three/addons/': `${base}/examples/jsm/`,
  };
}

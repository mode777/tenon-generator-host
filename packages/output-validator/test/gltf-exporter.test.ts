import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { describe, expect, it } from 'vitest';
import { validateGlb } from '../src/index.js';

class NodeFileReader {
  result: ArrayBuffer | null = null;
  onloadend: (() => void) | null = null;

  readAsArrayBuffer(blob: Blob): void {
    void blob.arrayBuffer().then((buffer) => {
      this.result = buffer;
      this.onloadend?.();
    });
  }
}

Object.assign(globalThis, { FileReader: NodeFileReader });

const exporter = new GLTFExporter();
const options = {
  binary: true,
  trs: true,
  onlyVisible: false,
  includeCustomExtensions: false,
  maxTextureSize: 2048,
} as const;

describe('real GLTFExporter output', () => {
  it('validates a MeshStandardMaterial box', async () => {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(1, 2, 3),
      new THREE.MeshStandardMaterial({ color: '#c8b89e' }),
    );
    const glb = (await exporter.parseAsync(mesh, options)) as ArrayBuffer;
    const result = validateGlb(glb);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.stats.triangles).toBe(12);
    expect(result.value.extensionsUsed).toEqual([]);
  });

  it('validates a MeshBasicMaterial box with KHR_materials_unlit', async () => {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(1, 2, 3),
      new THREE.MeshBasicMaterial({ color: '#c8b89e' }),
    );
    const glb = (await exporter.parseAsync(mesh, options)) as ArrayBuffer;
    const result = validateGlb(glb);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.stats.triangles).toBe(12);
    expect(result.value.extensionsUsed).toEqual(['KHR_materials_unlit']);
  });
});

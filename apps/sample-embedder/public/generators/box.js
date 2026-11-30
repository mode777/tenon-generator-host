import * as THREE from 'three';

export function entry(values) {
  const geometry = new THREE.BoxGeometry(
    Number(values.width ?? 1),
    Number(values.height ?? 2),
    Number(values.depth ?? 3),
  );
  const material = new THREE.MeshStandardMaterial({
    color: values.color ?? '#c8b89e',
    roughness: 0.7,
    metalness: 0.05,
  });
  return new THREE.Mesh(geometry, material);
}

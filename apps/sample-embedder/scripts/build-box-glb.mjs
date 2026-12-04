import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';

class NodeFileReader {
  result = null;
  onloadend = null;

  readAsArrayBuffer(blob) {
    void blob.arrayBuffer().then((buffer) => {
      this.result = buffer;
      this.onloadend?.();
    });
  }
}

Object.assign(globalThis, { FileReader: NodeFileReader });

const here = path.dirname(fileURLToPath(import.meta.url));
const publicRoot = path.resolve(here, '../public/generators');
const sourcePath = path.join(publicRoot, 'box.js');
const outputPath = path.join(publicRoot, 'box.glb');
const source = await readFile(sourcePath, 'utf8');
const sha256 = createHash('sha256').update(source, 'utf8').digest('hex');

const imports = {
  three: 'https://cdn.jsdelivr.net/npm/three@0.180.0/build/three.module.js',
  'three/addons/': 'https://cdn.jsdelivr.net/npm/three@0.180.0/examples/jsm/',
};

const parameters = {
  schema: [
    {
      key: 'width',
      type: 'number',
      minimum: 0.1,
      maximum: 10,
      multipleOf: 0.1,
      control: 'range',
      default: 1,
      title: 'Width',
      description: 'Box width in metres.',
    },
    {
      key: 'height',
      type: 'number',
      minimum: 0.1,
      maximum: 10,
      multipleOf: 0.1,
      control: 'range',
      default: 2,
      title: 'Height',
      description: 'Box height in metres.',
    },
    {
      key: 'depth',
      type: 'number',
      minimum: 0.1,
      maximum: 10,
      multipleOf: 0.1,
      control: 'range',
      default: 3,
      title: 'Depth',
      description: 'Box depth in metres.',
    },
    {
      key: 'color',
      type: 'string',
      format: 'color',
      control: 'color',
      default: '#c8b89e',
      title: 'Color',
      description: 'Surface colour.',
    },
  ],
  values: {
    width: 1,
    height: 2,
    depth: 3,
    color: '#c8b89e',
  },
};

const payload = {
  version: 1,
  generator: {
    format: 'javascript-esm',
    formatVersion: 1,
    entry: 'entry',
    abi: {
      input: { kind: 'parameter-object' },
      output: { kind: 'object3d' },
    },
    runtime: { name: 'three', version: '0.180.0' },
    source,
    sha256,
    imports,
    license: { name: 'Sample embedder' },
  },
  parameters,
  provenance: {
    assetId: 'sample-box',
    title: 'Sample box',
  },
};

const mesh = new THREE.Mesh(
  new THREE.BoxGeometry(1, 2, 3),
  new THREE.MeshStandardMaterial({
    color: '#c8b89e',
    roughness: 0.7,
    metalness: 0.05,
  }),
);

const exporter = new GLTFExporter();
const exported = await exporter.parseAsync(mesh, {
  binary: true,
  trs: true,
  onlyVisible: false,
  includeCustomExtensions: false,
  maxTextureSize: 2048,
});
if (!(exported instanceof ArrayBuffer)) throw new Error('expected a binary GLB');

const view = new DataView(exported);
if (view.getUint32(0, true) !== 0x46546c67) throw new Error('not a GLB');
const jsonLength = view.getUint32(12, true);
const jsonType = view.getUint32(16, true);
if (jsonType !== 0x4e4f534a) throw new Error('first chunk is not JSON');
const jsonBytes = new Uint8Array(exported, 20, jsonLength);
const gltf = JSON.parse(new TextDecoder().decode(jsonBytes).trim());

const binStart = 12 + 8 + jsonLength;
const binLength = view.getUint32(binStart, true);
const binType = view.getUint32(binStart + 4, true);
const binData = new Uint8Array(exported, binStart + 8, binLength);

async function writeGlb(filePath, extensionPayload, options = {}) {
  const copy = structuredClone(options.json ?? gltf);
  const bin = options.bin ?? binData;
  copy.buffers[0].byteLength = bin.byteLength;
  copy.extensionsUsed = [...new Set([...(copy.extensionsUsed ?? []), 'TENON_generator'])];
  const rootNode = (copy.nodes ?? []).find((node) => node.mesh !== undefined);
  if (!rootNode) throw new Error('exported GLB has no mesh node');
  rootNode.extensions = {
    ...(rootNode.extensions ?? {}),
    TENON_generator: extensionPayload,
  };

  const encoded = new TextEncoder().encode(JSON.stringify(copy));
  const paddedLength = Math.ceil(encoded.byteLength / 4) * 4;
  const padded = new Uint8Array(paddedLength);
  padded.fill(0x20);
  padded.set(encoded);

  const totalLength = 12 + 8 + padded.length + 8 + bin.length;
  const out = new ArrayBuffer(totalLength);
  const outView = new DataView(out);
  outView.setUint32(0, 0x46546c67, true);
  outView.setUint32(4, 2, true);
  outView.setUint32(8, totalLength, true);
  outView.setUint32(12, padded.length, true);
  outView.setUint32(16, 0x4e4f534a, true);
  new Uint8Array(out, 20, padded.length).set(padded);
  outView.setUint32(20 + padded.length, bin.length, true);
  outView.setUint32(24 + padded.length, binType, true);
  new Uint8Array(out, 28 + padded.length, bin.length).set(bin);

  await writeFile(filePath, new Uint8Array(out));
  console.log(`Wrote ${filePath} (${out.byteLength} bytes)`);
}

await writeGlb(outputPath, payload);
await writeGlb(path.join(publicRoot, 'box-url.glb'), {
  ...payload,
  generator: {
    ...payload.generator,
    source: undefined,
    url: 'box.js',
  },
});
await writeGlb(path.join(publicRoot, 'box-0181.glb'), {
  ...payload,
  generator: {
    ...payload.generator,
    runtime: { name: 'three', version: '0.181.0' },
    imports: {
      three: 'https://cdn.jsdelivr.net/npm/three@0.181.0/build/three.module.js',
      'three/addons/': 'https://cdn.jsdelivr.net/npm/three@0.181.0/examples/jsm/',
    },
  },
});

const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFElEQVR4nGP4z8DwHwyBNBAw/AcAR8oI+ItOQ4UAAAAASUVORK5CYII=',
  'base64',
);
const texturedGltf = structuredClone(gltf);
const texturedBin = new Uint8Array(binData.byteLength + png.byteLength);
texturedBin.set(binData);
texturedBin.set(png, binData.byteLength);
texturedGltf.buffers[0].byteLength = texturedBin.byteLength;
const bufferViewIndex = (texturedGltf.bufferViews ?? []).length;
texturedGltf.bufferViews = [
  ...(texturedGltf.bufferViews ?? []),
  {
    buffer: 0,
    byteOffset: binData.byteLength,
    byteLength: png.byteLength,
  },
];
texturedGltf.images = [{ bufferView: bufferViewIndex, mimeType: 'image/png' }];
texturedGltf.textures = [{ source: 0 }];
const material = texturedGltf.materials?.[0];
if (!material) throw new Error('exported GLB has no material');
material.pbrMetallicRoughness = {
  ...(material.pbrMetallicRoughness ?? {}),
  baseColorTexture: { index: 0 },
};
await writeGlb(path.join(publicRoot, 'box-textured.glb'), payload, {
  json: texturedGltf,
  bin: texturedBin,
});

const colorwaySource = `
import * as THREE from 'three';

const presets = {
  red: { body: '#ff0000' },
  blue: { body: '#0000ff' },
};

export function entry(values) {
  const color = values.body ?? presets[values.colorway]?.body ?? '#00ff00';
  return new THREE.Mesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshStandardMaterial({ color })
  );
}
`;
const colorwaySha256 = createHash('sha256').update(colorwaySource, 'utf8').digest('hex');
const colorwayPayload = {
  version: 1,
  generator: {
    ...payload.generator,
    source: colorwaySource,
    sha256: colorwaySha256,
  },
  parameters: {
    schema: [
      {
        key: 'colorway',
        type: 'string',
        default: 'red',
        title: 'Colorway',
        enum: ['red', 'blue'],
        control: 'select',
      },
      {
        key: 'body',
        type: 'string',
        default: '#ff0000',
        title: 'Body color',
        format: 'color',
        control: 'color',
      },
    ],
    values: { colorway: 'red', body: '#ff0000' },
    presets: {
      red: { colorway: 'red', body: '#ff0000' },
      blue: { colorway: 'blue', body: '#0000ff' },
    },
  },
  provenance: { assetId: 'colorway-box', title: 'Colorway box' },
};
const colorwayGltf = structuredClone(gltf);
colorwayGltf.materials[0].pbrMetallicRoughness.baseColorFactor = [1, 0, 0, 1];
await writeGlb(path.join(publicRoot, 'box-colorway.glb'), colorwayPayload, {
  json: colorwayGltf,
});

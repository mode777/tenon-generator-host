import { copyFile, mkdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');
const threeRoot = path.join(repoRoot, 'node_modules/three');
const runtimeRoot = path.join(here, 'runtimes/three-0.180.0');

const files = [
  ['build/three.module.js', 'build/three.module.js'],
  ['build/three.core.js', 'build/three.core.js'],
  ['examples/jsm/exporters/GLTFExporter.js', 'examples/jsm/exporters/GLTFExporter.js'],
  ['LICENSE', 'LICENSE'],
];

await mkdir(runtimeRoot, { recursive: true });

const manifestFiles = [];
for (const [source, target] of files) {
  const from = path.join(threeRoot, source);
  const to = path.join(runtimeRoot, target);
  await mkdir(path.dirname(to), { recursive: true });
  await copyFile(from, to);
  const bytes = await readFile(to);
  manifestFiles.push({
    path: target,
    bytes: bytes.byteLength,
    sha256: createHash('sha256').update(bytes).digest('hex'),
  });
}

await writeFile(
  path.join(runtimeRoot, 'runtime.json'),
  JSON.stringify(
    {
      name: 'three',
      version: '0.180.0',
      revision: '180',
      abi: 'tenon-generator-v1',
      imports: {
        three: '/runtimes/three-0.180.0/build/three.module.js',
        'three/addons/': '/runtimes/three-0.180.0/examples/jsm/',
      },
      files: manifestFiles,
    },
    null,
    2,
  ) + '\n',
);

console.log(`Prepared ${manifestFiles.length} runtime files in ${runtimeRoot}`);

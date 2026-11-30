import { createHash } from 'node:crypto';
import { copyFile, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createRuntimeImportMap,
  RUNTIME_FILES,
  THREE_RUNTIME,
} from '../dist/index.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const packageRoot = path.resolve(here, '..');
const require = createRequire(import.meta.url);
const threeEntry = require.resolve('three');
const threeRoot = path.resolve(path.dirname(threeEntry), '..');
const threePackage = JSON.parse(await readFile(path.join(threeRoot, 'package.json'), 'utf8'));

if (threePackage.version !== THREE_RUNTIME.version) {
  throw new Error(
    `Expected three@${THREE_RUNTIME.version}, found ${String(threePackage.version)}`,
  );
}

const destinationRoot = path.join(packageRoot, 'dist', `three-${THREE_RUNTIME.version}`);
await rm(destinationRoot, { recursive: true, force: true });
await mkdir(destinationRoot, { recursive: true });

const files = [];
for (const file of RUNTIME_FILES) {
  const source = path.join(threeRoot, file.source);
  const destination = path.join(destinationRoot, file.path);
  await mkdir(path.dirname(destination), { recursive: true });
  await copyFile(source, destination);
  const bytes = await readFile(destination);
  files.push({
    path: file.path,
    bytes: bytes.byteLength,
    sha256: createHash('sha256').update(bytes).digest('hex'),
  });
}

const manifest = {
  ...THREE_RUNTIME,
  imports: createRuntimeImportMap(),
  files,
};
await writeFile(
  path.join(destinationRoot, 'runtime.json'),
  JSON.stringify(manifest, null, 2) + '\n',
);

console.log(
  `Built ${THREE_RUNTIME.name}@${THREE_RUNTIME.version} runtime: ${files.length} files in ${destinationRoot}`,
);

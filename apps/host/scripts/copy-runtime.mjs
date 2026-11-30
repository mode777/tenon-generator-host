import { createHash } from 'node:crypto';
import { cp, readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const appRoot = path.resolve(here, '..');
const repoRoot = path.resolve(appRoot, '../..');
const runtimeSource = path.join(
  repoRoot,
  'packages/runtime-three/dist/three-0.180.0',
);
const runtimeDestination = path.join(
  appRoot,
  'dist/runtimes/three-0.180.0',
);
const expectedImportMapHash =
  'KeDxr743nlX4Vpv7uQpjLrAZDAFbP814mSNeZl4mPOU=';

const manifest = JSON.parse(
  await readFile(path.join(runtimeSource, 'runtime.json'), 'utf8'),
);
if (manifest.version !== '0.180.0' || manifest.revision !== '180') {
  throw new Error('runtime-three build is not three 0.180.0 revision 180');
}

await rm(runtimeDestination, { recursive: true, force: true });
await cp(runtimeSource, runtimeDestination, { recursive: true });

const executionHtml = await readFile(
  path.join(appRoot, 'dist/v1/execution.html'),
  'utf8',
);
const importMapMatch = executionHtml.match(
  /<script type="importmap">([\s\S]*?)<\/script>/,
);
if (!importMapMatch) {
  throw new Error('execution.html has no inline import map');
}
const importMap = importMapMatch[1];
const hash = createHash('sha256').update(importMap).digest('base64');
if (hash !== expectedImportMapHash) {
  throw new Error(
    `execution import map hash changed: expected ${expectedImportMapHash}, got ${hash}`,
  );
}

console.log(`Copied runtime ${manifest.version} to ${runtimeDestination}`);
console.log(`Verified execution import-map hash ${hash}`);

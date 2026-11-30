import { createHash } from 'node:crypto';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const appRoot = path.resolve(here, '..');
const outDir = process.env.TENON_OUT_DIR ?? 'dist';
const root = path.join(appRoot, outDir);
const base = process.env.TENON_BASE ?? '/';
const pkg = JSON.parse(await readFile(path.join(appRoot, 'package.json'), 'utf8'));

async function walk(directory, prefix = '') {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    const full = path.join(directory, entry.name);
    const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      files.push(...(await walk(full, relative)));
    } else if (relative !== 'build-manifest.json') {
      const body = await readFile(full);
      files.push({
        path: relative,
        bytes: body.byteLength,
        sha256: createHash('sha256').update(body).digest('hex'),
      });
    }
  }
  return files;
}

const files = await walk(root);
const manifest = {
  name: pkg.name,
  version: pkg.version,
  base,
  generatedAt: new Date().toISOString(),
  files,
};
await writeFile(
  path.join(root, 'build-manifest.json'),
  JSON.stringify(manifest, null, 2) + '\n',
);
console.log(`Wrote build-manifest.json (${files.length} files, base ${base})`);

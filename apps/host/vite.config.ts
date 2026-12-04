import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';

const includeHarness = process.env.TENON_INCLUDE_HARNESS === '1';

function executionEntryPlugin(): Plugin {
  let base = '/';
  let command: 'build' | 'serve' = 'build';

  return {
    name: 'tenon-execution-entry',
    configResolved(config) {
      base = config.base;
      command = config.command;
    },
    transformIndexHtml(html) {
      if (!html.includes('__TENON_EXECUTION_ENTRY__')) return html;
      const entry =
        command === 'serve'
          ? `${base}src/execution/main.ts`
          : `${base}v1/execution-main.js`;
      return html.replaceAll('__TENON_EXECUTION_ENTRY__', entry);
    },
  };
}

export default defineConfig({
  base: process.env.TENON_BASE ?? '/',
  plugins: [executionEntryPlugin()],
  optimizeDeps: {
    exclude: ['three'],
  },
  build: {
    outDir: process.env.TENON_OUT_DIR ?? 'dist',
    emptyOutDir: true,
    rollupOptions: {
      // Keep only the bare `three` specifier external: the import map supplies
      // the generator's runtime, while the host bundles its own exporter.
      external: [/^three$/],
      input: {
        embed: fileURLToPath(new URL('./v1/embed.html', import.meta.url)),
        execution: fileURLToPath(new URL('./v1/execution.html', import.meta.url)),
        executionMain: fileURLToPath(
          new URL('./src/execution/main.ts', import.meta.url),
        ),
        ...(includeHarness
          ? {
              harness: fileURLToPath(new URL('./v1/harness.html', import.meta.url)),
              brokerHarness: fileURLToPath(
                new URL('./v1/broker-harness.html', import.meta.url),
              ),
              sdkHarness: fileURLToPath(
                new URL('./v1/sdk-harness.html', import.meta.url),
              ),
            }
          : {}),
      },
      output: {
        entryFileNames: (chunk) =>
          chunk.name === 'executionMain' ||
          chunk.facadeModuleId?.endsWith('/src/execution/main.ts')
            ? 'v1/execution-main.js'
            : 'assets/[name]-[hash].js',
      },
    },
  },
});

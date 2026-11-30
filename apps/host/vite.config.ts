import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const includeHarness = process.env.TENON_INCLUDE_HARNESS === '1';

export default defineConfig({
  base: process.env.TENON_BASE ?? '/',
  optimizeDeps: {
    exclude: ['three'],
  },
  build: {
    outDir: process.env.TENON_OUT_DIR ?? 'dist',
    emptyOutDir: true,
    rollupOptions: {
      external: [/^three($|\/)/],
      input: {
        embed: fileURLToPath(new URL('./v1/embed.html', import.meta.url)),
        execution: fileURLToPath(new URL('./v1/execution.html', import.meta.url)),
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
    },
  },
});

import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const includeTestPages = process.env.TENON_INCLUDE_TEST_PAGES === '1';

export default defineConfig({
  base: process.env.TENON_BASE ?? '/',
  build: {
    outDir: process.env.TENON_OUT_DIR ?? 'dist',
    emptyOutDir: true,
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL('./index.html', import.meta.url)),
        ...(includeTestPages
          ? {
              frameBlocked: fileURLToPath(
                new URL('./frame-blocked.html', import.meta.url),
              ),
              noSandbox: fileURLToPath(
                new URL('./no-sandbox.html', import.meta.url),
              ),
            }
          : {}),
      },
    },
  },
});

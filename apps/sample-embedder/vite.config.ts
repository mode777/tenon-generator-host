import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL('./index.html', import.meta.url)),
        frameBlocked: fileURLToPath(
          new URL('./frame-blocked.html', import.meta.url),
        ),
        noSandbox: fileURLToPath(new URL('./no-sandbox.html', import.meta.url)),
      },
    },
  },
});
